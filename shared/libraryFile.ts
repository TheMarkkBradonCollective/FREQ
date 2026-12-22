/**
 * Portable FREQ Studio library file format.
 *
 * The file lives inside the chosen music folder as `.freq/library.json` so the
 * whole drive (songs + library, crates, cues, ratings, history) can move to
 * another computer. Every track path is relative to the music folder.
 *
 * Pure module: no DOM, no Node, no Electron. Used by the Electron main process
 * and the Studio renderer, and tested directly with node:test.
 */

export const LIBRARY_SCHEMA = 'freq.library';
export const LIBRARY_VERSION = 1;
export const PORTABLE_DIR = '.freq';
export const LIBRARY_FILENAME = 'library.json';
export const MAX_TRACKS = 20000;
export const MAX_HISTORY = 300;

export type PortableCue = { time: number; color: string } | null;

export type PortableTrack = {
  /** Relative path inside the music folder, with "/" separators. Identity of the track. */
  path: string;
  name: string;
  size?: number;
  mtimeMs?: number;
  artist: string;
  title: string;
  bpm: number | null;
  key: string | null;
  keyName: string | null;
  duration: number | null;
  downbeat: number;
  hotCues: PortableCue[];
  memory: number[];
  rating: number;
  /** Waveform data packed as integers 0..255. Missing when the track is not analyzed yet. */
  peaks?: number[] | null;
  low?: number[] | null;
  mid?: number[] | null;
  high?: number[] | null;
  updatedAt: number;
};

export type PortableCrate = { id: string; name: string; trackIds: string[] };
export type PortableHistoryEntry = { id: string; trackId: string; title: string; deck: string; at: number };

export type PortableLibrary = {
  schema: typeof LIBRARY_SCHEMA;
  version: number;
  updatedAt: number;
  tracks: PortableTrack[];
  crates: PortableCrate[];
  prepare: string[];
  history: PortableHistoryEntry[];
  /** Relative paths the user removed from the collection (files stay on disk). */
  ignored: string[];
};

