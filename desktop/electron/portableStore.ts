/**
 * Music folder + portable library storage (Electron main process).
 *
 * Node only (no electron imports) so it can be tested with node:test.
 * The library file is `<music folder>/.freq/library.json`, written to a temp
 * file first and then renamed so an unplugged USB stick cannot leave half a file.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  LIBRARY_FILENAME,
  PORTABLE_DIR,
  applyScan,
  emptyPortable,
  isAudioPath,
  mergeLibraries,
  normalizeRelPath,
  parseLibraryJson,
  pickNewestLibrary,
  sanitizeLibrary,
  serializeLibrary,
  type LibraryCandidate,
  type PortableLibrary,
  type ScannedFile,
} from '../../shared/libraryFile.ts';

const MAX_DEPTH = 6;
const MAX_SCAN_FILES = 8000;
const MAX_SEARCH_DIRS = 4000;

export type OpenedFolder = {
  folder: string;
  hasLibrary: boolean;
  library: PortableLibrary;
  files: ScannedFile[];
  added: string[];
  missing: string[];
  created: boolean;
};

export type ReconnectResult = {
  folder: string | null;
  moved: boolean;
  library: PortableLibrary | null;
  files: ScannedFile[];
  notice: string;
  candidates: LibraryCandidate[];
  error?: string;
};

export type WriteResult = { ok: true; file: string } | { ok: false; error: string };

function plainError(err: unknown): string {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'EACCES' || code === 'EPERM') return 'Windows did not let FREQ save in this folder. Pick a folder you can write to, or run FREQ as administrator.';
  if (code === 'ENOSPC') return 'This drive is full. Free some space and try again.';
  if (code === 'EROFS') return 'This drive is read-only. Use a folder that can be written to.';
  if (code === 'ENOENT') return 'The music folder was not found. It may have been unplugged or moved.';
  return 'FREQ could not write the library file. Check that the drive is connected and has free space.';
}

function libraryFile(folder: string): string {
  return path.join(folder, PORTABLE_DIR, LIBRARY_FILENAME);
}

function isDirectory(dir: string): boolean {
  try {
    return fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

/** Recursively list audio files in a folder. Skips hidden folders (.freq) and deep trees. */
export function scanMusicFolder(folder: string, maxFiles = MAX_SCAN_FILES): ScannedFile[] {
  const found: ScannedFile[] = [];
  if (!isDirectory(folder)) return found;
  const walk = (dir: string, depth: number) => {
    if (depth > MAX_DEPTH || found.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (found.length >= maxFiles) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '$RECYCLE.BIN' || entry.name === 'System Volume Information') continue;
        walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !isAudioPath(entry.name)) continue;
      const rel = normalizeRelPath(path.relative(folder, full));
      if (!rel) continue;
      try {
        const stat = fs.statSync(full);
        found.push({ path: rel, name: entry.name, size: stat.size, mtimeMs: Math.round(stat.mtimeMs) });
      } catch {
        /* file vanished during scan */
      }
    }
  };
  walk(folder, 0);
  // Keep the order stable across file systems (case-insensitive sort).
  found.sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: 'base' }));
  return found;
}

/** Read `.freq/library.json` from a folder. Returns null when missing or not a FREQ library. */
export function readLibraryAt(folder: string): { library: PortableLibrary; file: string; mtimeMs: number } | null {
  const file = libraryFile(folder);
  try {
    const text = fs.readFileSync(file, 'utf8');
    const library = parseLibraryJson(text);
    if (!library) return null;
    const stat = fs.statSync(file);
    // The saved time written inside the file decides which library is newest.
    if (!library.updatedAt) library.updatedAt = Math.round(stat.mtimeMs);
    return { library, file, mtimeMs: Math.round(stat.mtimeMs) };
  } catch {
    return null;
  }
}

