import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeWavRecord,
  analysisFromRecord,
  buildDeckTrackLoad,
  buildLibraryTrack,
  formatBytes,
  hashBytes,
  isDeskAudioFile,
  libraryTotals,
  parseWavPcm,
  queueAnalysisOrder,
  searchLibrary,
  sortLibrary,
  syncTempoPercent,
  type LibraryTrack,
} from './deskLibrary.ts';
import { LibraryStore, MemoryLibraryBackend } from '../lib/deskLibrary.ts';

function writeAscii(view: DataView, at: number, text: string) {
  for (let i = 0; i < text.length; i += 1) view.setUint8(at + i, text.charCodeAt(i));
}

/** Small generated 16-bit mono WAV click track for analysis tests. */
function makeClickWav(bpm: number, seconds: number, sampleRate = 22050): Uint8Array {
  const frames = Math.round(seconds * sampleRate);
  const dataBytes = frames * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  const beat = 60 / bpm;
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const phase = (t % beat) / beat;
    const kick = Math.exp(-phase * 18) * Math.sin(2 * Math.PI * 55 * t);
    const bass = Math.sin(2 * Math.PI * 110 * t) * 0.2;
    const value = Math.max(-1, Math.min(1, kick * 0.7 + bass));
    view.setInt16(44 + i * 2, Math.round(value * 32767), true);
  }
  return new Uint8Array(buffer);
}

const WAV = makeClickWav(124, 16);
const WAV_BPM_HASH = 'test-hash-124';

test('worker analysis path: WAV decode gives BPM, first beat, key, peaks and loudness', () => {
  const pcm = parseWavPcm(WAV);
  assert.ok(pcm, 'generated WAV parses');
  assert.equal(pcm!.sampleRate, 22050);
  assert.equal(pcm!.channels.length, 1);
  assert.ok(Math.abs(pcm!.duration - 16) < 0.01);

  const record = analyzeWavRecord(WAV_BPM_HASH, WAV);
  assert.ok(record, 'worker analysis record built');
  assert.equal(record!.hash, WAV_BPM_HASH);
  assert.ok(Math.abs(record!.cached.bpm - 124) <= 3, `BPM near 124, got ${record!.cached.bpm}`);
  assert.ok(record!.cached.downbeat >= 0 && record!.cached.downbeat < 1, 'first beat inside the first bar');
  assert.ok(typeof record!.cached.key === 'string' && record!.cached.key.length > 0, 'key is present');
  assert.ok(record!.cached.keyName.length > 0, 'key name is present');

  const rebuilt = analysisFromRecord(record);
  assert.ok(rebuilt);
  assert.equal(rebuilt!.peaks.length, 1800, 'stored peaks have the full waveform length');
  assert.ok(rebuilt!.peaks.some((value) => value > 0.2), 'stored peaks hold real data');
  assert.ok(record!.loudness > 0 && record!.loudness <= 1, 'loudness level in range');
  assert.ok(Number.isFinite(record!.loudnessDb) && record!.loudnessDb < 0, 'loudness dB is negative for a mix-safe signal');
});

test('library store: save, list, search/sort, remove, clear', async () => {
  const backend = new MemoryLibraryBackend();
  const store = new LibraryStore(backend);

  const first = await store.importTrack({
    hash: 'hash-a',
    fileName: 'Artist - First Track.wav',
    folderPath: 'House Set',
    size: WAV.length,
    title: 'First Track',
    artist: 'Artist',
    tagsBpm: null,
    blob: new Blob([WAV]),
    addedAt: 100,
  });
  assert.equal(first.cached, false);
  assert.equal(first.track.id, 'hash-a');
  assert.equal(first.track.analysed, false);
  assert.equal(first.track.folderPath, 'House Set');

  const second = await store.importTrack({
    hash: 'hash-b',
    fileName: 'Second Track.wav',
    folderPath: '',
    size: 2048,
    title: 'Second Track',
    artist: 'Other',
    tagsBpm: 128,
    blob: new Blob([new Uint8Array(2048)]),
    addedAt: 200,
  });

  let list = await store.listTracks();
  assert.equal(list.length, 2);
  assert.deepEqual(list.map((track) => track.id), ['hash-b', 'hash-a'], 'newest first');
  assert.equal(second.track.bpm, 128, 'tag BPM kept before analysis');

  const blob = await store.getAudio('hash-a');
  assert.ok(blob && blob.size === WAV.length, 'audio bytes are stored');

  const found = searchLibrary(list, 'house');
  assert.deepEqual(found.map((track) => track.id), ['hash-a'], 'search finds the folder');
  assert.equal(searchLibrary(list, 'other').length, 1, 'search finds the artist');
  assert.deepEqual(sortLibrary(list, 'size').map((track) => track.id), ['hash-a', 'hash-b'], 'sort largest first');
  const totals = libraryTotals(list);
  assert.equal(totals.count, 2);
  assert.equal(totals.totalBytes, WAV.length + 2048);
  assert.equal(formatBytes(2048), '2.0 KB');

  await store.removeTrack('hash-a');
  list = await store.listTracks();
  assert.deepEqual(list.map((track) => track.id), ['hash-b']);
  assert.equal(await store.getAudio('hash-a'), null, 'audio is removed with the track');

  await store.clear();
  assert.equal((await store.listTracks()).length, 0);
  assert.equal(await store.getAudio('hash-b'), null);
});

