import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decksForCount, describeHardware, readSavedDeckCount, writeSavedDeckCount } from '../dj/decks';
import type { MidiEdge } from '../dj/midi';
import { noteControllerActivity } from '../controllerActivity';
import { relativeDelta } from '../dj/controllerMap';
import { compatibleKeys, formatDuration, jumpBeats, quantizeTime, splitName } from '../dj/theory';
import { readMics, setMicLevel } from '../mics';
import {
  getRoutingState,
  setCueLevel as setRoutingCueLevel,
  setCueMix as setRoutingCueMix,
  setMasterCue as setRoutingMasterCue,
  setSplitCue as setRoutingSplitCue,
  useAudioRouting,
} from '../audioRoutingStore';
import {
  deleteOfflineTrack,
  loadOfflineTracks,
  readOfflineCrateId,
  readOfflineCrates,
  readOfflinePrepare,
  saveOfflineMeta,
  storeOfflineTrack,
  writeOfflineCrateId,
  writeOfflineCrates,
  writeOfflinePrepare,
  type OfflineTrackMeta,
} from '../dj/offlineLibrary';
import {
  applyScan,
  emptyPortable,
  mergeLibraries,
  packWave,
  unpackWave,
  type PortableLibrary,
  type PortableTrack,
} from '../../../shared/libraryFile';
import {
  EMPTY_FOLDER_STATE,
  folderBridge,
  folderLabel,
  plainMimeFor,
  readSavedMusicFolder,
  writeSavedMusicFolder,
  type FolderOffer,
  type FolderState,
  type OpenedFolderPayload,
} from '../dj/musicFolder';
import type { CrossCurve, DeckId, FxType, StudioEngine, XfAssign } from '../studioEngine';
import type { WavePyramid } from '../../../shared/waveformPyramid';
import { quickWaveformFromBytes } from '../../../shared/quickWaveform';
import type { TrackAnalysis } from '../../../shared/audioAnalyzer';
import { requestTrackAnalysis } from '../dj/trackAnalysis';
import { setAnalysisPaused } from '../dj/analysisClient';
import { isLiteMode } from '../perf';
import { artworkFromBytes, generatedArtwork, readFileArtwork, type ArtworkPalette, type TrackArtwork } from '../dj/artwork';
import { PAD_CUE_COLORS, PAD_FX_KINDS } from '../dj/padStyle';
import { isDeckLockedNow, subscribeTeamStore } from '../team/teamStore';
import type { DeckSessionCapture, DeskSessionCapture } from '../sessionStore';

export type { DeckId };

export type PadMode = 'cue' | 'loop' | 'jump' | 'fx' | 'sample' | 'roller' | 'key';
export const PAD_MODE_ORDER: PadMode[] = ['cue', 'loop', 'jump', 'fx', 'sample', 'roller', 'key'];
export const PAD_LOOP_BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const PAD_JUMPS = [-16, -8, -4, -1, 1, 4, 8, 16];
export const PAD_KEYS = [-3, -2, -1, 0, 1, 2, 3, 4];
const PAD_FX_TYPES: FxType[] = [...PAD_FX_KINDS];
const FX_BEAT_OPTIONS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const PAD_MODE_LOOKUP: Record<string, PadMode> = {
  cue: 'cue', loop: 'loop', jump: 'jump', fx: 'fx', sample: 'sample', sampler: 'sample', roller: 'roller', key: 'key',
};
export const DECKS: DeckId[] = ['A', 'B', 'C', 'D'];
export const DECK_COLOR: Record<DeckId, string> = { A: '#adc899', B: '#8fae7b', C: '#8fae7b', D: '#dbe6d3' };
export const HOT_COLORS: string[] = [...PAD_CUE_COLORS];

export type HotCue = { time: number; color: string } | null;
export type Track = {
  id: string;
  name: string;
  url: string;
  artist: string;
  title: string;
  bpm: number | null;
  key: string | null;
  keyName: string | null;
  duration: number | null;
  downbeat: number;
  analyzing: boolean;
  low: Float32Array | null;
  mid: Float32Array | null;
  high: Float32Array | null;
  peaks: Float32Array | null;
  hotCues: HotCue[];
  memory: number[];
  /** User rating 0..5, stored with the local track metadata. */
  rating: number;
  /** Read/play error for this file, if any. */
  error?: string;
  /** Relative path inside the chosen music folder, when the song comes from it. */
  relPath?: string;
  /** File size in bytes, when the music folder scan gave it to us. */
  size?: number;
  /** Cover art URL (embedded tag or folder image). */
  coverUrl?: string;
  /** Artwork colour palette for the tile, deck backdrop and waveform tint. */
  artPalette?: ArtworkPalette | null;
  /** Fallback tile initials when there is no cover art. */
  artInitials?: string;
  /** Multi-resolution waveform pyramid from the analysis worker. */
  pyramid?: WavePyramid | null;
  /** Instant rough waveform shown while full analysis runs. */
  quickWave?: Float32Array | null;
  /** File modified time for the disk analysis cache key. */
  mtimeMs?: number;
};
export type LoopSpan = { inn: number; out: number; beats: number | null };
export type HistoryEntry = { id: string; trackId: string; title: string; deck: DeckId; at: number };
export type Crate = { id: string; name: string; trackIds: string[] };
type Eq = { hi: number; mid: number; low: number };
type DeckState = {
  title: string;
  url: string | null;
  trackId: string | null;
  peaks: Float32Array | null;
  quickWave: Float32Array | null;
  low: Float32Array | null;
  mid: Float32Array | null;
  high: Float32Array | null;
  pyramid: WavePyramid | null;
  coverUrl: string;
  artPalette: ArtworkPalette | null;
  artInitials: string;
  loading: boolean;
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  error: string;
};

const EMPTY_DECK: DeckState = {
  title: 'Empty',
  url: null,
  trackId: null,
  peaks: null,
  quickWave: null,
  low: null,
  mid: null,
  high: null,
  pyramid: null,
  coverUrl: '',
  artPalette: null,
  artInitials: '',
  loading: false,
  bpm: 0,
  downbeat: 0,
  key: '',
  keyName: '',
  error: '',
};

function blankCues(): HotCue[] {
  return Array.from({ length: 8 }, () => null);
}

/** Metadata saved with the local audio blob for offline use. */
function toOfflineMeta(track: Track): OfflineTrackMeta {
  return {
    id: track.id,
    name: track.name,
    artist: track.artist,
    title: track.title,
    bpm: track.bpm,
    key: track.key,
    keyName: track.keyName,
    duration: track.duration,
    downbeat: track.downbeat,
    analyzing: track.analyzing,
    peaks: track.peaks ? Array.from(track.peaks) : null,
    low: track.low ? Array.from(track.low) : null,
    mid: track.mid ? Array.from(track.mid) : null,
    high: track.high ? Array.from(track.high) : null,
    hotCues: track.hotCues.map((cue) => (cue ? { time: cue.time, color: cue.color } : null)),
    memory: track.memory.slice(),
    rating: track.rating,
    updatedAt: Date.now(),
  };
}

function mod(value: number, size: number) {
  return ((value % size) + size) % size;
}

function numOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

const AUDIO = /\.(mp3|wav|aac|m4a|flac|ogg|aiff?)$/i;

