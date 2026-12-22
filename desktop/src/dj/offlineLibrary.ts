/**
 * Local DJ collection storage. Audio file blobs, analysis, hot cues, and crates
 * stay on this computer so the DJ desk works with no internet connection.
 */

const DB_NAME = 'freq-dj-library';
const STORE = 'tracks';
const CRATES_KEY = 'freq.dj.crates';
const CRATE_ID_KEY = 'freq.dj.crate';
const PREPARE_KEY = 'freq.dj.prepare';

export type OfflineCue = { time: number; color: string } | null;

export type OfflineTrackMeta = {
  id: string;
  name: string;
  artist: string;
  title: string;
  bpm: number | null;
  key: string | null;
  keyName: string | null;
  duration: number | null;
  downbeat: number;
  analyzing: boolean;
  peaks: number[] | null;
  low: number[] | null;
  mid: number[] | null;
  high: number[] | null;
  hotCues: OfflineCue[];
  memory: number[];
  rating?: number;
  updatedAt: number;
};

export type OfflineTrackRecord = { meta: OfflineTrackMeta; blob: Blob };

export type OfflineCrate = { id: string; name: string; trackIds: string[] };

function dbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!dbAvailable()) return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'meta.id' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

export async function loadOfflineTracks(): Promise<OfflineTrackRecord[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const tx = db.transaction(STORE, 'readonly');
    const rows = (await requestResult(tx.objectStore(STORE).getAll())) as OfflineTrackRecord[] | null;
    if (!Array.isArray(rows)) return [];
    return rows.filter((row) => row && row.meta && row.blob instanceof Blob);
  } catch {
    return [];
  }
}

export async function storeOfflineTrack(record: OfflineTrackRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    await transactionDone(tx);
  } catch {
    /* storage full or blocked */
  }
}

/** Update metadata and analysis without touching the saved audio blob. */
export async function saveOfflineMeta(meta: OfflineTrackMeta): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const existing = (await requestResult(store.get(meta.id))) as OfflineTrackRecord | undefined;
    if (!existing || !existing.blob) {
      tx.abort();
      return;
    }
    store.put({ meta, blob: existing.blob });
    await transactionDone(tx);
  } catch {
    /* storage full or blocked */
  }
}

export async function deleteOfflineTrack(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    await transactionDone(tx);
  } catch {
    /* ignored */
  }
}

function readList<T>(key: string, check: (value: unknown) => T | null): T[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map(check).filter((item): item is T => item !== null);
  } catch {
    return [];
  }
}

export function readOfflineCrates(): OfflineCrate[] {
  return readList<OfflineCrate>(CRATES_KEY, (value) => {
    if (!value || typeof value !== 'object') return null;
    const item = value as Partial<OfflineCrate>;
    if (typeof item.id !== 'string' || typeof item.name !== 'string') return null;
    const trackIds = Array.isArray(item.trackIds) ? item.trackIds.filter((id): id is string => typeof id === 'string') : [];
    return { id: item.id.slice(0, 80), name: item.name.slice(0, 80), trackIds };
  });
}

export function writeOfflineCrates(crates: OfflineCrate[]): void {
  try {
    localStorage.setItem(CRATES_KEY, JSON.stringify(crates.map((crate) => ({
      id: crate.id,
      name: crate.name,
      trackIds: crate.trackIds.slice(0, 5000),
    }))));
  } catch {
    /* private mode */
  }
}

export function readOfflineCrateId(): string {
  try {
    return localStorage.getItem(CRATE_ID_KEY) || 'all';
  } catch {
    return 'all';
  }
}

export function writeOfflineCrateId(id: string): void {
  try {
    localStorage.setItem(CRATE_ID_KEY, id);
  } catch {
    /* private mode */
  }
}

export function readOfflinePrepare(): string[] {
  return readList<string>(PREPARE_KEY, (value) => (typeof value === 'string' ? value : null));
}

export function writeOfflinePrepare(ids: string[]): void {
  try {
    localStorage.setItem(PREPARE_KEY, JSON.stringify(ids.slice(0, 2000)));
  } catch {
    /* private mode */
  }
}
