import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ANALYSIS_CACHE_VERSION,
  analyzePcm,
  deserializeAnalysis,
  isCachedAnalysis,
  quickWaveformFromBytes,
  serializeAnalysis,
} from '../../shared/audioAnalysis.ts';
import { analysisCacheKey, readAnalysisCache, writeAnalysisCache } from '../electron/analysisCache.ts';

function kickTrack(rate: number, seconds: number, bpm: number) {
  const data = new Float32Array(Math.round(rate * seconds));
  const beat = 60 / bpm;
  for (let i = 0; i < data.length; i += 1) {
    const t = i / rate;
    const b = t % beat;
    const kick = Math.exp(-b * 28) * Math.sin(2 * Math.PI * (55 - b * 30) * b);
    const tone = 0.18 * Math.sin(2 * Math.PI * 110 * t) + 0.12 * Math.sin(2 * Math.PI * 220 * t);
    data[i] = Math.max(-1, Math.min(1, kick * 0.8 + tone));
  }
  return data;
}

test('fast analysis keeps tempo, key, waves and pyramid at 11025 Hz mono', () => {
  const rate = 11025;
  const result = analyzePcm([kickTrack(rate, 40, 128)], rate, 40);
  assert.ok(result.bpm > 120 && result.bpm < 136, `bpm ${result.bpm}`);
  assert.equal(result.peaks.length, 1800);
  assert.equal(result.low.length, 1800);
  assert.ok(result.pyramid.levels.length >= 2);
  assert.ok(result.duration > 39.9 && result.duration < 40.1);
  assert.ok(Number.isFinite(result.downbeat));
  assert.ok(result.keyName.length > 0);
});

test('serialized analysis cache round-trips compactly and rebuilds the pyramid', () => {
  const rate = 11025;
  const result = analyzePcm([kickTrack(rate, 30, 124)], rate, 30);
  const cached = serializeAnalysis(result);
  assert.equal(cached.v, ANALYSIS_CACHE_VERSION);
  assert.ok(isCachedAnalysis(cached));
  const restored = deserializeAnalysis(JSON.parse(JSON.stringify(cached)));
  assert.equal(restored.bpm, result.bpm);
  assert.equal(restored.key, result.key);
  assert.equal(restored.keyName, result.keyName);
  assert.equal(restored.peaks.length, result.peaks.length);
  assert.equal(restored.pyramid.levels.length, result.pyramid.levels.length);
  for (let i = 0; i < restored.peaks.length; i += 37) {
    assert.ok(Math.abs(restored.peaks[i] - result.peaks[i]) < 0.01);
  }
  const finest = restored.pyramid.levels[0];
  assert.equal(finest.count, result.pyramid.levels[0].count);
  for (let i = 0; i < finest.count; i += 113) {
    assert.ok(Math.abs(finest.max[i] - result.pyramid.levels[0].max[i]) < 0.02);
  }
  assert.equal(isCachedAnalysis({ ...cached, v: 1 }), false);
  assert.equal(isCachedAnalysis(null), false);
});

test('quick waveform preview works from WAV bytes and compressed bytes', () => {
  const rate = 8000;
  const samples = rate * 2;
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => { for (let i = 0; i < 4; i += 1) bytes[at + i] = text.charCodeAt(i); };
  tag(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  tag(36, 'data'); view.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i += 1) {
    const quiet = Math.floor(i / rate) === 0 ? 0.1 : 1;
    view.setInt16(44 + i * 2, Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * 20000 * quiet), true);
  }
  const wav = quickWaveformFromBytes(bytes);
  assert.equal(wav.length, 180);
  const firstHalf = wav.slice(0, 90).reduce((sum, v) => sum + v, 0) / 90;
  const secondHalf = wav.slice(90).reduce((sum, v) => sum + v, 0) / 90;
  assert.ok(secondHalf > firstHalf + 0.2, 'louder half draws taller');
  assert.ok(Math.max(...wav) <= 0.95 && Math.min(...wav) >= 0.05);

  const fake = new Uint8Array(500_000);
  for (let i = 0; i < fake.length; i += 1) fake[i] = (i * 13) & 255;
  const compressed = quickWaveformFromBytes(fake);
  assert.equal(compressed.length, 180);
  for (const value of compressed) assert.ok(value >= 0.05 && value <= 0.95);
  assert.equal(quickWaveformFromBytes(new Uint8Array(8)).length, 180);
});

test('disk analysis cache writes inside .freq/analysis and keys on size + mtime', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'freq-cache-test-'));
  try {
    const meta = { folder, relPath: 'music/song one.wav', size: 12345, mtimeMs: 1700000000000 };
    assert.equal(analysisCacheKey(meta.relPath, meta.size, meta.mtimeMs), analysisCacheKey(meta.relPath, meta.size, meta.mtimeMs));
    assert.notEqual(analysisCacheKey(meta.relPath, meta.size, meta.mtimeMs), analysisCacheKey(meta.relPath, meta.size, meta.mtimeMs + 1));
    assert.equal(readAnalysisCache(meta), null);
    const written = writeAnalysisCache(meta, { v: 3, hello: 'world' });
    assert.equal(written.ok, true);
    const files = fs.readdirSync(path.join(folder, '.freq', 'analysis'));
    assert.equal(files.length, 1);
    assert.ok(files[0].endsWith('.json.gz'));
    assert.deepEqual(readAnalysisCache(meta), { v: 3, hello: 'world' });
    assert.equal(readAnalysisCache({ ...meta, size: meta.size + 1 }), null);
    assert.equal(readAnalysisCache({ ...meta, mtimeMs: meta.mtimeMs + 1 }), null);
    assert.equal(readAnalysisCache({ ...meta, relPath: '' }), null);
    assert.equal(writeAnalysisCache({ ...meta, folder: '' }, { v: 3 }).ok, false);
  } finally {
    fs.rmSync(folder, { recursive: true, force: true });
  }
});
