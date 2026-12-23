/**
 * Multi-resolution waveform peak pyramid.
 * Pure numeric code: runs in the analysis worker, in the UI for fallbacks, and in Node tests.
 *
 * Each level stores per-column min/max peaks (normalised -1..1), RMS body (0..1),
 * and a 3-band split (low < ~180 Hz, mid, high > ~4 kHz). Coarser levels are built
 * by halving the finest level, so zooming out stays fast and smooth.
 */

export type WaveLevel = {
  /** Columns per second of audio at this level. */
  columnsPerSecond: number;
  count: number;
  min: Float32Array;
  max: Float32Array;
  rms: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
};

export type WavePyramid = {
  duration: number;
  sampleRate: number;
  /** Finest columns per second (level 0). */
  columnsPerSecond: number;
  /** Finest level first, coarsest last. */
  levels: WaveLevel[];
};

export type WaveSample = {
  min: number;
  max: number;
  rms: number;
  low: number;
  mid: number;
  high: number;
};

export const PEAK_LEVEL_RATIOS = [1, 2, 4, 8, 16, 32];
export const MAX_PYRAMID_COLUMNS = 150000;
export const MIN_PYRAMID_COLUMNS = 16;

/** Normalise the three bands against their shared maximum so band balance stays real. */
function shapeBands(low: Float32Array, mid: Float32Array, high: Float32Array) {
  let max = 0.0001;
  for (let i = 0; i < low.length; i += 1) {
    if (low[i] > max) max = low[i];
    if (mid[i] > max) max = mid[i];
    if (high[i] > max) max = high[i];
  }
  const inv = 1 / max;
  for (let i = 0; i < low.length; i += 1) {
    low[i] = Math.pow(Math.min(1, low[i] * inv), 0.65);
    mid[i] = Math.pow(Math.min(1, mid[i] * inv), 0.65);
    high[i] = Math.pow(Math.min(1, high[i] * inv), 0.65);
  }
}

function shapeMax(arr: Float32Array) {
  let max = 0.0001;
  for (let i = 0; i < arr.length; i += 1) if (arr[i] > max) max = arr[i];
  const inv = 1 / max;
  for (let i = 0; i < arr.length; i += 1) arr[i] = Math.min(1, arr[i] * inv);
}

/**
 * Build the finest level from PCM channels and derive coarser levels by halving.
 * One pass over the samples computes min/max, RMS and 3-band energy per column.
 */
export function buildWavePyramid(
  channels: Float32Array[],
  sampleRate: number,
  duration: number,
  baseColumnsPerSecond = 200,
): WavePyramid {
  const data = channels[0] ?? new Float32Array(0);
  const other = channels.length > 1 ? channels[1] : null;
  const safeRate = sampleRate > 0 ? sampleRate : 44100;
  const safeDuration = duration > 0 ? duration : data.length / safeRate;
  let colsPerSec = baseColumnsPerSecond;
  if (safeDuration * colsPerSec > MAX_PYRAMID_COLUMNS) colsPerSec = Math.max(8, MAX_PYRAMID_COLUMNS / Math.max(1, safeDuration));
  const count = Math.max(MIN_PYRAMID_COLUMNS, Math.ceil(safeDuration * colsPerSec));
  const actualColsPerSec = count / Math.max(0.001, safeDuration);

  const min = new Float32Array(count);
  const max = new Float32Array(count);
  const sq = new Float32Array(count);
  const low = new Float32Array(count);
  const mid = new Float32Array(count);
  const high = new Float32Array(count);
  const hits = new Uint32Array(count);

  const lowCoef = 1 - Math.exp((-2 * Math.PI * 180) / safeRate);
  const highCoef = 1 - Math.exp((-2 * Math.PI * 4000) / safeRate);
  let lp = 0;
  let hp = 0;
  let prev = 0;
  const samplesPerCol = data.length / count || 1;
  let col = 0;
  let colEnd = Math.max(1, Math.floor(samplesPerCol));
  let colMin = 0;
  let colMax = 0;
  let colSq = 0;
  let colLow = 0;
  let colMid = 0;
  let colHigh = 0;
  let colN = 0;

  const flush = () => {
    if (col >= count) return;
    min[col] = colN ? colMin : 0;
    max[col] = colN ? colMax : 0;
    sq[col] = colN ? colSq / colN : 0;
    low[col] = colN ? colLow / colN : 0;
    mid[col] = colN ? colMid / colN : 0;
    high[col] = colN ? colHigh / colN : 0;
    hits[col] = colN;
    col += 1;
  };

  const len = data.length;
  for (let i = 0; i < len; i += 1) {
    while (i >= colEnd && col < count) {
      flush();
      colMin = 0;
      colMax = 0;
      colSq = 0;
      colLow = 0;
      colMid = 0;
      colHigh = 0;
      colN = 0;
      colEnd = Math.max(i + 1, Math.floor((col + 1) * samplesPerCol));
    }
    const x = other ? (data[i] + other[i]) * 0.5 : data[i];
    lp += lowCoef * (x - lp);
    hp = highCoef * (hp + x - prev);
    prev = x;
    const m = x - lp - hp;
    if (x < colMin) colMin = x;
    if (x > colMax) colMax = x;
    colSq += x * x;
    colLow += Math.abs(lp);
    colMid += Math.abs(m);
    colHigh += Math.abs(hp);
    colN += 1;
  }
  if (col < count) flush();

  return finalizeWavePyramid({ duration: safeDuration, sampleRate: safeRate, columnsPerSecond: actualColsPerSec, count, min, max, rms: sq, low, mid, high });
}

