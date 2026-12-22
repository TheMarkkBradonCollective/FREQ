import assert from 'node:assert/strict';
import test from 'node:test';
import {
  barLines,
  beatLines,
  buildWavePyramid,
  clampAmp,
  interpolateLevel,
  levelRange,
  pyramidFromLegacy,
  resampleLevel,
  selectLevel,
  timeToX,
  xToTime,
  type WavePyramid,
} from '../../shared/waveformPyramid.ts';
import { analyzePcm } from '../src/dj/analyze.ts';

const SAMPLE_RATE = 44100;

function sine(freq: number, seconds: number, amp = 1, rate = SAMPLE_RATE) {
  const n = Math.round(seconds * rate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) out[i] = Math.sin((2 * Math.PI * freq * i) / rate) * amp;
  return out;
}

test('pyramid builds several levels with correct column counts and columns per second', () => {
  const data = sine(220, 4);
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 4);
  assert.ok(pyr.levels.length >= 4, 'has multiple zoom levels');
  assert.equal(pyr.levels[0].columnsPerSecond, pyroCols(pyr.duration, pyr.levels[0].count), 'finest spacing matches');
  const counts = pyr.levels.map((level) => level.count);
  assert.equal(counts[0], Math.ceil(4 * 200));
  for (let i = 1; i < counts.length; i += 1) {
    assert.ok(counts[i] <= Math.ceil(counts[i - 1] / 2) + 1, 'each level halves the previous');
    assert.ok(counts[i] < counts[i - 1], 'coarser levels are shorter');
  }
  for (const level of pyr.levels) {
    assert.equal(level.min.length, level.count);
    assert.equal(level.max.length, level.count);
    assert.equal(level.rms.length, level.count);
    assert.equal(level.low.length, level.count);
    assert.equal(level.mid.length, level.count);
    assert.equal(level.high.length, level.count);
  }
});

function pyroCols(duration: number, count: number) {
  return count / duration;
}

test('min/max peaks capture amplitude and are normalised', () => {
  const data = new Float32Array(SAMPLE_RATE * 2);
  // Quiet first second at +-0.25, loud second second at +-1.0.
  for (let i = 0; i < SAMPLE_RATE; i += 1) data[i] = (i % 2 === 0 ? 0.25 : -0.25);
  for (let i = SAMPLE_RATE; i < SAMPLE_RATE * 2; i += 1) data[i] = i % 2 === 0 ? 1 : -1;
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 2);
  const level = pyr.levels[0];
  const quietCol = Math.floor(level.columnsPerSecond * 0.5);
  const loudCol = Math.floor(level.columnsPerSecond * 1.5);
  assert.ok(Math.abs(level.max[quietCol] - 0.25) < 1e-6, `quiet max was ${level.max[quietCol]}`);
  assert.ok(Math.abs(level.min[quietCol] + 0.25) < 1e-6, 'quiet min is negative');
  assert.ok(Math.abs(level.max[loudCol] - 1) < 1e-6, 'loud max is 1');
  assert.ok(Math.abs(level.min[loudCol] + 1) < 1e-6, 'loud min is -1');
  for (let i = 0; i < level.count; i += 1) {
    assert.ok(level.max[i] >= 0 && level.max[i] <= 1);
    assert.ok(level.min[i] <= 0 && level.min[i] >= -1);
  }
});

test('RMS body is computed and sits between zero and the peak', () => {
  const data = sine(100, 2, 0.5);
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 2);
  const level = pyr.levels[0];
  let maxRms = 0;
  for (let i = 0; i < level.count; i += 1) {
    assert.ok(level.rms[i] >= 0 && level.rms[i] <= 1);
    if (level.rms[i] > maxRms) maxRms = level.rms[i];
  }
  assert.ok(maxRms > 0.5, `RMS body has real energy, got ${maxRms}`);
  const empty = buildWavePyramid([new Float32Array(0)], SAMPLE_RATE, 0);
  assert.equal(empty.levels[0].rms.every((value) => value === 0), true);
  assert.equal(empty.levels[0].max.every((value) => value === 0), true);
});

