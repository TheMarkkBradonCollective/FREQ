import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PRACTICE_SESSION_ID,
  PRACTICE_SESSION_NAME,
  SESSION_ITEM_KEYS,
  activeSession,
  applySessionItems,
  conflictLine,
  deleteSession,
  emptySessionLibrary,
  findSession,
  markSynced,
  mergeSessionLibrary,
  normalizeSessionLibrary,
  savePracticeItems,
  saveSession,
} from './sessionState.ts';

function sampleItems(): Record<string, unknown> {
  const items: Record<string, unknown> = {};
  for (const [index, key] of SESSION_ITEM_KEYS.entries()) {
    items[key] = {
      key,
      saved: true,
      level: index / 10,
      nested: { at: index, tags: ['soft', 'lights'] },
    };
  }
  return items;
}

test('My practice session exists by default and the library round-trips through JSON', () => {
  const empty = emptySessionLibrary();
  assert.equal(empty.activeId, PRACTICE_SESSION_ID);
  assert.equal(findSession(empty, PRACTICE_SESSION_ID)?.name, PRACTICE_SESSION_NAME);
  const { library } = savePracticeItems(empty, sampleItems(), 1000);
  const restored = normalizeSessionLibrary(JSON.parse(JSON.stringify(library)));
  const practice = findSession(restored, PRACTICE_SESSION_ID);
  assert.ok(practice);
  for (const key of SESSION_ITEM_KEYS) {
    assert.deepEqual(practice.items[key]?.value, sampleItems()[key], `item ${key} restored`);
  }
  assert.equal(activeSession(restored).name, PRACTICE_SESSION_NAME);
});

test('every required session item saves and restores per item', () => {
  for (const key of SESSION_ITEM_KEYS) {
    const value = { value: `saved-${key}`, number: SESSION_ITEM_KEYS.indexOf(key) };
    const { library } = savePracticeItems(emptySessionLibrary(), { [key]: value }, 500 + SESSION_ITEM_KEYS.indexOf(key));
    const restored = normalizeSessionLibrary(JSON.parse(JSON.stringify(library)));
    assert.deepEqual(findSession(restored, PRACTICE_SESSION_ID)?.items[key]?.value, value, key);
    assert.equal(findSession(restored, PRACTICE_SESSION_ID)?.items[key]?.updatedAt, 500 + SESSION_ITEM_KEYS.indexOf(key), `${key} timestamp`);
  }
});

test('named sessions save, overwrite by name, and can be deleted without losing the practice session', () => {
  let lib = emptySessionLibrary();
  const first = saveSession(lib, { name: 'Friday warm-up', items: { mixer: { master: 0.8 } } }, 1000);
  lib = first.library;
  assert.equal(first.session.name, 'Friday warm-up');
  assert.equal(lib.activeId, first.session.id);
  const second = saveSession(lib, { name: 'Friday warm-up', items: { mixer: { master: 0.9 } } }, 1200);
  lib = second.library;
  assert.equal(lib.sessions.filter((session) => session.name === 'Friday warm-up').length, 1);
  assert.deepEqual(findSession(lib, first.session.id)?.items.mixer?.value, { master: 0.9 });
  const other = saveSession(lib, { name: 'Radio set', items: { fx: { type: 'echo' } } }, 1400);
  lib = other.library;
  assert.equal(lib.sessions.length, 3, 'practice + two named');
  lib = deleteSession(lib, first.session.id);
  assert.equal(findSession(lib, first.session.id), null);
  assert.ok(findSession(lib, PRACTICE_SESSION_ID));
  lib = deleteSession(lib, PRACTICE_SESSION_ID);
  assert.ok(findSession(lib, PRACTICE_SESSION_ID), 'practice session cannot be deleted');
});

test('autosave bumps only changed items so unchanged items keep their edit time', () => {
  const start = savePracticeItems(emptySessionLibrary(), { mixer: { cross: 0.5 }, fx: { wet: 0.4 } }, 1000);
  const base = findSession(start.library, PRACTICE_SESSION_ID)!;
  const next = applySessionItems(base, { mixer: { cross: 0.5 }, fx: { wet: 0.7 } }, 2000);
  assert.equal(next.items.mixer.updatedAt, 1000);
  assert.equal(next.items.fx.updatedAt, 2000);
  const same = applySessionItems(next, { mixer: { cross: 0.5 }, fx: { wet: 0.7 } }, 3000);
  assert.equal(same, next, 'no change means no write');
});