export type WaveDetail = {
  duration: number;
  sampleRate: number;
  columnsPerSecond: number;
  count: number;
  min: Float32Array;
  max: Float32Array;
  rms: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
};

/** Normalise a raw finest level and derive the coarser pyramid levels. */
export function finalizeWavePyramid(detail: WaveDetail): WavePyramid {
  const { duration, sampleRate, columnsPerSecond, count } = detail;
  const min = detail.min;
  const max = detail.max;
  const sq = detail.rms;
  const low = detail.low;
  const mid = detail.mid;
  const high = detail.high;
  // Normalise amplitude to -1..1 using the loudest absolute peak.
  let peak = 0.0001;
  for (let i = 0; i < count; i += 1) {
    if (-min[i] > peak) peak = -min[i];
    if (max[i] > peak) peak = max[i];
  }
  const invPeak = 1 / peak;
  for (let i = 0; i < count; i += 1) {
    min[i] = Math.max(-1, min[i] * invPeak);
    max[i] = Math.min(1, max[i] * invPeak);
    sq[i] = Math.min(1, sq[i] * invPeak * invPeak);
  }
  for (let i = 0; i < count; i += 1) sq[i] = Math.pow(sq[i], 0.5);
  shapeMax(sq);
  shapeBands(low, mid, high);

  const levels: WaveLevel[] = [{
    columnsPerSecond,
    count,
    min,
    max,
    rms: sq,
    low,
    mid,
    high,
  }];

  for (let r = 1; r < PEAK_LEVEL_RATIOS.length; r += 1) {
    const prevLevel = levels[levels.length - 1];
    const factor = PEAK_LEVEL_RATIOS[r] / PEAK_LEVEL_RATIOS[r - 1];
    const nextCount = Math.max(1, Math.ceil(prevLevel.count / factor));
    const nMin = new Float32Array(nextCount);
    const nMax = new Float32Array(nextCount);
    const nRms = new Float32Array(nextCount);
    const nLow = new Float32Array(nextCount);
    const nMid = new Float32Array(nextCount);
    const nHigh = new Float32Array(nextCount);
    for (let i = 0; i < nextCount; i += 1) {
      const from = Math.floor(i * factor);
      const to = Math.min(prevLevel.count, Math.floor((i + 1) * factor));
      let lo = 1;
      let hi = -1;
      let rmsSum = 0;
      let lowMax = 0;
      let midMax = 0;
      let highMax = 0;
      let n = 0;
      for (let j = from; j < to; j += 1) {
        if (prevLevel.min[j] < lo) lo = prevLevel.min[j];
        if (prevLevel.max[j] > hi) hi = prevLevel.max[j];
        rmsSum += prevLevel.rms[j] * prevLevel.rms[j];
        if (prevLevel.low[j] > lowMax) lowMax = prevLevel.low[j];
        if (prevLevel.mid[j] > midMax) midMax = prevLevel.mid[j];
        if (prevLevel.high[j] > highMax) highMax = prevLevel.high[j];
        n += 1;
      }
      nMin[i] = n ? lo : 0;
      nMax[i] = n ? hi : 0;
      nRms[i] = n ? Math.sqrt(rmsSum / n) : 0;
      nLow[i] = lowMax;
      nMid[i] = midMax;
      nHigh[i] = highMax;
    }
    if (nextCount < 2) break;
    levels.push({
      columnsPerSecond: (levels[0].columnsPerSecond * nextCount) / Math.max(1, prevLevel.count),
      count: nextCount,
      min: nMin,
      max: nMax,
      rms: nRms,
      low: nLow,
      mid: nMid,
      high: nHigh,
    });
  }

  return { duration, sampleRate, columnsPerSecond, levels };
}

