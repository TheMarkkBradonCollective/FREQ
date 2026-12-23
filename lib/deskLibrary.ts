/**
 * Browser desk library store: IndexedDB adapter plus an in-memory fallback.
 * Works in the page, in the analysis worker and in Node tests (memory backend).
 */
import { isCachedAnalysis } from '../shared/analysisCacheFormat.ts';
import {
  buildLibraryTrack,
  hashBytes,
  prepareImportMeta,
  type ImportFileEntry,
  type LibraryTrack,
  type PreparedImportFile,
  type StoredDeskAnalysis,
} from '../shared/deskLibrary.ts';
import { parseAudioTags } from '../shared/audioTags.ts';

export type LibraryBackend = {
  getAllTracks(): Promise<LibraryTrack[]>;
  putTrack(track: LibraryTrack): Promise<void>;
  deleteTrack(id: string): Promise<void>;
  getAudio(id: string): Promise<Blob | null>;
  putAudio(id: string, blob: Blob): Promise<void>;
  deleteAudio(id: string): Promise<void>;
  getAnalysis(hash: string): Promise<StoredDeskAnalysis | null>;
  putAnalysis(record: StoredDeskAnalysis): Promise<void>;
  deleteAnalysis(hash: string): Promise<void>;
  clearAll(): Promise<void>;
};

const DB_NAME = 'freq-desk-library';
const DB_VERSION = 1;
const TRACKS = 'tracks';
const AUDIO = 'audio';
const ANALYSIS = 'analysis';

export function indexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function idbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

/** Stores audio files, track metadata and analysis cache in IndexedDB. */
export class IdbLibraryBackend implements LibraryBackend {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(TRACKS)) {
            const store = db.createObjectStore(TRACKS, { keyPath: 'id' });
            store.createIndex('hash', 'hash', { unique: false });
          }
          if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(ANALYSIS)) db.createObjectStore(ANALYSIS, { keyPath: 'hash' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Could not open the library database'));
      });
    }
    return this.dbPromise;
  }

  async getAllTracks(): Promise<LibraryTrack[]> {
    const db = await this.db();
    return idbRequest(db.transaction(TRACKS, 'readonly').objectStore(TRACKS).getAll() as IDBRequest<LibraryTrack[]>);
  }

  async putTrack(track: LibraryTrack): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(TRACKS, 'readwrite');
    tx.objectStore(TRACKS).put(track);
    await transactionDone(tx);
  }

  async deleteTrack(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(TRACKS, 'readwrite');
    tx.objectStore(TRACKS).delete(id);
    await transactionDone(tx);
  }

  async getAudio(id: string): Promise<Blob | null> {
    const db = await this.db();
    const row = await idbRequest(db.transaction(AUDIO, 'readonly').objectStore(AUDIO).get(id) as IDBRequest<{ id: string; blob: Blob } | undefined>);
    return row?.blob ?? null;
  }

  async putAudio(id: string, blob: Blob): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(AUDIO, 'readwrite');
    tx.objectStore(AUDIO).put({ id, blob });
    await transactionDone(tx);
  }

  async deleteAudio(id: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(AUDIO, 'readwrite');
    tx.objectStore(AUDIO).delete(id);
    await transactionDone(tx);
  }

  async getAnalysis(hash: string): Promise<StoredDeskAnalysis | null> {
    const db = await this.db();
    const row = await idbRequest(db.transaction(ANALYSIS, 'readonly').objectStore(ANALYSIS).get(hash) as IDBRequest<StoredDeskAnalysis | undefined>);
    if (!row || !isCachedAnalysis(row.cached)) return null;
    return row;
  }

  async putAnalysis(record: StoredDeskAnalysis): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(ANALYSIS, 'readwrite');
    tx.objectStore(ANALYSIS).put(record);
    await transactionDone(tx);
  }

  async deleteAnalysis(hash: string): Promise<void> {
    const db = await this.db();
    const tx = db.transaction(ANALYSIS, 'readwrite');
    tx.objectStore(ANALYSIS).delete(hash);
    await transactionDone(tx);
  }

  async clearAll(): Promise<void> {
    const db = await this.db();
    const tx = db.transaction([TRACKS, AUDIO, ANALYSIS], 'readwrite');
    tx.objectStore(TRACKS).clear();
    tx.objectStore(AUDIO).clear();
    tx.objectStore(ANALYSIS).clear();
    await transactionDone(tx);
  }
}

/** Session-only backend when IndexedDB is missing (private modes, old browsers). */
export class MemoryLibraryBackend implements LibraryBackend {
  private tracks = new Map<string, LibraryTrack>();
  private audio = new Map<string, Blob>();
  private analysis = new Map<string, StoredDeskAnalysis>();

