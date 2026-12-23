import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildDeckTrackLoad,
  hashBytes,
  isDeskAudioFile,
  prepareImportMeta,
  type DeckTrackLoad,
  type ImportFileEntry,
  type LibraryTrack,
  type PreparedImportFile,
  type StoredDeskAnalysis,
} from '../shared/deskLibrary.ts';
import { quickWaveformFromBytes } from '../shared/quickWaveform.ts';
import { createLibraryStore, type LibraryStore } from './deskLibrary.ts';
import { DeskAnalysisQueue } from './deskAnalysisClient.ts';

export type LibraryProgress = {
  phase: 'reading' | 'analysing' | '';
  done: number;
  total: number;
  title: string;
};

export type DeckLibraryTrackData = DeckTrackLoad & { url: string };

export type UseDeskLibrary = {
  ready: boolean;
  persistent: boolean;
  analysisSupported: boolean;
  notice: string;
  tracks: LibraryTrack[];
  progress: LibraryProgress;
  importFiles: (entries: ImportFileEntry[]) => Promise<void>;
  removeTrack: (id: string) => Promise<void>;
  clearLibrary: () => Promise<void>;
  getTrackForDeck: (track: LibraryTrack) => Promise<DeckLibraryTrackData | null>;
};

type Options = {
  onAnalysisReady?: (track: LibraryTrack, record: StoredDeskAnalysis) => void;
};

const EMPTY_PROGRESS: LibraryProgress = { phase: '', done: 0, total: 0, title: '' };

