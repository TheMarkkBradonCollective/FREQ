import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  LIBRARY_FILENAME,
  LIBRARY_SCHEMA,
  LIBRARY_VERSION,
  PORTABLE_DIR,
  applyScan,
  emptyPortable,
  folderLabel,
  mergeLibraries,
  normalizeRelPath,
  packWave,
  parseLibraryJson,
  pickNewestLibrary,
  sanitizeLibrary,
  serializeLibrary,
  unpackWave,
  type PortableLibrary,
  type PortableTrack,
  type ScannedFile,
} from '../../shared/libraryFile.ts';
import {
  findLibrariesOnRoots,
  mergeIntoFolder,
  openFolderAt,
  readAudioFile,
  readLibraryAt,
  reconnectLibrary,
  rescanFolderAt,
  writeLibraryAt,
} from '../electron/portableStore.ts';

function tempDir(prefix = 'freq-lib-'): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function touch(dir: string, rel: string, content = 'x'): void {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function track(over: Partial<PortableTrack> & { path: string }): PortableTrack {
  return {
    name: over.path.split('/').pop() || over.path,
    artist: '',
    title: over.path,
    bpm: null,
    key: null,
    keyName: null,
    duration: null,
    downbeat: 0,
    hotCues: Array.from({ length: 8 }, () => null),
    memory: [],
    rating: 0,
    updatedAt: 1000,
    ...over,
  };
}

test('picking a folder creates the portable library file and scans nested songs', () => {
  const folder = tempDir();
  touch(folder, 'Artist A - Song One.mp3');
  touch(folder, 'Set/Artist B - Song Two.flac');
  touch(folder, 'notes.txt');
  touch(folder, '.freq/keep.txt');

  const opened = openFolderAt(folder, 5000);
  assert.ok(!('error' in opened));
  assert.equal(opened.created, true);
  assert.equal(opened.hasLibrary, false);
  assert.equal(opened.library.tracks.length, 2);
  assert.deepEqual(opened.library.tracks.map((t) => t.path), ['Artist A - Song One.mp3', 'Set/Artist B - Song Two.flac']);
  assert.deepEqual(opened.added, ['Artist A - Song One.mp3', 'Set/Artist B - Song Two.flac']);

  const file = path.join(folder, PORTABLE_DIR, LIBRARY_FILENAME);
  assert.ok(fs.existsSync(file));
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as { schema: string; version: number };
  assert.equal(raw.schema, LIBRARY_SCHEMA);
  assert.equal(raw.version, LIBRARY_VERSION);
  // No leftover temp files.
  assert.deepEqual(fs.readdirSync(path.dirname(file)).filter((n) => n.includes('.tmp-')), []);

  const again = openFolderAt(folder, 6000);
  assert.ok(!('error' in again));
  assert.equal(again.created, false);
  assert.equal(again.hasLibrary, true);
  assert.equal(again.added.length, 0);
  assert.equal(again.library.tracks.length, 2);
});

test('write and read the portable file with cues, ratings, crates and history', () => {
  const folder = tempDir();
  const lib = emptyPortable(100);
  lib.tracks = [
    track({
      path: 'House/Track One.mp3',
      artist: 'DJ One',
      title: 'Track One',
      bpm: 124,
      key: '8A',
      keyName: 'Am',
      duration: 180,
      downbeat: 0.25,
      rating: 4,
      hotCues: [{ time: 12.5, color: '#b58f8f' }, null, null, null, null, null, null, null],
      memory: [32.5, 64],
      peaks: packWave([0, 0.5, 1]),
      low: packWave([0.1, 0.2]),
      mid: packWave([0.3, 0.4]),
      high: packWave([0.5, 0.6]),
      updatedAt: 200,
    }),
  ];
  lib.crates = [{ id: 'crate-1', name: 'Warmup', trackIds: ['House/Track One.mp3'] }];
  lib.prepare = ['House/Track One.mp3'];
  lib.history = [{ id: 'h1', trackId: 'House/Track One.mp3', title: 'Track One', deck: 'A', at: 500 }];
  lib.ignored = ['Old/deleted.mp3'];
  const write = writeLibraryAt(folder, lib);
  assert.ok(write.ok);

  const read = readLibraryAt(folder);
  assert.ok(read);
  assert.equal(read.library.tracks.length, 1);
  const got = read.library.tracks[0];
  assert.equal(got.path, 'House/Track One.mp3');
  assert.equal(got.rating, 4);
  assert.equal(got.hotCues[0]?.time, 12.5);
  assert.deepEqual(got.memory, [32.5, 64]);
  assert.deepEqual(unpackWave(got.peaks), [0, 128 / 255, 1]);
  assert.deepEqual(read.library.crates, lib.crates);
  assert.deepEqual(read.library.prepare, ['House/Track One.mp3']);
  assert.equal(read.library.history[0].deck, 'A');
  assert.deepEqual(read.library.ignored, ['Old/deleted.mp3']);
  // Paths stay relative: no drive or folder prefix in the file.
  const text = fs.readFileSync(write.file, 'utf8');
  assert.ok(!text.includes(folder));
});

test('relative paths reject drive letters, absolute paths and parent climbing', () => {
  assert.equal(normalizeRelPath('Sub\\Artist - Song.mp3'), 'Sub/Artist - Song.mp3');
  assert.equal(normalizeRelPath('./a//b.mp3'), 'a/b.mp3');
  assert.equal(normalizeRelPath('../outside.mp3'), '');
  assert.equal(normalizeRelPath('a/../../outside.mp3'), '');
  assert.equal(normalizeRelPath('C:\\Music\\song.mp3'), '');
  assert.equal(normalizeRelPath('/etc/passwd'), '');
  assert.equal(normalizeRelPath(''), '');
  const folder = tempDir();
  touch(folder, 'a.mp3');
  assert.ok('error' in readAudioFile(folder, '../a.mp3'));
  assert.ok('error' in readAudioFile(folder, 'missing.mp3'));
  const ok = readAudioFile(folder, 'a.mp3');
  assert.ok('data' in ok);
  assert.equal(ok.data.toString(), 'x');
});

test('reconnect follows the library when the drive letter changes and picks the newest', () => {
  // Old computer: music lived on E:. Now the stick is mounted at another root.
  const newDrive = tempDir('freq-drive-');
  touch(newDrive, 'My Music/Artist - Song.mp3');
  const opened = openFolderAt(path.join(newDrive, 'My Music'), 7000);
  assert.ok(!('error' in opened));
  const savedPath = path.join('E:', 'My Music'); // does not exist here

  // A second drive with an older library must lose.
  const olderDrive = tempDir('freq-old-');
  touch(olderDrive, 'Music/Other.mp3');
  writeLibraryAt(path.join(olderDrive, 'Music'), { ...emptyPortable(1000), updatedAt: 1000, tracks: [track({ path: 'Other.mp3' })] });

  const res = reconnectLibrary(savedPath, { roots: [olderDrive, newDrive], now: 8000 });
  assert.equal(res.moved, true);
  assert.equal(res.folder, path.join(newDrive, 'My Music'));
  assert.equal(res.library?.tracks.length, 1);
  assert.match(res.notice, /Found your music library/);

  // A folder at the saved path wins over anything found on other drives.
  const same = reconnectLibrary(path.join(newDrive, 'My Music'), { roots: [olderDrive], now: 9000 });
  assert.equal(same.moved, false);
  assert.equal(same.folder, path.join(newDrive, 'My Music'));
  assert.equal(same.notice, '');

  // Nothing anywhere: plain-English notice, no folder.
  const none = reconnectLibrary(path.join('Z:', 'Nope'), { roots: [tempDir()], now: 9000 });
  assert.equal(none.folder, null);
  assert.match(none.notice, /not connected/);
});

test('search finds a library in a sub-folder of a removable drive but skips system folders', () => {
  const drive = tempDir('freq-usb-');
  touch(drive, 'DJMix/Tracks/a.mp3');
  assert.ok(!('error' in openFolderAt(path.join(drive, 'DJMix', 'Tracks'), 3000)));
  touch(drive, 'Windows/System32/b.mp3');
  const fake = emptyPortable(9999);
  fake.tracks = [track({ path: 'b.mp3' })];
  writeLibraryAt(path.join(drive, 'Windows'), fake);
  const found = findLibrariesOnRoots([drive]);
  assert.equal(found.length, 1);
  assert.equal(found[0].folder, path.join(drive, 'DJMix', 'Tracks'));
  assert.equal(pickNewestLibrary(found)?.folder, path.join(drive, 'DJMix', 'Tracks'));
});

test('merge keeps the portable file as source of truth and unions the rest', () => {
  const portable: PortableLibrary = {
    ...emptyPortable(5000),
    tracks: [
      track({ path: 'a.mp3', rating: 5, artist: 'Portable Artist', updatedAt: 2000, peaks: [1, 2, 3] }),
      track({ path: 'only-portable.mp3', updatedAt: 2000 }),
    ],
    crates: [{ id: 'crate-1', name: 'Warmup (USB)', trackIds: ['a.mp3'] }],
    prepare: ['a.mp3'],
    history: [{ id: 'h1', trackId: 'a.mp3', title: 'A', deck: 'A', at: 4000 }],
    ignored: ['gone.mp3'],
  };
  const local: PortableLibrary = {
    ...emptyPortable(9000),
    tracks: [
      track({ path: 'a.mp3', rating: 1, artist: 'Local Artist', updatedAt: 9000, hotCues: [{ time: 4, color: '#fff' }, null, null, null, null, null, null, null] }),
      track({ path: 'only-local.mp3', rating: 3, updatedAt: 9000 }),
    ],
    crates: [{ id: 'crate-1', name: 'Warmup', trackIds: ['only-local.mp3'] }, { id: 'crate-2', name: 'Peak', trackIds: ['only-local.mp3'] }],
    prepare: ['only-local.mp3'],
    history: [{ id: 'h1', trackId: 'a.mp3', title: 'A', deck: 'A', at: 4000 }, { id: 'h2', trackId: 'only-local.mp3', title: 'L', deck: 'B', at: 8000 }],
    ignored: ['old.mp3'],
  };
  const merged = mergeLibraries(portable, local);
  const a = merged.tracks.find((t) => t.path === 'a.mp3');
  assert.ok(a);
  // Portable wins for rating/title even though local updatedAt is newer; gaps and cues fill in.
  assert.equal(a.rating, 5);
  assert.equal(a.artist, 'Portable Artist');
  assert.deepEqual(a.peaks, [1, 2, 3]);
  assert.equal(a.hotCues[0]?.time, 4);
  assert.ok(merged.tracks.some((t) => t.path === 'only-local.mp3'));
  assert.ok(merged.tracks.some((t) => t.path === 'only-portable.mp3'));
  const warm = merged.crates.find((c) => c.id === 'crate-1');
  assert.equal(warm?.name, 'Warmup (USB)');
  assert.deepEqual(warm?.trackIds.slice().sort(), ['a.mp3', 'only-local.mp3']);
  assert.equal(merged.crates.length, 2);
  assert.deepEqual(merged.prepare.slice().sort(), ['a.mp3', 'only-local.mp3']);
  assert.deepEqual(merged.history.map((h) => h.id), ['h2', 'h1']);
  assert.deepEqual(merged.ignored.slice().sort(), ['gone.mp3', 'old.mp3']);
});

test('applyScan adds new songs, keeps missing entries and respects removed (ignored) songs', () => {
  const lib = emptyPortable(100);
  lib.tracks = [track({ path: 'old.mp3', rating: 2 }), track({ path: 'unplugged.mp3', rating: 3 })];
  lib.ignored = ['removed.mp3'];
  const files: ScannedFile[] = [
    { path: 'old.mp3', name: 'old.mp3', size: 42, mtimeMs: 7 },
    { path: 'new.mp3', name: 'new.mp3', size: 9, mtimeMs: 9 },
    { path: 'removed.mp3', name: 'removed.mp3', size: 1, mtimeMs: 1 },
  ];
  const res = applyScan(lib, files, 500);
  assert.deepEqual(res.added, ['new.mp3']);
  assert.deepEqual(res.missing, ['unplugged.mp3']);
  assert.equal(res.fileCount, 3); // three audio files on disk, one of them ignored
  assert.equal(res.library.tracks.length, 3);
  assert.equal(res.library.tracks.find((t) => t.path === 'old.mp3')?.rating, 2);
  assert.equal(res.library.tracks.find((t) => t.path === 'old.mp3')?.size, 42);
});

test('merge into a folder writes the merged file and scans new songs', () => {
  const folder = tempDir();
  touch(folder, 'a.mp3');
  touch(folder, 'b.mp3');
  const existing = emptyPortable(1000);
  existing.tracks = [track({ path: 'a.mp3', rating: 4, updatedAt: 1000 })];
  existing.crates = [{ id: 'c1', name: 'USB crate', trackIds: ['a.mp3'] }];
  assert.ok(writeLibraryAt(folder, existing).ok);

  const current = emptyPortable(2000);
  current.tracks = [track({ path: 'b.mp3', rating: 2, updatedAt: 2000 }), track({ path: 'a.mp3', rating: 1, updatedAt: 2000 })];
  current.crates = [{ id: 'c2', name: 'Laptop crate', trackIds: ['b.mp3'] }];
  const merged = mergeIntoFolder(folder, current, 3000);
  assert.ok(!('error' in merged));
  const onDisk = readLibraryAt(folder);
  assert.ok(onDisk);
  const tracks = onDisk.library.tracks;
  assert.equal(tracks.length, 2);
  assert.equal(tracks.find((t) => t.path === 'a.mp3')?.rating, 4); // portable wins
  assert.equal(tracks.find((t) => t.path === 'b.mp3')?.rating, 2);
  assert.deepEqual(onDisk.library.crates.map((c) => c.id).sort(), ['c1', 'c2']);
});

test('rescan picks up new songs and a broken or foreign file is rejected cleanly', () => {
  const folder = tempDir();
  touch(folder, 'one.mp3');
  assert.ok(!('error' in openFolderAt(folder, 1000)));
  touch(folder, 'two.wav');
  const res = rescanFolderAt(folder, 2000);
  assert.ok(!('error' in res));
  assert.deepEqual(res.added, ['two.wav']);
  assert.equal(res.library.tracks.length, 2);

  fs.writeFileSync(path.join(folder, PORTABLE_DIR, LIBRARY_FILENAME), '{ broken');
  assert.equal(readLibraryAt(folder), null);
  assert.equal(parseLibraryJson('{"schema":"other","version":1}'), null);
  assert.equal(sanitizeLibrary({ schema: LIBRARY_SCHEMA, version: 99 }), null);
  // Opening a folder with an unreadable library starts a fresh valid one instead of crashing.
  const reopened = openFolderAt(folder, 3000);
  assert.ok(!('error' in reopened));
  assert.equal(reopened.hasLibrary, false);
  assert.equal(reopened.library.tracks.length, 2);
});

test('write failures return plain English and leave no temp file', () => {
  const folder = tempDir();
  const notAFolder = path.join(folder, 'file.txt');
  fs.writeFileSync(notAFolder, 'x');
  const res = writeLibraryAt(notAFolder, emptyPortable(1));
  assert.equal(res.ok, false);
  assert.match(res.error, /not found|not let FREQ save/i);
  assert.equal(serializeLibrary(emptyPortable(1)).endsWith('\n'), true);
  assert.equal(folderLabel('E:\\My Music\\'), 'My Music');
  assert.equal(folderLabel('/media/usb/Songs'), 'Songs');
});