test('3-band split puts low tones in low, high tones in high and mid tones in mid', () => {
  const lowPyr = buildWavePyramid([sine(60, 1)], SAMPLE_RATE, 1).levels[0];
  const midPyr = buildWavePyramid([sine(1000, 1)], SAMPLE_RATE, 1).levels[0];
  const highPyr = buildWavePyramid([sine(9000, 1)], SAMPLE_RATE, 1).levels[0];
  const avg = (arr: Float32Array) => {
    let sum = 0;
    for (let i = Math.floor(arr.length * 0.2); i < Math.floor(arr.length * 0.8); i += 1) sum += arr[i];
    return sum / Math.max(1, Math.floor(arr.length * 0.6));
  };
  assert.ok(avg(lowPyr.low) > 0.6, '60 Hz lands in the low band');
  assert.ok(avg(lowPyr.high) < 0.2, '60 Hz does not land in the high band');
  assert.ok(avg(midPyr.mid) > 0.6, '1 kHz lands in the mid band');
  assert.ok(avg(highPyr.high) > 0.6, '9 kHz lands in the high band');
  assert.ok(avg(highPyr.low) < 0.2, '9 kHz does not land in the low band');
});

test('selectLevel picks the matching resolution for zoom and clamps at the edges', () => {
  const data = sine(220, 8);
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 8);
  const finest = pyr.levels[0];
  const coarsest = pyr.levels[pyr.levels.length - 1];
  assert.equal(selectLevel(pyr, 99999), finest, 'very high zoom uses the finest level');
  assert.equal(selectLevel(pyr, 0.001), coarsest, 'very low zoom uses the coarsest level');
  for (const pps of [2, 10, 40, 90, 200]) {
    const level = selectLevel(pyr, pps);
    assert.ok(level.columnsPerSecond >= pps * 0.75 || level === finest, 'level is fine enough for the zoom');
  }
  // Higher pixels per second never chooses a coarser level.
  const a = selectLevel(pyr, 25);
  const b = selectLevel(pyr, 150);
  assert.ok(b.columnsPerSecond >= a.columnsPerSecond, 'zooming in picks finer data');
});

test('time and pixel mapping round-trips and beat bar numbers follow BPM', () => {
  const width = 1200;
  const pps = 100;
  const center = 30;
  const x = timeToX(32.5, center, pps, width);
  assert.equal(x, width / 2 + 2.5 * pps);
  assert.ok(Math.abs(xToTime(x, center, pps, width) - 32.5) < 1e-9);
  // Fixed centre playhead sits at the centre.
  assert.equal(timeToX(center, center, pps, width), width / 2);

  const bpm = 120; // beat = 0.5 s, bar = 2 s
  const downbeat = 1;
  const lines = beatLines(0, 5, bpm, downbeat);
  assert.equal(lines[0].time, 1);
  assert.equal(lines[0].isBar, true);
  assert.equal(lines[0].bar, 1);
  assert.equal(lines[0].beatInBar, 1);
  assert.equal(lines[1].time, 1.5);
  assert.equal(lines[1].beatInBar, 2);
  assert.equal(lines[2].beatInBar, 3);
  assert.equal(lines[3].beatInBar, 4);
  assert.equal(lines[4].time, 3);
  assert.equal(lines[4].isBar, true);
  assert.equal(lines[4].bar, 2);
  assert.equal(beatLines(0, 5, 0, 0).length, 0);
  assert.equal(beatLines(3, 1, 120, 0).length, 0);

  const bars = barLines(0, 7.9, bpm, 0);
  assert.deepEqual(bars.map((line) => line.bar), [1, 2, 3, 4]);
  assert.deepEqual(bars.map((line) => line.time), [0, 2, 4, 6]);
});

test('coarse levels preserve peaks and RMS through aggregation', () => {
  const data = sine(440, 2, 0.8);
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 2);
  const fine = pyr.levels[0];
  const coarse = pyr.levels[pyr.levels.length - 1];
  const range = levelRange(fine, 0, fine.count - 1);
  assert.ok(range.max > 0.5 && range.min < -0.5, 'range spans both sides');
  assert.ok(range.rms > 0.2, 'range keeps RMS energy');
  for (let i = 0; i < coarse.count; i += 1) {
    assert.ok(coarse.max[i] >= 0 && coarse.max[i] <= 1);
    assert.ok(coarse.min[i] <= 0 && coarse.min[i] >= -1);
  }
  // A single column range equals that column.
  const one = levelRange(fine, 10, 10);
  assert.equal(one.max, fine.max[10]);
  assert.equal(one.min, fine.min[10]);
});