export type ScannedFile = { path: string; name: string; size: number; mtimeMs: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function cleanText(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function cleanNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Turn a folder-relative path into a safe, portable form.
 * Returns '' for empty paths, absolute paths, or paths that try to climb out.
 */
export function normalizeRelPath(input: unknown): string {
  if (typeof input !== 'string') return '';
  let value = input.replace(/\\/g, '/').trim();
  if (!value) return '';
  if (/^[a-zA-Z]:/.test(value) || value.startsWith('/') || value.startsWith('~')) return '';
  const parts: string[] = [];
  for (const part of value.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') return '';
    // Control characters are never part of a real file name we support.
    if (/[\u0000-\u001f]/.test(part)) return '';
    parts.push(part);
  }
  if (!parts.length) return '';
  value = parts.join('/');
  return value.length > 500 ? '' : value;
}

/** True when a relative path uses a supported audio file extension. */
export function isAudioPath(name: string): boolean {
  return /\.(mp3|wav|aac|m4a|flac|ogg|aiff?)$/i.test(name);
}

/** Pack a 0..1 waveform into small integers so library.json stays compact. */
export function packWave(wave: ArrayLike<number> | null | undefined): number[] | null {
  if (!wave || !wave.length) return null;
  const out = new Array<number>(wave.length);
  for (let i = 0; i < wave.length; i += 1) {
    const value = wave[i];
    const clamped = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    out[i] = Math.round(clamped * 255);
  }
  return out;
}

/** Unpack stored waveform values (integers 0..255 or older floats 0..1). */
export function unpackWave(stored: unknown): number[] | null {
  if (!Array.isArray(stored) || !stored.length) return null;
  const out = new Array<number>(stored.length);
  let max = 0;
  for (let i = 0; i < stored.length; i += 1) {
    const value = stored[i];
    if (typeof value === 'number' && Number.isFinite(value) && value > max) max = value;
  }
  const scale = max > 1 ? 255 : 1;
  for (let i = 0; i < stored.length; i += 1) {
    const value = stored[i];
    const n = typeof value === 'number' && Number.isFinite(value) ? value / scale : 0;
    out[i] = Math.max(0, Math.min(1, n));
  }
  return out;
}

export function emptyPortable(now = Date.now()): PortableLibrary {
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: now,
    tracks: [],
    crates: [],
    prepare: [],
    history: [],
    ignored: [],
  };
}

function cleanCue(value: unknown): PortableCue {
  if (!isRecord(value)) return null;
  const time = cleanNumber(value.time);
  if (time === null || time < 0) return null;
  return { time, color: cleanText(value.color, 32) || '#ff3b47' };
}

function cleanTrack(value: unknown): PortableTrack | null {
  if (!isRecord(value)) return null;
  const rel = normalizeRelPath(value.path);
  if (!rel) return null;
  const name = cleanText(value.name, 300) || rel.split('/').pop() || rel;
  const cuesRaw = Array.isArray(value.hotCues) ? value.hotCues : [];
  const cues: PortableCue[] = Array.from({ length: 8 }, (_, i) => cleanCue(cuesRaw[i]));
  const memory = Array.isArray(value.memory)
    ? value.memory.filter((item): item is number => typeof item === 'number' && Number.isFinite(item) && item >= 0).slice(0, 16)
    : [];
  const ratingValue = cleanNumber(value.rating) ?? 0;
  return {
    path: rel,
    name,
    size: cleanNumber(value.size) ?? undefined,
    mtimeMs: cleanNumber(value.mtimeMs) ?? undefined,
    artist: cleanText(value.artist),
    title: cleanText(value.title) || name,
    bpm: cleanNumber(value.bpm),
    key: cleanText(value.key, 16) || null,
    keyName: cleanText(value.keyName, 32) || null,
    duration: cleanNumber(value.duration),
    downbeat: cleanNumber(value.downbeat) ?? 0,
    hotCues: cues,
    memory,
    rating: Math.max(0, Math.min(5, Math.round(ratingValue))),
    peaks: Array.isArray(value.peaks) ? value.peaks.slice(0, 4000) : null,
    low: Array.isArray(value.low) ? value.low.slice(0, 4000) : null,
    mid: Array.isArray(value.mid) ? value.mid.slice(0, 4000) : null,
    high: Array.isArray(value.high) ? value.high.slice(0, 4000) : null,
    updatedAt: cleanNumber(value.updatedAt) ?? 0,
  };
}

/** Validate untrusted JSON and return a clean library, or null when it is not ours. */
export function sanitizeLibrary(raw: unknown): PortableLibrary | null {
  if (!isRecord(raw)) return null;
  if (raw.schema !== LIBRARY_SCHEMA) return null;
  if (raw.version !== LIBRARY_VERSION) return null;
  const tracks: PortableTrack[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.tracks)) {
    for (const item of raw.tracks.slice(0, MAX_TRACKS)) {
      const track = cleanTrack(item);
      if (!track || seen.has(track.path)) continue;
      seen.add(track.path);
      tracks.push(track);
    }
  }
  const crates: PortableCrate[] = [];
  const crateSeen = new Set<string>();
  if (Array.isArray(raw.crates)) {
    for (const item of raw.crates.slice(0, 500)) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 80);
      const name = cleanText(item.name, 80);
      if (!id || !name || crateSeen.has(id)) continue;
      crateSeen.add(id);
      const trackIds = Array.isArray(item.trackIds)
        ? item.trackIds.filter((v): v is string => typeof v === 'string').slice(0, 5000)
        : [];
      crates.push({ id, name, trackIds });
    }
  }
  const prepare = Array.isArray(raw.prepare)
    ? raw.prepare.filter((v): v is string => typeof v === 'string').slice(0, 2000)
    : [];
  const history: PortableHistoryEntry[] = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history.slice(0, MAX_HISTORY)) {
      if (!isRecord(item)) continue;
      const id = cleanText(item.id, 120);
      const trackId = cleanText(item.trackId, 500);
      const at = cleanNumber(item.at);
      if (!id || !trackId || at === null) continue;
      history.push({ id, trackId, title: cleanText(item.title), deck: cleanText(item.deck, 2) || 'A', at });
    }
  }
  const ignored = Array.isArray(raw.ignored)
    ? raw.ignored.map((v) => normalizeRelPath(v)).filter((v): v is string => Boolean(v)).slice(0, MAX_TRACKS)
    : [];
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: cleanNumber(raw.updatedAt) ?? 0,
    tracks,
    crates,
    prepare,
    history,
    ignored,
  };
}

export function parseLibraryJson(text: string): PortableLibrary | null {
  try {
    return sanitizeLibrary(JSON.parse(text) as unknown);
  } catch {
    return null;
  }
}

export function serializeLibrary(library: PortableLibrary): string {
  return `${JSON.stringify(library)}\n`;
}

/**
 * Merge two libraries. `base` (the portable file in the music folder) is the
 * source of truth: for the same track path its metadata wins (unless the other
 * side is strictly newer), its crate names win, and tracks/crates/prepare/
 * history that only exist on the other side are kept.
 */
