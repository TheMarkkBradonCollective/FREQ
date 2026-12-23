import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addToPlaylist,
  baseTrackName,
  bpmLabel,
  clamp,
  clearHotCue,
  crossfadeGains,
  deckOutputGain,
  describeTrack,
  emptyHotCues,
  eqKnobToDb,
  filterParams,
  formatTime,
  loopFromPosition,
  playlistIndex,
  removeFromPlaylist,
  shouldDrawFrame,
  stepPlaylist,
  tempoToRate,
  triggerHotCue,
  trimToGain,
  wrapLoopTime,
  xToFraction,
} from './deskState.ts';

test('studio-style crossfader law is centred and full at the ends', () => {
  const mid = crossfadeGains(0.5, 'smooth');
  assert.ok(Math.abs(mid.a - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(mid.b - Math.SQRT1_2) < 1e-6);
  assert.deepEqual(crossfadeGains(0, 'linear'), { a: 1, b: 0 });
  assert.deepEqual(crossfadeGains(1, 'linear'), { a: 0, b: 1 });
  assert.deepEqual(crossfadeGains(0.2, 'cut'), { a: 1, b: 0 });
  assert.deepEqual(crossfadeGains(0.8, 'cut'), { a: 0, b: 1 });
});

test('deck output gain combines channel fader, crossfader side and assignment', () => {
  assert.equal(deckOutputGain('A', 1, 0, 'linear'), 1);
  assert.equal(deckOutputGain('B', 1, 0, 'linear'), 0);
  assert.equal(deckOutputGain('A', 0.5, 1, 'linear'), 0);
  assert.equal(deckOutputGain('THRU', 0.5, 0, 'linear'), 0.5);
  assert.equal(deckOutputGain('B', 1.7, 0.5, 'linear'), 0.5);
});

test('EQ knob maps centre to flat and ends to cut and boost', () => {
  assert.ok(Math.abs(eqKnobToDb(0.5)) < 1e-9);
  assert.equal(eqKnobToDb(0), -80);
  assert.ok(Math.abs(eqKnobToDb(1) - 12) < 1e-9);
  assert.ok(eqKnobToDb(0.25) < 0);
  assert.ok(eqKnobToDb(0.75) > 0);
});

test('filter knob is neutral at centre, lowpass left and highpass right', () => {
  assert.deepEqual(filterParams(0), { type: 'lowpass', frequency: 20000 });
  const low = filterParams(-1);
  assert.equal(low.type, 'lowpass');
  assert.ok(low.frequency < 200);
  const high = filterParams(1);
  assert.equal(high.type, 'highpass');
  assert.ok(high.frequency > 1000);
});

test('trim and tempo convert slider values safely', () => {
  assert.equal(trimToGain(100), 1);
  assert.equal(trimToGain(150), 1.5);
  assert.equal(trimToGain(500), 1.5);
  assert.ok(Math.abs(tempoToRate(8) - 1.08) < 1e-9);
  assert.equal(tempoToRate(-100), 0.5);
  assert.equal(tempoToRate(100), 1.5);
});

test('loop starts at the playhead and shifts back to fit near the end', () => {
  const loop = loopFromPosition(200, 30, 4);
  assert.deepEqual(loop, { inn: 30, out: 34 });
  const nearEnd = loopFromPosition(10, 9, 4);
  assert.deepEqual(nearEnd, { inn: 6, out: 10 });
  assert.equal(loopFromPosition(0, 1, 4), null);
  assert.equal(loopFromPosition(10, 1, 0), null);
});

test('loop wrap jumps back to the loop start only past the loop end', () => {
  const loop = { inn: 10, out: 14 };
  assert.equal(wrapLoopTime(12, loop), 12);
  assert.equal(wrapLoopTime(14, loop), 10);
  assert.equal(wrapLoopTime(13.99, loop), 10);
  assert.equal(wrapLoopTime(5, null), 5);
});

test('waveform click maps to a clamped seek fraction', () => {
  assert.equal(xToFraction(50, 200), 0.25);
  assert.equal(xToFraction(-10, 200), 0);
  assert.equal(xToFraction(400, 200), 1);
  assert.equal(xToFraction(10, 0), 0);
});

test('frame cap lets the first frame draw and then limits the rate', () => {
  assert.equal(shouldDrawFrame(0, 0, 30), true);
  assert.equal(shouldDrawFrame(16, 0, 30), true);
  assert.equal(shouldDrawFrame(10, 0.1, 30), false);
  assert.equal(shouldDrawFrame(40, 0.1, 30), true);
  assert.equal(shouldDrawFrame(30, 0, 30), true);
});

test('time formatting is plain minutes and seconds', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65.9), '1:05');
  assert.equal(formatTime(600), '10:00');
  assert.equal(formatTime(NaN), '0:00');
});