test('interpolation is continuous between columns and clamps out of range', () => {
  const level = {
    columnsPerSecond: 10,
    count: 2,
    min: new Float32Array([-0.2, -0.8]),
    max: new Float32Array([0.2, 0.8]),
    rms: new Float32Array([0.1, 0.6]),
    low: new Float32Array([0.2, 0.4]),
    mid: new Float32Array([0.0, 0.2]),
    high: new Float32Array([1.0, 0.0]),
  };
  const mid = interpolateLevel(level, 0.5);
  assert.ok(Math.abs(mid.max - 0.5) < 1e-6);
  assert.ok(Math.abs(mid.min + 0.5) < 1e-6);
  assert.ok(Math.abs(mid.rms - 0.35) < 1e-6);
  assert.ok(Math.abs(mid.low - 0.3) < 1e-6);
  assert.ok(Math.abs(interpolateLevel(level, -5).max - 0.2) < 1e-6);
  assert.ok(Math.abs(interpolateLevel(level, 99).max - 0.8) < 1e-6);
  assert.equal(clampAmp(3), 1);
  assert.equal(clampAmp(-3), -1);
  assert.equal(clampAmp(0.25), 0.25);
});

test('legacy resample and pyramid fallback keep old peaks working', () => {
  const legacy = pyramidFromLegacy(
    new Float32Array([0.1, 0.5, 1.2, -0.3]),
    { low: new Float32Array([0.2, 0.4, 0.6, 0.8]), mid: new Float32Array(4), high: new Float32Array(4) },
    8,
  );
  assert.ok(legacy);
  assert.equal(legacy!.levels[0].count, 4);
  assert.equal(legacy!.levels[0].max[2], 1, 'amplitudes are clamped to 1');
  assert.equal(legacy!.levels[0].min[1], -0.5, 'symmetric min from peaks');
  assert.equal(pyramidFromLegacy(null, null, 8), null);

  const data = sine(200, 2);
  const pyr = buildWavePyramid([data], SAMPLE_RATE, 2);
  const buckets = resampleLevel(pyr.levels[0], 100);
  assert.equal(buckets.peaks.length, 100);
  assert.equal(buckets.low.length, 100);
  assert.ok(buckets.peaks.every((value) => value >= 0 && value <= 1));
  assert.ok(buckets.peaks.some((value) => value > 0.5));
});

test('analyzePcm now also returns RMS and a pyramid that passes through structured clone', () => {
  const seconds = 4;
  const n = Math.round(seconds * SAMPLE_RATE);
  const left = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / SAMPLE_RATE;
    const phase = (t % 0.5) / 0.5;
    left[i] = Math.exp(-phase * 14) * Math.sin(2 * Math.PI * 55 * t) * 0.7;
  }
  const result = analyzePcm([left], SAMPLE_RATE, seconds);
  assert.ok(result.pyramid, 'pyramid present');
  assert.ok(result.pyramid.levels.length >= 3);
  assert.equal(result.rms.length, 1800);
  assert.ok(result.rms.some((value) => value > 0.1), 'RMS carries body energy');
  // Worker messages cross a structured clone boundary.
  const cloned = structuredClone(result) as ReturnType<typeof analyzePcm>;
  assert.ok(cloned.pyramid instanceof Object);
  const level = selectLevel(cloned.pyramid, 120);
  assert.ok(level.count > 1);
  assert.ok(interpolateLevel(level, level.count / 2).max >= 0);
});

test('pyramid construction is deterministic and handles mono/empty input', () => {
  const a = sine(330, 3);
  const p1 = buildWavePyramid([a], SAMPLE_RATE, 3);
  const p2 = buildWavePyramid([a], SAMPLE_RATE, 3);
  assert.deepEqual(Array.from(p1.levels[0].max.slice(0, 50)), Array.from(p2.levels[0].max.slice(0, 50)));
  const empty: WavePyramid = buildWavePyramid([], 44100, 0);
  assert.equal(empty.levels[0].max.every((value) => value === 0), true);
  const mono = buildWavePyramid([sine(100, 1)], SAMPLE_RATE, 1);
  assert.ok(mono.levels[0].count >= 100);
});