export function mergeLibraries(base: PortableLibrary, incoming: PortableLibrary | null | undefined): PortableLibrary {
  const other = incoming ?? emptyPortable(base.updatedAt);
  const tracks = new Map<string, PortableTrack>();
  for (const track of other.tracks) tracks.set(track.path, { ...track, hotCues: track.hotCues.map((c) => (c ? { ...c } : null)), memory: track.memory.slice() });
  for (const track of base.tracks) {
    const prev = tracks.get(track.path);
    const copy: PortableTrack = { ...track, hotCues: track.hotCues.map((c) => (c ? { ...c } : null)), memory: track.memory.slice() };
    if (prev) {
      // `base` (the portable file) is the source of truth for shared tracks.
      // Values it does not have yet (fresh scan, empty cues/rating/waveform) fill in from the other side.
      tracks.set(track.path, {
        ...copy,
        peaks: copy.peaks ?? prev.peaks ?? null,
        low: copy.low ?? prev.low ?? null,
        mid: copy.mid ?? prev.mid ?? null,
        high: copy.high ?? prev.high ?? null,
        artist: copy.artist || prev.artist,
        title: copy.title || prev.title,
        bpm: copy.bpm ?? prev.bpm,
        key: copy.key ?? prev.key,
        keyName: copy.keyName ?? prev.keyName,
        duration: copy.duration ?? prev.duration,
        rating: copy.rating || prev.rating,
        hotCues: copy.hotCues.some(Boolean) ? copy.hotCues : prev.hotCues,
        memory: copy.memory.length ? copy.memory : prev.memory,
      });
    } else {
      tracks.set(track.path, copy);
    }
  }
  const crates = new Map<string, PortableCrate>();
  for (const crate of other.crates) crates.set(crate.id, { ...crate, trackIds: crate.trackIds.slice() });
  for (const crate of base.crates) {
    const prev = crates.get(crate.id);
    const ids = prev ? Array.from(new Set([...crate.trackIds, ...prev.trackIds])) : crate.trackIds.slice();
    crates.set(crate.id, { id: crate.id, name: crate.name, trackIds: ids });
  }
  const prepare = Array.from(new Set([...other.prepare, ...base.prepare])).slice(0, 2000);
  const ignored = Array.from(new Set([...other.ignored, ...base.ignored])).slice(0, MAX_TRACKS);
  const historyMap = new Map<string, PortableHistoryEntry>();
  for (const entry of [...other.history, ...base.history]) {
    if (!historyMap.has(entry.id)) historyMap.set(entry.id, entry);
  }
  const history = [...historyMap.values()].sort((a, b) => b.at - a.at).slice(0, MAX_HISTORY);
  return {
    schema: LIBRARY_SCHEMA,
    version: LIBRARY_VERSION,
    updatedAt: Math.max(base.updatedAt, other.updatedAt, Date.now()),
    tracks: [...tracks.values()],
    crates: [...crates.values()],
    prepare,
    history,
    ignored,
  };
}

/**
 * Apply a folder scan to a library: add new audio files, refresh file sizes,
 * and report which library entries no longer exist on disk (they stay in the
 * file so playlists and cues survive a drive that is only half plugged in).
 */
export function applyScan(
  library: PortableLibrary,
  files: ScannedFile[],
  now = Date.now(),
): { library: PortableLibrary; added: string[]; missing: string[]; fileCount: number } {
  const ignored = new Set(library.ignored);
  const byPath = new Map<string, PortableTrack>();
  for (const track of library.tracks) byPath.set(track.path, track);
  const onDisk = new Map<string, ScannedFile>();
  const added: string[] = [];
  for (const file of files) {
    const rel = normalizeRelPath(file.path);
    if (!rel || !isAudioPath(rel)) continue;
    onDisk.set(rel, { ...file, path: rel });
    const existing = byPath.get(rel);
    if (existing) {
      existing.size = file.size;
      existing.mtimeMs = file.mtimeMs;
      continue;
    }
    if (ignored.has(rel)) continue;
    if (byPath.size >= MAX_TRACKS) break;
    const name = file.name || rel.split('/').pop() || rel;
    byPath.set(rel, {
      path: rel,
      name,
      size: file.size,
      mtimeMs: file.mtimeMs,
      artist: '',
      title: name.replace(/\.[a-z0-9]+$/i, ''),
      bpm: null,
      key: null,
      keyName: null,
      duration: null,
      downbeat: 0,
      hotCues: Array.from({ length: 8 }, () => null),
      memory: [],
      rating: 0,
      peaks: null,
      low: null,
      mid: null,
      high: null,
      updatedAt: now,
    });
    added.push(rel);
  }
  const missing = library.tracks.filter((track) => !onDisk.has(track.path)).map((track) => track.path);
  const tracks = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  return {
    library: { ...library, tracks, updatedAt: added.length ? now : library.updatedAt },
    added,
    missing,
    fileCount: onDisk.size,
  };
}

export type LibraryCandidate = { folder: string; updatedAt: number; trackCount: number };

/** Pick the library with the newest saved time (ties: folder name, so it is stable). */
export function pickNewestLibrary(candidates: LibraryCandidate[]): LibraryCandidate | null {
  if (!candidates.length) return null;
  return candidates.slice().sort((a, b) => (b.updatedAt - a.updatedAt) || a.folder.localeCompare(b.folder))[0];
}

/** Last folder segment of a Windows or POSIX path, for friendly labels. */
export function folderLabel(folder: string): string {
  const trimmed = folder.replace(/[\\/]+$/, '');
  const parts = trimmed.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : folder;
}
