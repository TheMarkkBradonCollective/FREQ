/**
 * 1.4.6 benchmark: 300-track analysis before (1.4.5) vs after (1.4.6),
 * disk cache second load, and instant preview waveform.
 * Run: node desktop/scripts/bench-146.ts
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { performance } from 'perf_hooks';
import { analyzePcm as analyzeOld } from './analyze-145-baseline.ts';
import {
  analyzePcm as analyzeNew,
  serializeAnalysis,
  deserializeAnalysis,
  quickWaveformFromBytes,
} from '../../shared/audioAnalysis.ts';
import { readAnalysisCache, writeAnalysisCache, type AnalysisCacheMeta } from '../electron/analysisCache.ts';

const TRACKS = 300;
const DURATION = 90;
const BPM = 124;
const OLD_RATE = 44100;
const NEW_RATE = 11025;

function makeBase(rate: number, stereo: boolean) {
  const len = Math.round(rate * DURATION);
  const left = new Float32Array(len);
  const right = stereo ? new Float32Array(len) : left;
  const beat = 60 / BPM;
  // Simple four-on-the-floor mix + bass + chord so BPM and key are realistic.
  for (let i = 0; i < len; i += 1) {
    const t = i / rate;
    const b = t % beat;
    const kick = Math.exp(-b * 30) * Math.sin(2 * Math.PI * (55 - b * 35) * b);
    const bass = Math.sin(2 * Math.PI * 110 * t) * (0.25 + 0.2 * Math.sin(2 * Math.PI * t / (beat * 2)));
    const chord = 0.16 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t));
    const hat = b > beat * 0.5 && b < beat * 0.56 ? 0.12 : 0;
    const noise = stereo ? (Math.sin(i * 12.9898) * 43758.5453) % 1 : 0;
    left[i] = Math.max(-1, Math.min(1, kick * 0.7 + bass * 0.18 + chord * 0.25 + hat * noise));
    if (stereo) right[i] = Math.max(-1, Math.min(1, kick * 0.7 + bass * 0.16 + chord * 0.22 - hat * noise));
  }
  return { left, right };
}

const oldBase = makeBase(OLD_RATE, true);
const newBase = makeBase(NEW_RATE, false);

// Sanity: both analyzers should agree on tempo.
const oldCheck = analyzeOld([oldBase.left, oldBase.right], OLD_RATE, DURATION);
const newCheck = analyzeNew([newBase.left], NEW_RATE, DURATION);
console.log(`sanity old: bpm=${oldCheck.bpm} key=${oldCheck.key} (${oldCheck.keyName}) levels=${oldCheck.pyramid.levels.length}`);
console.log(`sanity new: bpm=${newCheck.bpm} key=${newCheck.key} (${newCheck.keyName}) levels=${newCheck.pyramid.levels.length}`);

const cacheFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'freq-bench-'));
let oldTotal = 0;
let newTotal = 0;
let cacheWriteTotal = 0;
const oldTimes: number[] = [];
const newTimes: number[] = [];
const metas: AnalysisCacheMeta[] = [];

for (let i = 0; i < TRACKS; i += 1) {
  let t0 = performance.now();
  analyzeOld([oldBase.left, oldBase.right], OLD_RATE, DURATION);
  let dt = performance.now() - t0;
  oldTotal += dt;
  oldTimes.push(dt);

  t0 = performance.now();
  const result = analyzeNew([newBase.left], NEW_RATE, DURATION);
  dt = performance.now() - t0;
  newTotal += dt;
  newTimes.push(dt);

  const meta = { folder: cacheFolder, relPath: `track-${String(i).padStart(3, '0')}.wav`, size: 5_000_000 + i * 7919, mtimeMs: 1_700_000_000_000 + i * 1337 };
  metas.push(meta);
  t0 = performance.now();
  const record = serializeAnalysis(result);
  const write = writeAnalysisCache(meta, record);
  if (!write.ok) throw new Error(write.error);
  cacheWriteTotal += performance.now() - t0;
}

const cacheDir = path.join(cacheFolder, '.freq', 'analysis');
const cacheFiles = fs.readdirSync(cacheDir);
const cacheDiskBytes = cacheFiles.reduce((sum, name) => sum + fs.statSync(path.join(cacheDir, name)).size, 0);

// Second load: every result must come from disk without decode or math.
let secondLoadTotal = 0;
let secondLoadOk = 0;
for (const meta of metas) {
  const t0 = performance.now();
  const record = readAnalysisCache(meta);
  if (record) {
    const restored = deserializeAnalysis(record as never);
    if (restored.bpm > 0 && restored.pyramid.levels.length > 1 && restored.peaks.length >= 100) secondLoadOk += 1;
  }
  secondLoadTotal += performance.now() - t0;
}

// Cache miss on a changed file (size or modified time) must not reuse old data.
const changed = { ...metas[0], mtimeMs: metas[0].mtimeMs + 1 };
const changedMiss = readAnalysisCache(changed) === null;

// Quick preview: compressed-looking 8 MB file and a 10 MB WAV file.
const fakeMp3 = new Uint8Array(8_000_000);
for (let i = 0; i < fakeMp3.length; i += 1) fakeMp3[i] = (i * 31 + (i >> 7) * 17) & 255;
let quickTotal = 0;
let quickWave: Float32Array = new Float32Array(0);
for (let i = 0; i < TRACKS; i += 1) {
  const t0 = performance.now();
  quickWave = quickWaveformFromBytes(fakeMp3);
  quickTotal += performance.now() - t0;
}

function makeWav(seconds: number, rate: number): Uint8Array {
  const samples = rate * seconds;
  const dataLen = samples * 2 * 2;
  const bytes = new Uint8Array(44 + dataLen);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => { for (let i = 0; i < 4; i += 1) bytes[at + i] = text.charCodeAt(i); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + dataLen, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, dataLen, true);
  for (let i = 0; i < samples; i += 1) {
    const v = Math.round(Math.sin((i / rate) * Math.PI * 2 * 124) * 20000);
    view.setInt16(44 + i * 4, v, true);
    view.setInt16(46 + i * 4, v, true);
  }
  return bytes;
}
const wavBytes = makeWav(60, 44100);
const tWav = performance.now();
const wavWave = quickWaveformFromBytes(wavBytes);
const wavQuickMs = performance.now() - tWav;

const avgOld = oldTotal / TRACKS;
const avgNew = newTotal / TRACKS;
const out = {
  tracks: TRACKS,
  durationSec: DURATION,
  oldRate: OLD_RATE,
  newRate: NEW_RATE,
  oldTotalMs: Math.round(oldTotal),
  newTotalMs: Math.round(newTotal),
  oldAvgMs: +avgOld.toFixed(2),
  newAvgMs: +avgNew.toFixed(2),
  speedup: +(avgOld / avgNew).toFixed(1),
  oldP95Ms: +oldTimes.slice().sort((a, b) => a - b)[Math.floor(TRACKS * 0.95)].toFixed(2),
  newP95Ms: +newTimes.slice().sort((a, b) => a - b)[Math.floor(TRACKS * 0.95)].toFixed(2),
  cacheWriteAvgMs: +(cacheWriteTotal / TRACKS).toFixed(2),
  cacheDiskAvgKB: +(cacheDiskBytes / TRACKS / 1024).toFixed(1),
  secondLoadAvgMs: +(secondLoadTotal / TRACKS).toFixed(2),
  secondLoadOk,
  changedFileCacheMiss: changedMiss,
  quickPreviewCompressedAvgMs: +(quickTotal / TRACKS).toFixed(3),
  quickPreviewWav60sMs: +wavQuickMs.toFixed(2),
  quickWaveBars: quickWave.length,
  wavWaveBars: wavWave.length,
  bpm: { old: oldCheck.bpm, new: newCheck.bpm },
  key: { old: oldCheck.key, new: newCheck.key },
  peakLegacyLength: { old: oldCheck.peaks.length, new: newCheck.peaks.length },
};
console.log(JSON.stringify(out, null, 2));
fs.rmSync(cacheFolder, { recursive: true, force: true });