export function useDeskLibrary(options: Options = {}): UseDeskLibrary {
  const onAnalysisReadyRef = useRef(options.onAnalysisReady);
  onAnalysisReadyRef.current = options.onAnalysisReady;

  const [ready, setReady] = useState(false);
  const [persistent, setPersistent] = useState(true);
  const [workerSupported, setWorkerSupported] = useState(true);
  const [tracks, setTracks] = useState<LibraryTrack[]>([]);
  const [progress, setProgress] = useState<LibraryProgress>(EMPTY_PROGRESS);

  const storeRef = useRef<LibraryStore | null>(null);
  const queueRef = useRef<DeskAnalysisQueue | null>(null);
  const urlsRef = useRef<Map<string, string>>(new Map());
  const quickPeaksRef = useRef<Map<string, Float32Array>>(new Map());
  const recordCacheRef = useRef<Map<string, StoredDeskAnalysis>>(new Map());

  useEffect(() => {
    let cancelled = false;
    const { store, persistent: hasIdb } = createLibraryStore();
    const hasWorker = typeof Worker !== 'undefined';
    const analysisOk = hasIdb && hasWorker;
    storeRef.current = store;
    setPersistent(hasIdb);
    setWorkerSupported(hasWorker);

    if (analysisOk) {
      const queue = new DeskAnalysisQueue({
        store,
        onProgress: (p) => {
          if (cancelled) return;
          setProgress((prev) => {
            if (!p.active) {
              return prev.phase === 'analysing' ? EMPTY_PROGRESS : prev;
            }
            return { phase: 'analysing', done: p.done, total: p.total, title: p.title };
          });
        },
        onResult: (record) => {
          if (cancelled) return;
          recordCacheRef.current.set(record.hash, record);
          void store.applyAnalysis(record.hash, record).then((updated) => {
            if (cancelled || !updated) return;
            setTracks((prev) => prev.map((track) => (track.id === updated.id ? updated : track)));
            onAnalysisReadyRef.current?.(updated, record);
          });
        },
        onError: () => {
          /* Keep the track playable; BPM and key stay blank for this file. */
        },
      });
      queueRef.current = queue;
    }

    void store
      .listTracks()
      .then((list) => {
        if (cancelled) return;
        setTracks(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });

    return () => {
      cancelled = true;
      queueRef.current?.destroy();
      queueRef.current = null;
    };
  }, []);

  useEffect(
    () => () => {
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current.clear();
    },
    [],
  );

  const prepareEntry = useCallback(async (entry: ImportFileEntry): Promise<PreparedImportFile & { hash: string }> => {
    const file = entry.file;
    const relativePath = entry.path || (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    if (queueRef.current) return queueRef.current.hashFile(file, relativePath);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = await hashBytes(bytes);
    const meta = prepareImportMeta({ fileName: file.name || 'Track', relativePath, size: file.size || bytes.length, bytes });
    return { hash, ...meta };
  }, []);

  const importFiles = useCallback(
    async (entries: ImportFileEntry[]) => {
      const store = storeRef.current;
      if (!store) return;
      const files = entries.filter((entry) => isDeskAudioFile(entry.file.name, entry.file.type));
      if (!files.length) return;

      setProgress({ phase: 'reading', done: 0, total: files.length, title: '' });
      const pending: { id: string; hash: string; size: number; title: string }[] = [];

      for (let i = 0; i < files.length; i += 1) {
        const entry = files[i];
        try {
          const prepared = await prepareEntry(entry);
          const result = await store.importTrack({
            hash: prepared.hash,
            fileName: prepared.fileName,
            folderPath: prepared.folderPath,
            size: prepared.size || entry.file.size,
            title: prepared.title,
            artist: prepared.artist,
            album: prepared.album,
            genre: prepared.genre,
            year: prepared.year,
            tagsBpm: prepared.tagsBpm,
            artwork: prepared.artwork,
            blob: entry.file,
          });
          quickPeaksRef.current.set(result.track.id, prepared.quickPeaks);
          if (result.cached) {
            const record = await store.cachedAnalysis(prepared.hash);
            if (record) recordCacheRef.current.set(prepared.hash, record);
          } else if (queueRef.current) {
            pending.push({ id: result.track.id, hash: prepared.hash, size: prepared.size || entry.file.size, title: result.track.title });
          }
          setTracks((prev) => [result.track, ...prev.filter((track) => track.id !== result.track.id)]);
        } catch (error) {
          console.warn('Could not import', entry.file.name, error);
        }
        setProgress({ phase: 'reading', done: i + 1, total: files.length, title: '' });
      }

      setProgress(EMPTY_PROGRESS);
      if (pending.length && queueRef.current) {
        setProgress({ phase: 'analysing', done: 0, total: pending.length, title: '' });
        queueRef.current.enqueue(pending);
      }
    },
    [prepareEntry],
  );

  const getTrackForDeck = useCallback(async (track: LibraryTrack): Promise<DeckLibraryTrackData | null> => {
    const store = storeRef.current;
    if (!store) return null;
    let record = recordCacheRef.current.get(track.hash) ?? null;
    if (!record) {
      record = await store.cachedAnalysis(track.hash).catch(() => null);
      if (record) recordCacheRef.current.set(track.hash, record);
    }
    let url = urlsRef.current.get(track.id);
    if (!url) {
      const blob = await store.getAudio(track.id).catch(() => null);
      if (!blob) return null;
      url = URL.createObjectURL(blob);
      urlsRef.current.set(track.id, url);
    }
    let quick = quickPeaksRef.current.get(track.id) ?? null;
    if (!quick && !record) {
      const blob = await store.getAudio(track.id).catch(() => null);
      if (blob) {
        try {
          quick = quickWaveformFromBytes(new Uint8Array(await blob.arrayBuffer()));
          quickPeaksRef.current.set(track.id, quick);
        } catch {
          /* waveform stays empty until analysis finishes */
        }
      }
    }
    const load = buildDeckTrackLoad(track, record, quick);
    return { url, ...load };
  }, []);

  const removeTrack = useCallback(async (id: string) => {
    await storeRef.current?.removeTrack(id).catch(() => undefined);
    quickPeaksRef.current.delete(id);
    setTracks((prev) => prev.filter((track) => track.id !== id));
  }, []);

  const clearLibrary = useCallback(async () => {
    await storeRef.current?.clear().catch(() => undefined);
    quickPeaksRef.current.clear();
    recordCacheRef.current.clear();
    setTracks([]);
  }, []);

  const analysisSupported = persistent && workerSupported;
  const messages: string[] = [];
  if (!persistent) {
    messages.push(
      'This browser has no IndexedDB. The library works for this session only and closes with the tab. Decks, files from disk and mixing still work.',
    );
  }
  if (!workerSupported) {
    messages.push(
      'This browser cannot run background analysis. Import, decks and mixing still work; BPM and key stay blank.',
    );
  }

  return {
    ready,
    persistent,
    analysisSupported,
    notice: messages.join(' '),
    tracks,
    progress,
    importFiles,
    removeTrack,
    clearLibrary,
    getTrackForDeck,
  };
}