/** Write the library atomically: temp file in the same folder, then rename. */
export function writeLibraryAt(folder: string, library: PortableLibrary): WriteResult {
  const dir = path.join(folder, PORTABLE_DIR);
  const file = libraryFile(folder);
  const tmp = `${file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    if (!isDirectory(folder)) return { ok: false, error: 'The music folder was not found. It may have been unplugged or moved.' };
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(tmp, serializeLibrary(library), 'utf8');
    fs.renameSync(tmp, file);
    return { ok: true, file };
  } catch (err) {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } catch {
      /* ignore cleanup */
    }
    return { ok: false, error: plainError(err) };
  }
}

/** Validate renderer data, then write the library atomically. */
export function writeLibrarySafe(folder: string, raw: unknown): WriteResult {
  const clean = sanitizeLibrary(raw);
  if (!clean) return { ok: false, error: 'The library data was not valid, so FREQ did not save it.' };
  return writeLibraryAt(folder, { ...clean, updatedAt: Date.now() });
}

/** Open a chosen folder: scan songs, read or create `.freq/library.json`. */
export function openFolderAt(folder: string, now = Date.now()): OpenedFolder | { error: string } {
  if (!folder || !isDirectory(folder)) return { error: 'That folder was not found. Pick the folder that holds your songs.' };
  try {
    fs.accessSync(folder, fs.constants.R_OK);
  } catch {
    return { error: 'FREQ cannot read that folder. Pick another folder, or check the drive.' };
  }
  const files = scanMusicFolder(folder);
  const existing = readLibraryAt(folder);
  const base = existing ? existing.library : emptyPortable(now);
  const scanned = applyScan(base, files, now);
  let library = scanned.library;
  let created = false;
  if (!existing) {
    // New folder: create the portable library right away so the drive is marked.
    const write = writeLibraryAt(folder, { ...library, updatedAt: now });
    if (!write.ok) return { error: write.error };
    created = true;
  }
  return {
    folder,
    hasLibrary: Boolean(existing),
    library,
    files,
    added: scanned.added,
    missing: scanned.missing,
    created,
  };
}

/** Rescan the active folder for new songs. */
export function rescanFolderAt(folder: string, now = Date.now()): OpenedFolder | { error: string } {
  if (!isDirectory(folder)) return { error: 'The music folder was not found. It may have been unplugged or moved.' };
  const files = scanMusicFolder(folder);
  const existing = readLibraryAt(folder);
  const scanned = applyScan(existing ? existing.library : emptyPortable(now), files, now);
  return {
    folder,
    hasLibrary: Boolean(existing),
    library: scanned.library,
    files,
    added: scanned.added,
    missing: scanned.missing,
    created: false,
  };
}

/** Merge the current computer library into the portable one (portable file wins). */
export function mergeIntoFolder(folder: string, current: PortableLibrary, now = Date.now()): { library: PortableLibrary } | { error: string } {
  const existing = readLibraryAt(folder);
  const merged = mergeLibraries(existing ? existing.library : emptyPortable(now), current);
  const files = scanMusicFolder(folder);
  const scanned = applyScan(merged, files, now);
  const write = writeLibraryAt(folder, { ...scanned.library, updatedAt: now });
  if (!write.ok) return { error: write.error };
  return { library: { ...scanned.library, updatedAt: now } };
}

function systemDrive(): string {
  const raw = (process.env.SystemDrive || 'C:').replace(/[\\/]+$/, '');
  return raw.toUpperCase();
}

/** Roots that may hold a removable drive or another plugged-in music folder. */
export function defaultCandidateRoots(platform = process.platform): string[] {
  const roots: string[] = [];
  const add = (dir: string) => {
    if (isDirectory(dir) && !roots.includes(dir)) roots.push(dir);
  };
  if (platform === 'win32') {
    const sys = systemDrive();
    for (let code = 65; code <= 90; code += 1) {
      const letter = `${String.fromCharCode(code)}:`;
      if (`${letter}` === sys) continue;
      add(`${letter}\\`);
    }
    return roots;
  }
  if (platform === 'darwin') {
    const base = '/Volumes';
    try {
      for (const name of fs.readdirSync(base)) add(path.join(base, name));
    } catch {
      /* no /Volumes */
    }
    return roots;
  }
  for (const base of ['/media', '/mnt', '/run/media', '/Volumes']) {
    try {
      for (const name of fs.readdirSync(base)) {
        const first = path.join(base, name);
        add(first);
        try {
          for (const sub of fs.readdirSync(first)) add(path.join(first, sub));
        } catch {
          /* not a user folder */
        }
      }
    } catch {
      /* base missing */
    }
  }
  return roots;
}

/**
 * Look for `.freq/library.json` on other drives / removable volumes.
 * Checks the root itself and up to 3 sub-folder levels (e.g. E:\My Music).
 */
export function findLibrariesOnRoots(roots: string[], maxDirs = MAX_SEARCH_DIRS): LibraryCandidate[] {
  const found: LibraryCandidate[] = [];
  let visited = 0;
  for (const root of roots) {
    if (!isDirectory(root)) continue;
    const queue: { dir: string; depth: number }[] = [{ dir: root, depth: 0 }];
    while (queue.length && visited < maxDirs) {
      const { dir, depth } = queue.shift()!;
      visited += 1;
      const read = readLibraryAt(dir);
      if (read) {
        found.push({ folder: dir, updatedAt: read.library.updatedAt, trackCount: read.library.tracks.length });
        continue; // no need to search inside a music folder that has a library
      }
      if (depth >= 3) continue;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const name = entry.name;
        if (name.startsWith('.') || name === '$RECYCLE.BIN' || name === 'System Volume Information' || name === 'Windows' || name === 'Program Files' || name === 'Program Files (x86)' || name === 'ProgramData' || name === 'node_modules' || name === 'AppData') continue;
        queue.push({ dir: path.join(dir, name), depth: depth + 1 });
      }
    }
  }
  return found;
}

/**
 * Reconnect to the saved music folder. When the saved path is gone (different
 * drive letter, new computer, re-plugged USB stick), search other drives for
 * the portable library and pick the most recently saved one.
 */
export function reconnectLibrary(
  savedFolder: string | null | undefined,
  opts: { roots?: string[]; now?: number } = {},
): ReconnectResult {
  const now = opts.now ?? Date.now();
  const saved = typeof savedFolder === 'string' ? savedFolder.trim() : '';
  if (saved && isDirectory(saved)) {
    const opened = openFolderAt(saved, now);
    if ('error' in opened) {
      return { folder: null, moved: false, library: null, files: [], notice: '', candidates: [], error: opened.error };
    }
    const notice = opened.created
      ? `FREQ made a new library file in “${path.basename(saved) || saved}”.`
      : '';
    return {
      folder: opened.folder,
      moved: false,
      library: opened.library,
      files: opened.files,
      notice,
      candidates: [],
    };
  }
  const roots = opts.roots ?? defaultCandidateRoots();
  const candidates = findLibrariesOnRoots(roots);
  const best = pickNewestLibrary(candidates);
  if (!best) {
    return {
      folder: null,
      moved: false,
      library: null,
      files: [],
      notice: saved
        ? 'Your saved music folder is not connected. Plug the drive in, then choose the folder again. FREQ searches other drives for your library when it starts.'
        : '',
      candidates: [],
    };
  }
  const opened = openFolderAt(best.folder, now);
  if ('error' in opened) {
    return { folder: null, moved: false, library: null, files: [], notice: opened.error, candidates, error: opened.error };
  }
  return {
    folder: opened.folder,
    moved: true,
    library: opened.library,
    files: opened.files,
    notice: `Found your music library on “${best.folder}” (${best.trackCount} songs saved there).`,
    candidates,
  };
}

/** Read one song from the music folder for playback/analysis. */
export function readAudioFile(folder: string, relPath: string, maxBytes = 600 * 1024 * 1024): { data: Buffer } | { error: string } {
  const rel = normalizeRelPath(relPath);
  if (!rel) return { error: 'That file path is not valid.' };
  const root = path.resolve(folder);
  const full = path.resolve(root, rel);
  if (full !== root && !full.startsWith(root + path.sep)) return { error: 'That file is outside the music folder.' };
  try {
    const stat = fs.statSync(full);
    if (!stat.isFile()) return { error: 'That song file is missing from the music folder.' };
    if (stat.size > maxBytes) return { error: 'That file is too large to open.' };
    return { data: fs.readFileSync(full) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') return { error: 'That song file is missing from the music folder. Rescan to refresh the list.' };
    return { error: 'FREQ could not open that song file. Check that the drive is connected.' };
  }
}

/** True when the portable library file exists in a folder. */
export function hasLibraryFile(folder: string): boolean {
  return Boolean(readLibraryAt(folder));
}
