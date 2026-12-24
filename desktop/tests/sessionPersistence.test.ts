import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SESSION_STORAGE_KEY,
  autosaveActiveSession,
  captureSessionItems,
  captureSessionPrefs,
  createSessionAutosaver,
  deskCaptureFromItems,
  prefsFromSession,
  readLocalSessionLibrary,
  savePracticeSession,
  sessionStatusLine,
  syncSessionLibrary,
  writeLocalSessionLibrary,
  writeSessionPrefs,
  type AppSessionCapture,
  type DeskSessionCapture,
  type StorageLike,
} from '../src/sessionStore.ts';
import { savePracticeRecording } from '../src/practiceRecording.ts';
import {
  PRACTICE_SESSION_ID,
  SESSION_ITEM_KEYS,
  findSession,
  markSynced,
  normalizeSessionLibrary,
  saveSession,
} from '../../shared/sessionState.ts';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { values: Record<string, string> } {
  const values: Record<string, string> = { ...initial };
  return {
    values,
    getItem: (key) => (key in values ? values[key] : null),
    setItem: (key, value) => { values[key] = value; },
    removeItem: (key) => { delete values[key]; },
  };
}

const eq = { hi: 0.6, mid: 0.5, low: 0.4 };
function sampleDesk(): DeskSessionCapture {
  const deck = (id: string, trackId: string, position: number) => ({
    trackId,
    title: `Track ${id}`,
    relPath: `music/${trackId}.mp3`,
    position,
    cuePoint: 12.5,
    hotCues: [{ time: 12.5, color: '#8fae7b' }, null, null, null, null, null, null, null],
    memory: [12.5, 64],
    loop: { inn: 20, out: 28, beats: 4 },
    bpm: 126.5,
    downbeat: 0.125,
    key: '8A',
    keyName: 'A minor',
    pitch: 2.5,
    trim: 1.05,
    eq,
    filter: -0.2,
    fader: 0.9,
    assign: id === 'A' ? 'A' : id === 'B' ? 'B' : 'THRU',
    pfl: id === 'A',
    keyLock: true,
    semitones: 2,
    sync: id === 'B',
    slip: false,
    padMode: 'loop',
    fxOn: id === 'B',
  });
  return {
    decks: { A: deck('A', 'track-a', 42.5), B: deck('B', 'track-b', 12), C: deck('C', 'track-c', 0), D: deck('D', 'track-d', 3) },
    deckCount: 4,
    mixer: { cross: 0.3, curve: 'linear', master: 0.85, quantize: true, masterDeck: 'A', micOn: true, micGain: 0.65, pitchRange: 16 },
    fx: { type: 'echo', beats: 2, wet: 0.55, hold: { A: false, B: true, C: false, D: false } },
    crates: [{ id: 'crate-1', name: 'Warm-up', trackIds: ['track-a', 'track-b'] }],
    crateId: 'crate-1',
    prepare: ['track-b'],
  };
}

const sampleApp: AppSessionCapture = {
  playlist: [{ id: 't1', title: 'Opening tune' }],
  layout: {
    screen: 'dj',
    separateDj: false,
    accent: '#8fae7b',
    extended: true,
    team: { host: true, dj: true, production: false, moderation: true, broadcast: true, digital: false },
    perf: 'lite',
  },
};