export function useDesk(engine: StudioEngine, decksLive = true) {
  const [library, setLibrary] = useState<Track[]>([]);
  const [decks, setDecks] = useState<Record<DeckId, DeckState>>({ A: { ...EMPTY_DECK }, B: { ...EMPTY_DECK }, C: { ...EMPTY_DECK }, D: { ...EMPTY_DECK } });
  const [pitch, setPitch] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 });
  const [pitchRange, setPitchRangeState] = useState<6 | 8 | 10 | 16 | 50>(8);
  const [fader, setFader] = useState<Record<DeckId, number>>({ A: 1, B: 1, C: 0, D: 0 });
  const [deckCount, setDeckCountState] = useState(readSavedDeckCount);
  const [hardwareLabel, setHardwareLabel] = useState('');
  const deckCountRef = useRef(deckCount);
  deckCountRef.current = deckCount;
  const laptopCountRef = useRef(deckCount);
  const hardwareKey = useRef('');
  const hardwareNames = useRef<{ midi: string[]; devices: string[] }>({ midi: [], devices: [] });
  const activeDecks = decksForCount(deckCount);
  // Channel team deck locks: if this signed-in user is not the holder, stop any audio already playing.
  useEffect(() => subscribeTeamStore(() => {
    for (const deck of ['A', 'B'] as const) {
      if (isDeckLockedNow(deck) && engine.position(deck).playing) engine.pause(deck);
    }
  }), [engine]);
  const [trim, setTrim] = useState<Record<DeckId, number>>({ A: 1, B: 1, C: 1, D: 1 });
  const [eq, setEq] = useState<Record<DeckId, Eq>>({
    A: { hi: 0.5, mid: 0.5, low: 0.5 },
    B: { hi: 0.5, mid: 0.5, low: 0.5 },
    C: { hi: 0.5, mid: 0.5, low: 0.5 },
    D: { hi: 0.5, mid: 0.5, low: 0.5 },
  });
  const [filter, setFilter] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 });
  const [assign, setAssign] = useState<Record<DeckId, XfAssign>>({ A: 'A', B: 'B', C: 'THRU', D: 'THRU' });
  const [cross, setCross] = useState(0.5);
  const [curve, setCurve] = useState<CrossCurve>('smooth');
  const [master, setMaster] = useState(1);
  const [micOn, setMicOn] = useState(false);
  const [micGain, setMicGain] = useState(0.8);
  const [hotCues, setHotCues] = useState<Record<DeckId, HotCue[]>>({ A: blankCues(), B: blankCues(), C: blankCues(), D: blankCues() });
  const [memory, setMemory] = useState<Record<DeckId, number[]>>({ A: [], B: [], C: [], D: [] });
  const [cuePoint, setCuePoint] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 });
  const [loops, setLoops] = useState<Record<DeckId, LoopSpan | null>>({ A: null, B: null, C: null, D: null });
  const [slip, setSlip] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false });
  const [sync, setSync] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false });
  const [masterDeck, setMasterDeck] = useState<DeckId | null>(null);
  const [keyLock, setKeyLock] = useState<Record<DeckId, boolean>>({ A: true, B: true, C: true, D: true });
  const [semitones, setSemitones] = useState<Record<DeckId, number>>({ A: 0, B: 0, C: 0, D: 0 });
  const [quantize, setQuantize] = useState(true);
  const [pfl, setPfl] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false });
  const [fxOn, setFxOn] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false });
  const [fxHold, setFxHold] = useState<Record<DeckId, boolean>>({ A: false, B: false, C: false, D: false });
  const [fxType, setFxType] = useState<FxType>('echo');
  const [fxBeats, setFxBeats] = useState(1);
  const [fxWet, setFxWet] = useState(0.45);
  const [padModes, setPadModes] = useState<Record<DeckId, PadMode>>({ A: 'cue', B: 'cue', C: 'cue', D: 'cue' });
  // Cue mix, cue level and split cue live in the shared audio routing store so
  // on-screen controls, controller knobs and Settings always agree.
  const routing = useAudioRouting();
  const cueMix = routing.settings.cueMix;
  const cueLevel = routing.settings.cueLevel;
  const splitCue = routing.settings.splitCue;
  const setCueMix = useCallback((value: number) => setRoutingCueMix(value), []);
  const setCueLevel = useCallback((value: number) => setRoutingCueLevel(value), []);
  const setSplitCue = useCallback((on: boolean) => setRoutingSplitCue(on), []);
  const [crates, setCrates] = useState<Crate[]>(readOfflineCrates);
  const [crateId, setCrateId] = useState<string>(readOfflineCrateId);
  const [prepare, setPrepare] = useState<string[]>(readOfflinePrepare);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [browserTrackId, setBrowserTrackId] = useState<string | null>(null);
  const [folder, setFolder] = useState<FolderState>(EMPTY_FOLDER_STATE);
  const folderStateRef = useRef<FolderState>(EMPTY_FOLDER_STATE);
  const [folderOffer, setFolderOffer] = useState<FolderOffer | null>(null);
  const folderOfferRef = useRef<FolderOffer | null>(null);
  folderOfferRef.current = folderOffer;
  const folderUrls = useRef<Map<string, string>>(new Map());
  const folderIgnored = useRef<string[]>([]);
  const folderWriteTimer = useRef(0);
  const folderWriting = useRef(false);
  const analysisQueue = useRef<string[]>([]);
  const analysisRunning = useRef(0);
  const analysisJobs = useRef<Set<string>>(new Set());
  const quickWaves = useRef<Map<string, Float32Array>>(new Map());

  const decksRef = useRef(decks);
  decksRef.current = decks;
  const browserTrackIdRef = useRef<string | null>(browserTrackId);
  browserTrackIdRef.current = browserTrackId;
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const cratesRef = useRef(crates);
  cratesRef.current = crates;
  const prepareRef = useRef(prepare);
  prepareRef.current = prepare;
  const historyRef = useRef(history);
  historyRef.current = history;
  const pitchRef = useRef(pitch);
  pitchRef.current = pitch;
  const masterRef = useRef(masterDeck);
  masterRef.current = masterDeck;
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const quantizeRef = useRef(quantize);
  quantizeRef.current = quantize;
  const slipRef = useRef(slip);
  slipRef.current = slip;
  const hotRef = useRef(hotCues);
  hotRef.current = hotCues;
  const cueRef = useRef(cuePoint);
  cueRef.current = cuePoint;
  const previewing = useRef<DeckId | null>(null);
  const jogSideTimer = useRef<Record<string, number>>({});
  const heldHot = useRef<{ deck: DeckId; index: number; wasPlaying: boolean } | null>(null);
  const loopInMark = useRef<Record<DeckId, number | null>>({ A: null, B: null, C: null, D: null });
  const pendingRestore = useRef<Record<string, {
    trackId: string | null;
    relPath: string;
    title: string;
    position: number;
    grid: { bpm: number; downbeat: number; key: string; keyName: string };
  }>>({});
  // Saved position kept until the restored audio is really ready to seek, so
  // autosave cannot write 0 over the position during startup.
  const restoredSeek = useRef<Record<string, { trackId: string; position: number }>>({});
  const lastLoop = useRef<Record<DeckId, LoopSpan | null>>({ A: null, B: null, C: null, D: null });
  const rollerStart = useRef<Record<DeckId, { time: number; at: number } | null>>({ A: null, B: null, C: null, D: null });
  const padModesRef = useRef(padModes);
  padModesRef.current = padModes;
  const fxHoldRef = useRef(fxHold);
  fxHoldRef.current = fxHold;
  const taps = useRef<Record<DeckId, number[]>>({ A: [], B: [], C: [], D: [] });
  const seekGuard = useRef(0);
  const pitchRangeRef = useRef(pitchRange);
  pitchRangeRef.current = pitchRange;


  // ---- Music folder + portable library (.freq/library.json) ----

  const updateFolder = (next: FolderState) => {
    folderStateRef.current = next;
    setFolder(next);
  };

  const portableFromTrack = (track: Track, path: string): PortableTrack => ({
    path,
    name: track.name,
    artist: track.artist,
    title: track.title,
    bpm: track.bpm,
    key: track.key,
    keyName: track.keyName,
    duration: track.duration,
    downbeat: track.downbeat,
    hotCues: track.hotCues.map((cue) => (cue ? { time: cue.time, color: cue.color } : null)),
    memory: track.memory.slice(),
    rating: track.rating,
    peaks: packWave(track.peaks),
    low: packWave(track.low),
    mid: packWave(track.mid),
    high: packWave(track.high),
    updatedAt: Date.now(),
  });

  const trackFromPortable = (stored: PortableTrack, url: string): Track => {
    const wave = (value: number[] | null | undefined): Float32Array | null => {
      const list = unpackWave(value);
      return list ? Float32Array.from(list) : null;
    };
    const peaks = wave(stored.peaks);
    const art = generatedArtwork(`${stored.artist} ${stored.title} ${stored.name}`);
    return {
      id: stored.path,
      relPath: stored.path,
      size: stored.size,
      mtimeMs: 0,
      quickWave: null,
      name: stored.name,
      url,
      artist: stored.artist,
      title: stored.title,
      bpm: stored.bpm,
      key: stored.key,
      keyName: stored.keyName,
      duration: stored.duration,
      downbeat: stored.downbeat,
      analyzing: !peaks,
      low: wave(stored.low),
      mid: wave(stored.mid),
      high: wave(stored.high),
      peaks,
      pyramid: null,
      artPalette: art.palette,
      artInitials: art.initials,
      hotCues: Array.from({ length: 8 }, (_, index) => {
        const cue = stored.hotCues[index];
        return cue && typeof cue.time === 'number' ? { time: cue.time, color: cue.color || HOT_COLORS[index] } : null;
      }),
      memory: stored.memory.slice(),
      rating: stored.rating || 0,
    };
  };

  const buildCurrentPortable = (): PortableLibrary => {
    const tracks: PortableTrack[] = [];
    for (const track of libraryRef.current) {
      if (track.relPath) tracks.push(portableFromTrack(track, track.relPath));
    }
    return {
      schema: 'freq.library',
      version: 1,
      updatedAt: Date.now(),
      tracks,
      crates: cratesRef.current.map((crate) => ({ id: crate.id, name: crate.name, trackIds: crate.trackIds.slice() })),
      prepare: prepareRef.current.slice(),
      history: historyRef.current.map((entry) => ({ id: entry.id, trackId: entry.trackId, title: entry.title, deck: entry.deck, at: entry.at })),
      ignored: folderIgnored.current.slice(),
    };
  };

  const schedulePortableWrite = () => {
    const current = folderStateRef.current;
    if (!current.portable || !current.folder) return;
    if (folderWriteTimer.current) window.clearTimeout(folderWriteTimer.current);
    folderWriteTimer.current = window.setTimeout(() => {
      folderWriteTimer.current = 0;
      void flushPortable();
    }, 2500);
  };

  const flushPortable = async () => {
    const current = folderStateRef.current;
    const bridge = folderBridge();
    if (!current.portable || !current.folder || !bridge) return;
    if (folderWriting.current) {
      schedulePortableWrite();
      return;
    }
    folderWriting.current = true;
    const doc = buildCurrentPortable();
    try {
      const result = await bridge.write(current.folder, doc);
      if (folderStateRef.current.folder !== current.folder) return;
      if (result.ok) updateFolder({ ...folderStateRef.current, savedAt: doc.updatedAt, error: '' });
      else updateFolder({ ...folderStateRef.current, error: result.error || 'FREQ could not save the library file. Check that the drive is connected.' });
    } catch {
      if (folderStateRef.current.folder === current.folder) updateFolder({ ...folderStateRef.current, error: 'FREQ could not save the library file. Check that the drive is connected.' });
    } finally {
      folderWriting.current = false;
    }
  };

  const ensureFolderUrl = async (track: Track): Promise<string> => {
    const cached = folderUrls.current.get(track.id);
    if (cached) return cached;
    const current = folderStateRef.current;
    const bridge = folderBridge();
    if (!track.relPath || !current.folder || !bridge) return '';
    try {
      const result = await bridge.readFile(current.folder, track.relPath);
      if (!result || !('data' in result) || !result.data) return '';
      const bytes = result.data as unknown as Uint8Array;
      // Instant rough waveform from the raw bytes, before any decoding.
      try { quickWaves.current.set(track.id, quickWaveformFromBytes(bytes)); } catch { /* full analysis will draw it */ }
      const blob = new Blob([bytes as unknown as BlobPart], { type: plainMimeFor(track.name) });
      const url = URL.createObjectURL(blob);
      folderUrls.current.set(track.id, url);
      setLibrary((items) => items.map((item) => (item.id === track.id && !item.url ? { ...item, url } : item)));
      // Cover art and tags from the file itself, read only when the song is first opened.
      window.setTimeout(() => {
        try {
          const art = artworkFromBytes(bytes, track.name);
          if (art.coverUrl || art.tags.title || art.tags.artist) {
            setLibrary((items) => items.map((item) => (item.id === track.id ? {
              ...item,
              coverUrl: art.coverUrl || item.coverUrl,
              artPalette: art.palette || item.artPalette,
              artInitials: art.initials || item.artInitials,
              title: art.tags.title || item.title,
              artist: art.tags.artist || item.artist,
            } : item)));
          }
        } catch {
          /* keep the generated artwork */
        }
      }, 0);
      return url;
    } catch {
      return '';
    }
  };

  const analysisMeta = (result: TrackAnalysis) => ({
    analyzing: false,
    bpm: result.bpm || null,
    key: result.key || null,
    keyName: result.keyName || null,
    duration: result.duration,
    downbeat: result.downbeat,
    low: result.low,
    mid: result.mid,
    high: result.high,
    peaks: result.peaks,
    error: undefined,
  });

  /**
   * Analyze one track off the UI thread: disk cache first, then low-rate decode
   * + worker pool. The loaded deck gets high priority, background queue normal.
   * Library tracks keep only the compact wave (no pyramid) to save RAM; the
   * loaded deck gets the full pyramid and both decks update from the same result.
   */
  const analyzeTrack = async (track: Track, priority: 'high' | 'normal'): Promise<TrackAnalysis | null> => {
    const id = track.id;
    if (analysisJobs.current.has(id)) return null;
    if (!track.relPath && track.peaks && track.duration && !track.analyzing) return null;
    if (priority === 'normal' && track.peaks && track.duration) return null;
    analysisJobs.current.add(id);
    try {
      const sourceUrl = track.url || (track.relPath ? await ensureFolderUrl(track) : '');
      if (!sourceUrl) throw new Error('missing');
      const folder = folderStateRef.current.folder;
      const result = await requestTrackAnalysis({
        folder: track.relPath ? folder : undefined,
        relPath: track.relPath,
        size: track.size,
        mtimeMs: track.mtimeMs || 0,
        url: sourceUrl,
        id: track.relPath ? undefined : `${id}|${track.size || 0}|${track.mtimeMs || 0}`,
      }, priority);
      const patch = analysisMeta(result);
      setLibrary((items) => items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
      setDecks((state) => {
        let changed = false;
        const next = { ...state };
        DECKS.forEach((deckId) => {
          if (next[deckId].trackId === id) {
            changed = true;
            next[deckId] = {
              ...next[deckId],
              loading: false,
              bpm: result.bpm,
              downbeat: result.downbeat,
              key: result.key,
              keyName: result.keyName,
              peaks: result.peaks,
              pyramid: result.pyramid,
              low: result.low,
              mid: result.mid,
              high: result.high,
            };
          }
        });
        return changed ? next : state;
      });
      return result;
    } catch {
      const message = track.relPath
        ? 'Could not read this song from the music folder. Check that the file is still there and that its format is supported.'
        : 'Could not read this audio file. Check that the file is complete and in a supported format.';
      setLibrary((items) => items.map((item) => (item.id === id ? { ...item, analyzing: false, error: track.peaks ? item.error : message } : item)));
      setDecks((state) => {
        let changed = false;
        const next = { ...state };
        DECKS.forEach((deckId) => {
          if (next[deckId].trackId === id) {
            changed = true;
            next[deckId] = { ...next[deckId], loading: false };
          }
        });
        return changed ? next : state;
      });
      return null;
    } finally {
      analysisJobs.current.delete(id);
    }
  };

  const pumpAnalysis = () => {
    // Background folder analysis waits while a show is live so the encoder keeps the CPU.
    if (engine.isStreaming()) return;
    const current = folderStateRef.current;
    const bridge = folderBridge();
    if (!current.portable || !current.folder || !bridge) return;
    const limit = isLiteMode() ? 1 : 2;
    while (analysisRunning.current < limit && analysisQueue.current.length) {
      const id = analysisQueue.current[0];
      if (!id) break;
      const track = libraryRef.current.find((item) => item.id === id);
      // The library state may not have rendered into the ref yet: keep the item queued.
      if (!track) break;
      analysisQueue.current.shift();
      if (!track.relPath || track.peaks) continue;
      analysisRunning.current += 1;
      void analyzeTrack(track, 'normal').finally(() => {
        analysisRunning.current -= 1;
        pumpAnalysisRef.current();
      });
    }
  };

  const pumpAnalysisRef = useRef(pumpAnalysis);
  pumpAnalysisRef.current = pumpAnalysis;
  useEffect(() => engine.onStreamingChange((streaming) => {
    // Pause background analysis while a show is live so the encoder gets every core.
    setAnalysisPaused(streaming);
    if (!streaming) window.setTimeout(() => pumpAnalysisRef.current(), 0);
  }), [engine]);
  // Start or continue queued analysis after the library commits to the DOM.
  useEffect(() => {
    if (analysisQueue.current.length) {
      const timer = window.setTimeout(() => pumpAnalysisRef.current(), 0);
      return () => window.clearTimeout(timer);
    }
  }, [library]);

  const applyFolderData = (folderPath: string, storedLibrary: PortableLibrary, files: { path: string; size?: number; mtimeMs?: number }[], notice: string, savePath = true) => {
    const fileMap = new Map(files.map((file) => [file.path, file]));
    // The main process scans before sending, but scanning here too keeps the
    // renderer correct for any caller that only passes the file list.
    const scanned = applyScan(storedLibrary, files.map((file) => ({
      path: file.path,
      name: (file as { name?: string }).name || file.path.split('/').pop() || file.path,
      size: file.size ?? 0,
      mtimeMs: file.mtimeMs ?? 0,
    })));
    const activeLibrary = scanned.library;
    const tracks: Track[] = [];
    for (const stored of activeLibrary.tracks) {
      const file = fileMap.get(stored.path);
      if (!file) continue;
      const track = trackFromPortable(stored, folderUrls.current.get(stored.path) || '');
      // Disk cache keys on size + modified time, so carry the fresh scan values.
      track.size = file.size ?? stored.size;
      track.mtimeMs = file.mtimeMs ?? 0;
      tracks.push(track);
    }
    folderIgnored.current = activeLibrary.ignored.slice();
    if (savePath) writeSavedMusicFolder(folderPath);
    updateFolder({
      active: true,
      folder: folderPath,
      name: folderLabel(folderPath),
      portable: true,
      trackCount: tracks.length,
      savedAt: storedLibrary.updatedAt || Date.now(),
      notice,
      error: '',
      busy: false,
    });
    setFolderOffer(null);
    setLibrary(tracks);
    setCrates(storedLibrary.crates.map((crate) => ({ id: crate.id, name: crate.name, trackIds: crate.trackIds.slice() })));
    setPrepare(storedLibrary.prepare.slice());
    setHistory(storedLibrary.history.filter((entry) => DECKS.includes(entry.deck as DeckId)).map((entry) => ({ id: entry.id, trackId: entry.trackId, title: entry.title, deck: entry.deck as DeckId, at: entry.at })));
    analysisQueue.current = tracks.filter((track) => !track.peaks && track.relPath).map((track) => track.id);
    // Let React flush the new library into libraryRef before the analysis queue reads it.
    window.setTimeout(pumpAnalysis, 0);
  };

  const handleOpenedFolder = (opened: OpenedFolderPayload | { error: string }) => {
    if ('error' in opened) {
      updateFolder({ ...folderStateRef.current, busy: false, error: opened.error || 'FREQ could not open that folder.' });
      return;
    }
    if (opened.hasLibrary && opened.library.tracks.length > 0) {
      // The drive already has a FREQ library: offer to load it before replacing anything.
      setFolderOffer({
        folder: opened.folder,
        name: folderLabel(opened.folder),
        library: opened.library,
        files: opened.files,
        trackCount: opened.library.tracks.length,
        updatedAt: opened.library.updatedAt,
      });
      updateFolder({ ...folderStateRef.current, busy: false, error: '', notice: '' });
      return;
    }
    applyFolderData(opened.folder, opened.library, opened.files, opened.created ? `New library file created in “${folderLabel(opened.folder)}”.` : '');
  };

  const pickMusicFolder = async () => {
    const bridge = folderBridge();
    if (!bridge || folderStateRef.current.busy) return;
    updateFolder({ ...folderStateRef.current, busy: true, error: '', notice: '' });
    try {
      const picked = await bridge.pickFolder();
      if (picked.canceled) {
        updateFolder({ ...folderStateRef.current, busy: false });
        return;
      }
      handleOpenedFolder(picked.opened);
    } catch {
      updateFolder({ ...folderStateRef.current, busy: false, error: 'FREQ could not open the folder picker. Try again.' });
    }
  };

  const rescanMusicFolder = async () => {
    const bridge = folderBridge();
    const current = folderStateRef.current;
    if (!bridge || !current.folder || !current.portable) return;
    updateFolder({ ...current, busy: true, error: '', notice: '' });
    try {
      const result = await bridge.rescan(current.folder);
      if ('error' in result) {
        updateFolder({ ...folderStateRef.current, busy: false, error: result.error });
        return;
      }
      const extra = result.added.length ? ` Found ${result.added.length} new song${result.added.length === 1 ? '' : 's'}.` : '';
      const gone = result.missing.length ? ` ${result.missing.length} saved song${result.missing.length === 1 ? ' is' : 's are'} not on this drive right now.` : '';
      applyFolderData(result.folder, result.library, result.files, `Rescan done.${extra}${gone}`);
    } catch {
      updateFolder({ ...folderStateRef.current, busy: false, error: 'FREQ could not rescan the music folder. Check that the drive is connected.' });
    }
  };

  const acceptFolderOffer = (mode: 'load' | 'merge') => {
    const offer = folderOfferRef.current;
    if (!offer) return;
    if (mode === 'load') {
      applyFolderData(offer.folder, offer.library, offer.files, `Loaded the library saved in “${offer.name}”.`);
      return;
    }
    const byName = new Map(offer.files.map((file) => [file.name.toLowerCase(), file]));
    const currentTracks: PortableTrack[] = [];
    for (const track of libraryRef.current) {
      const file = byName.get(track.name.toLowerCase());
      if (file) currentTracks.push(portableFromTrack(track, file.path));
    }
    const local: PortableLibrary = {
      ...emptyPortable(),
      tracks: currentTracks,
      crates: cratesRef.current.map((crate) => ({ id: crate.id, name: crate.name, trackIds: crate.trackIds.slice() })),
      prepare: prepareRef.current.slice(),
      history: historyRef.current.map((entry) => ({ id: entry.id, trackId: entry.trackId, title: entry.title, deck: entry.deck, at: entry.at })),
    };
    const merged = mergeLibraries(offer.library, local);
    applyFolderData(offer.folder, { ...merged, updatedAt: Date.now() }, offer.files, `Merged this computer’s library with “${offer.name}”.`);
  };

  const cancelFolderOffer = () => {
    setFolderOffer(null);
    updateFolder({ ...folderStateRef.current, busy: false });
  };

  /** Browser preview fallback: pick a folder with a directory input (no portable file). */
  const importFolderFiles = (files: FileList | null) => {
    if (!files || !files.length) return;
    const root = (files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0] || 'Music folder';
    const before = libraryRef.current.length;
    const added = addFiles(files);
    updateFolder({
      active: true,
      folder: root,
      name: root,
      portable: false,
      trackCount: before + added.length,
      savedAt: Date.now(),
      notice: 'Saved on this computer. The portable library file (saved with your songs) needs the FREQ desktop app.',
      error: '',
      busy: false,
    });
  };

  useEffect(() => {
    engine.start();
    return () => engine.stop();
  }, [engine]);

  // Report files that fail to load or play instead of failing silently.
  useEffect(() => {
    const offs = DECKS.map((id) => {
      const audio = engine.decks[id];
      const onError = () => {
        const current = decksRef.current[id];
        if (!current.url) return;
        setDecks((state) => (state[id].url === current.url ? { ...state, [id]: { ...state[id], loading: false, error: 'This file could not be played. It may be missing, or the format is not supported.' } } : state));
      };
      audio.addEventListener('error', onError);
      return () => audio.removeEventListener('error', onError);
    });
    return () => offs.forEach((off) => off());
  }, [engine]);

  // Crates and the prepare list stay on this computer and work offline.
  useEffect(() => {
    writeOfflineCrates(crates);
  }, [crates]);
  useEffect(() => {
    writeOfflineCrateId(crateId);
  }, [crateId]);
  useEffect(() => {
    writeOfflinePrepare(prepare);
  }, [prepare]);

  const loadLegacy = (isDead: () => boolean) =>
    loadOfflineTracks().then((rows) => {
      if (isDead() || !rows.length) return;
      const restored: Track[] = rows.map(({ meta, blob }) => {
        const cues = Array.isArray(meta.hotCues) && meta.hotCues.length
          ? Array.from({ length: 8 }, (_, index) => {
              const cue = meta.hotCues[index];
              return cue && typeof cue.time === 'number' ? { time: cue.time, color: cue.color || HOT_COLORS[index] } : null;
            })
          : blankCues();
        return {
          id: meta.id,
          name: meta.name,
          url: URL.createObjectURL(blob),
          artist: meta.artist || '',
          title: meta.title || meta.name,
          bpm: typeof meta.bpm === 'number' ? meta.bpm : null,
          key: meta.key || null,
          keyName: meta.keyName || null,
          duration: typeof meta.duration === 'number' ? meta.duration : null,
          downbeat: typeof meta.downbeat === 'number' ? meta.downbeat : 0,
          analyzing: false,
          low: meta.low ? Float32Array.from(meta.low) : null,
          mid: meta.mid ? Float32Array.from(meta.mid) : null,
          high: meta.high ? Float32Array.from(meta.high) : null,
          peaks: meta.peaks ? Float32Array.from(meta.peaks) : null,
          pyramid: null,
          ...(() => { const art = generatedArtwork(`${meta.artist} ${meta.title} ${meta.name}`); return { artPalette: art.palette, artInitials: art.initials }; })(),
          hotCues: cues,
          memory: Array.isArray(meta.memory) ? meta.memory.slice() : [],
          rating: typeof meta.rating === 'number' ? Math.max(0, Math.min(5, Math.round(meta.rating))) : 0,
        };
      });
      setLibrary((current) => {
        const have = new Set(current.map((track) => track.id));
        return [...current, ...restored.filter((track) => !have.has(track.id))];
      });
    });

  // On launch: reconnect the saved music folder (portable library), or restore
  // the old computer-only collection when no folder is chosen.
  useEffect(() => {
    let dead = false;
    const isDead = () => dead;
    // Let the first screen paint before scanning the folder or reading saved tracks.
    const start = () => {
      if (dead) return;
      const bridge = folderBridge();
      const saved = readSavedMusicFolder();
      if (bridge && saved) {
        void (async () => {
          try {
            const result = await bridge.reconnect(saved);
            if (dead) return;
            if (result.folder && result.library) {
              if (result.folder !== saved) writeSavedMusicFolder(result.folder);
              applyFolderData(result.folder, result.library, result.files, result.notice || '');
            } else {
              // Keep the saved path so the next launch searches the drives again.
              updateFolder({ ...EMPTY_FOLDER_STATE, notice: result.notice || 'Your saved music folder is not connected. Plug the drive in, then choose the folder again.' });
              void loadLegacy(isDead);
            }
          } catch {
            if (dead) return;
            updateFolder({ ...EMPTY_FOLDER_STATE, notice: 'FREQ could not check your music folder. Choose it again in Library.' });
            void loadLegacy(isDead);
          }
        })();
      } else {
        void loadLegacy(isDead);
      }
    };
    let idleId = 0;
    let timer = 0;
    if (typeof window.requestIdleCallback === 'function') idleId = window.requestIdleCallback(start, { timeout: 600 });
    else timer = window.setTimeout(start, 40);
    return () => {
      dead = true;
      if (idleId) window.cancelIdleCallback(idleId);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  // Any library, crate, prepare or history change is saved into the music folder.
  useEffect(() => {
    if (folderStateRef.current.portable) schedulePortableWrite();
  }, [library, crates, prepare, history]);

  useEffect(() => {
    const flush = () => {
      if (folderWriteTimer.current) {
        window.clearTimeout(folderWriteTimer.current);
        folderWriteTimer.current = 0;
      }
      if (folderStateRef.current.portable) void flushPortable();
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      if (folderWriteTimer.current) window.clearTimeout(folderWriteTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!decksLive) {
      engine.muteDecks();
      return;
    }
    engine.enableDecks();
    engine.setCrossCurve(curve);
    engine.setCrossfader(cross);
    const open = new Set(decksForCount(deckCount));
    DECKS.forEach((id) => {
      engine.setChannelGain(id, open.has(id) ? fader[id] : 0);
      if (!open.has(id)) engine.pause(id);
    });
  }, [engine, decksLive, cross, curve, fader, deckCount]);

  useEffect(() => {
    engine.setMaster(master);
  }, [engine, master]);

  useEffect(() => {
    DECKS.forEach((id) => {
      engine.setEq(id, 'hi', eq[id].hi);
      engine.setEq(id, 'mid', eq[id].mid);
      engine.setEq(id, 'low', eq[id].low);
      engine.setFilter(id, filter[id]);
      engine.setTrim(id, trim[id]);
      engine.setCue(id, pfl[id]);
      engine.setFxAssign(id, fxOn[id]);
      engine.setAssign(id, assign[id]);
    });
    engine.setFxType(fxType);
    engine.setFxWet(fxWet);
    engine.setFxBeats(fxBeats);
  }, [assign, engine, eq, filter, fxBeats, fxOn, fxType, fxWet, pfl, trim]);

  useEffect(() => {
    let tempo = 120;
    DECKS.forEach((id) => {
      let rate = 1 + pitch[id] / 100;
      if (sync[id] && masterDeck && masterDeck !== id && decks[id].bpm && decks[masterDeck].bpm) {
        rate = (decks[masterDeck].bpm * (1 + pitch[masterDeck] / 100)) / decks[id].bpm;
      }
      if (!keyLock[id] && semitones[id]) rate *= 2 ** (semitones[id] / 12);
      engine.setPitch(id, rate);
      engine.setKeyLock(id, keyLock[id]);
      engine.setKeyShift(id, keyLock[id] ? semitones[id] : 0);
      if (decks[id].bpm && (id === masterDeck || (!masterDeck && id === 'A'))) tempo = decks[id].bpm * (1 + pitch[id] / 100);
    });
    engine.setTempo(tempo);
  }, [decks, engine, keyLock, masterDeck, pitch, semitones, sync]);

  useEffect(() => {
    DECKS.forEach((id) => {
      const loop = loops[id];
      if (loop) engine.setLoop(id, loop.inn, loop.out);
      else engine.clearLoop(id);
    });
  }, [engine, loops]);

  const alignDeck = (deck: DeckId) => {
    const masterId = masterRef.current;
    if (!masterId || masterId === deck || performance.now() - seekGuard.current < 1600) return;
    const src = decksRef.current[masterId];
    const dst = decksRef.current[deck];
    if (!src.bpm || !dst.bpm) return;
    const mRate = 1 + pitchRef.current[masterId] / 100;
    const dRate = (src.bpm * mRate) / dst.bpm;
    const mPos = engine.position(masterId);
    const dPos = engine.position(deck);
    if (!mPos.playing || !dPos.playing) return;
    const mBeat = 60 / src.bpm;
    const dBeat = 60 / dst.bpm;
    const beatOut = mBeat / mRate;
    let delta = mod(mPos.time - src.downbeat, mBeat) / mRate - mod(dPos.time - dst.downbeat, dBeat) / dRate;
    if (delta > beatOut / 2) delta -= beatOut;
    if (delta < -beatOut / 2) delta += beatOut;
    if (Math.abs(delta) < 0.035) return;
    engine.seekSeconds(deck, dPos.time + delta * dRate);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      DECKS.forEach((id) => {
        if (syncRef.current[id]) alignDeck(id);
      });
    }, 1100);
    return () => window.clearInterval(timer);
  }, [engine]);

  const rememberCues = (deck: DeckId, cues: HotCue[]) => {
    const trackId = decksRef.current[deck].trackId;
    if (!trackId) return;
    const found = libraryRef.current.find((track) => track.id === trackId);
    if (found) void saveOfflineMeta(toOfflineMeta({ ...found, hotCues: cues }));
    setLibrary((current) => current.map((track) => (track.id === trackId ? { ...track, hotCues: cues } : track)));
  };

  const addFiles = (files: FileList | File[] | null) => {
    if (!files) return [];
    const pairs: { track: Track; file: File }[] = [];
    Array.from(files).forEach((file) => {
      if (!file.type.startsWith('audio/') && !AUDIO.test(file.name)) return;
      const id = `${file.name}-${file.size}`;
      if (libraryRef.current.some((track) => track.id === id) || pairs.some((item) => item.track.id === id)) return;
      const names = splitName(file.name);
      const fallback = generatedArtwork(`${names.artist} ${names.title} ${file.name}`);
      pairs.push({
        file,
        track: {
          id,
          name: file.name,
          url: URL.createObjectURL(file),
          artist: names.artist,
          title: names.title,
          bpm: null,
          key: null,
          keyName: null,
          duration: null,
          downbeat: 0,
          analyzing: true,
          low: null,
          mid: null,
          high: null,
          peaks: null,
          quickWave: null,
          pyramid: null,
          size: file.size,
          mtimeMs: file.lastModified,
          artPalette: fallback.palette,
          artInitials: fallback.initials,
          hotCues: blankCues(),
          memory: [],
          rating: 0,
        },
      });
    });
    const unique = pairs.map((pair) => pair.track);
    if (!unique.length) return [];
    setLibrary((current) => [...current, ...unique]);
    const stored = new Map<string, Promise<void>>();
    pairs.forEach(({ track, file }) => {
      // Save the audio blob and starter metadata on this computer for offline use.
      stored.set(track.id, storeOfflineTrack({ meta: toOfflineMeta(track), blob: file }));
    });
    const patchArt = (trackId: string, art: TrackArtwork) => {
      setLibrary((current) => current.map((item) => (item.id === trackId ? {
        ...item,
        coverUrl: art.coverUrl || item.coverUrl,
        artPalette: art.palette || item.artPalette,
        artInitials: art.initials || item.artInitials,
        title: art.tags.title || item.title,
        artist: art.tags.artist || item.artist,
      } : item)));
    };
    unique.forEach((track) => {
      const pair = pairs.find((item) => item.track.id === track.id);
      const saved = stored.get(track.id) ?? Promise.resolve();
      if (pair) {
        void readFileArtwork(pair.file, pair.file.name).then((art) => patchArt(track.id, art)).catch(() => undefined);
        // Rough waveform from the file header/bytes so the deck draws at once if loaded.
        void pair.file.slice(0, 3_000_000).arrayBuffer().then((buffer) => {
          const wave = quickWaveformFromBytes(new Uint8Array(buffer));
          quickWaves.current.set(track.id, wave);
          setDecks((current) => {
            let changed = false;
            const next = { ...current };
            DECKS.forEach((id) => {
              if (next[id].trackId === track.id && !next[id].peaks && !next[id].quickWave) {
                changed = true;
                next[id] = { ...next[id], quickWave: wave };
              }
            });
            return changed ? next : current;
          });
        }).catch(() => undefined);
      }
      void analyzeTrack(track, 'normal').then(async (result) => {
        if (!result) return;
        await saved;
        void saveOfflineMeta(toOfflineMeta({ ...track, ...analysisMeta(result), pyramid: null }));
      });
    });
    return unique;
  };

  const applyLoad = (deck: DeckId, track: Track, url: string) => {
    engine.load(deck, url);
    const saved = pendingRestore.current[deck];
    const useSaved = Boolean(saved && saved.trackId && saved.trackId === track.id);
    const grid = useSaved && saved ? saved.grid : null;
    const trackWithGrid = grid
      ? { ...track, bpm: grid.bpm || track.bpm, downbeat: grid.downbeat, key: grid.key || track.key, keyName: grid.keyName || track.keyName }
      : track;
    if (grid && (grid.bpm !== (track.bpm ?? 0) || grid.downbeat !== track.downbeat || grid.key !== (track.key ?? '') || grid.keyName !== (track.keyName ?? ''))) {
      setLibrary((current) => current.map((item) => (item.id === track.id ? trackWithGrid : item)));
      void saveOfflineMeta(toOfflineMeta(trackWithGrid));
    }
    const quickWave = trackWithGrid.quickWave ?? quickWaves.current.get(track.id) ?? null;
    if ((deck === 'C' || deck === 'D')) setFader((current) => (current[deck] === 0 ? { ...current, [deck]: 0.85 } : current));
    const cues = track.hotCues.map((cue) => (cue ? { ...cue } : null));
    setHotCues((current) => ({ ...current, [deck]: cues }));
    setMemory((current) => ({ ...current, [deck]: track.memory.slice() }));
    setCuePoint((current) => ({ ...current, [deck]: cues.find((cue) => cue)?.time ?? 0 }));
    setLoops((current) => ({ ...current, [deck]: null }));
    engine.clearLoop(deck);
    setDecks((current) => ({
      ...current,
      [deck]: {
        title: track.title,
        url,
        trackId: track.id,
        peaks: track.peaks,
        quickWave,
        low: track.low,
        mid: track.mid,
        high: track.high,
        pyramid: track.pyramid ?? null,
        coverUrl: track.coverUrl || '',
        artPalette: track.artPalette ?? null,
        artInitials: track.artInitials || '',
        loading: false,
        bpm: trackWithGrid.bpm ?? 0,
        downbeat: trackWithGrid.downbeat,
        key: trackWithGrid.key ?? '',
        keyName: trackWithGrid.keyName ?? '',
        error: '',
      },
    }));
    if (useSaved && saved) {
      const position = saved.position;
      delete pendingRestore.current[deck];
      if (position > 0) {
        restoredSeek.current[deck] = { trackId: track.id, position };
        const audio = engine.decks[deck];
        const seekRestored = () => {
          const guard = restoredSeek.current[deck];
          if (!guard || guard.trackId !== track.id) return;
          if (decksRef.current[deck]?.trackId !== track.id) return;
          engine.seekSeconds(deck, position);
          const pos = engine.position(deck);
          if (pos.playing || Math.abs(pos.time - position) < 0.5) delete restoredSeek.current[deck];
        };
        // Wait for the audio metadata, then put the deck back where the session left it.
        if (audio.readyState >= 1) window.setTimeout(seekRestored, 30);
        else audio.addEventListener('loadedmetadata', seekRestored, { once: true });
        for (const delay of [50, 300, 900, 2000]) window.setTimeout(seekRestored, delay);
      }
    } else if (restoredSeek.current[deck] && restoredSeek.current[deck].trackId !== track.id) {
      delete restoredSeek.current[deck];
    }
    // Full analysis runs in the background (disk cache first) and never blocks the UI.
    void analyzeTrack({ ...track, url, quickWave }, 'high');
    if (!quickWave) {
      void fetch(url).then((response) => response.arrayBuffer()).then((buffer) => {
        const wave = quickWaveformFromBytes(new Uint8Array(buffer));
        quickWaves.current.set(track.id, wave);
        setDecks((current) => {
          const currentDeck = current[deck];
          if (currentDeck.trackId !== track.id || currentDeck.peaks || currentDeck.quickWave) return current;
          return { ...current, [deck]: { ...currentDeck, quickWave: wave } };
        });
      }).catch(() => undefined);
    }
  };

  const deckLockedForTeam = (deck: DeckId) => (deck === 'A' || deck === 'B') && isDeckLockedNow(deck);

  const loadDeck = (deck: DeckId, track: Track) => {
    if (deckLockedForTeam(deck)) return;
    setBrowserTrackId(track.id);
    if (track.url || !track.relPath || !folderStateRef.current.portable) {
      applyLoad(deck, track, track.url);
      return;
    }
    // Songs from the music folder are read from disk only when needed.
    setDecks((current) => ({ ...current, [deck]: { ...EMPTY_DECK, title: track.title, trackId: track.id, loading: true } }));
    void (async () => {
      const url = await ensureFolderUrl(track);
      if (!url) {
        setDecks((current) => ({ ...current, [deck]: { ...EMPTY_DECK, title: track.title, trackId: track.id, error: 'Could not open this song from the music folder. Check that the drive is connected, then try again.' } }));
        return;
      }
      applyLoad(deck, track, url);
    })();
  };

  const setRating = (trackId: string, rating: number) => {
    const value = Math.max(0, Math.min(5, Math.round(rating)));
    const found = libraryRef.current.find((track) => track.id === trackId);
    if (!found) return;
    void saveOfflineMeta(toOfflineMeta({ ...found, rating: value }));
    setLibrary((current) => current.map((track) => (track.id === trackId ? { ...track, rating: value } : track)));
  };

  const eject = (deck: DeckId) => {
    engine.unload(deck);
    setDecks((current) => ({ ...current, [deck]: { ...EMPTY_DECK } }));
    setHotCues((current) => ({ ...current, [deck]: blankCues() }));
    setMemory((current) => ({ ...current, [deck]: [] }));
    setLoops((current) => ({ ...current, [deck]: null }));
  };

  const removeTrack = (id: string) => {
    const track = libraryRef.current.find((item) => item.id === id);
    if (track) URL.revokeObjectURL(track.url);
    if (track?.relPath) {
      // Removed from the collection only: the file stays in the music folder and is not re-added by a rescan.
      folderIgnored.current = Array.from(new Set([...folderIgnored.current, track.relPath]));
      const cached = folderUrls.current.get(track.id);
      if (cached) {
        URL.revokeObjectURL(cached);
        folderUrls.current.delete(track.id);
      }
    }
    void deleteOfflineTrack(id);
    setLibrary((current) => current.filter((item) => item.id !== id));
    setPrepare((current) => current.filter((item) => item !== id));
    setCrates((current) => current.map((crate) => ({ ...crate, trackIds: crate.trackIds.filter((item) => item !== id) })));
  };

  const play = async (deck: DeckId) => {
    if (deckLockedForTeam(deck)) return;
    const was = engine.position(deck).playing;
    await engine.toggle(deck);
    if (!was && engine.position(deck).playing) {
      const state = decksRef.current[deck];
      if (state.trackId) {
        setHistory((current) => [{ id: `${state.trackId}-${Date.now()}`, trackId: state.trackId!, title: state.title, deck, at: Date.now() }, ...current].slice(0, 300));
      }
    }
  };

  const cueDown = async (deck: DeckId) => {
    if (deckLockedForTeam(deck)) return;
    const pos = engine.position(deck);
    const at = cueRef.current[deck] || 0;
    if (pos.playing) {
      engine.pause(deck);
      engine.seekSeconds(deck, at);
      return;
    }
    previewing.current = deck;
    engine.seekSeconds(deck, at);
    await engine.play(deck);
  };

  const cueUp = (deck: DeckId) => {
    if (previewing.current !== deck) return;
    previewing.current = null;
    engine.pause(deck);
    engine.seekSeconds(deck, cueRef.current[deck] || 0);
  };

  const setCue = (deck: DeckId) => {
    const state = decksRef.current[deck];
    const time = quantizeTime(engine.position(deck).time, state.bpm, state.downbeat, quantizeRef.current);
    setCuePoint((current) => ({ ...current, [deck]: time }));
  };

  const writeHot = (deck: DeckId, index: number, cue: HotCue) => {
    const next = hotRef.current[deck].slice();
    next[index] = cue;
    hotRef.current = { ...hotRef.current, [deck]: next };
    setHotCues(hotRef.current);
    rememberCues(deck, next);
  };

  const hotDown = (deck: DeckId, index: number) => {
    const cue = hotRef.current[deck][index];
    const state = decksRef.current[deck];
    if (!cue) {
      const time = quantizeTime(engine.position(deck).time, state.bpm, state.downbeat, quantizeRef.current);
      writeHot(deck, index, { time, color: HOT_COLORS[index] });
      return;
    }
    heldHot.current = { deck, index, wasPlaying: engine.position(deck).playing };
    engine.seekSeconds(deck, cue.time);
    void engine.play(deck);
  };

  const hotUp = (deck: DeckId, index: number) => {
    const held = heldHot.current;
    if (!held || held.deck !== deck || held.index !== index) return;
    heldHot.current = null;
    if (!slipRef.current[deck]) return;
    setLoops((current) => ({ ...current, [deck]: null }));
    engine.clearLoop(deck);
    engine.releaseSlip(deck);
    if (!held.wasPlaying) engine.pause(deck);
  };

  const clearHot = (deck: DeckId, index: number) => writeHot(deck, index, null);

  const setLoopBeats = (deck: DeckId, beats: number) => {
    setLoops((current) => {
      if (current[deck]?.beats === beats) {
        lastLoop.current[deck] = current[deck];
        return { ...current, [deck]: null };
      }
      const state = decksRef.current[deck];
      const bpm = state.bpm || 120;
      const inn = quantizeTime(engine.position(deck).time, bpm, state.downbeat, quantizeRef.current);
      const span = { inn, out: inn + beats * (60 / bpm), beats };
      lastLoop.current[deck] = span;
      return { ...current, [deck]: span };
    });
  };

  const markLoopIn = (deck: DeckId) => {
    const state = decksRef.current[deck];
    loopInMark.current[deck] = quantizeTime(engine.position(deck).time, state.bpm, state.downbeat, quantizeRef.current);
  };

  const markLoopOut = (deck: DeckId) => {
    const inn = loopInMark.current[deck];
    if (inn == null) return;
    const state = decksRef.current[deck];
    const out = quantizeTime(engine.position(deck).time, state.bpm, state.downbeat, quantizeRef.current);
    if (out <= inn + 0.05) return;
    const span = { inn, out, beats: null as number | null };
    lastLoop.current[deck] = span;
    setLoops((current) => ({ ...current, [deck]: span }));
  };

  const scaleLoop = (deck: DeckId, factor: number) => {
    setLoops((current) => {
      const loop = current[deck];
      if (!loop) return current;
      const span = { ...loop, out: loop.inn + (loop.out - loop.inn) * factor, beats: loop.beats == null ? null : loop.beats * factor };
      lastLoop.current[deck] = span;
      return { ...current, [deck]: span };
    });
  };

  const exitLoop = (deck: DeckId) => {
    setLoops((current) => {
      lastLoop.current[deck] = current[deck];
      return { ...current, [deck]: null };
    });
    if (slipRef.current[deck]) engine.releaseSlip(deck);
  };

  const reloop = (deck: DeckId) => {
    const loop = lastLoop.current[deck];
    if (!loop) return;
    setLoops((current) => ({ ...current, [deck]: loop }));
    engine.seekSeconds(deck, loop.inn);
    void engine.play(deck);
  };

  const beatJump = (deck: DeckId, beats: number) => {
    const state = decksRef.current[deck];
    const pos = engine.position(deck);
    const time = jumpBeats(pos.time, beats, state.bpm || 120, state.downbeat, quantizeRef.current);
    seekGuard.current = performance.now();
    engine.seekSeconds(deck, pos.duration ? Math.min(time, Math.max(0, pos.duration - 0.05)) : time);
  };

  const setPadMode = (deck: DeckId, mode: PadMode) => {
    setPadModes((current) => ({ ...current, [deck]: mode }));
    noteControllerActivity(`Deck ${deck} pad mode ${mode === 'sample' ? 'sampler' : mode}`);
  };

  const cyclePadMode = (deck: DeckId) => {
    const currentMode = padModesRef.current[deck] ?? 'cue';
    const next = PAD_MODE_ORDER[(PAD_MODE_ORDER.indexOf(currentMode) + 1) % PAD_MODE_ORDER.length];
    setPadMode(deck, next);
  };

  /** Pad press in the current pad mode. Used by both the on-screen pads and MIDI pads. */
  const padDown = (deck: DeckId, index: number) => {
    if (deckLockedForTeam(deck)) return;
    const pad = Math.max(0, Math.min(7, Math.trunc(index)));
    const mode = padModesRef.current[deck] ?? 'cue';
    if (mode === 'cue') {
      noteControllerActivity(`Deck ${deck} hot cue ${pad + 1}`);
      hotDown(deck, pad);
      return;
    }
    if (mode === 'loop') {
      noteControllerActivity(`Deck ${deck} loop pad ${pad + 1}`);
      setLoopBeats(deck, PAD_LOOP_BEATS[pad]);
      return;
    }
    if (mode === 'jump') {
      noteControllerActivity(`Deck ${deck} beat jump ${PAD_JUMPS[pad]}`);
      beatJump(deck, PAD_JUMPS[pad]);
      return;
    }
    if (mode === 'fx') {
      if (pad >= PAD_FX_TYPES.length) {
        // Pad 8 is HOLD: keep the selected FX on after the finger lifts.
        const next = !(fxHoldRef.current[deck] && fxOn[deck]);
        setFxHold((current) => ({ ...current, [deck]: next }));
        setFxOn((current) => ({ ...current, [deck]: next }));
        if (next) setFxWet((current) => Math.max(current, 0.7));
        noteControllerActivity(`Deck ${deck} pad FX hold ${next ? 'on' : 'off'}`);
        return;
      }
      setFxType(PAD_FX_TYPES[pad % PAD_FX_TYPES.length]);
      setFxOn((current) => ({ ...current, [deck]: true }));
      setFxWet((current) => Math.max(current, 0.7));
      noteControllerActivity(`Deck ${deck} pad FX ${PAD_FX_TYPES[pad % PAD_FX_TYPES.length]}`);
      return;
    }
    if (mode === 'sample') {
      noteControllerActivity(`Sampler pad ${pad + 1}`);
      window.dispatchEvent(new CustomEvent('freq-sampler-pad', { detail: { deck, index: pad } }));
      return;
    }
    if (mode === 'roller') {
      if (loops[deck]) {
        exitLoop(deck);
        rollerStart.current[deck] = null;
        return;
      }
      rollerStart.current[deck] = { time: engine.position(deck).time, at: performance.now() };
      if (!engine.position(deck).playing) void engine.play(deck);
      setLoopBeats(deck, PAD_LOOP_BEATS[pad]);
      noteControllerActivity(`Deck ${deck} loop roll ${PAD_LOOP_BEATS[pad]} beats`);
      return;
    }
    if (mode === 'key') {
      const shift = PAD_KEYS[pad];
      setSemitones((current) => ({ ...current, [deck]: current[deck] === shift ? 0 : shift }));
      noteControllerActivity(`Deck ${deck} key shift ${shift >= 0 ? '+' : ''}${shift}`);
    }
  };

  /** Pad release: momentary cues, pad FX and roller return cleanly. */
  const padUp = (deck: DeckId, index: number) => {
    const pad = Math.max(0, Math.min(7, Math.trunc(index)));
    const mode = padModesRef.current[deck] ?? 'cue';
    if (mode === 'cue') {
      hotUp(deck, pad);
      return;
    }
    if (mode === 'fx') {
      if (pad >= PAD_FX_TYPES.length) return;
      if (fxHoldRef.current[deck] && fxOn[deck]) return;
      setFxOn((current) => ({ ...current, [deck]: false }));
      return;
    }
    if (mode === 'roller') {
      const start = rollerStart.current[deck];
      if (!start) return;
      rollerStart.current[deck] = null;
      exitLoop(deck);
      const elapsed = Math.max(0, (performance.now() - start.at) / 1000);
      const pos = engine.position(deck);
      const max = pos.duration ? Math.max(0, pos.duration - 0.05) : 1e9;
      engine.seekSeconds(deck, Math.max(0, Math.min(max, start.time + elapsed)));
    }
  };

  const tap = (deck: DeckId) => {
    const now = performance.now();
    const list = taps.current[deck].filter((time) => now - time < 2500);
    list.push(now);
    taps.current[deck] = list;
    if (list.length < 3) return;
    const bpm = Math.round(((60000 * (list.length - 1)) / (list[list.length - 1] - list[0])) * 10) / 10;
    if (bpm < 60 || bpm > 200) return;
    setDecks((current) => ({ ...current, [deck]: { ...current[deck], bpm } }));
    const trackId = decksRef.current[deck].trackId;
    if (trackId) {
      const found = libraryRef.current.find((track) => track.id === trackId);
      if (found) void saveOfflineMeta(toOfflineMeta({ ...found, bpm }));
      setLibrary((current) => current.map((track) => (track.id === trackId ? { ...track, bpm } : track)));
    }
  };

  const nudgeGrid = (deck: DeckId, seconds: number) => {
    const downbeat = Math.max(0, decksRef.current[deck].downbeat + seconds);
    setDecks((current) => ({ ...current, [deck]: { ...current[deck], downbeat } }));
    const trackId = decksRef.current[deck].trackId;
    if (trackId) {
      const found = libraryRef.current.find((track) => track.id === trackId);
      if (found) {
        const patched = { ...found, downbeat };
        setLibrary((current) => current.map((track) => (track.id === trackId ? patched : track)));
        void saveOfflineMeta(toOfflineMeta(patched));
      }
    }
  };

  const toggleSlip = (deck: DeckId) => {
    if (slipRef.current[deck]) {
      engine.setSlip(deck, false);
      const time = engine.position(deck).time;
      setLoops((current) => {
        const loop = current[deck];
        if (loop && (time < loop.inn || time >= loop.out)) return { ...current, [deck]: null };
        return current;
      });
      setSlip((current) => ({ ...current, [deck]: false }));
      return;
    }
    engine.setSlip(deck, true);
    setSlip((current) => ({ ...current, [deck]: true }));
  };

  const toggleMaster = (deck: DeckId) => {
    setMasterDeck((current) => (current === deck ? null : deck));
    setSync((current) => ({ ...current, [deck]: false }));
  };

  const toggleSync = (deck: DeckId) => {
    if (!masterRef.current || masterRef.current === deck) {
      setMasterDeck(deck);
      setSync((current) => ({ ...current, [deck]: false }));
      return;
    }
    setSync((current) => ({ ...current, [deck]: !current[deck] }));
    window.setTimeout(() => alignDeck(deck), 40);
  };

  const seek = (deck: DeckId, fraction: number) => {
    seekGuard.current = performance.now();
    delete restoredSeek.current[deck];
    engine.seek(deck, fraction);
  };

  const addMemory = (deck: DeckId) => {
    const state = decksRef.current[deck];
    const time = quantizeTime(engine.position(deck).time, state.bpm, state.downbeat, quantizeRef.current);
    const next = [...(memory[deck] || []), time].sort((a, b) => a - b).slice(0, 16);
    setMemory((current) => ({ ...current, [deck]: next }));
    if (state.trackId) {
      const found = libraryRef.current.find((track) => track.id === state.trackId);
      if (found) void saveOfflineMeta(toOfflineMeta({ ...found, memory: next }));
      setLibrary((current) => current.map((track) => (track.id === state.trackId ? { ...track, memory: next } : track)));
    }
  };

  const armMic = async () => {
    await engine.enableMic();
    engine.setMicGain(micGain);
    setMicOn(true);
  };

  const setPitchRange = (next: 6 | 8 | 10 | 16 | 50) => {
    setPitchRangeState(next);
    setPitch((current) => {
      const clamped = { ...current };
      DECKS.forEach((id) => {
        clamped[id] = Math.max(-next, Math.min(next, current[id]));
      });
      return clamped;
    });
  };

  const loadTrackById = (deck: DeckId, id: string) => {
    const track = libraryRef.current.find((item) => item.id === id);
    if (track) loadDeck(deck, track);
  };

  const browse = (step: number) => {
    const list = libraryRef.current;
    if (!list.length || !step) return;
    const current = browserTrackIdRef.current;
    let index = current ? list.findIndex((track) => track.id === current) : -1;
    if (index < 0) index = step > 0 ? 0 : list.length - 1;
    else index = (index + (step > 0 ? 1 : -1) + list.length) % list.length;
    const next = list[index].id;
    browserTrackIdRef.current = next;
    setBrowserTrackId(next);
  };

  const midi = (action: string, value: number, edge: MidiEdge, raw = Math.round(value * 127)) => {
    const [kind, a, b] = action.split(':');
    const deck = a as DeckId;
    if (kind === 'shift') return;
    // A locked deck ignores every controller action, including load, play and cue.
    if ((deck === 'A' || deck === 'B') && isDeckLockedNow(deck)) return;
    if (kind === 'browse' && edge === 'cc') {
      const delta = relativeDelta(raw);
      if (delta) browse(delta > 0 ? 1 : -1);
      noteControllerActivity('Browsing the track list');
      return;
    }
    if (kind === 'fxnext' && edge === 'note-on') {
      setFxType((current) => PAD_FX_TYPES[(PAD_FX_TYPES.indexOf(current) + 1) % PAD_FX_TYPES.length]);
      noteControllerActivity('Beat FX next');
      return;
    }
    if (kind === 'fxprev' && edge === 'note-on') {
      setFxType((current) => PAD_FX_TYPES[(PAD_FX_TYPES.indexOf(current) - 1 + PAD_FX_TYPES.length) % PAD_FX_TYPES.length]);
      noteControllerActivity('Beat FX previous');
      return;
    }
    if (kind === 'fxselect' && edge === 'note-on') {
      const index = Math.max(0, Math.min(PAD_FX_TYPES.length - 1, Number(a) - 1));
      setFxType(PAD_FX_TYPES[index]);
      noteControllerActivity(`Beat FX ${PAD_FX_TYPES[index]}`);
      return;
    }
    if (kind === 'fxbeatnext' && edge === 'note-on') {
      setFxBeats((current) => FX_BEAT_OPTIONS[(FX_BEAT_OPTIONS.indexOf(current) + 1 + FX_BEAT_OPTIONS.length) % FX_BEAT_OPTIONS.length]);
      noteControllerActivity('Beat FX beats');
      return;
    }
    if (kind === 'fxbeatprev' && edge === 'note-on') {
      setFxBeats((current) => FX_BEAT_OPTIONS[(FX_BEAT_OPTIONS.indexOf(current) - 1 + FX_BEAT_OPTIONS.length) % FX_BEAT_OPTIONS.length]);
      noteControllerActivity('Beat FX beats');
      return;
    }
    if (kind === 'beatfx' && edge === 'note-on') {
      const target = masterRef.current || 'A';
      const nextOn = !fxOn[target];
      setFxOn((current) => ({ ...current, [target]: nextOn }));
      if (!nextOn) setFxHold((current) => ({ ...current, [target]: false }));
      noteControllerActivity('Beat FX on / off');
      return;
    }
    if (kind === 'fxbeats' && edge === 'cc') {
      const index = Math.max(0, Math.min(FX_BEAT_OPTIONS.length - 1, Math.round(value * (FX_BEAT_OPTIONS.length - 1))));
      setFxBeats(FX_BEAT_OPTIONS[index]);
      return;
    }
    if (kind === 'cuemix' && edge === 'cc') {
      setCueMix(value);
      noteControllerActivity('Headphone mix');
      return;
    }
    if (kind === 'cuelevel' && edge === 'cc') {
      setCueLevel(value);
      noteControllerActivity('Headphone level');
      return;
    }
    if (kind === 'splitcue' && (edge === 'note-on' || (edge === 'cc' && raw >= 64))) {
      setRoutingSplitCue(!getRoutingState().settings.splitCue);
      noteControllerActivity('Split cue');
      return;
    }
    if (kind === 'mastercue' && (edge === 'note-on' || (edge === 'cc' && raw >= 64))) {
      setRoutingMasterCue(!getRoutingState().settings.masterCue);
      noteControllerActivity('Master cue');
      return;
    }
    if (kind === 'temprange' && edge === 'note-on') {
      if (!DECKS.includes(a as DeckId)) return;
      const order = [6, 8, 10, 16, 50] as const;
      const next = order[(order.indexOf(pitchRangeRef.current as (typeof order)[number]) + 1) % order.length];
      setPitchRange(next);
      noteControllerActivity(`Deck ${a} tempo range ±${next}%`);
      return;
    }
    if (kind === 'quantize' && edge === 'note-on') {
      setQuantize((on) => !on);
      noteControllerActivity('Quantize button');
      return;
    }
    if (kind === 'cross' && edge === 'cc') {
      setCross(value);
      noteControllerActivity(`Crossfader ${Math.round(value * 100)}%`);
      return;
    }
    if (kind === 'mic' && edge === 'cc') {
      const level = value * 1.5;
      setMicGain(level);
      noteControllerActivity('Mic volume');
      const mic = readMics().mics.find((item) => item.team === 'dj');
      if (mic) setMicLevel(mic.id, level);
      else engine.setMicGain(level);
      return;
    }
    if (kind === 'fxwet' && edge === 'cc') {
      setFxWet(value);
      noteControllerActivity('FX knob');
      return;
    }
    if (kind === 'mastergain' && edge === 'cc') {
      setMaster(value * 1.5);
      noteControllerActivity('Master volume');
      return;
    }
    if (!DECKS.includes(deck)) return;
    if (edge === 'cc') {
      if (kind === 'jog') {
        const delta = relativeDelta(raw);
        if (!delta) return;
        noteControllerActivity(b === 'side' ? `Jog wheel nudge · Deck ${deck}` : `Jog wheel scratch · Deck ${deck}`);
        if (b === 'side') {
          engine.nudge(deck, delta > 0 ? 1.025 : 0.975);
          if (!jogSideTimer.current[deck]) {
            jogSideTimer.current[deck] = window.setTimeout(() => {
              jogSideTimer.current[deck] = 0;
              engine.nudge(deck, 1);
            }, 110);
          }
        } else {
          const pos = engine.position(deck);
          const max = pos.duration ? Math.max(0, pos.duration - 0.05) : 1e9;
          engine.seekSeconds(deck, Math.max(0, Math.min(max, pos.time + delta * 0.015)));
        }
        return;
      }
      if (kind === 'fader') {
        setFader((current) => ({ ...current, [deck]: value }));
        noteControllerActivity(`Deck ${deck} fader ${Math.round(value * 100)}%`);
      }
      if (kind === 'pitch') {
        const amount = (value * 2 - 1) * pitchRangeRef.current;
        setPitch((current) => ({ ...current, [deck]: amount }));
        noteControllerActivity(`Deck ${deck} pitch ${amount >= 0 ? '+' : ''}${amount.toFixed(1)}%`);
      }
      if (kind === 'filter') {
        setFilter((current) => ({ ...current, [deck]: value * 2 - 1 }));
        noteControllerActivity(`Deck ${deck} filter`);
      }
      if (kind === 'trim') {
        setTrim((current) => ({ ...current, [deck]: value * 1.5 }));
        noteControllerActivity(`Deck ${deck} trim`);
      }
      if (kind === 'eqhi') {
        setEq((current) => ({ ...current, [deck]: { ...current[deck], hi: value } }));
        noteControllerActivity(`Deck ${deck} high EQ`);
      }
      if (kind === 'eqmid') {
        setEq((current) => ({ ...current, [deck]: { ...current[deck], mid: value } }));
        noteControllerActivity(`Deck ${deck} mid EQ`);
      }
      if (kind === 'eqlow') {
        setEq((current) => ({ ...current, [deck]: { ...current[deck], low: value } }));
        noteControllerActivity(`Deck ${deck} low EQ`);
      }
      return;
    }
    if (edge === 'note-off') {
      if (kind === 'cue') cueUp(deck);
      if (kind === 'hot') padUp(deck, Number(b));
      if (kind === 'bend') engine.nudge(deck, 1);
      return;
    }
    if (kind === 'padmode') {
      const mode = PAD_MODE_LOOKUP[b];
      if (mode) setPadMode(deck, mode);
      return;
    }
    if (kind === 'padmodecycle') {
      cyclePadMode(deck);
      return;
    }
    if (kind === 'clearhot') {
      clearHot(deck, Number(b));
      noteControllerActivity(`Deck ${deck} clear hot cue ${Number(b) + 1}`);
      return;
    }
    if (kind === 'mastersync') {
      setMasterDeck(deck);
      setSync((current) => {
        const next = { ...current };
        activeDecks.forEach((item) => { next[item] = item !== deck && Boolean(decksRef.current[item].trackId); });
        next[deck] = false;
        return next;
      });
      noteControllerActivity(`Deck ${deck} master sync`);
      return;
    }
    if (kind === 'cueset') {
      setCue(deck);
      noteControllerActivity(`Deck ${deck} cue point set`);
      return;
    }
    if (kind === 'fxoff') {
      setFxOn((current) => ({ ...current, [deck]: false }));
      return;
    }
    if (kind === 'load') {
      const track = libraryRef.current.find((item) => item.id === browserTrackIdRef.current) ?? libraryRef.current[0];
      if (track) loadDeck(deck, track);
      noteControllerActivity(`Loaded a song on Deck ${deck}`);
      return;
    }
    if (kind === 'loopin') {
      markLoopIn(deck);
      noteControllerActivity(`Deck ${deck} loop in`);
      return;
    }
    if (kind === 'loopout') {
      markLoopOut(deck);
      noteControllerActivity(`Deck ${deck} loop out`);
      return;
    }
    if (kind === 'reloop') {
      if (loops[deck]) exitLoop(deck);
      else reloop(deck);
      noteControllerActivity(`Deck ${deck} loop`);
      return;
    }
    if (kind === 'beatloop') {
      setLoopBeats(deck, 4);
      noteControllerActivity(`Deck ${deck} beat loop`);
      return;
    }
    if (kind === 'loophalf') {
      if (loops[deck]) scaleLoop(deck, 0.5);
      noteControllerActivity(`Deck ${deck} loop half`);
      return;
    }
    if (kind === 'loopdouble') {
      if (loops[deck]) scaleLoop(deck, 2);
      noteControllerActivity(`Deck ${deck} loop double`);
      return;
    }
    if (kind === 'assign') {
      if (b === 'A' || b === 'THRU' || b === 'B') setAssign((current) => ({ ...current, [deck]: b }));
      noteControllerActivity(`Deck ${deck} FX assign ${b}`);
      return;
    }
    if (kind === 'play') {
      noteControllerActivity(`Deck ${deck} ${engine.position(deck).playing ? 'pause' : 'play'}`);
      void play(deck);
    }
    if (kind === 'cue') {
      noteControllerActivity(`Deck ${deck} cue`);
      void cueDown(deck);
    }
    if (kind === 'sync') {
      toggleSync(deck);
      noteControllerActivity(`Deck ${deck} sync`);
    }
    if (kind === 'master') {
      toggleMaster(deck);
      noteControllerActivity(`Deck ${deck} master`);
    }
    if (kind === 'pfl') {
      setPfl((current) => ({ ...current, [deck]: !current[deck] }));
      noteControllerActivity(`Deck ${deck} headphone cue`);
    }
    if (kind === 'slip') {
      toggleSlip(deck);
      noteControllerActivity(`Deck ${deck} slip`);
    }
    if (kind === 'key') {
      setKeyLock((current) => ({ ...current, [deck]: !current[deck] }));
      noteControllerActivity(`Deck ${deck} key lock`);
    }
    if (kind === 'fx') {
      setFxOn((current) => ({ ...current, [deck]: !current[deck] }));
      noteControllerActivity(`Deck ${deck} FX`);
    }
    if (kind === 'hot') {
      padDown(deck, Number(b));
    }
    if (kind === 'bend') {
      noteControllerActivity(`Deck ${deck} pitch bend`);
      engine.nudge(deck, b === 'down' ? 0.96 : 1.04);
    }
  };

  const channels = useCallback(
    () =>
      activeDecks.map((deck, index) => ({
        index: index + 1,
        title: decks[deck].title,
        playing: !engine.decks[deck].paused && Boolean(engine.decks[deck].src),
      })),
    [activeDecks, decks, engine],
  );

  const applyDeckCount = (next: number, persist: boolean) => {
    const clamped = decksForCount(next).length;
    setDeckCountState(clamped);
    if (persist) {
      laptopCountRef.current = clamped;
      writeSavedDeckCount(clamped);
    }
    if (masterRef.current && DECKS.indexOf(masterRef.current) >= clamped) setMasterDeck('A');
  };

  const addDeck = () => applyDeckCount(deckCountRef.current + 1, true);
  const removeDeck = () => applyDeckCount(deckCountRef.current - 1, true);

  const noteHardware = useCallback((source: 'midi' | 'devices', names: string[]) => {
    hardwareNames.current[source] = names;
    const combined = [...hardwareNames.current.midi, ...hardwareNames.current.devices];
    const hardware = describeHardware(combined);
    const key = `${hardware.decks ?? ''}|${hardware.label}`;
    if (key === hardwareKey.current) return;
    const hadCount = /^[234]\|/.test(hardwareKey.current);
    hardwareKey.current = key;
    setHardwareLabel(hardware.label);
    if (hardware.decks != null) {
      if (!hadCount) laptopCountRef.current = deckCountRef.current;
      applyDeckCount(hardware.decks, false);
      return;
    }
    // Hardware with no deck count (a single player or a mixer) returns to the laptop deck count.
    if (hadCount) applyDeckCount(laptopCountRef.current, false);
  }, []);

  // FREQ 1.4.19: full session capture and restore. These read and write the
  // real desk state and engine, so the persisted session is the source of truth.
  const captureSession = (): DeskSessionCapture => {
    const outDecks: Record<string, DeckSessionCapture> = {};
    for (const id of DECKS) {
      const deck = decksRef.current[id];
      const track = deck.trackId ? libraryRef.current.find((item) => item.id === deck.trackId) : undefined;
      const pos = engine.position(id);
      const span = loops[id];
      const pending = pendingRestore.current[id];
      const restored = restoredSeek.current[id];
      let position = Number.isFinite(pos?.time) ? Math.max(0, pos.time) : 0;
      if (pending) position = Math.max(0, pending.position);
      else if (restored && deck.trackId === restored.trackId && !pos?.playing) position = restored.position;
      else if (restored) delete restoredSeek.current[id];
      outDecks[id] = {
        trackId: deck.trackId,
        title: deck.title,
        relPath: track?.relPath || '',
        position,
        cuePoint: cuePoint[id] || 0,
        hotCues: (hotCues[id] || blankCues()).map((cue) => (cue ? { ...cue } : null)),
        memory: (memory[id] || []).slice(),
        loop: span ? { inn: span.inn, out: span.out, beats: span.beats } : null,
        bpm: deck.bpm,
        downbeat: deck.downbeat,
        key: deck.key,
        keyName: deck.keyName,
        pitch: pitch[id] || 0,
        trim: trim[id],
        eq: { ...eq[id] },
        filter: filter[id] || 0,
        fader: fader[id],
        assign: assign[id],
        pfl: Boolean(pfl[id]),
        keyLock: keyLock[id] !== false,
        semitones: semitones[id] || 0,
        sync: Boolean(sync[id]),
        slip: Boolean(slip[id]),
        padMode: padModes[id] || 'cue',
        fxOn: Boolean(fxOn[id]),
      };
    }
    return {
      decks: outDecks,
      deckCount: deckCountRef.current,
      mixer: {
        cross,
        curve,
        master,
        quantize,
        masterDeck,
        micOn,
        micGain,
        pitchRange,
      },
      fx: {
        type: fxType,
        beats: fxBeats,
        wet: fxWet,
        hold: { ...fxHold },
      },
      crates: cratesRef.current.map((crate) => ({ id: crate.id, name: crate.name, trackIds: crate.trackIds.slice() })),
      crateId,
      prepare: prepareRef.current.slice(),
    };
  };

  const restoreSession = (data: DeskSessionCapture | null | undefined) => {
    if (!data || typeof data !== 'object' || !data.decks) return;
    if (Number.isFinite(Number(data.deckCount))) applyDeckCount(Number(data.deckCount), true);
    const m = (data.mixer || {}) as Partial<DeskSessionCapture['mixer']>;
    const nextCross = Math.max(0, Math.min(1, numOr(m.cross, cross)));
    const nextCurve: CrossCurve = m.curve === 'linear' || m.curve === 'cut' ? m.curve : 'smooth';
    const nextMaster = Math.max(0, Math.min(2, numOr(m.master, master)));
    const nextMasterDeck: DeckId | null = m.masterDeck === 'A' || m.masterDeck === 'B' || m.masterDeck === 'C' || m.masterDeck === 'D' ? m.masterDeck : null;
    const nextQuantize = boolOr(m.quantize, quantize);
    const nextMicOn = boolOr(m.micOn, micOn);
    const nextMicGain = Math.max(0, Math.min(1.5, numOr(m.micGain, micGain)));
    setCross(nextCross);
    setCurve(nextCurve);
    setMaster(nextMaster);
    setQuantize(nextQuantize);
    setMasterDeck(nextMasterDeck);
    setMicOn(nextMicOn);
    setMicGain(nextMicGain);
    engine.setCrossfader(nextCross);
    engine.setCrossCurve(nextCurve);
    engine.setMaster(nextMaster);
    engine.setMicGain(nextMicGain);
    const range = numOr(m.pitchRange, pitchRange);
    if (range === 6 || range === 8 || range === 10 || range === 16 || range === 50) setPitchRangeState(range);

    const fx = data.fx || ({} as DeskSessionCapture['fx']);
    const fxTypes: FxType[] = ['off', 'echo', 'delay', 'reverb', 'flanger', 'phaser', 'crush', 'filter'];
    const nextFxType: FxType = fxTypes.includes(fx.type as FxType) ? fx.type as FxType : 'echo';
    const nextFxBeats = Math.max(0.0625, Math.min(64, numOr(fx.beats, fxBeats)));
    const nextFxWet = Math.max(0, Math.min(1, numOr(fx.wet, fxWet)));
    setFxType(nextFxType);
    setFxBeats(nextFxBeats);
    setFxWet(nextFxWet);
    setFxHold({ A: Boolean(fx.hold?.A), B: Boolean(fx.hold?.B), C: Boolean(fx.hold?.C), D: Boolean(fx.hold?.D) });
    engine.setFxType(nextFxType);
    engine.setFxBeats(nextFxBeats);
    engine.setFxWet(nextFxWet);

    if (Array.isArray(data.crates)) {
      const restoredCrates = data.crates.flatMap((crate) => {
        if (!crate || typeof crate !== 'object' || typeof crate.id !== 'string') return [];
        return [{
          id: crate.id.slice(0, 80),
          name: String(crate.name || 'Crate').slice(0, 80),
          trackIds: Array.isArray(crate.trackIds) ? crate.trackIds.filter((id): id is string => typeof id === 'string') : [],
        }];
      });
      setCrates(restoredCrates);
      writeOfflineCrates(restoredCrates);
    }
    if (typeof data.crateId === 'string') {
      setCrateId(data.crateId);
      writeOfflineCrateId(data.crateId);
    }
    if (Array.isArray(data.prepare)) {
      const restoredPrepare = data.prepare.filter((id): id is string => typeof id === 'string');
      setPrepare(restoredPrepare);
      writeOfflinePrepare(restoredPrepare);
    }

    const validAssign = (value: unknown, fallback: XfAssign): XfAssign => (value === 'A' || value === 'B' || value === 'THRU' ? value : fallback);
    const validPadMode = (value: unknown, fallback: PadMode): PadMode => (typeof value === 'string' && PAD_MODE_ORDER.includes(value as PadMode) ? value as PadMode : fallback);
    for (const id of DECKS) {
      const cap = data.decks[id];
      if (!cap) continue;
      const hot = Array.isArray(cap.hotCues)
        ? Array.from({ length: 8 }, (_, index) => {
            const cue = cap.hotCues[index];
            return cue && Number.isFinite(Number(cue.time)) ? { time: Math.max(0, Number(cue.time)), color: String(cue.color || '#adc899') } : null;
          })
        : blankCues();
      const mem = Array.isArray(cap.memory) ? cap.memory.map(Number).filter(Number.isFinite).slice(0, 16) : [];
      const savedLoop = cap.loop && Number.isFinite(Number(cap.loop.inn)) && Number.isFinite(Number(cap.loop.out)) && Number(cap.loop.out) > Number(cap.loop.inn)
        ? { inn: Number(cap.loop.inn), out: Number(cap.loop.out), beats: cap.loop.beats == null ? null : Number(cap.loop.beats) }
        : null;
      setHotCues((current) => ({ ...current, [id]: hot }));
      setMemory((current) => ({ ...current, [id]: mem }));
      setCuePoint((current) => ({ ...current, [id]: Math.max(0, numOr(cap.cuePoint, 0)) }));
      setLoops((current) => ({ ...current, [id]: savedLoop }));
      if (savedLoop) engine.setLoop(id, savedLoop.inn, savedLoop.out);
      else engine.clearLoop(id);
      const nextPitch = numOr(cap.pitch, 0);
      const nextTrim = Math.max(0, Math.min(1.5, numOr(cap.trim, trim[id])));
      const nextEq = {
        hi: Math.max(0, Math.min(1, numOr(cap.eq?.hi, eq[id].hi))),
        mid: Math.max(0, Math.min(1, numOr(cap.eq?.mid, eq[id].mid))),
        low: Math.max(0, Math.min(1, numOr(cap.eq?.low, eq[id].low))),
      };
      const nextFilter = Math.max(-1, Math.min(1, numOr(cap.filter, filter[id])));
      const nextFader = Math.max(0, Math.min(1, numOr(cap.fader, fader[id])));
      const nextAssign = validAssign(cap.assign, assign[id]);
      const nextPfl = boolOr(cap.pfl, pfl[id]);
      const nextKeyLock = boolOr(cap.keyLock, keyLock[id]);
      const nextSemitones = Math.max(-12, Math.min(12, Math.round(numOr(cap.semitones, 0))));
      const nextSync = boolOr(cap.sync, sync[id]);
      const nextSlip = boolOr(cap.slip, slip[id]);
      const nextFxOn = boolOr(cap.fxOn, fxOn[id]);
      setPitch((current) => ({ ...current, [id]: nextPitch }));
      setTrim((current) => ({ ...current, [id]: nextTrim }));
      setEq((current) => ({ ...current, [id]: nextEq }));
      setFilter((current) => ({ ...current, [id]: nextFilter }));
      setFader((current) => ({ ...current, [id]: nextFader }));
      setAssign((current) => ({ ...current, [id]: nextAssign }));
      setPfl((current) => ({ ...current, [id]: nextPfl }));
      setKeyLock((current) => ({ ...current, [id]: nextKeyLock }));
      setSemitones((current) => ({ ...current, [id]: nextSemitones }));
      setSync((current) => ({ ...current, [id]: nextSync }));
      setSlip((current) => ({ ...current, [id]: nextSlip }));
      setFxOn((current) => ({ ...current, [id]: nextFxOn }));
      setPadModes((current) => ({ ...current, [id]: validPadMode(cap.padMode, padModes[id]) }));
      engine.setPitch(id, nextPitch);
      engine.setTrim(id, nextTrim);
      engine.setEq(id, 'hi', nextEq.hi);
      engine.setEq(id, 'mid', nextEq.mid);
      engine.setEq(id, 'low', nextEq.low);
      engine.setFilter(id, nextFilter);
      engine.setChannelGain(id, nextFader);
      engine.setAssign(id, nextAssign);
      engine.setCue(id, nextPfl);
      engine.setKeyLock(id, nextKeyLock);
      engine.setKeyShift(id, nextKeyLock ? nextSemitones : 0);
      engine.setSlip(id, nextSlip);
      engine.setFxAssign(id, nextFxOn);

      const grid = {
        bpm: Math.max(0, numOr(cap.bpm, 0)),
        downbeat: Math.max(0, numOr(cap.downbeat, 0)),
        key: typeof cap.key === 'string' ? cap.key : '',
        keyName: typeof cap.keyName === 'string' ? cap.keyName : '',
      };
      const trackId = typeof cap.trackId === 'string' && cap.trackId ? cap.trackId : null;
      if (trackId) {
        delete restoredSeek.current[id];
        pendingRestore.current[id] = {
          trackId,
          relPath: typeof cap.relPath === 'string' ? cap.relPath : '',
          title: typeof cap.title === 'string' ? cap.title : 'Saved track',
          position: Math.max(0, numOr(cap.position, 0)),
          grid,
        };
        setDecks((current) => ({
          ...current,
          [id]: {
            ...current[id],
            title: typeof cap.title === 'string' ? cap.title : current[id].title,
            trackId,
            bpm: grid.bpm,
            downbeat: grid.downbeat,
            key: grid.key,
            keyName: grid.keyName,
            loading: false,
            error: '',
          },
        }));
      } else {
        delete pendingRestore.current[id];
        delete restoredSeek.current[id];
        engine.unload(id);
        setDecks((current) => ({ ...current, [id]: { ...EMPTY_DECK } }));
      }
    }
  };

  // Tracks from the local library may finish loading after the session restore
  // request (for example while the saved music folder reconnects). Put each
  // saved track on its deck as soon as its library row exists.
  useEffect(() => {
    for (const id of DECKS) {
      const pending = pendingRestore.current[id];
      if (!pending || (pending as { loading?: boolean }).loading) continue;
      const track = (pending.trackId ? libraryRef.current.find((item) => item.id === pending.trackId) : undefined)
        || (pending.relPath ? libraryRef.current.find((item) => item.relPath === pending.relPath) : undefined);
      if (!track) continue;
      (pending as { loading?: boolean }).loading = true;
      // Use the real library id so applyLoad matches the saved grid and position.
      pending.trackId = track.id;
      loadDeck(id, track);
    }
  }, [library, loadDeck]);

  return {
    library,
    addFiles,
    removeTrack,
    folder,
    folderOffer,
    pickMusicFolder,
    rescanMusicFolder,
    acceptFolderOffer,
    cancelFolderOffer,
    importFolderFiles,
    decks,
    loadDeck,
    loadTrackById,
    deckCount,
    activeDecks,
    hardwareLabel,
    addDeck,
    removeDeck,
    noteHardware,
    eject,
    pitch,
    setPitch,
    pitchRange,
    setPitchRange,
    fader,
    setFader,
    trim,
    setTrim,
    eq,
    setEq,
    filter,
    setFilter,
    assign,
    setAssign,
    cross,
    setCross,
    curve,
    setCurve,
    master,
    setMaster,
    micOn,
    micGain,
    setMicGain,
    armMic,
    hotCues,
    memory,
    cuePoint,
    loops,
    slip,
    sync,
    masterDeck,
    keyLock,
    setKeyLock,
    semitones,
    setSemitones,
    quantize,
    setQuantize,
    pfl,
    setPfl,
    fxOn,
    setFxOn,
    fxHold,
    setFxHold,
    fxType,
    setFxType,
    fxBeats,
    setFxBeats,
    fxWet,
    setFxWet,
    padModes,
    setPadMode,
    cyclePadMode,
    padDown,
    padUp,
    cueMix,
    setCueMix,
    cueLevel,
    setCueLevel,
    splitCue,
    setSplitCue,
    crates,
    setCrates,
    crateId,
    setCrateId,
    prepare,
    setPrepare,
    history,
    setRating,
    play,
    cueDown,
    cueUp,
    setCue,
    hotDown,
    hotUp,
    clearHot,
    setLoopBeats,
    markLoopIn,
    markLoopOut,
    scaleLoop,
    exitLoop,
    reloop,
    beatJump,
    tap,
    nudgeGrid,
    toggleSlip,
    toggleMaster,
    toggleSync,
    seek,
    addMemory,
    midi,
    channels,
    captureSession,
    restoreSession,
    browserTrackId,
    setBrowserTrackId,
  };
}

export type Desk = ReturnType<typeof useDesk>;

type SortKey = 'title' | 'artist' | 'bpm' | 'key' | 'duration';
