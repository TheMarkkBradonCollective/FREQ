import { CAMELOT_MAJOR, CAMELOT_MINOR, pitchClassName } from '../desktop/src/dj/theory.ts';
import {
  MAX_PYRAMID_COLUMNS,
  MIN_PYRAMID_COLUMNS,
  finalizeWavePyramid,
  resampleLevel,
  type WavePyramid,
} from './waveformPyramid.ts';

/**
 * Fast pure track analysis: BPM, beat start, Camelot key, RMS/band waveform and
 * multi-resolution peak pyramid. No DOM and no Node APIs, so the same code runs
 * in the renderer Worker, in Electron main and in Node tests.
 *
 * Speed choices:
 * - Analysis decodes at 11025 Hz mono (enough for kick tempo, key and waveform).
 * - One pass over the samples builds the finest waveform level AND the tempo
 *   envelope (no second full-track pass).
 * - The tempo autocorrelation runs on the 86 Hz envelope, not raw audio.
 * - Key detection uses 4 windows x 5 octaves of Goertzel chroma.
 */

export type TrackAnalysis = {
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  duration: number;
  peaks: Float32Array;
  low: Float32Array;
  mid: Float32Array;
  high: Float32Array;
  /** RMS body per legacy bucket (0..1). */
  rms: Float32Array;
  /** Multi-resolution peak pyramid for smooth zoomed drawing. */
  pyramid: WavePyramid;
};