test('capture saves every required item and restore data round-trips per item', () => {
  const storage = memoryStorage({
    'freq.audio.routing.v1': JSON.stringify({ masterTarget: 'auto', cueTarget: 'auto', cueMix: 0.3, splitCue: true }),
    'freq.midi.mappingProfiles.v2': JSON.stringify({ 'DDJ-RB MIDI': { id: 'ddj-rb', bindings: [{ type: 'cc', channel: 0, number: 1, action: 'crossfader' }], lights: {}, calibration: { knob: { low: 2, high: 125 } } } }),
    'freq.midi.activeMapping.v2': 'ddj-rb',
    'freq.controller.lastPort': 'DDJ-RB MIDI',
    'freq.djLights': '1',
    'freq.djLightsLevel': 'soft',
    'freq.stations': JSON.stringify([{ id: 's1', details: { name: 'Home' }, playlist: [{ id: 'p1', title: 'Saved tune' }] }]),
    'freq.station.active': 's1',
  });
  const items = captureSessionItems(sampleDesk(), sampleApp, storage);
  for (const key of SESSION_ITEM_KEYS) {
    assert.ok(key in items, `captured ${key}`);
  }
  assert.deepEqual(items['deck.A.track'], { trackId: 'track-a', title: 'Track A', relPath: 'music/track-a.mp3', position: 42.5 });
  assert.deepEqual((items['deck.A.grid'] as Record<string, unknown>), { bpm: 126.5, downbeat: 0.125, key: '8A', keyName: 'A minor' });
  assert.ok((items['deck.A.cues'] as { hotCues: unknown[] }).hotCues[0]);
  assert.deepEqual((items['deck.A.loop'] as Record<string, unknown>), { inn: 20, out: 28, beats: 4 });
  assert.equal((items['deck.A.mixer'] as { pitch: number }).pitch, 2.5);
  assert.equal((items.mixer as { cross: number }).cross, 0.3);
  assert.equal((items.fx as { wet: number }).wet, 0.55);
  assert.equal((items.lights as { presets: unknown[] }).presets.length, 0, 'lighting presets saved when they exist');
  assert.deepEqual((items.midi as Record<string, string>)['freq.controller.lastPort'], 'DDJ-RB MIDI');
  assert.equal((items.routing as { splitCue: boolean }).splitCue, true);
  assert.equal((items.playlists as { playlist: { title: string }[] }).playlist[0].title, 'Opening tune');

  const saved = savePracticeSession(readLocalSessionLibrary(storage), items, 1000);
  writeLocalSessionLibrary(saved.library, storage);
  const restored = readLocalSessionLibrary(storage);
  const practice = findSession(restored, PRACTICE_SESSION_ID)!;
  for (const key of SESSION_ITEM_KEYS) {
    assert.deepEqual(practice.items[key].value, items[key], `round-trip ${key}`);
  }

  const deskData = deskCaptureFromItems(practice.items);
  assert.equal(deskData.decks.A.trackId, 'track-a');
  assert.equal(deskData.decks.A.position, 42.5);
  assert.equal(deskData.decks.A.bpm, 126.5);
  assert.equal(deskData.decks.A.downbeat, 0.125);
  assert.equal(deskData.decks.A.key, '8A');
  assert.equal(deskData.decks.A.hotCues[0]?.time, 12.5);
  assert.deepEqual(deskData.decks.A.loop, { inn: 20, out: 28, beats: 4 });
  assert.equal(deskData.decks.A.fader, 0.9);
  assert.equal(deskData.decks.A.fxOn, false);
  assert.equal(deskData.decks.B.fxOn, true);
  assert.equal(deskData.deckCount, 4);
  assert.equal(deskData.mixer.masterDeck, 'A');
  assert.equal(deskData.mixer.micGain, 0.65);
  assert.equal(deskData.mixer.pitchRange, 16);
  assert.equal(deskData.fx.type, 'echo');
  assert.equal(deskData.fx.beats, 2);
  assert.equal(deskData.fx.hold.B, true);
  assert.deepEqual(deskData.crates, sampleDesk().crates);
  assert.equal(deskData.crateId, 'crate-1');
  assert.deepEqual(deskData.prepare, ['track-b']);

  const prefs = prefsFromSession(practice);
  assert.deepEqual(prefs.routing, { masterTarget: 'auto', cueTarget: 'auto', cueMix: 0.3, splitCue: true });
  assert.equal(prefs.midi['freq.controller.lastPort'], 'DDJ-RB MIDI');
  assert.equal(prefs.lights.on, true);
  assert.equal(prefs.lights.level, 'soft');
  assert.equal(prefs.perf, 'lite');

  const target = memoryStorage();
  writeSessionPrefs(prefs, target);
  assert.deepEqual(captureSessionPrefs(target).routing, { masterTarget: 'auto', cueTarget: 'auto', cueMix: 0.3, splitCue: true });
  assert.equal(target.values['freq.midi.mappingProfiles.v2'], storage.values['freq.midi.mappingProfiles.v2']);
  assert.equal(target.values['freq.djLightsLevel'], 'soft');
  assert.equal(captureSessionPrefs(target).activeStationId, 's1');
});

