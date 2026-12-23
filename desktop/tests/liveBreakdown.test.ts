import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStudioBreakdown, crossGain, type StudioBreakdownInput } from '../src/liveBreakdown.ts';

function input(overrides: Partial<StudioBreakdownInput> = {}): StudioBreakdownInput {
  const empty = { title: 'Empty', trackId: null, bpm: 0, key: '', keyName: '' };
  return {
    decks: {
      A: { title: 'Night Drive', trackId: 'a1', bpm: 124, key: '8A', keyName: 'A minor' },
      B: empty,
      C: empty,
      D: empty,
    },
    activeDecks: ['A', 'B'],
    position: (id) => (id === 'A' ? { time: 42, duration: 180, playing: true } : { time: 0, duration: 0, playing: false }),
    trackArtist: (id) => (id === 'a1' ? 'Joe Example' : ''),
    fader: { A: 1, B: 0, C: 0, D: 0 },
    assign: { A: 'A', B: 'B', C: 'THRU', D: 'THRU' },
    cross: 0,
    micOn: false,
    controller: 'Pioneer DDJ-FLX4',
    controllerConnected: true,
    djName: 'Markk',
    showStartedAt: Date.parse('2026-12-23T20:00:00.000Z'),
    peakListeners: 14,
    now: Date.parse('2026-12-23T20:05:00.000Z'),
    ...overrides,
  };
}

test('live breakdown reports Deck A title, artist, playback, timer, BPM and key', () => {
  const built = buildStudioBreakdown(input());
  assert.equal(built.currentTrack, 'Joe Example - Night Drive');
  assert.equal(built.breakdown.listenNow, 'Deck A · Joe Example - Night Drive');
  assert.equal(built.breakdown.controller, 'Pioneer DDJ-FLX4');
  assert.equal(built.breakdown.controllerConnected, true);
  assert.equal(built.breakdown.djName, 'Markk');
  assert.deepEqual(built.breakdown.decks.A, {
    title: 'Night Drive',
    artist: 'Joe Example',
    playing: true,
    elapsedSec: 42,
    durationSec: 180,
    timeLeftSec: 138,
    bpm: 124,
    key: '8A',
  });
  assert.equal(built.breakdown.decks.B.title, '');
  assert.equal(built.breakdown.showStartedAt, '2026-12-23T20:00:00.000Z');
  assert.equal(built.breakdown.peakListeners, 14);
  assert.equal(built.breakdown.updatedAt, '2026-12-23T20:05:00.000Z');
});

test('listen now follows the crossfader, and a silent desk says nothing playing', () => {
  assert.equal(crossGain('A', 0), 1);
  assert.equal(crossGain('B', 0), 0);
  const deckB = { title: 'Second Song', trackId: 'b1', bpm: 128, key: '9B', keyName: 'E major' };
  const crossToB = buildStudioBreakdown(input({
    decks: {
      A: { title: 'Night Drive', trackId: 'a1', bpm: 124, key: '8A', keyName: 'A minor' },
      B: deckB,
      C: { title: 'Empty', trackId: null, bpm: 0, key: '', keyName: '' },
      D: { title: 'Empty', trackId: null, bpm: 0, key: '', keyName: '' },
    },
    position: (id) => ({ time: id === 'B' ? 10 : 42, duration: 200, playing: id === 'A' || id === 'B' }),
    trackArtist: (id) => (id === 'a1' ? 'Joe Example' : id === 'b1' ? 'DJ Two' : ''),
    fader: { A: 1, B: 1, C: 0, D: 0 },
    cross: 1,
  }));
  assert.equal(crossToB.breakdown.listenNow, 'Deck B · DJ Two - Second Song');
  assert.equal(crossToB.currentTrack, 'DJ Two - Second Song');
  assert.equal(crossToB.breakdown.decks.B.playing, true);

  const fadedDown = buildStudioBreakdown(input({
    fader: { A: 0, B: 0, C: 0, D: 0 },
    cross: 0.5,
  }));
  assert.equal(fadedDown.breakdown.listenNow, 'Nothing playing');
  const micOnly = buildStudioBreakdown(input({
    fader: { A: 0, B: 0, C: 0, D: 0 },
    cross: 0.5,
    micOn: true,
  }));
  assert.equal(micOnly.breakdown.listenNow, 'Mic / talk');
});
