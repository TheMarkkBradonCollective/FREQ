import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzePcm } from '../src/dj/analyze.ts';

function clickTrack(bpm: number, seconds: number, sampleRate = 44100): Float32Array[] {
  const n = Math.round(seconds * sampleRate);
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const beat = 60 / bpm;
  for (let i = 0; i < n; i += 1) {
    const t = i / sampleRate;
    const phase = (t % beat) / beat;
    const kick = Math.exp(-phase * 18) * Math.sin(2 * Math.PI * 55 * t);
    const bass = Math.sin(2 * Math.PI * 110 * t) * 0.2;
    const value = Math.max(-1, Math.min(1, kick * 0.7 + bass));
    left[i] = value;
    right[i] = value * 0.8;
  }
  return [left, right];
}

test('analyzePcm returns buckets, normalized waveforms, tempo and duration', () => {
  const sampleRate = 44100;
  const seconds = 16;
  const channels = clickTrack(124, seconds, sampleRate);
  const started = performance.now();
  const result = analyzePcm(channels, sampleRate, seconds);
  const elapsed = performance.now() - started;

  assert.equal(result.duration, seconds);
  assert.equal(result.peaks.length, 1800);
  assert.equal(result.low.length, 1800);
  assert.equal(result.mid.length, 1800);
  assert.equal(result.high.length, 1800);
  assert.ok(result.peaks.some((value) => value > 0.2), 'peaks have real data');
  for (const value of result.peaks) assert.ok(value >= 0 && value <= 1);
  for (const value of result.low) assert.ok(value >= 0 && value <= 1);
  assert.ok(Math.abs(result.bpm - 124) <= 3, `detected tempo near click track, got ${result.bpm}`);
  assert.ok(result.key !== undefined);

  // Deterministic: the same input gives identical output.
  const again = analyzePcm(channels, sampleRate, seconds);
  assert.equal(again.bpm, result.bpm);
  assert.deepEqual(Array.from(again.peaks.slice(0, 40)), Array.from(result.peaks.slice(0, 40)));

  // 16 s of stereo audio should analyze well under real time on the main thread
  // fallback path; in a worker it does not block the UI at all.
  assert.ok(elapsed < 4000, `analysis took ${Math.round(elapsed)} ms`);
});

test('analyzePcm handles empty and mono input without throwing', () => {
  const empty = analyzePcm([new Float32Array(0)], 44100, 0);
  assert.equal(empty.bpm, 0);
  assert.equal(empty.peaks.length, 1800);
  assert.equal(empty.peaks.every((value) => value === 0), true);
  const mono = analyzePcm([new Float32Array(44100).fill(0.1)], 44100, 1);
  assert.equal(mono.peaks.length, 1800);
});