test('autosave writes the live state every few seconds and on close, skipping unchanged ticks', () => {
  let live = { mixer: { cross: 0.1 }, fx: { wet: 0.2 } };
  const writes: { at: number; items: Record<string, unknown> }[] = [];
  let closeHook: (() => void) | null = null;
  let intervalHook: (() => void) | null = null;
  let cleared = false;
  const saver = createSessionAutosaver({
    everyMs: 4000,
    now: () => 1000,
    collect: () => live,
    save: (items, at) => { writes.push({ at, items }); },
    setIntervalFn: (fn, ms) => {
      assert.equal(ms, 4000, 'autosave interval is a few seconds');
      intervalHook = fn;
      return 1 as unknown as ReturnType<typeof setInterval>;
    },
    clearIntervalFn: () => { cleared = true; },
    onClose: (flush) => { closeHook = flush; return () => undefined; },
  });
  const stop = saver.start();
  assert.equal(writes.length, 1, 'initial snapshot taken at start');
  assert.ok(intervalHook);
  intervalHook!();
  assert.equal(writes.length, 1, 'unchanged state does not rewrite');
  live = { mixer: { cross: 0.4 }, fx: { wet: 0.2 } };
  intervalHook!();
  assert.equal(writes.length, 2, 'changed live state is saved on the interval');
  live = { mixer: { cross: 0.7 }, fx: { wet: 0.2 } };
  closeHook!();
  assert.equal(writes.length, 3, 'close flushes the newest state');
  assert.ok(closeHook);
  stop();
  assert.equal(cleared, true, 'stop clears the interval and close hooks');
});

test('autosave into the active session only bumps changed items', () => {
  const lib = savePracticeSession(readLocalSessionLibrary(memoryStorage()), { mixer: { cross: 0.5 }, fx: { wet: 0.4 } }, 1000).library;
  const same = autosaveActiveSession(lib, { mixer: { cross: 0.5 }, fx: { wet: 0.4 } }, 2000);
  assert.equal(same.changed, false);
  const changed = autosaveActiveSession(lib, { mixer: { cross: 0.5 }, fx: { wet: 0.9 } }, 3000);
  assert.equal(changed.changed, true);
  const practice = findSession(changed.library, PRACTICE_SESSION_ID)!;
  assert.equal(practice.items.mixer.updatedAt, 1000);
  assert.equal(practice.items.fx.updatedAt, 3000);
});