test('track title and artist come from tags or the file name', () => {
  assert.deepEqual(describeTrack({ title: 'Night Drive', artist: 'Ana', bpm: 124 }, 'track.mp3'), {
    title: 'Night Drive',
    artist: 'Ana',
    bpm: 124,
  });
  assert.deepEqual(describeTrack({}, 'deep_house_mix.mp3'), {
    title: 'deep house mix',
    artist: 'Unknown artist',
    bpm: null,
  });
  assert.equal(baseTrackName('.mp3'), 'Untitled');
  assert.equal(baseTrackName('Groove.wav'), 'Groove');
});

test('BPM shows a plain placeholder until analysis exists', () => {
  assert.equal(bpmLabel(128), '128 BPM');
  assert.equal(bpmLabel(127.55), '127.6 BPM');
  assert.equal(bpmLabel(null), 'BPM — not analysed');
  assert.equal(bpmLabel(undefined), 'BPM — not analysed');
});

test('hot cues save on the first press and seek on the next press', () => {
  let cues = emptyHotCues();
  const saved = triggerHotCue(cues, 0, 12.5);
  assert.equal(saved.seekTo, null);
  assert.deepEqual(saved.cues, [12.5, null, null, null]);
  cues = saved.cues;
  const jumped = triggerHotCue(cues, 0, 40);
  assert.equal(jumped.seekTo, 12.5);
  assert.deepEqual(jumped.cues, cues);
  const second = triggerHotCue(cues, 2, -3);
  assert.deepEqual(second.cues, [12.5, null, 0, null]);
  assert.deepEqual(clearHotCue(cues, 0), [null, null, null, null]);
  assert.equal(triggerHotCue(cues, 9, 1).seekTo, null);
});

test('playlist adds, ignores duplicates, removes and wraps in both directions', () => {
  const one = { id: 'a' };
  const two = { id: 'b' };
  const three = { id: 'c' };
  let list = addToPlaylist([], one);
  list = addToPlaylist(list, two);
  list = addToPlaylist(list, three);
  assert.equal(addToPlaylist(list, one), list);
  assert.deepEqual(list.map((t) => t.id), ['a', 'b', 'c']);
  assert.equal(stepPlaylist(list, null, 1)?.id, 'a');
  assert.equal(stepPlaylist(list, null, -1)?.id, 'c');
  assert.equal(stepPlaylist(list, 'a', 1)?.id, 'b');
  assert.equal(stepPlaylist(list, 'c', 1)?.id, 'a');
  assert.equal(stepPlaylist(list, 'a', -1)?.id, 'c');
  assert.equal(stepPlaylist(list, 'missing', 1)?.id, 'a');
  assert.equal(stepPlaylist([], 'a', 1), null);
  assert.equal(playlistIndex(list, 'b'), 1);
  assert.equal(playlistIndex(list, 'zeta'), -1);
  assert.deepEqual(removeFromPlaylist(list, 'b').map((t) => t.id), ['a', 'c']);
  assert.equal(removeFromPlaylist(list, 'zeta'), list);
});

test('clamp keeps numbers in range and defaults bad values to the minimum', () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(NaN, 0, 1), 0);
});
