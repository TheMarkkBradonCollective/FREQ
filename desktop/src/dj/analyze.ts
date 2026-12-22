import { CAMELOT_MAJOR, CAMELOT_MINOR, pitchClassName } from './theory.ts';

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
};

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
  const windows = 6;
  const length = 4096;
  if (data.length < length) return { key: '', keyName: '' };
  for (let w = 0; w < windows; w += 1) {
    const start = Math.floor(((data.length - length) * (w + 0.5)) / windows);
    for (let octave = 2; octave <= 6; octave += 1) {
      for (let pc = 0; pc < 12; pc += 1) {
        const midi = 12 * (octave + 1) + pc;
        const freq = 440 * 2 ** ((midi - 69) / 12);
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
    for (let i = 0; i < last; i += 2) sum += (env[i] - mean) * (env[i + lag] - mean);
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

function shape(arr: Float32Array) {
  let max = 0.0001;
  for (let i = 0; i < arr.length; i += 1) if (arr[i] > max) max = arr[i];
  for (let i = 0; i < arr.length; i += 1) arr[i] = Math.pow(Math.min(1, arr[i] / max), 0.62);
}

/**
 * BPM, Camelot key, and low/mid/high waveform from plain PCM channels.
 * Pure numeric code so it can run in a Web Worker (and in Node tests).
 */
export function analyzePcm(channels: Float32Array[], sampleRate: number, duration: number, buckets = 1800): TrackAnalysis {
  const data = channels[0] ?? new Float32Array(0);
  const other = channels.length > 1 ? channels[1] : null;
  const low = new Float32Array(buckets);
  const mid = new Float32Array(buckets);
  const high = new Float32Array(buckets);
  const size = Math.max(1, Math.floor(data.length / buckets));
  const lowCoef = 1 - Math.exp((-2 * Math.PI * 180) / sampleRate);
  const highCoef = 1 - Math.exp((-2 * Math.PI * 4000) / sampleRate);
  const hop = 512;
  const env = new Float32Array(Math.max(1, Math.floor(data.length / hop)));
  let lp = 0;
  let hp = 0;
  let prev = 0;
  let prevEnv = 0;
  let envSum = 0;
  let envCount = 0;
  let envIndex = 0;
  let bin = 0;
  let binCount = 0;
  let binLow = 0;
  let binMid = 0;
  let binHigh = 0;

  for (let i = 0; i < data.length; i += 1) {
    const x = other ? (data[i] + other[i]) * 0.5 : data[i];
    lp += lowCoef * (x - lp);
    hp = highCoef * (hp + x - prev);
    prev = x;
    const m = x - lp - hp;
    binLow += Math.abs(lp);
    binMid += Math.abs(m);
    binHigh += Math.abs(hp);
    binCount += 1;
    if (binCount >= size && bin < buckets) {
      low[bin] = binLow / binCount;
      mid[bin] = binMid / binCount;
      high[bin] = binHigh / binCount;
      bin += 1;
      binLow = 0;
      binMid = 0;
      binHigh = 0;
      binCount = 0;
    }
    envSum += Math.abs(lp);
    envCount += 1;
    if (envCount >= hop && envIndex < env.length) {
      const energy = envSum / envCount;
      env[envIndex] = Math.max(0, energy - prevEnv);
      prevEnv = energy;
      envIndex += 1;
      envSum = 0;
      envCount = 0;
    }
  }

  shape(low);
  shape(mid);
  shape(high);
  const peaks = new Float32Array(buckets);
  for (let i = 0; i < buckets; i += 1) peaks[i] = Math.min(1, low[i] * 0.55 + mid[i] * 0.35 + high[i] * 0.45);
  const tempo = detectTempo(env.subarray(0, envIndex), hop / sampleRate);
  const key = detectKey(data, other, sampleRate);
  return {
    bpm: tempo.bpm,
    downbeat: tempo.downbeat,
    key: key.key,
    keyName: key.keyName,
    duration,
    peaks,
    low,
    mid,
    high,
  };
}

/** BPM, Camelot key, and low/mid/high waveform from a decoded buffer. */
export function analyzeBuffer(buffer: AudioBuffer, buckets = 1800): TrackAnalysis {
  const channels: Float32Array[] = [];
  for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i += 1) channels.push(buffer.getChannelData(i));
  return analyzePcm(channels, buffer.sampleRate, buffer.duration, buckets);
}
