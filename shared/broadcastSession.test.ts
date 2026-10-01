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

test('diff flags crew, missing people, extended, title, scenes, and set list', () => {
  const last: AirSnapshot = {
    showId: 'show-1',
    title: 'Tonight',
    crew: ['ada · Host', 'cy · DJ'],
    extended: false,
    scenes: ['Open'],
    playlist: ['Track A'],
    at: 1,
  };
  const current: AirSnapshot = {
    showId: 'show-1',
    title: 'Late',
    crew: ['ada · Sound'],
    extended: true,
    scenes: ['Close'],
    playlist: ['Track B'],
    at: 2,
  };
  const lines = sessionChanges(last, current).join(' ');
  assert.match(lines, /Show title/);
  assert.match(lines, /Extended is on/);
  assert.match(lines, /Missing people: ada · Host, cy · DJ/);
  assert.match(lines, /Video scenes/);
  assert.match(lines, /Set list/);
});