test('library store: hash cache hit makes a re-import instant with BPM and key ready', async () => {
  const store = new LibraryStore(new MemoryLibraryBackend());
  const record = analyzeWavRecord('hash-cached', WAV)!;
  await store.cacheAnalysis(record);
  assert.ok(await store.cachedAnalysis('hash-cached'), 'cache record is stored by hash');

  const input = {
    hash: 'hash-cached',
    fileName: 'cached.wav',
    folderPath: 'Crate',
    size: WAV.length,
    title: 'Cached',
    artist: 'Tester',
    tagsBpm: null as number | null,
    blob: new Blob([WAV]),
  };
  const firstImport = await store.importTrack(input);
  assert.equal(firstImport.cached, true, 'first re-import hits the cache');
  assert.equal(firstImport.track.analysed, true);
  assert.equal(firstImport.track.bpm, record.cached.bpm);
  assert.equal(firstImport.track.key, record.cached.key);
  assert.equal(firstImport.track.keyName, record.cached.keyName);
  assert.equal(firstImport.track.duration, record.cached.duration);
  assert.equal(firstImport.track.loudnessDb, record.loudnessDb);

  // Remove the track, keep the hash cache, import again: still instant.
  await store.removeTrack('hash-cached');
  assert.ok(await store.cachedAnalysis('hash-cached'), 'cache survives track removal');
  const again = await store.importTrack({ ...input, title: 'Cached again' });
  assert.equal(again.cached, true);
  assert.equal(again.track.bpm, record.cached.bpm);

  // Unknown hash misses the cache.
  const miss = await store.importTrack({ ...input, hash: 'hash-unknown' });
  assert.equal(miss.cached, false);
  assert.equal(miss.track.analysed, false);
});

test('library store: applyAnalysis updates a saved track and the cache check rejects bad records', async () => {
  const backend = new MemoryLibraryBackend();
  const store = new LibraryStore(backend);
  const { track } = await store.importTrack({
    hash: 'hash-apply',
    fileName: 'apply.wav',
    folderPath: '',
    size: WAV.length,
    title: 'Apply',
    artist: '',
    tagsBpm: null,
    blob: new Blob([WAV]),
  });
  const record = analyzeWavRecord('hash-apply', WAV)!;
  await store.cacheAnalysis(record);
  const updated = await store.applyAnalysis(track.id, record);
  assert.ok(updated);
  assert.equal(updated!.analysed, true);
  assert.equal(updated!.bpm, record.cached.bpm);
  assert.equal(updated!.key, record.cached.key);
  assert.equal((await store.listTracks())[0].bpm, record.cached.bpm);

  await backend.putAnalysis({ ...record, hash: 'broken', cached: { ...record.cached, v: 1 } });
  assert.equal(await store.cachedAnalysis('broken'), null, 'old cache version is ignored');
});

