/**
 * Browser desk music library: pure helpers for metadata, hashing, analysis,
 * search/sort and import-to-deck payloads. No DOM, no IndexedDB, no React,
 * so the same code runs in the browser worker, the web app and Node tests.
 */
import { analyzePcm, type TrackAnalysis } from './audioAnalyzer.ts';
import {
  deserializeAnalysis,
  isCachedAnalysis,
  serializeAnalysis,
  type CachedAnalysis,
} from './analysisCacheFormat.ts';
import { parseAudioTags, type AudioPicture, type AudioTags } from './audioTags.ts';
import { quickWaveformFromBytes } from './quickWaveform.ts';
import { splitName } from '../desktop/src/dj/theory.ts';

export type LibraryTrack = {
  /** Same as the file hash: one record per unique audio file. */
  id: string;
  hash: string;
  folderPath: string;
  fileName: string;
  size: number;
  duration: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: string;
  bpm: number | null;
  key: string;
  keyName: string;
  loudness: number | null;
  loudnessDb: number | null;
  addedAt: number;
  artwork?: string;
  analysed: boolean;
};

export type DeskAnalysisData = {
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  duration: number;
  peaks: Float32Array;
  loudness: number;
  loudnessDb: number;
  analysis: TrackAnalysis;
};

/** Analysis cache record stored in IndexedDB, keyed by file hash. */
export type StoredDeskAnalysis = {
  hash: string;
  cached: CachedAnalysis;
  loudness: number;
  loudnessDb: number;
  savedAt: number;
};

export type ImportFileEntry = { file: File; path?: string };

export type PreparedImportFile = {
  size: number;
  fileName: string;
  folderPath: string;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: string;
  tagsBpm: number | null;
  quickPeaks: Float32Array;
  artwork?: string;
};

/* ---------------- File helpers ---------------- */

const AUDIO_EXT = /\.(mp3|wav|wave|ogg|oga|flac|m4a|aac|opus|webm)$/i;