test('account sync merges per item: newest wins, newer local work is kept, conflict is one line', async () => {
  const storage = memoryStorage();
  const baseSaved = savePracticeSession(readLocalSessionLibrary(storage), {
    'deck.A.track': { trackId: 't1', position: 10 },
    mixer: { cross: 0.5 },
    fx: { wet: 0.4 },
  }, 1000);
  const synced = markSynced(baseSaved.library, 1000);
  writeLocalSessionLibrary(synced, storage);

  const calls: { method: string; body?: string }[] = [];
  const remote = normalizeSessionLibrary(JSON.parse(JSON.stringify(synced)));
  const remotePractice = findSession(remote, PRACTICE_SESSION_ID)!;
  remotePractice.items['deck.A.track'] = { value: { trackId: 't1', position: 80 }, updatedAt: 3000 };
  remotePractice.items.mixer = { value: { cross: 0.2 }, updatedAt: 2500 };
  const fakeFetch = (async (_url: string, init?: RequestInit) => {
    calls.push({ method: init?.method || 'GET', body: typeof init?.body === 'string' ? init.body : undefined });
    if ((init?.method || 'GET') === 'GET') {
      return new Response(JSON.stringify({ library: remote }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(JSON.stringify({ ok: true, library: JSON.parse(String(init?.body)).library }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;

  const local = readLocalSessionLibrary(storage);
  const localPractice = findSession(local, PRACTICE_SESSION_ID)!;
  localPractice.items['deck.A.track'] = { value: { trackId: 't1', position: 20 }, updatedAt: 2000 };
  localPractice.items.fx = { value: { wet: 0.95 }, updatedAt: 4000 };
  localPractice.updatedAt = 4000;
  writeLocalSessionLibrary(local, storage);

  const result = await syncSessionLibrary({
    baseUrl: 'https://freq.example',
    token: 'token-123',
    online: true,
    fetchImpl: fakeFetch,
    storage,
    now: 5000,
  });
  assert.equal(result.synced, true);
  assert.equal(result.pushed, true);
  assert.ok(result.remoteItemsApplied.some((entry) => entry.itemKey === 'deck.A.track'), 'tells the app to refresh a newer remote item on the desk');
  assert.match(result.conflictLine, /saved item changed/i);
  assert.ok(!result.conflictLine.includes('\n'));
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[1].method, 'POST');
  const pushed = JSON.parse(calls[1].body || '{}') as { library: { sessions: unknown[] } };
  const pushedPractice = findSession(normalizeSessionLibrary(pushed.library), PRACTICE_SESSION_ID)!;
  assert.deepEqual(pushedPractice.items['deck.A.track'].value, { trackId: 't1', position: 80 }, 'newer remote edit wins that item');
  assert.deepEqual(pushedPractice.items.fx.value, { wet: 0.95 }, 'newer local work is never overwritten');
  assert.deepEqual(pushedPractice.items.mixer.value, { cross: 0.2 });
  const stored = readLocalSessionLibrary(storage);
  const storedPractice = findSession(stored, PRACTICE_SESSION_ID)!;
  assert.deepEqual(storedPractice.items.fx.value, { wet: 0.95 });
  assert.equal(stored.syncedAt, 5000);
});

test('failed account upload keeps merged local work, and offline sync does nothing', async () => {
  const storage = memoryStorage();
  let lib = savePracticeSession(readLocalSessionLibrary(storage), { mixer: { cross: 0.5 } }, 1000).library;
  lib = markSynced(lib, 1000);
  const localPractice = findSession(lib, PRACTICE_SESSION_ID)!;
  localPractice.items.mixer = { value: { cross: 0.9 }, updatedAt: 2000 };
  lib.updatedAt = 2000;
  writeLocalSessionLibrary(lib, storage);
  let called = 0;
  const fakeFetch = (async (_url: string, init?: RequestInit) => {
    called += 1;
    if ((init?.method || 'GET') === 'GET') {
      return new Response(JSON.stringify({ library: null }), { status: 200 });
    }
    return new Response('nope', { status: 500 });
  }) as typeof fetch;
  const result = await syncSessionLibrary({
    baseUrl: 'https://freq.example',
    token: 'token-123',
    online: true,
    fetchImpl: fakeFetch,
    storage,
    now: 3000,
  });
  assert.equal(result.synced, false);
  assert.equal(called, 2);
  const stored = readLocalSessionLibrary(storage);
  assert.deepEqual(findSession(stored, PRACTICE_SESSION_ID)?.items.mixer.value, { cross: 0.9 }, 'local newer edit survives failed upload');

  const before = storage.values[SESSION_STORAGE_KEY];
  const offline = await syncSessionLibrary({
    baseUrl: 'https://freq.example',
    token: 'token-123',
    online: false,
    fetchImpl: (() => { throw new Error('must not fetch offline'); }) as typeof fetch,
    storage,
    now: 4000,
  });
  assert.equal(offline.synced, false);
  assert.equal(storage.values[SESSION_STORAGE_KEY], before);
  assert.match(sessionStatusLine({ online: false, signedIn: true, library: stored }), /Saved on this computer/);
});

test('recording a practice mix saves a local file with no internet', async () => {
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const blob = new Blob([bytes], { type: 'audio/webm' });
  let bridgeCall: { bytes: Uint8Array; name: string } | null = null;
  const saved = await savePracticeRecording(blob, {
    online: false,
    now: () => new Date(2026, 11, 24, 21, 5, 9).getTime(),
    bridge: {
      saveRecording: async (data, name) => {
        bridgeCall = { bytes: data, name };
        return { saved: true, path: 'C:\\Users\\DJ\\Music\\' + name };
      },
    },
  });
  assert.equal(saved.saved, true);
  assert.equal(saved.channel, 'local-file-dialog');
  assert.equal(saved.name, 'FREQ-practice-2026-12-24-21-05-09.webm');
  assert.ok(bridgeCall);
  assert.deepEqual(Array.from(bridgeCall!.bytes), [1, 2, 3, 4, 5]);
  assert.match(saved.line, /Practice mix saved to/);

  let downloaded: { blob: Blob; name: string } | null = null;
  const fallback = await savePracticeRecording(blob, {
    online: false,
    now: () => new Date(2026, 11, 24, 21, 5, 9).getTime(),
    download: (b, name) => { downloaded = { blob: b, name }; },
  });
  assert.equal(fallback.channel, 'browser-download');
  assert.equal(fallback.saved, true);
  assert.equal(downloaded!.name, 'FREQ-practice-2026-12-24-21-05-09.webm');
  assert.equal(await downloaded!.blob.text(), new TextDecoder().decode(bytes));
});

test('named sessions sync as part of the same library', () => {
  const storage = memoryStorage();
  const lib = saveSession(readLocalSessionLibrary(storage), { name: 'Warm-up', items: { mixer: { master: 0.7 } } }, 1000).library;
  writeLocalSessionLibrary(lib, storage);
  const restored = readLocalSessionLibrary(storage);
  assert.ok(restored.sessions.some((session) => session.name === 'Warm-up'));
  assert.ok(restored.sessions.some((session) => session.name === 'My practice session'));
});
