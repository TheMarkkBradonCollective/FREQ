import { pyramidFromDetail, type WavePyramid } from './waveformPyramid.ts';
import type { TrackAnalysis } from './audioAnalyzer.ts';

const CACHE_VERSION = 3;
const DEFAULT_SAMPLE_RATE = 11025;

// ---------------------------------------------------------------- cache format

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
  }
  if (typeof btoa === 'function') return btoa(out);
  // Node test fallback (no btoa): same alphabet, built by hand.
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    result += table[a >> 2] + table[((a & 3) << 4) | (b >> 4)];
    result += i + 1 < bytes.length ? table[((b & 15) << 2) | (c >> 6)] : '=';
    result += i + 2 < bytes.length ? table[c & 63] : '=';
  }
  return result;
}

function base64ToBytes(text: string): Uint8Array {
  const raw = typeof atob === 'function' ? atob(text) : '';
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function pack8(values: ArrayLike<number>, signed = false): string {
  const bytes = new Uint8Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    const value = Number.isFinite(values[i]) ? values[i] : 0;
    const unit = signed ? (value + 1) * 0.5 : value;
    bytes[i] = Math.max(0, Math.min(255, Math.round(unit * 255)));
  }
  return bytesToBase64(bytes);
}

function unpack8(text: string, signed = false): Float32Array {
  const bytes = base64ToBytes(text || '');
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[i] = signed ? (bytes[i] / 255) * 2 - 1 : bytes[i] / 255;
  }
  return out;
}

export type CachedAnalysis = {
  v: number;
  duration: number;
  sampleRate: number;
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  cps: number;
  count: number;
  peaks: string;
  low: string;
  mid: string;
  high: string;
  min: string;
  max: string;
  rms: string;
  dlow: string;
  dmid: string;
  dhigh: string;
};

/** Compact JSON-safe cache record: 8-bit waveform data in base64. */
export function serializeAnalysis(result: TrackAnalysis): CachedAnalysis {
  const level = result.pyramid.levels[0];
  return {
    v: CACHE_VERSION,
    duration: result.duration,
    sampleRate: result.pyramid.sampleRate,
    bpm: result.bpm,
    downbeat: result.downbeat,
    key: result.key,
    keyName: result.keyName,
    cps: result.pyramid.columnsPerSecond,
    count: level.count,
    peaks: pack8(result.peaks),
    low: pack8(result.low),
    mid: pack8(result.mid),
    high: pack8(result.high),
    min: pack8(level.min, true),
    max: pack8(level.max, true),
    rms: pack8(level.rms),
    dlow: pack8(level.low),
    dmid: pack8(level.mid),
    dhigh: pack8(level.high),
  };
}

export function isCachedAnalysis(value: unknown): value is CachedAnalysis {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<CachedAnalysis>;
  return item.v === CACHE_VERSION
    && typeof item.duration === 'number'
    && typeof item.bpm === 'number'
    && typeof item.cps === 'number'
    && typeof item.count === 'number'
    && typeof item.peaks === 'string'
    && typeof item.min === 'string';
}

/** Rebuild a full analysis (with zoom pyramid) from a cache record. */
export function deserializeAnalysis(cached: CachedAnalysis): TrackAnalysis {
  const pyramids = cached.count >= 2 ? {
    duration: cached.duration,
    sampleRate: cached.sampleRate || DEFAULT_SAMPLE_RATE,
    columnsPerSecond: cached.cps,
    count: cached.count,
    min: unpack8(cached.min, true),
    max: unpack8(cached.max, true),
    rms: unpack8(cached.rms),
    low: unpack8(cached.dlow),
    mid: unpack8(cached.dmid),
    high: unpack8(cached.dhigh),
  } : null;
  let pyramid: WavePyramid;
  if (pyramids && pyramids.min.length === cached.count) {
    pyramid = pyramidFromDetail(pyramids);
  } else {
    // Very short tracks: finalize a tiny flat detail level so the shape always exists.
    pyramid = pyramidFromDetail({
      duration: cached.duration,
      sampleRate: cached.sampleRate || DEFAULT_SAMPLE_RATE,
      columnsPerSecond: cached.cps,
      count: 2,
      min: new Float32Array(2),
      max: new Float32Array(2),
      rms: new Float32Array(2),
      low: new Float32Array(2),
      mid: new Float32Array(2),
      high: new Float32Array(2),
    });
  }
  return {
    bpm: cached.bpm,
    downbeat: cached.downbeat,
    key: cached.key || '',
    keyName: cached.keyName || '',
    duration: cached.duration,
    peaks: unpack8(cached.peaks),
    low: unpack8(cached.low),
    mid: unpack8(cached.mid),
    high: unpack8(cached.high),
    rms: new Float32Array(0),
    pyramid,
  };
}