export const ANALYSIS_SAMPLE_RATE = 11025;
export const ANALYSIS_BASE_COLUMNS_PER_SECOND = 200;
export const ANALYSIS_CACHE_VERSION = 3;

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function goertzel(data: Float32Array, other: Float32Array | null, start: number, length: number, sampleRate: number, freq: number) {
  const n = length;
  const k = Math.round((n * freq) / sampleRate);
  const coeff = 2 * Math.cos((2 * Math.PI * k) / n);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  const end = Math.min(data.length, start + n);
  for (let i = start; i < end; i += 1) {
    const x = other ? (data[i] + other[i]) * 0.5 : data[i];
    s0 = x + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

function detectKey(data: Float32Array, other: Float32Array | null, sampleRate: number) {
  const chroma = new Array<number>(12).fill(0);
  const windows = 4;
  const length = 4096;
  if (data.length < length) return { key: '', keyName: '' };
  for (let w = 0; w < windows; w += 1) {
    const start = Math.floor(((data.length - length) * (w + 0.5)) / windows);
    for (let octave = 2; octave <= 6; octave += 1) {
      for (let pc = 0; pc < 12; pc += 1) {
        const midi = 12 * (octave + 1) + pc;
        const freq = 440 * 2 ** ((midi - 69) / 12);
        if (freq >= sampleRate * 0.46) continue;
        chroma[pc] += goertzel(data, other, start, length, sampleRate, freq);
      }
    }
  }
  const energy = chroma.reduce((sum, value) => sum + value, 0);
  if (energy < 1e-6) return { key: '', keyName: '' };
  let best = -Infinity;
  let bestPc = 0;
  let minor = false;
  for (const profile of [MAJOR, MINOR]) {
    for (let tonic = 0; tonic < 12; tonic += 1) {
      let score = 0;
      for (let k = 0; k < 12; k += 1) score += chroma[(k + tonic) % 12] * profile[k];
      if (score > best) {
        best = score;
        bestPc = tonic;
        minor = profile === MINOR;
      }
    }
  }
  return {
    key: (minor ? CAMELOT_MINOR : CAMELOT_MAJOR)[bestPc],
    keyName: pitchClassName(bestPc, minor),
  };
}

function detectTempo(env: Float32Array, hopSec: number) {
  if (env.length < 32) return { bpm: 0, downbeat: 0 };
  const minBpm = 78;
  const maxBpm = 175;
  const minLag = Math.max(1, Math.floor(60 / maxBpm / hopSec));
  const maxLag = Math.min(env.length - 2, Math.floor(60 / minBpm / hopSec));
  let mean = 0;
  for (let i = 0; i < env.length; i += 1) mean += env[i];
  mean /= env.length || 1;
  let bestLag = minLag;
  let best = -Infinity;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    const last = env.length - lag;
    for (let i = 0; i < last; i += 1) sum += (env[i] - mean) * (env[i + lag] - mean);
    const bpm = 60 / (lag * hopSec);
    const weight = bpm >= 100 && bpm <= 132 ? 1.12 : bpm >= 90 && bpm <= 150 ? 1.04 : 1;
    if (sum * weight > best) {
      best = sum * weight;
      bestLag = lag;
    }
  }
  let bpm = 60 / (bestLag * hopSec);
  while (bpm < 90 && bpm * 2 <= 180) bpm *= 2;
  while (bpm > 176) bpm /= 2;
  bpm = Math.round(bpm * 10) / 10;
  const beatHops = Math.max(1, Math.round(60 / bpm / hopSec));
  const search = Math.min(env.length, beatHops * 4);
  let downIndex = 0;
  let downValue = -1;
  for (let i = 0; i < search; i += 1) {
    if (env[i] > downValue) {
      downValue = env[i];
      downIndex = i;
    }
  }
  return { bpm, downbeat: downIndex * hopSec };
}

/** Main-thread/worker analysis from plain PCM channels. */
export function analyzePcm(
  channels: Float32Array[],
  sampleRate: number,
  duration: number,
  buckets = 1800,
  baseColumnsPerSecond = ANALYSIS_BASE_COLUMNS_PER_SECOND,
): TrackAnalysis {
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

  const lowCoef = 1 - Math.exp((-2 * Math.PI * 180) / safeRate);
  const highCoef = 1 - Math.exp((-2 * Math.PI * 4000) / safeRate);
  let lp = 0;
  let hp = 0;
  let prev = 0;

  // Tempo envelope: rectified 180 Hz low band, 86 Hz envelope rate, built in the same pass.
  const hop = Math.max(64, Math.round(safeRate / 86));
  const envLen = Math.max(1, Math.floor(data.length / hop) + 1);
  const env = new Float32Array(envLen);
  let envSum = 0;
  let envN = 0;
  let prevEnv = 0;
  let envIndex = 0;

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
    col += 1;
  };

  const len = data.length;
  for (let i = 0; i < len; i += 1) {
    const x = other ? (data[i] + other[i]) * 0.5 : data[i];
    lp += lowCoef * (x - lp);
    hp = highCoef * (hp + x - prev);
    prev = x;
    const m = x - lp - hp;
    const absLp = lp < 0 ? -lp : lp;
    envSum += absLp;
    envN += 1;
    if (envN >= hop && envIndex < envLen) {
      const energy = envSum / envN;
      env[envIndex] = Math.max(0, energy - prevEnv);
      prevEnv = energy;
      envIndex += 1;
      envSum = 0;
      envN = 0;
    }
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
    if (x < colMin) colMin = x;
    if (x > colMax) colMax = x;
    colSq += x * x;
    colLow += absLp;
    colMid += m < 0 ? -m : m;
    colHigh += hp < 0 ? -hp : hp;
    colN += 1;
  }
  if (col < count) flush();

  const pyramid = finalizeWavePyramid({
    duration: safeDuration,
    sampleRate: safeRate,
    columnsPerSecond: actualColsPerSec,
    count,
    min,
    max,
    rms: sq,
    low,
    mid,
    high,
  });
  const finest = pyramid.levels[0];
  const legacy = resampleLevel(finest, buckets);
  const tempo = detectTempo(env.subarray(0, envIndex), hop / safeRate);
  const key = detectKey(data, other, safeRate);
  return {
    bpm: tempo.bpm,
    downbeat: tempo.downbeat,
    key: key.key,
    keyName: key.keyName,
    duration: safeDuration,
    peaks: legacy.peaks,
    low: legacy.low,
    mid: legacy.mid,
    high: legacy.high,
    rms: legacy.rms,
    pyramid,
  };
}

/** BPM, Camelot key, and low/mid/high waveform from a decoded buffer. */
export function analyzeBuffer(buffer: AudioBuffer, buckets = 1800): TrackAnalysis {
  const channels: Float32Array[] = [];
  for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i += 1) channels.push(buffer.getChannelData(i));
  return analyzePcm(channels, buffer.sampleRate, buffer.duration, buckets);
}