test('import-to-deck wiring: stored peaks, BPM, key, first beat and sync tempo feed the deck', () => {
  const record = analyzeWavRecord('hash-deck', WAV)!;
  const track = buildLibraryTrack({
    hash: 'hash-deck',
    fileName: 'deck.wav',
    folderPath: 'Crate',
    size: WAV.length,
    title: 'Deck Track',
    artist: 'Tester',
    tagsBpm: null,
    cached: record,
  });
  assert.equal(track.analysed, true);

  const load = buildDeckTrackLoad(track, record);
  const expected = analysisFromRecord(record)!;
  assert.equal(load.id, 'hash-deck');
  assert.equal(load.title, 'Deck Track');
  assert.equal(load.bpm, record.cached.bpm);
  assert.equal(load.key, record.cached.key);
  assert.equal(load.keyName, record.cached.keyName);
  assert.equal(load.downbeat, record.cached.downbeat);
  assert.equal(load.duration, record.cached.duration);
  assert.equal(load.loudnessDb, record.loudnessDb);
  assert.deepEqual(load.peaks, expected.peaks, 'deck peaks come straight from the stored analysis');
  assert.equal(load.peaks!.length, 1800);

  // Not analysed yet: tag BPM and quick peaks are used so the deck still works.
  const pending = buildLibraryTrack({
    hash: 'hash-pending',
    fileName: 'pending.wav',
    folderPath: '',
    size: 1000,
    title: 'Pending',
    artist: '',
    tagsBpm: 130,
  });
  const quick = new Float32Array([0.1, 0.4, 0.2]);
  const pendingLoad = buildDeckTrackLoad(pending, null, quick);
  assert.equal(pendingLoad.bpm, 130);
  assert.equal(pendingLoad.key, '');
  assert.equal(pendingLoad.peaks, quick);
  assert.equal(pendingLoad.duration, 0);

  // Sync and tempo with analysed BPM values.
  assert.ok(Math.abs((syncTempoPercent(128, 124) ?? 99) - -3.125) < 0.01, 'slower deck syncs down to the master');
  assert.ok(Math.abs((syncTempoPercent(124, 128) ?? 99) - 3.23) < 0.01, 'faster deck syncs up to the master');
  assert.equal(syncTempoPercent(100, 200), 16, 'sync is capped at +16%');
  assert.equal(syncTempoPercent(200, 100), -16, 'sync is capped at -16%');
  assert.equal(syncTempoPercent(null, 124), null, 'no sync without BPM');
});

test('analysis queue is fastest-first and skips files that are already cached', () => {
  const items = [
    { id: 'big', hash: 'h-big', size: 9_000_000 },
    { id: 'cached', hash: 'h-cached', size: 100 },
    { id: 'small', hash: 'h-small', size: 1_000_000 },
    { id: 'medium', hash: 'h-medium', size: 4_000_000 },
  ];
  const order = queueAnalysisOrder(items, new Set(['h-cached']));
  assert.deepEqual(order, ['small', 'medium', 'big']);
});

test('folder paths, audio file filter and hashing', async () => {
  const { folderPathFromRelative } = await import('./deskLibrary.ts');
  assert.equal(folderPathFromRelative('House Set/Sub/a.mp3', 'a.mp3'), 'House Set/Sub');
  assert.equal(folderPathFromRelative('a.mp3', 'a.mp3'), '');
  assert.equal(folderPathFromRelative('House Set/b.wav', 'b.wav'), 'House Set');

  assert.equal(isDeskAudioFile('track.mp3'), true);
  assert.equal(isDeskAudioFile('track.FLAC'), true);
  assert.equal(isDeskAudioFile('cover.jpg'), false);
  assert.equal(isDeskAudioFile('mystery', 'audio/mpeg'), true);

  const hash1 = await hashBytes(WAV);
  const hash2 = await hashBytes(WAV);
  assert.equal(hash1, hash2, 'same bytes give the same hash');
  assert.match(hash1, /^[0-9a-f]{64}$/, 'SHA-256 hex hash');
  const other = await hashBytes(WAV.slice(0, WAV.length - 2));
  assert.notEqual(other, hash1, 'different bytes give a different hash');
});

test('library track helpers preserve artwork and defaults', () => {
  const track: LibraryTrack = buildLibraryTrack({
    hash: 'h-art',
    fileName: 'x.mp3',
    folderPath: '',
    size: 10,
    title: '',
    artist: '',
    tagsBpm: null,
    artwork: 'data:image/jpeg;base64,AAAA',
  });
  assert.equal(track.title, 'x');
  assert.equal(track.artwork, 'data:image/jpeg;base64,AAAA');
  assert.equal(track.analysed, false);
  assert.equal(searchLibrary([track], 'x').length, 1);
});