/** Rebuild a full pyramid from a cached finest level (used for instant disk-cache loads). */
export function pyramidFromDetail(detail: WaveDetail): WavePyramid {
  return finalizeWavePyramid(detail);
}

/** Pick the pyramid level for a horizontal zoom in pixels per second. */
export function selectLevel(pyramid: WavePyramid, pixelsPerSecond: number): WaveLevel {
  const want = Math.max(0.01, pixelsPerSecond) * 0.75;
  let pick = pyramid.levels[0];
  for (let i = 0; i < pyramid.levels.length; i += 1) {
    const level = pyramid.levels[i];
    if (level.columnsPerSecond >= want) pick = level;
    else break;
  }
  return pick;
}

/** Linear interpolation of a level at a fractional column position. */
export function interpolateLevel(level: WaveLevel, position: number): WaveSample {
  if (level.count <= 0) return { min: 0, max: 0, rms: 0, low: 0, mid: 0, high: 0 };
  const clamped = Math.max(0, Math.min(level.count - 1, position));
  const i0 = Math.floor(clamped);
  const i1 = Math.min(level.count - 1, i0 + 1);
  const t = clamped - i0;
  const lerp = (a: Float32Array, b: Float32Array) => a[i0] + (b[i0] !== undefined && t > 0 ? (b[i1] - a[i0]) * t : 0);
  return {
    min: level.min[i0] + (level.min[i1] - level.min[i0]) * t,
    max: level.max[i0] + (level.max[i1] - level.max[i0]) * t,
    rms: lerp(level.rms, level.rms),
    low: lerp(level.low, level.low),
    mid: lerp(level.mid, level.mid),
    high: lerp(level.high, level.high),
  };
}

/** Aggregate min/max/RMS/band maxima over a column range (inclusive). */
export function levelRange(level: WaveLevel, fromCol: number, toCol: number): WaveSample {
  const from = Math.max(0, Math.min(level.count - 1, Math.floor(fromCol)));
  const to = Math.max(from, Math.min(level.count - 1, Math.ceil(toCol)));
  let min = 1;
  let max = -1;
  let rmsSum = 0;
  let low = 0;
  let mid = 0;
  let high = 0;
  for (let i = from; i <= to; i += 1) {
    if (level.min[i] < min) min = level.min[i];
    if (level.max[i] > max) max = level.max[i];
    rmsSum += level.rms[i] * level.rms[i];
    if (level.low[i] > low) low = level.low[i];
    if (level.mid[i] > mid) mid = level.mid[i];
    if (level.high[i] > high) high = level.high[i];
  }
  const n = to - from + 1;
  return {
    min: n ? Math.max(-1, Math.min(1, min)) : 0,
    max: n ? Math.max(-1, Math.min(1, max)) : 0,
    rms: n ? Math.min(1, Math.sqrt(rmsSum / n)) : 0,
    low,
    mid,
    high,
  };
}

