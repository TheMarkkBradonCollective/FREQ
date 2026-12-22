/**
 * Renderer side of the music folder feature.
 *
 * The Electron main process does the real file work (folder picker dialog,
 * scanning, `.freq/library.json`, drive search). The browser preview has no
 * file access, so the Library tab falls back to a folder input and keeps the
 * library on this computer.
 */
import {
  LIBRARY_SCHEMA,
  LIBRARY_VERSION,
  emptyPortable,
  folderLabel,
  type PortableLibrary,
  type ScannedFile,
} from '../../../shared/libraryFile';

export type OpenedFolderPayload = {
  folder: string;
  hasLibrary: boolean;
  library: PortableLibrary;
  files: ScannedFile[];
  added: string[];
  missing: string[];
  created: boolean;
};

export type LibraryCandidate = { folder: string; updatedAt: number; trackCount: number };

export type ReconnectPayload = {
  folder: string | null;
  moved: boolean;
  library: PortableLibrary | null;
  files: ScannedFile[];
  notice: string;
  candidates: LibraryCandidate[];
  error?: string;
};

export type WritePayload = { ok: true; file: string } | { ok: false; error: string };
export type ReadFilePayload = { data: Uint8Array } | { error: string };

export type FolderBridge = {
  pickFolder: () => Promise<{ canceled: true } | { canceled: false; opened: OpenedFolderPayload | { error: string } }>;
  openFolder: (folder: string) => Promise<OpenedFolderPayload | { error: string }>;
  rescan: (folder: string) => Promise<OpenedFolderPayload | { error: string }>;
  reconnect: (folder: string | null) => Promise<ReconnectPayload>;
  write: (folder: string, library: PortableLibrary) => Promise<WritePayload>;
  readFile: (folder: string, relPath: string) => Promise<ReadFilePayload>;
};

export type FolderOffer = {
  folder: string;
  name: string;
  library: PortableLibrary;
  files: ScannedFile[];
  trackCount: number;
  updatedAt: number;
};

export type FolderState = {
  /** True when a folder is chosen and its songs are in the library. */
  active: boolean;
  /** Full path on Electron, or the folder name in the browser fallback. */
  folder: string;
  name: string;
  /** True when `.freq/library.json` is saved beside the songs. */
  portable: boolean;
  trackCount: number;
  savedAt: number | null;
  notice: string;
  error: string;
  busy: boolean;
};

export const EMPTY_FOLDER_STATE: FolderState = {
  active: false,
  folder: '',
  name: '',
  portable: false,
  trackCount: 0,
  savedAt: null,
  notice: '',
  error: '',
  busy: false,
};

const SAVED_FOLDER_KEY = 'freq.music.folder';

/** The Electron bridge, or null in the browser preview. */
export function folderBridge(): FolderBridge | null {
  if (typeof window === 'undefined') return null;
  const library = window.freqStream?.freqLibrary as unknown as FolderBridge | undefined;
  return library && typeof library.pickFolder === 'function' ? library : null;
}

export function readSavedMusicFolder(): string {
  try {
    return localStorage.getItem(SAVED_FOLDER_KEY) || '';
  } catch {
    return '';
  }
}

export function writeSavedMusicFolder(folder: string): void {
  try {
    if (folder) localStorage.setItem(SAVED_FOLDER_KEY, folder);
    else localStorage.removeItem(SAVED_FOLDER_KEY);
  } catch {
    /* private mode */
  }
}

export function plainMimeFor(name: string): string {
  const ext = name.toLowerCase().split('.').pop() || '';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'flac') return 'audio/flac';
  if (ext === 'ogg') return 'audio/ogg';
  if (ext === 'aac' || ext === 'm4a') return 'audio/mp4';
  if (ext === 'aif' || ext === 'aiff') return 'audio/aiff';
  return 'application/octet-stream';
}

export function savedTimeLabel(at: number | null): string {
  if (!at) return '';
  try {
    return new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export { LIBRARY_SCHEMA, LIBRARY_VERSION, emptyPortable, folderLabel };