test('merge keeps the newest edit per item and reports a plain conflict line', () => {
  const initial = savePracticeItems(emptySessionLibrary(), {
    'deck.A.track': { trackId: 't1', position: 10 },
    'deck.A.cues': { cuePoint: 0, hotCues: [] },
    mixer: { cross: 0.5 },
    fx: { wet: 0.4 },
  }, 1000);
  const synced = markSynced(initial.library, 1000);
  const remote = normalizeSessionLibrary(JSON.parse(JSON.stringify(synced)));
  const remotePractice = findSession(remote, PRACTICE_SESSION_ID)!;
  // Both computers edited the track after the last sync: remote is newer and wins.
  remotePractice.items['deck.A.track'] = { value: { trackId: 't1', position: 42 }, updatedAt: 3000 };
  // Both edited the cues: local is newer and must never be overwritten.
  remotePractice.items['deck.A.cues'] = { value: { cuePoint: 9, hotCues: [] }, updatedAt: 2100 };
  // Only remote edited mixer.
  remotePractice.items.mixer = { value: { cross: 0.25 }, updatedAt: 2500 };
  // Only local edited fx.
  const local = JSON.parse(JSON.stringify(synced)) as typeof synced;
  const localPractice = findSession(local, PRACTICE_SESSION_ID)!;
  localPractice.items['deck.A.track'] = { value: { trackId: 't1', position: 20 }, updatedAt: 2000 };
  localPractice.items['deck.A.cues'] = { value: { cuePoint: 15, hotCues: [{ time: 15 }] }, updatedAt: 3500 };
  localPractice.items.fx = { value: { wet: 0.9 }, updatedAt: 3600 };
  localPractice.updatedAt = 3600;

  const merged = mergeSessionLibrary(local, remote, 4000);
  const result = findSession(merged.library, PRACTICE_SESSION_ID)!;
  assert.deepEqual(result.items['deck.A.track'].value, { trackId: 't1', position: 42 }, 'newer remote track wins');
  assert.deepEqual(result.items['deck.A.cues'].value, { cuePoint: 15, hotCues: [{ time: 15 }] }, 'newer local cues are kept');
  assert.deepEqual(result.items.mixer.value, { cross: 0.25 }, 'remote-only edit merged');
  assert.deepEqual(result.items.fx.value, { wet: 0.9 }, 'local-only edit kept');
  assert.equal(merged.conflicts.length, 2, 'both two-sided edits are conflicts');
  assert.deepEqual(merged.conflicts.map((c) => [c.itemKey, c.winner]).sort(), [
    ['deck.A.cues', 'local'],
    ['deck.A.track', 'remote'],
  ]);
  assert.ok(merged.remoteWins.some((entry) => entry.sessionId === PRACTICE_SESSION_ID && entry.itemKey === 'deck.A.track'));
  assert.ok(!merged.remoteWins.some((entry) => entry.itemKey === 'deck.A.cues'), 'a newer local item is not marked for refresh');
  assert.equal(merged.conflictLine, conflictLine(merged.conflicts));
  assert.match(merged.conflictLine, /newest edit/i);
  assert.ok(!merged.conflictLine.includes('\n'), 'one plain line');
  assert.equal(merged.needsPush, true);
  assert.equal(merged.library.base?.[PRACTICE_SESSION_ID]?.['deck.A.track']?.value && JSON.stringify(merged.library.base?.[PRACTICE_SESSION_ID]?.['deck.A.track']?.value), JSON.stringify({ trackId: 't1', position: 42 }));
});

test('local newer edit wins even without a sync baseline, and an exact tie keeps local', () => {
  const local = savePracticeItems(emptySessionLibrary(), { mixer: { cross: 0.8 } }, 5000).library;
  const remoteBase = emptySessionLibrary();
  remoteBase.sessions = [{
    id: PRACTICE_SESSION_ID,
    name: PRACTICE_SESSION_NAME,
    updatedAt: 4000,
    items: { mixer: { value: { cross: 0.2 }, updatedAt: 4000 } },
  }];
  const merged = mergeSessionLibrary(local, remoteBase, 6000);
  assert.deepEqual(findSession(merged.library, PRACTICE_SESSION_ID)?.items.mixer.value, { cross: 0.8 });
  assert.equal(merged.conflicts.length, 0);

  const tieLocal = savePracticeItems(emptySessionLibrary(), { mixer: { cross: 0.8 } }, 7000).library;
  const remoteTie = emptySessionLibrary();
  remoteTie.sessions = [{
    id: PRACTICE_SESSION_ID,
    name: PRACTICE_SESSION_NAME,
    updatedAt: 7000,
    items: { mixer: { value: { cross: 0.2 }, updatedAt: 7000 } },
  }];
  const tied = mergeSessionLibrary(tieLocal, remoteTie, 8000);
  assert.deepEqual(findSession(tied.library, PRACTICE_SESSION_ID)?.items.mixer.value, { cross: 0.8 }, 'local kept on tie');
  assert.equal(tied.conflicts.length, 1);
  assert.equal(tied.conflicts[0].winner, 'local');
});

test('named sessions merge independently and new named sessions survive sync', () => {
  const local = saveSession(emptySessionLibrary(), { name: 'Warm-up', items: { mixer: { master: 0.7 } } }, 1000).library;
  const remote = saveSession(emptySessionLibrary(), { name: 'Radio', items: { mixer: { master: 0.9 } } }, 1200).library;
  const merged = mergeSessionLibrary(local, remote, 1500);
  const names = merged.library.sessions.map((session) => session.name).sort();
  assert.deepEqual(names, ['My practice session', 'Radio', 'Warm-up']);
  assert.equal(merged.library.activeId, local.activeId, 'local active id kept when valid');
});
