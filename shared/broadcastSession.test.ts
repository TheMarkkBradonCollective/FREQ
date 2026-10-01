import assert from 'node:assert/strict';
import test from 'node:test';
import {
  joinAllowed,
  nextShowList,
  normalizeBroadcast,
  readyBlock,
  sessionChanges,
  type AirSnapshot,
  type BroadcastState,
} from './broadcastSession.ts';

function state(patch: Partial<BroadcastState> = {}): BroadcastState {
  return normalizeBroadcast({
    stationId: '11111111-1111-4111-8111-111111111111',
    handle: 'nightfreq',
    stationName: 'Night',
    showId: 'show-1',
    phase: 'pre-stream',
    connectKey: 'ABC123',
    extended: false,
    crew: [{ username: 'ada', role: 'host' }, { username: 'bea', role: 'video' }],
    ...patch,
  });
}

test('extended off keeps one show and extended on keeps many', () => {
  const first = { id: 'a' };
  const second = { id: 'b' };
  assert.deepEqual(nextShowList([first], second, false), [second]);
  assert.deepEqual(nextShowList([first], second, true).map((item) => item.id), ['b', 'a']);
});

test('ready waits on connected desks only', () => {
  const current = state({ ready: [] });
  assert.equal(readyBlock(current, [], {}), '');
  assert.match(readyBlock(current, ['desk-1'], { 'desk-1': 'ada · Host' }), /ada · Host/);
  assert.equal(readyBlock(state({ ready: ['desk-1'] }), ['desk-1'], { 'desk-1': 'ada · Host' }), '');
});

test('join matches station id, connect key, username, and role', () => {
  const current = state();
  assert.equal(joinAllowed(current, { key: 'ABC123', handle: '@nightfreq', username: 'ada', role: 'host', deskExtended: false }), '');
  assert.match(joinAllowed(current, { key: 'NOPE', handle: 'nightfreq', username: 'ada', role: 'host', deskExtended: false }), /Connect key/);
  assert.match(joinAllowed(current, { key: 'ABC123', handle: 'other', username: 'ada', role: 'host', deskExtended: false }), /Station ID/);
  assert.match(joinAllowed(current, { key: 'ABC123', handle: 'nightfreq', username: 'ada', role: 'dj', deskExtended: false }), /not assigned/);
  assert.match(joinAllowed(state({ phase: 'on-air' }), { key: 'ABC123', handle: 'nightfreq', username: 'ada', role: 'host', deskExtended: false }), /not in pre-stream/);
});

test('video desk cannot connect unless the show and the desk have Extended', () => {
  const request = { key: 'ABC123', handle: 'nightfreq', username: 'bea', role: 'video', deskExtended: false };
  assert.match(joinAllowed(state(), request), /does not have Extended/);
  assert.match(joinAllowed(state({ extended: true }), request), /needs Extended/);
  assert.equal(joinAllowed(state({ extended: true }), { ...request, deskExtended: true }), '');
});

function snap(patch: Partial<AirSnapshot>): AirSnapshot {
  return {
    showId: 'show-1',
    title: 'Tonight',
    crew: [],
    extended: false,
    scenes: [],
    playlist: [],
    at: 1,
    sound: null,
    video: null,
    gear: [],
    desks: [],
    ...patch,
  };
}

test('red shows sound, video, gear, desks, and extended before the next go on air', () => {
  const last = snap({
    extended: false,
    gear: ['DDJ-RB'],
    desks: ['Video'],
    sound: {
      strips: [{ id: 'mic:guest', name: 'Guest mic', fader: 0.8, mute: false, solo: false, pan: 0, device: 'Guest' }],
      master: 1,
      sampleRate: 44100,
      bitrate: 192,
      format: 'mp3',
      controllers: ['X32'],
    },
    video: {
      scenes: ['Open', 'Host'],
      program: 'Open',
      width: 1920,
      height: 1080,
      sources: [{
        id: 'cam-1', scene: 'Host', sceneIndex: 1, order: 0, name: 'Host', kind: 'camera',
        x: 2, y: 4, w: 46, h: 58, crop: '0,0,0,0', opacity: 100, visible: true, locked: false, missing: false,
      }],
    },
  });
  const current = snap({
    extended: true,
    gear: [],
    desks: [],
    sound: {
      strips: [{ id: 'mic:guest', name: 'Guest mic', fader: 0.2, mute: false, solo: false, pan: 0, device: 'Guest' }],
      master: 1,
      sampleRate: 44100,
      bitrate: 192,
      format: 'mp3',
      controllers: [],
    },
    video: {
      scenes: ['Open', 'Host'],
      program: 'Host',
      width: 1920,
      height: 1080,
      sources: [{
        id: 'cam-1', scene: 'Host', sceneIndex: 1, order: 0, name: 'Host', kind: 'camera',
        x: 2, y: 4, w: 46, h: 58, crop: '10,0,0,0', opacity: 100, visible: true, locked: false, missing: false,
      }],
    },
  });
  const lines = sessionChanges(last, current).join(' ');
  assert.match(lines, /Extended is on/);
  assert.match(lines, /Guest mic fader is not where it was on air/);
  assert.match(lines, /Digital board “X32” is not connected/);
  assert.match(lines, /Program scene changed/);
  assert.match(lines, /Camera crop on “Host” moved/);
  assert.match(lines, /DDJ-RB is not connected/);
  assert.match(lines, /Video desk is not connected/);
  assert.deepEqual(sessionChanges(null, current), []);
});