  async getAllTracks(): Promise<LibraryTrack[]> {
    return Array.from(this.tracks.values());
  }
  async putTrack(track: LibraryTrack): Promise<void> {
    this.tracks.set(track.id, { ...track });
  }
  async deleteTrack(id: string): Promise<void> {
    this.tracks.delete(id);
  }
  async getAudio(id: string): Promise<Blob | null> {
    return this.audio.get(id) ?? null;
  }
  async putAudio(id: string, blob: Blob): Promise<void> {
    this.audio.set(id, blob);
  }
  async deleteAudio(id: string): Promise<void> {
    this.audio.delete(id);
  }
  async getAnalysis(hash: string): Promise<StoredDeskAnalysis | null> {
    const row = this.analysis.get(hash);
    return row && isCachedAnalysis(row.cached) ? row : null;
  }
  async putAnalysis(record: StoredDeskAnalysis): Promise<void> {
    this.analysis.set(record.hash, record);
  }
  async deleteAnalysis(hash: string): Promise<void> {
    this.analysis.delete(hash);
  }
  async clearAll(): Promise<void> {
    this.tracks.clear();
    this.audio.clear();
    this.analysis.clear();
  }
}

export type ImportTrackInput = {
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
  blob: Blob;
  addedAt?: number;
};

export type ImportTrackResult = { track: LibraryTrack; cached: boolean };

/** High-level store over any backend: import with cache hit, list, remove, clear. */
export class LibraryStore {
  readonly backend: LibraryBackend;

  constructor(backend: LibraryBackend) {
    this.backend = backend;
  }

  async listTracks(): Promise<LibraryTrack[]> {
    const all = await this.backend.getAllTracks();
    return all.slice().sort((a, b) => b.addedAt - a.addedAt);
  }

  async cachedAnalysis(hash: string): Promise<StoredDeskAnalysis | null> {
    const record = await this.backend.getAnalysis(hash);
    if (!record || !isCachedAnalysis(record.cached)) return null;
    return record;
  }

  async cacheAnalysis(record: StoredDeskAnalysis): Promise<void> {
    await this.backend.putAnalysis(record);
  }

  /** Save the audio and metadata; reuse cached analysis when the hash was seen before. */
  async importTrack(input: ImportTrackInput): Promise<ImportTrackResult> {
    const cached = await this.cachedAnalysis(input.hash);
    const track = buildLibraryTrack({
      hash: input.hash,
      fileName: input.fileName,
      folderPath: input.folderPath,
      size: input.size,
      title: input.title,
      artist: input.artist,
      album: input.album,
      genre: input.genre,
      year: input.year,
      tagsBpm: input.tagsBpm,
      artwork: input.artwork,
      addedAt: input.addedAt,
      cached,
    });
    await this.backend.putTrack(track);
    await this.backend.putAudio(track.id, input.blob);
    return { track, cached: Boolean(cached) };
  }

  /** Attach analysis results to a saved track record. */
  async applyAnalysis(id: string, record: StoredDeskAnalysis): Promise<LibraryTrack | null> {
    const all = await this.backend.getAllTracks();
    const current = all.find((track) => track.id === id);
    if (!current) return null;
    const next: LibraryTrack = {
      ...current,
      duration: record.cached.duration || current.duration,
      bpm: record.cached.bpm,
      key: record.cached.key,
      keyName: record.cached.keyName,
      loudness: record.loudness,
      loudnessDb: record.loudnessDb,
      analysed: true,
    };
    await this.backend.putTrack(next);
    return next;
  }

  async getAudio(id: string): Promise<Blob | null> {
    return this.backend.getAudio(id);
  }

  async removeTrack(id: string): Promise<void> {
    await this.backend.deleteTrack(id);
    await this.backend.deleteAudio(id);
    // Analysis cache stays keyed by hash so a re-import of the same file is instant.
  }

  async clear(): Promise<void> {
    await this.backend.clearAll();
  }
}

export function createLibraryStore(): { store: LibraryStore; persistent: boolean } {
  const persistent = indexedDbAvailable();
  return {
    store: new LibraryStore(persistent ? new IdbLibraryBackend() : new MemoryLibraryBackend()),
    persistent,
  };
}

/** Prepare one file off the main thread input: hash, tags, quick waveform and artwork. */
export async function prepareFileFromBytes(entry: ImportFileEntry, bytes: Uint8Array): Promise<PreparedImportFile & { hash: string }> {
  const hash = await hashBytes(bytes);
  const tags = parseAudioTags(bytes);
  const fileName = entry.file.name || 'Track';
  const relativePath = entry.path || (entry.file as File & { webkitRelativePath?: string }).webkitRelativePath || fileName;
  const meta = prepareImportMeta({ fileName, relativePath, size: entry.file.size || bytes.length, bytes, tags });
  return { hash, ...meta };
}