/** Downsample the finest level to a fixed bucket count (legacy peaks/low/mid/high). */
export function resampleLevel(level: WaveLevel, buckets: number) {
  const out = {
    peaks: new Float32Array(buckets),
    rms: new Float32Array(buckets),
    low: new Float32Array(buckets),
    mid: new Float32Array(buckets),
    high: new Float32Array(buckets),
  };
  if (level.count <= 0) return out;
  for (let b = 0; b < buckets; b += 1) {
    const from = (b / buckets) * level.count;
    const to = ((b + 1) / buckets) * level.count;
    let i0 = Math.max(0, Math.min(level.count - 1, Math.floor(from)));
    let i1 = Math.max(i0, Math.min(level.count - 1, Math.ceil(to) - 1));
    if (i1 < i0) i1 = i0;
    let min = 1;
    let max = -1;
    let rms = 0;
    let low = 0;
    let mid = 0;
    let high = 0;
    for (let i = i0; i <= i1; i += 1) {
      if (level.min[i] < min) min = level.min[i];
      if (level.max[i] > max) max = level.max[i];
      if (level.rms[i] > rms) rms = level.rms[i];
      if (level.low[i] > low) low = level.low[i];
      if (level.mid[i] > mid) mid = level.mid[i];
      if (level.high[i] > high) high = level.high[i];
    }
    const amp = Math.max(Math.abs(min), Math.abs(max));
    out.peaks[b] = Math.min(1, amp);
    out.rms[b] = Math.min(1, rms);
    out.low[b] = low;
    out.mid[b] = mid;
    out.high[b] = high;
  }
  return out;
}

/** Build a drawable pyramid from legacy peaks/bands (for tracks analysed before the pyramid). */
export function pyramidFromLegacy(
  peaks: Float32Array | null,
  bands: { low: Float32Array; mid: Float32Array; high: Float32Array } | null,
  duration: number,
): WavePyramid | null {
  if (!peaks || peaks.length === 0) return null;
  const count = peaks.length;
  const min = new Float32Array(count);
  const max = new Float32Array(count);
  const rms = new Float32Array(count);
  const low = new Float32Array(count);
  const mid = new Float32Array(count);
  const high = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const amp = Math.max(0, Math.min(1, peaks[i] || 0));
    min[i] = -amp;
    max[i] = amp;
    rms[i] = amp * 0.7;
    low[i] = bands?.low[i] ?? 0;
    mid[i] = bands?.mid[i] ?? 0;
    high[i] = bands?.high[i] ?? 0;
  }
  const safeDuration = duration > 0 ? duration : 1;
  return {
    duration: safeDuration,
    sampleRate: 0,
    columnsPerSecond: count / safeDuration,
    levels: [{ columnsPerSecond: count / safeDuration, count, min, max, rms, low, mid, high }],
  };
}

/** Horizontal position of a time in a centred scrolling window. */
export function timeToX(time: number, centerTime: number, pixelsPerSecond: number, width: number): number {
  return width / 2 + (time - centerTime) * pixelsPerSecond;
}

/** Time at a horizontal position in a centred scrolling window. */
export function xToTime(x: number, centerTime: number, pixelsPerSecond: number, width: number): number {
  return centerTime + (x - width / 2) / pixelsPerSecond;
}

export type BeatLine = { time: number; beat: number; beatInBar: number; bar: number; isBar: boolean };

/** Beat grid lines between two times. beat is an absolute index; bar is 1-based. */
export function beatLines(fromTime: number, toTime: number, bpm: number, downbeat: number): BeatLine[] {
  if (!(bpm > 0) || !(toTime > fromTime)) return [];
  const beat = 60 / bpm;
  const first = Math.max(0, Math.ceil((fromTime - downbeat) / beat));
  const last = Math.floor((toTime - downbeat) / beat);
  const lines: BeatLine[] = [];
  const limit = 4096;
  for (let index = first; index <= last && lines.length < limit; index += 1) {
    const beatInBarIndex = ((index % 4) + 4) % 4;
    lines.push({
      time: downbeat + index * beat,
      beat: index,
      beatInBar: beatInBarIndex + 1,
      bar: Math.floor(index / 4) + 1,
      isBar: beatInBarIndex === 0,
    });
  }
  return lines;
}

/** One line per bar for coarse views. */
export function barLines(fromTime: number, toTime: number, bpm: number, downbeat: number): BeatLine[] {
  if (!(bpm > 0) || !(toTime > fromTime)) return [];
  const bar = (60 / bpm) * 4;
  const first = Math.max(0, Math.ceil((fromTime - downbeat) / bar));
  const last = Math.floor((toTime - downbeat) / bar);
  const lines: BeatLine[] = [];
  for (let index = first; index <= last && lines.length < 2048; index += 1) {
    lines.push({
      time: downbeat + index * bar,
      beat: index * 4,
      beatInBar: 1,
      bar: index + 1,
      isBar: true,
    });
  }
  return lines;
}

export function clampAmp(value: number): number {
  return Math.max(-1, Math.min(1, value));
}
