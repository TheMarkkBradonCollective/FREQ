import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { decksForCount, describeHardware, readSavedDeckCount, writeSavedDeckCount } from '../dj/decks';
import type { MidiEdge } from '../dj/midi';
import { relativeDelta } from '../dj/controllerMap';
import { compatibleKeys, formatDuration, jumpBeats, quantizeTime, splitName } from '../dj/theory';
import { readMics, setMicLevel } from '../mics';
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
import type { CrossCurve, DeckId, FxType, StudioEngine, XfAssign } from '../studioEngine';

export type { DeckId };
export const DECKS: DeckId[] = ['A', 'B', 'C', 'D'];
export const DECK_COLOR: Record<DeckId, string> = { A: '#2fa8ff', B: '#ff7a1a', C: '#3ddc84', D: '#b26bff' };
export const HOT_COLORS = ['#ff3b47', '#ff7a1a', '#f2d21b', '#19d36b', '#2fa8ff', '#7a5cff', '#ff4dcb', '#e6e8eb'];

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
  low: Float32Array | null;
  mid: Float32Array | null;
  high: Float32Array | null;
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
  low: null,
  mid: null,
  high: null,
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
  const [fxType, setFxType] = useState<FxType>('echo');
  const [fxBeats, setFxBeats] = useState(1);
  const [fxWet, setFxWet] = useState(0.45);
  const [crates, setCrates] = useState<Crate[]>(readOfflineCrates);
  const [crateId, setCrateId] = useState<string>(readOfflineCrateId);
  const [prepare, setPrepare] = useState<string[]>(readOfflinePrepare);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [browserTrackId, setBrowserTrackId] = useState<string | null>(null);

  const decksRef = useRef(decks);
  decksRef.current = decks;
  const browserTrackIdRef = useRef<string | null>(browserTrackId);
  browserTrackIdRef.current = browserTrackId;
  const libraryRef = useRef(library);
  libraryRef.current = library;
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
  const heldHot = useRef<{ deck: DeckId; index: number; wasPlaying: boolean } | null>(null);
  const loopInMark = useRef<Record<DeckId, number | null>>({ A: null, B: null, C: null, D: null });
  const lastLoop = useRef<Record<DeckId, LoopSpan | null>>({ A: null, B: null, C: null, D: null });
  const taps = useRef<Record<DeckId, number[]>>({ A: [], B: [], C: [], D: [] });
  const seekGuard = useRef(0);
  const pitchRangeRef = useRef(pitchRange);
  pitchRangeRef.current = pitchRange;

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

  // Restore the local collection (audio blobs, analysis, cues) from this computer.
  useEffect(() => {
    let dead = false;
    void loadOfflineTracks().then((rows) => {
      if (dead || !rows.length) return;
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
    return () => {
      dead = true;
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
    unique.forEach((track) => {
      const saved = stored.get(track.id) ?? Promise.resolve();
      engine.analyze(track.url).then(async (result) => {
        const patch = {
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
        };
        await saved;
        void saveOfflineMeta(toOfflineMeta({ ...track, ...patch }));
        setLibrary((current) => current.map((item) => (item.id === track.id ? { ...item, ...patch } : item)));
        setDecks((current) => {
          const next = { ...current };
          DECKS.forEach((id) => {
            if (next[id].url === track.url) next[id] = { ...next[id], loading: false, bpm: result.bpm, downbeat: result.downbeat, key: result.key, keyName: result.keyName, peaks: result.peaks, low: result.low, mid: result.mid, high: result.high };
          });
          return next;
        });
      }).catch(() => {
        setLibrary((current) => current.map((item) => (item.id === track.id ? { ...item, analyzing: false, error: 'Could not read this audio file. Check that the file is complete and in a supported format.' } : item)));
        setDecks((current) => {
          const next = { ...current };
          DECKS.forEach((id) => {
            if (next[id].url === track.url) next[id] = { ...next[id], loading: false };
          });
          return next;
        });
      });
    });
    return unique;
  };

  const loadDeck = (deck: DeckId, track: Track) => {
    setBrowserTrackId(track.id);
    engine.load(deck, track.url);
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
        url: track.url,
        trackId: track.id,
        peaks: track.peaks,
        low: track.low,
        mid: track.mid,
        high: track.high,
        loading: Boolean(track.analyzing && !track.peaks),
        bpm: track.bpm ?? 0,
        downbeat: track.downbeat,
        key: track.key ?? '',
        keyName: track.keyName ?? '',
        error: '',
      },
    }));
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
    void deleteOfflineTrack(id);
    setLibrary((current) => current.filter((item) => item.id !== id));
    setPrepare((current) => current.filter((item) => item !== id));
    setCrates((current) => current.map((crate) => ({ ...crate, trackIds: crate.trackIds.filter((item) => item !== id) })));
  };

  const play = async (deck: DeckId) => {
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
    setDecks((current) => ({ ...current, [deck]: { ...current[deck], downbeat: Math.max(0, current[deck].downbeat + seconds) } }));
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
    if (kind === 'browse' && edge === 'cc') {
      const delta = relativeDelta(raw);
      if (delta) browse(delta > 0 ? 1 : -1);
      return;
    }
    if (kind === 'quantize' && edge === 'note-on') {
      setQuantize((on) => !on);
      return;
    }
    if (kind === 'cross' && edge === 'cc') {
      setCross(value);
      return;
    }
    if (kind === 'mic' && edge === 'cc') {
      const level = value * 1.5;
      setMicGain(level);
      const mic = readMics().mics.find((item) => item.team === 'dj');
      if (mic) setMicLevel(mic.id, level);
      else engine.setMicGain(level);
      return;
    }
    if (kind === 'fxwet' && edge === 'cc') {
      setFxWet(value);
      return;
    }
    if (kind === 'mastergain' && edge === 'cc') {
      setMaster(value * 1.5);
      return;
    }
    if (!DECKS.includes(deck)) return;
    if (edge === 'cc') {
      if (kind === 'jog') {
        const delta = relativeDelta(raw);
        if (!delta) return;
        if (b === 'side') {
          engine.nudge(deck, delta > 0 ? 1.025 : 0.975);
          window.setTimeout(() => engine.nudge(deck, 1), 110);
        } else {
          const pos = engine.position(deck);
          const max = pos.duration ? Math.max(0, pos.duration - 0.05) : 1e9;
          engine.seekSeconds(deck, Math.max(0, Math.min(max, pos.time + delta * 0.015)));
        }
        return;
      }
      if (kind === 'fader') setFader((current) => ({ ...current, [deck]: value }));
      if (kind === 'pitch') setPitch((current) => ({ ...current, [deck]: (value * 2 - 1) * pitchRangeRef.current }));
      if (kind === 'filter') setFilter((current) => ({ ...current, [deck]: value * 2 - 1 }));
      if (kind === 'trim') setTrim((current) => ({ ...current, [deck]: value * 1.5 }));
      if (kind === 'eqhi') setEq((current) => ({ ...current, [deck]: { ...current[deck], hi: value } }));
      if (kind === 'eqmid') setEq((current) => ({ ...current, [deck]: { ...current[deck], mid: value } }));
      if (kind === 'eqlow') setEq((current) => ({ ...current, [deck]: { ...current[deck], low: value } }));
      return;
    }
    if (edge === 'note-off') {
      if (kind === 'cue') cueUp(deck);
      if (kind === 'hot') hotUp(deck, Number(b));
      if (kind === 'bend') engine.nudge(deck, 1);
      return;
    }
    if (kind === 'load') {
      const track = libraryRef.current.find((item) => item.id === browserTrackIdRef.current) ?? libraryRef.current[0];
      if (track) loadDeck(deck, track);
      return;
    }
    if (kind === 'loopin') {
      markLoopIn(deck);
      return;
    }
    if (kind === 'loopout') {
      markLoopOut(deck);
      return;
    }
    if (kind === 'reloop') {
      if (loops[deck]) exitLoop(deck);
      else reloop(deck);
      return;
    }
    if (kind === 'beatloop') {
      setLoopBeats(deck, 4);
      return;
    }
    if (kind === 'loophalf') {
      if (loops[deck]) scaleLoop(deck, 0.5);
      return;
    }
    if (kind === 'loopdouble') {
      if (loops[deck]) scaleLoop(deck, 2);
      return;
    }
    if (kind === 'assign') {
      if (b === 'A' || b === 'THRU' || b === 'B') setAssign((current) => ({ ...current, [deck]: b }));
      return;
    }
    if (kind === 'play') void play(deck);
    if (kind === 'cue') void cueDown(deck);
    if (kind === 'sync') toggleSync(deck);
    if (kind === 'master') toggleMaster(deck);
    if (kind === 'pfl') setPfl((current) => ({ ...current, [deck]: !current[deck] }));
    if (kind === 'slip') toggleSlip(deck);
    if (kind === 'key') setKeyLock((current) => ({ ...current, [deck]: !current[deck] }));
    if (kind === 'fx') setFxOn((current) => ({ ...current, [deck]: !current[deck] }));
    if (kind === 'hot') hotDown(deck, Number(b));
    if (kind === 'bend') engine.nudge(deck, b === 'down' ? 0.96 : 1.04);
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

  return {
    library,
    addFiles,
    removeTrack,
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
    fxType,
    setFxType,
    fxBeats,
    setFxBeats,
    fxWet,
    setFxWet,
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
    browserTrackId,
    setBrowserTrackId,
  };
}

export type Desk = ReturnType<typeof useDesk>;

type SortKey = 'title' | 'artist' | 'bpm' | 'key' | 'duration';