export function isDeskAudioFile(fileName: string, mime = ''): boolean {
  if (mime && mime.startsWith('audio/')) return true;
  return AUDIO_EXT.test(fileName);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

export function formatLoudness(db: number | null | undefined): string {
  if (typeof db !== 'number' || !Number.isFinite(db)) return '';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

/** Folder path from a file's relative path (empty for loose files). */
export function folderPathFromRelative(relativePath: string, fileName: string): string {
  const clean = relativePath.replace(/\\/g, '/');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length <= 1) return '';
  const name = fileName || parts[parts.length - 1];
  if (parts[parts.length - 1] === name) parts.pop();
  else if (parts.length) parts.pop();
  return parts.join('/');
}

/* ---------------- Hashing ---------------- */

function fallbackHash(bytes: Uint8Array): string {
  // FNV-1a 64-bit split into two 32-bit words (only used when crypto.subtle is missing).
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ bytes[i], 0x85ebca6b) + i) >>> 0;
  }
  return `fnv-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** SHA-256 hex of file bytes. Falls back to a stable local hash without crypto.subtle. */
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  const subtle = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto.subtle : undefined;
  if (subtle && typeof subtle.digest === 'function') {
    try {
      const copy = bytes.slice();
      const digest = await subtle.digest('SHA-256', copy as unknown as BufferSource);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch {
      /* fall through to local hash */
    }
  }
  return fallbackHash(bytes);
}

/* ---------------- Artwork ---------------- */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < bytes.length ? B64[c & 63] : '=';
  }
  return out;
}

export function pictureDataUrl(picture?: AudioPicture | null): string | undefined {
  if (!picture || !picture.data || !picture.data.length) return undefined;
  return `data:${picture.mime || 'image/jpeg'};base64,${bytesToBase64(picture.data)}`;
}

/* ---------------- WAV decode (worker-safe) ---------------- */

export type DecodedPcm = { channels: Float32Array[]; sampleRate: number; duration: number };

/** Decode a PCM/float WAV file in pure JavaScript (no AudioContext needed). */
export function parseWavPcm(input: Uint8Array | ArrayBuffer): DecodedPcm | null {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.length < 44) return null;
  const text = (at: number, len: number) => String.fromCharCode(...bytes.subarray(at, at + len));
  if (text(0, 4) !== 'RIFF' || text(8, 4) !== 'WAVE') return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let format = 1;
  let channels = 1;
  let sampleRate = 44100;
  let bits = 16;
  let dataStart = -1;
  let dataLen = 0;
  while (offset + 8 <= bytes.length) {
    const id = text(offset, 4);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ' && body + 16 <= bytes.length) {
      format = view.getUint16(body, true);
      channels = Math.max(1, view.getUint16(body + 2, true));
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      dataStart = body;
      dataLen = Math.min(size, bytes.length - body);
      break;
    }
    offset = body + size + (size % 2);
  }
  if (dataStart < 0 || !dataLen || sampleRate <= 0 || channels <= 0) return null;
  if (format !== 1 && format !== 3) return null;
  if (![8, 16, 24, 32].includes(bits)) return null;
  const bytesPerSample = bits / 8;
  const frames = Math.floor(dataLen / (bytesPerSample * channels));
  if (frames <= 0) return null;
  const outChannels = Math.min(2, channels);
  const result: Float32Array[] = Array.from({ length: outChannels }, () => new Float32Array(frames));
  for (let frame = 0; frame < frames; frame += 1) {
    for (let ch = 0; ch < channels; ch += 1) {
      const at = dataStart + (frame * channels + ch) * bytesPerSample;
      if (at + bytesPerSample > bytes.length) break;
      let value = 0;
      if (format === 3 && bits === 32) {
        value = view.getFloat32(at, true);
      } else if (bits === 8) {
        value = (bytes[at] - 128) / 128;
      } else if (bits === 16) {
        value = view.getInt16(at, true) / 32768;
      } else if (bits === 24) {
        let v = bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
        if (v & 0x800000) v |= ~0xffffff;
        value = v / 8388608;
      } else if (bits === 32) {
        value = view.getInt32(at, true) / 2147483648;
      }
      if (ch < outChannels) result[ch][frame] = value;
    }
  }
  return { channels: result, sampleRate, duration: frames / sampleRate };
}

/* ---------------- Loudness + analysis ---------------- */

/** Average RMS loudness across channels: 0..1 level plus dBFS. */
export function measureLoudness(channels: Float32Array[]): { level: number; db: number } {
  if (!channels.length) return { level: 0, db: -60 };
  let sum = 0;
  let count = 0;
  for (const channel of channels) {
    const step = Math.max(1, Math.floor(channel.length / 200000));
    for (let i = 0; i < channel.length; i += step) {
      sum += channel[i] * channel[i];
      count += 1;
    }
  }
  const rms = count ? Math.sqrt(sum / count) : 0;
  const db = 20 * Math.log10(Math.max(rms, 1e-6));
  const level = Math.max(0, Math.min(1, (db + 60) / 60));
  return { level: Math.round(level * 1000) / 1000, db: Math.round(db * 10) / 10 };
}

/** Full worker analysis from decoded PCM: BPM, first beat, key, peaks and loudness. */
export function analyzeDeskPcm(channels: Float32Array[], sampleRate: number, duration: number): DeskAnalysisData {
  const result = analyzePcm(channels, sampleRate, duration);
  const loud = measureLoudness(channels);
  return {
    bpm: result.bpm,
    downbeat: result.downbeat,
    key: result.key,
    keyName: result.keyName,
    duration: result.duration,
    peaks: result.peaks,
    loudness: loud.level,
    loudnessDb: loud.db,
    analysis: result,
  };
}

export function toStoredAnalysis(hash: string, data: DeskAnalysisData): StoredDeskAnalysis {
  return {
    hash,
    cached: serializeAnalysis(data.analysis),
    loudness: data.loudness,
    loudnessDb: data.loudnessDb,
    savedAt: Date.now(),
  };
}

export type AnalysisPeaks = {
  peaks: Float32Array;
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  duration: number;
  loudness: number | null;
  loudnessDb: number | null;
};

/** Rebuild usable deck data from a stored cache record. */
export function analysisFromRecord(record: StoredDeskAnalysis | null | undefined): AnalysisPeaks | null {
  if (!record || !isCachedAnalysis(record.cached)) return null;
  const full = deserializeAnalysis(record.cached);
  return {
    peaks: full.peaks,
    bpm: full.bpm,
    downbeat: full.downbeat,
    key: full.key,
    keyName: full.keyName,
    duration: full.duration,
    loudness: record.loudness,
    loudnessDb: record.loudnessDb,
  };
}

/** Worker path for a WAV file: decode and analyse then build the cache record. */
export function analyzeWavRecord(hash: string, bytes: Uint8Array | ArrayBuffer): StoredDeskAnalysis | null {
  const pcm = parseWavPcm(bytes);
  if (!pcm) return null;
  return toStoredAnalysis(hash, analyzeDeskPcm(pcm.channels, pcm.sampleRate, pcm.duration));
}

/* ---------------- Import metadata ---------------- */

export function prepareImportMeta(input: {
  fileName: string;
  relativePath?: string;
  size: number;
  bytes: Uint8Array;
  tags?: AudioTags;
}): PreparedImportFile {
  const tags = input.tags ?? parseAudioTags(input.bytes);
  const split = splitName(input.fileName);
  const title = (tags.title || '').trim() || split.title || input.fileName.replace(/\.[a-z0-9]{1,6}$/i, '');
  const artist = (tags.artist || '').trim() || split.artist || '';
  const tagsBpm =
    typeof tags.bpm === 'number' && Number.isFinite(tags.bpm) && tags.bpm > 0 ? Math.round(tags.bpm * 10) / 10 : null;
  return {
    size: input.size,
    fileName: input.fileName,
    folderPath: folderPathFromRelative(input.relativePath || input.fileName, input.fileName),
    title,
    artist,
    ...(tags.album ? { album: tags.album } : {}),
    ...(tags.genre ? { genre: tags.genre } : {}),
    ...(tags.year ? { year: tags.year } : {}),
    tagsBpm,
    quickPeaks: quickWaveformFromBytes(input.bytes),
    artwork: pictureDataUrl(tags.picture),
  };
}

export function buildLibraryTrack(input: {
  hash: string;
  fileName: string;
  folderPath: string;
  size: number;
  title: string;
  artist: string;
  album?: string;
  genre?: string;
  year?: string;
  tagsBpm: number | null;
  artwork?: string;
  addedAt?: number;
  cached?: StoredDeskAnalysis | null;
}): LibraryTrack {
  const cached = input.cached ?? null;
  const analysis = analysisFromRecord(cached);
  return {
    id: input.hash,
    hash: input.hash,
    folderPath: input.folderPath,
    fileName: input.fileName,
    size: input.size,
    duration: analysis?.duration ?? 0,
    title: input.title || input.fileName.replace(/\.[a-z0-9]{1,6}$/i, ''),
    artist: input.artist || '',
    ...(input.album ? { album: input.album } : {}),
    ...(input.genre ? { genre: input.genre } : {}),
    ...(input.year ? { year: input.year } : {}),
    bpm: analysis?.bpm ?? input.tagsBpm ?? null,
    key: analysis?.key ?? '',
    keyName: analysis?.keyName ?? '',
    loudness: analysis?.loudness ?? null,
    loudnessDb: analysis?.loudnessDb ?? null,
    addedAt: input.addedAt ?? Date.now(),
    ...(input.artwork ? { artwork: input.artwork } : {}),
    analysed: Boolean(cached),
  };
}

/* ---------------- Import-to-deck wiring ---------------- */

export type DeckTrackLoad = {
  id: string;
  title: string;
  artist: string;
  bpm: number | null;
  key: string;
  keyName: string;
  downbeat: number;
  duration: number;
  loudnessDb: number | null;
  peaks: Float32Array | null;
};

/** Same deck patch shape for library tracks whether analysis is ready or not. */
export function buildDeckTrackLoad(track: LibraryTrack, record: StoredDeskAnalysis | null, fallbackPeaks?: Float32Array | null): DeckTrackLoad {
  const analysis = analysisFromRecord(record);
  const peaks = analysis?.peaks && analysis.peaks.length ? analysis.peaks : fallbackPeaks ?? null;
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    bpm: analysis?.bpm ?? track.bpm ?? null,
    key: analysis?.key ?? track.key ?? '',
    keyName: analysis?.keyName ?? track.keyName ?? '',
    downbeat: analysis?.downbeat ?? 0,
    duration: analysis?.duration ?? track.duration ?? 0,
    loudnessDb: analysis?.loudnessDb ?? track.loudnessDb ?? null,
    peaks,
  };
}

/** Tempo percent to match a deck BPM to the master BPM, capped at ±16%. */
export function syncTempoPercent(deckBpm: number | null | undefined, masterBpm: number | null | undefined): number | null {
  if (!deckBpm || !masterBpm || deckBpm <= 0 || masterBpm <= 0) return null;
  const percent = (masterBpm / deckBpm - 1) * 100;
  return Math.max(-16, Math.min(16, Math.round(percent * 100) / 100));
}

/* ---------------- Queue order, search, sort, totals ---------------- */

/** Analysis order: smallest files first, cached files skipped. */
export function queueAnalysisOrder(items: { id: string; hash: string; size: number }[], cachedIds: Set<string>): string[] {
  return items
    .filter((item) => !cachedIds.has(item.hash))
    .slice()
    .sort((a, b) => a.size - b.size || a.id.localeCompare(b.id))
    .map((item) => item.id);
}

export type LibrarySort = 'added' | 'title' | 'artist' | 'bpm' | 'key' | 'duration' | 'size';

export function searchLibrary(tracks: LibraryTrack[], query: string): LibraryTrack[] {
  const q = query.trim().toLowerCase();
  if (!q) return tracks;
  return tracks.filter((track) =>
    [track.title, track.artist, track.album ?? '', track.folderPath, track.fileName, track.key, track.keyName]
      .filter(Boolean)
      .some((field) => field.toLowerCase().includes(q)),
  );
}

export function sortLibrary(tracks: LibraryTrack[], sort: LibrarySort): LibraryTrack[] {
  const list = tracks.slice();
  switch (sort) {
    case 'title':
      return list.sort((a, b) => a.title.localeCompare(b.title));
    case 'artist':
      return list.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    case 'bpm':
      return list.sort((a, b) => (a.bpm ?? 9999) - (b.bpm ?? 9999) || a.title.localeCompare(b.title));
    case 'key':
      return list.sort((a, b) => (a.key || 'zz').localeCompare(b.key || 'zz') || a.title.localeCompare(b.title));
    case 'duration':
      return list.sort((a, b) => b.duration - a.duration || a.title.localeCompare(b.title));
    case 'size':
      return list.sort((a, b) => b.size - a.size || a.title.localeCompare(b.title));
    case 'added':
    default:
      return list.sort((a, b) => b.addedAt - a.addedAt || a.title.localeCompare(b.title));
  }
}

export function libraryTotals(tracks: LibraryTrack[]): { count: number; totalBytes: number; totalDuration: number } {
  let totalBytes = 0;
  let totalDuration = 0;
  for (const track of tracks) {
    totalBytes += track.size || 0;
    totalDuration += track.duration || 0;
  }
  return { count: tracks.length, totalBytes, totalDuration };
}
