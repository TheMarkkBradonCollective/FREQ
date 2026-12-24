/**
 * Durable local + account session storage for FREQ Studio (1.4.19).
 *
 * localStorage is the local source of truth so a restore works with no
 * internet and survives a close, crash or power cut. When the account is signed
 * in, the same library syncs to the FREQ API and merges per item (newest edit
 * wins, never silently dropping newer local work).
 */
import {
  PRACTICE_SESSION_ID,
  PRACTICE_SESSION_NAME,
  SESSION_ITEM_KEYS,
  applySessionItems,
  conflictLine,
  deleteSession as deleteLibrarySession,
  emptySessionLibrary,
  findSession,
  markSynced,
  mergeSessionLibrary,
  normalizeSessionLibrary,
  savePracticeItems,
  saveSession,
  sessionContentKey,
  setActiveSession as setLibraryActiveSession,
  type SessionConflict,
  type SessionLibrary,
  type SessionSnapshot,
} from '../../shared/sessionState.ts';

export const SESSION_STORAGE_KEY = 'freq.sessions.v1';
export const SESSION_API_PATH = '/api/studio-sessions';
export const DEFAULT_SESSION_NAME = PRACTICE_SESSION_NAME;

export const SESSION_PREF_KEYS = {
  routing: 'freq.audio.routing.v1',
  midiFeedback: 'freq.midi.feedback',
  midi: [
    'freq.midi.mappingProfiles.v2',
    'freq.midi.activeMapping.v2',
    'freq.controller.lastPort',
    'freq.controller.lastProfile',
    'freq.midiMap',
    'freq.midi.lightProfiles',
    'freq.midi.feedback',
  ],
  lightsOn: 'freq.djLights',
  lightsLevel: 'freq.djLightsLevel',
  stations: 'freq.stations',
  stationActive: 'freq.station.active',
} as const;

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function defaultStorage(): StorageLike | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* private mode */
  }
  return null;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function readLocalSessionLibrary(storage: StorageLike | null = defaultStorage()): SessionLibrary {
  if (!storage) return emptySessionLibrary();
  try {
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return emptySessionLibrary();
    return normalizeSessionLibrary(JSON.parse(raw));
  } catch {
    return emptySessionLibrary();
  }
}

export function writeLocalSessionLibrary(library: SessionLibrary, storage: StorageLike | null = defaultStorage()): SessionLibrary {
  const clean = normalizeSessionLibrary(library);
  try {
    storage?.setItem(SESSION_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* storage full or private mode: keep the in-memory copy */
  }
  return clean;
}

/* ---------------- Live capture ---------------- */

export type DeckSessionCapture = {
  trackId: string | null;
  title: string;
  relPath?: string;
  position: number;
  cuePoint: number;
  hotCues: ({ time: number; color: string } | null)[];
  memory: number[];
  loop: { inn: number; out: number; beats?: number | null } | null;
  bpm: number;
  downbeat: number;
  key: string;
  keyName: string;
  pitch: number;
  trim: number;
  eq: { hi: number; mid: number; low: number };
  filter: number;
  fader: number;
  assign: string;
  pfl: boolean;
  keyLock: boolean;
  semitones: number;
  sync: boolean;
  slip: boolean;
  padMode: string;
  fxOn: boolean;
};

export type DeskSessionCapture = {
  decks: Record<string, DeckSessionCapture>;
  deckCount: number;
  mixer: {
    cross: number;
    curve: string;
    master: number;
    quantize: boolean;
    masterDeck: string | null;
    micOn: boolean;
    micGain: number;
    pitchRange?: number;
  };
  fx: {
    type: string;
    beats: number;
    wet: number;
    hold: Record<string, boolean>;
  };
  crates: { id: string; name: string; trackIds: string[] }[];
  crateId: string;
  prepare: string[];
};

export type AppSessionCapture = {
  playlist: { id: string; title: string }[];
  layout: {
    screen: string;
    separateDj: boolean;
    accent: string;
    extended: boolean;
    team: Record<string, boolean>;
    perf: string;
  };
};

function readRaw(storage: StorageLike | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function readJson(storage: StorageLike | null, key: string): unknown {
  const raw = readRaw(storage, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Snapshot the MIDI mapping and calibration data stored by the shared controller layer. */
export function captureMidiPrefs(storage: StorageLike | null = defaultStorage()): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const key of SESSION_PREF_KEYS.midi) out[key] = readRaw(storage, key);
  return out;
}

export function captureSessionPrefs(storage: StorageLike | null = defaultStorage()): {
  routing: unknown;
  midi: Record<string, string | null>;
  lights: { on: boolean; level: string };
  stations: unknown;
  activeStationId: string;
} {
  const lightsOn = readRaw(storage, SESSION_PREF_KEYS.lightsOn);
  const lightsLevel = readRaw(storage, SESSION_PREF_KEYS.lightsLevel);
  return {
    routing: readJson(storage, SESSION_PREF_KEYS.routing),
    midi: captureMidiPrefs(storage),
    lights: {
      on: lightsOn !== '0',
      level: lightsLevel === 'bright' ? 'bright' : 'soft',
    },
    stations: readJson(storage, SESSION_PREF_KEYS.stations),
    activeStationId: readRaw(storage, SESSION_PREF_KEYS.stationActive) || '',
  };
}

export function captureSessionItems(
  desk: DeskSessionCapture,
  app: AppSessionCapture,
  storage: StorageLike | null = defaultStorage(),
): Record<string, unknown> {
  const items: Record<string, unknown> = {};
  for (const id of ['A', 'B', 'C', 'D'] as const) {
    const deck = desk.decks[id];
    if (!deck) continue;
    items[`deck.${id}.track`] = {
      trackId: deck.trackId,
      title: deck.title,
      relPath: deck.relPath || '',
      position: Number.isFinite(deck.position) ? Math.max(0, deck.position) : 0,
    };
    items[`deck.${id}.cues`] = {
      cuePoint: deck.cuePoint,
      hotCues: clone(deck.hotCues),
      memory: deck.memory.slice(),
    };
    items[`deck.${id}.loop`] = deck.loop ? clone(deck.loop) : null;
    items[`deck.${id}.grid`] = {
      bpm: deck.bpm,
      downbeat: deck.downbeat,
      key: deck.key,
      keyName: deck.keyName,
    };
    items[`deck.${id}.mixer`] = {
      pitch: deck.pitch,
      trim: deck.trim,
      eq: clone(deck.eq),
      filter: deck.filter,
      fader: deck.fader,
      assign: deck.assign,
      pfl: deck.pfl,
      keyLock: deck.keyLock,
      semitones: deck.semitones,
      sync: deck.sync,
      slip: deck.slip,
      padMode: deck.padMode,
      fxOn: deck.fxOn,
    };
  }
  items.deckCount = desk.deckCount;
  items.mixer = clone(desk.mixer);
  items.fx = clone(desk.fx);
  items.crates = {
    crates: clone(desk.crates),
    crateId: desk.crateId,
    prepare: desk.prepare.slice(),
  };
  items.playlists = {
    playlist: clone(app.playlist),
    stations: captureSessionPrefs(storage).stations ?? [],
    activeStationId: captureSessionPrefs(storage).activeStationId,
  };
  items.routing = captureSessionPrefs(storage).routing ?? {};
  items.midi = captureSessionPrefs(storage).midi;
  items.lights = {
    ...captureSessionPrefs(storage).lights,
    // No light presets exist yet; keep the field so they can ride along later.
    presets: [],
  };
  items.layout = clone(app.layout);
  // Keep every required section present, even when a deck is empty.
  for (const key of SESSION_ITEM_KEYS) {
    if (!(key in items)) items[key] = null;
  }
  return items;
}

export type StoredPrefsForRestore = {
  routing: Record<string, unknown> | null;
  midi: Record<string, string | null>;
  lights: { on: boolean; level: 'soft' | 'bright' };
  stations: unknown;
  activeStationId: string;
  perf: string | null;
};

/** Read the stored preference slices out of a saved session for the app to apply. */
export function prefsFromSession(session: SessionSnapshot | null): StoredPrefsForRestore {
  const items = session?.items ?? {};
  const value = (key: string): unknown => items[key]?.value;
  const routing = value('routing');
  const midi = value('midi');
  const lights = value('lights') as { on?: unknown; level?: unknown } | null | undefined;
  const playlists = value('playlists') as { stations?: unknown; activeStationId?: unknown } | null | undefined;
  const layout = value('layout') as { perf?: unknown } | null | undefined;
  return {
    routing: routing && typeof routing === 'object' && !Array.isArray(routing) ? routing as Record<string, unknown> : null,
    midi: midi && typeof midi === 'object' && !Array.isArray(midi) ? midi as Record<string, string | null> : {},
    lights: {
      on: lights?.on !== false,
      level: lights?.level === 'bright' ? 'bright' : 'soft',
    },
    stations: playlists?.stations ?? null,
    activeStationId: typeof playlists?.activeStationId === 'string' ? playlists.activeStationId : '',
    perf: layout && typeof layout.perf === 'string' ? layout.perf : null,
  };
}

/** Write the stored MIDI / light / station preference slices back to local storage. */
export function writeSessionPrefs(prefs: StoredPrefsForRestore, storage: StorageLike | null = defaultStorage()): string[] {
  const changed: string[] = [];
  if (!storage) return changed;
  try {
    if (prefs.routing) {
      storage.setItem(SESSION_PREF_KEYS.routing, JSON.stringify(prefs.routing));
      changed.push(SESSION_PREF_KEYS.routing);
    }
    for (const [key, value] of Object.entries(prefs.midi)) {
      if (typeof value === 'string') storage.setItem(key, value);
      else storage.removeItem(key);
      changed.push(key);
    }
    storage.setItem(SESSION_PREF_KEYS.lightsOn, prefs.lights.on ? '1' : '0');
    storage.setItem(SESSION_PREF_KEYS.lightsLevel, prefs.lights.level);
    changed.push(SESSION_PREF_KEYS.lightsOn, SESSION_PREF_KEYS.lightsLevel);
    if (prefs.stations !== null && prefs.stations !== undefined) {
      storage.setItem(SESSION_PREF_KEYS.stations, JSON.stringify(prefs.stations));
      changed.push(SESSION_PREF_KEYS.stations);
    }
    if (prefs.activeStationId) {
      storage.setItem(SESSION_PREF_KEYS.stationActive, prefs.activeStationId);
      changed.push(SESSION_PREF_KEYS.stationActive);
    }
  } catch {
    /* private mode */
  }
  return changed;
}

/* ---------------- Session commands ---------------- */

export function saveNamedSession(
  library: SessionLibrary,
  name: string,
  items: Record<string, unknown>,
  at = Date.now(),
  makeActive = true,
): { library: SessionLibrary; session: SessionSnapshot } {
  const clean = library.sessions.some((item) => item.id === PRACTICE_SESSION_ID)
    ? library
    : normalizeSessionLibrary(library);
  return saveSession(clean, { name, items }, at, { makeActive });
}

export function savePracticeSession(
  library: SessionLibrary,
  items: Record<string, unknown>,
  at = Date.now(),
): { library: SessionLibrary; session: SessionSnapshot; changed: boolean } {
  return savePracticeItems(library, items, at);
}

/** Autosave into whichever session is active ("My practice session" by default). */
export function autosaveActiveSession(
  library: SessionLibrary,
  items: Record<string, unknown>,
  at = Date.now(),
): { library: SessionLibrary; changed: boolean } {
  const clean = normalizeSessionLibrary(library);
  const current = findSession(clean, clean.activeId) ?? clean.sessions[0];
  if (!current) return { library: clean, changed: false };
  const next = applySessionItems(current, items, at);
  if (next === current) return { library: clean, changed: false };
  return {
    library: {
      ...clean,
      sessions: clean.sessions.map((session) => (session.id === current.id ? next : session)),
      updatedAt: Math.max(clean.updatedAt, next.updatedAt),
    },
    changed: true,
  };
}

function pickNum(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function pickRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Rebuild the desk restore payload from saved session items (per-item values). */
export function deskCaptureFromItems(rawItems: Record<string, unknown>): DeskSessionCapture {
  const item = (key: string): unknown => {
    const entry = rawItems[key];
    if (entry && typeof entry === 'object' && 'value' in entry && 'updatedAt' in entry) return (entry as { value: unknown }).value;
    return entry;
  };
  const decks: Record<string, DeckSessionCapture> = {};
  for (const id of ['A', 'B', 'C', 'D']) {
    const track = pickRecord(item(`deck.${id}.track`));
    const cues = pickRecord(item(`deck.${id}.cues`));
    const loop = item(`deck.${id}.loop`);
    const grid = pickRecord(item(`deck.${id}.grid`));
    const mixer = pickRecord(item(`deck.${id}.mixer`));
    const eq = pickRecord(mixer.eq);
    const rawHotCues: unknown[] | null = Array.isArray(cues.hotCues) ? cues.hotCues as unknown[] : null;
    decks[id] = {
      trackId: typeof track.trackId === 'string' && track.trackId ? track.trackId : null,
      title: typeof track.title === 'string' ? track.title : 'Empty',
      relPath: typeof track.relPath === 'string' ? track.relPath : '',
      position: Math.max(0, pickNum(track.position, 0)),
      cuePoint: Math.max(0, pickNum(cues.cuePoint, 0)),
      hotCues: rawHotCues
        ? Array.from({ length: 8 }, (_, index) => {
            const cue = rawHotCues[index];
            if (!cue || typeof cue !== 'object') return null;
            const c = cue as { time?: unknown; color?: unknown };
            return Number.isFinite(Number(c.time)) ? { time: Math.max(0, Number(c.time)), color: String(c.color || '#adc899') } : null;
          })
        : Array.from({ length: 8 }, () => null),
      memory: Array.isArray(cues.memory) ? cues.memory.map(Number).filter(Number.isFinite).slice(0, 16) : [],
      loop: loop && typeof loop === 'object'
        ? {
            inn: Math.max(0, pickNum((loop as { inn?: unknown }).inn, 0)),
            out: Math.max(0, pickNum((loop as { out?: unknown }).out, 0)),
            beats: (loop as { beats?: unknown }).beats == null ? null : pickNum((loop as { beats?: unknown }).beats, 0),
          }
        : null,
      bpm: Math.max(0, pickNum(grid.bpm, 0)),
      downbeat: Math.max(0, pickNum(grid.downbeat, 0)),
      key: typeof grid.key === 'string' ? grid.key : '',
      keyName: typeof grid.keyName === 'string' ? grid.keyName : '',
      pitch: pickNum(mixer.pitch, 0),
      trim: pickNum(mixer.trim, 1),
      eq: { hi: pickNum(eq.hi, 0.5), mid: pickNum(eq.mid, 0.5), low: pickNum(eq.low, 0.5) },
      filter: pickNum(mixer.filter, 0),
      fader: pickNum(mixer.fader, id === 'C' || id === 'D' ? 0 : 1),
      assign: typeof mixer.assign === 'string' ? mixer.assign : id === 'A' ? 'A' : id === 'B' ? 'B' : 'THRU',
      pfl: mixer.pfl === true,
      keyLock: mixer.keyLock !== false,
      semitones: pickNum(mixer.semitones, 0),
      sync: mixer.sync === true,
      slip: mixer.slip === true,
      padMode: typeof mixer.padMode === 'string' ? mixer.padMode : 'cue',
      fxOn: mixer.fxOn === true,
    };
  }
  const mixer = pickRecord(item('mixer'));
  const fx = pickRecord(item('fx'));
  const crates = pickRecord(item('crates'));
  const hold = pickRecord(fx.hold);
  const rawCrates = Array.isArray(crates.crates) ? crates.crates : [];
  return {
    decks,
    deckCount: Math.max(2, Math.min(4, Math.round(pickNum(item('deckCount'), 2)))),
    mixer: {
      cross: pickNum(mixer.cross, 0.5),
      curve: typeof mixer.curve === 'string' ? mixer.curve : 'smooth',
      master: pickNum(mixer.master, 1),
      quantize: mixer.quantize !== false,
      masterDeck: typeof mixer.masterDeck === 'string' ? mixer.masterDeck : null,
      micOn: mixer.micOn === true,
      micGain: pickNum(mixer.micGain, 0.8),
      pitchRange: pickNum(mixer.pitchRange, 8),
    },
    fx: {
      type: typeof fx.type === 'string' ? fx.type : 'echo',
      beats: pickNum(fx.beats, 1),
      wet: pickNum(fx.wet, 0.45),
      hold: {
        A: hold.A === true, B: hold.B === true, C: hold.C === true, D: hold.D === true,
      },
    },
    crates: rawCrates.flatMap((entry) => {
      const c = pickRecord(entry);
      if (typeof c.id !== 'string' || typeof c.name !== 'string') return [];
      return [{
        id: c.id,
        name: c.name,
        trackIds: Array.isArray(c.trackIds) ? c.trackIds.filter((id): id is string => typeof id === 'string') : [],
      }];
    }),
    crateId: typeof crates.crateId === 'string' ? crates.crateId : 'all',
    prepare: Array.isArray(crates.prepare) ? crates.prepare.filter((id): id is string => typeof id === 'string') : [],
  };
}

/** Read one top-level saved item value from a session. */
export function sessionItemValue(session: SessionSnapshot | null | undefined, key: string): unknown {
  return session?.items[key]?.value;
}

export function restoreLibraryActive(library: SessionLibrary, id: string): SessionLibrary {
  return setLibraryActiveSession(library, id);
}

export function removeNamedSession(library: SessionLibrary, id: string): SessionLibrary {
  return deleteLibrarySession(library, id);
}

/* ---------------- Autosave ---------------- */

export type Autosaver = {
  /** Save right now if any live value changed. Returns true when it wrote. */
  tick(at?: number): boolean;
  /** Save immediately, even if this is a close. */
  flush(at?: number): boolean;
  /** Start the interval and close hooks. Returns a stop function. */
  start(): () => void;
};

type TimerHandle = ReturnType<typeof setInterval>;

export function createSessionAutosaver(options: {
  collect: () => Record<string, unknown>;
  save: (items: Record<string, unknown>, at: number) => void;
  everyMs?: number;
  now?: () => number;
  setIntervalFn?: (fn: () => void, ms: number) => TimerHandle;
  clearIntervalFn?: (handle: TimerHandle) => void;
  /** Register a close hook; by default window beforeunload + pagehide + document visibility hidden. */
  onClose?: (flush: () => void) => () => void;
}): Autosaver {
  const now = options.now ?? (() => Date.now());
  const everyMs = Math.max(500, options.everyMs ?? 4000);
  let lastKey = '';
  let timer: TimerHandle | null = null;
  let cleanupClose: (() => void) | null = null;

  const tick = (at = now()): boolean => {
    let values: Record<string, unknown>;
    try {
      values = options.collect();
    } catch {
      return false;
    }
    const key = JSON.stringify(values);
    if (key === lastKey) return false;
    lastKey = key;
    options.save(values, at);
    return true;
  };
  const flush = (at = now()): boolean => {
    lastKey = '';
    return tick(at);
  };
  const start = (): (() => void) => {
    if (!timer) {
      const set = options.setIntervalFn ?? ((fn, ms) => setInterval(fn, ms));
      timer = set(() => { tick(); }, everyMs);
    }
    if (!cleanupClose) {
      if (options.onClose) {
        cleanupClose = options.onClose(() => { flush(); });
      } else if (typeof window !== 'undefined') {
        const onUnload = () => { flush(); };
        const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
        window.addEventListener('beforeunload', onUnload);
        window.addEventListener('pagehide', onUnload);
        document.addEventListener('visibilitychange', onVisibility);
        cleanupClose = () => {
          window.removeEventListener('beforeunload', onUnload);
          window.removeEventListener('pagehide', onUnload);
          document.removeEventListener('visibilitychange', onVisibility);
        };
      }
    }
    // Capture the starting point at once so a power cut before the first tick loses nothing.
    tick();
    return () => {
      if (timer) {
        const clear = options.clearIntervalFn ?? ((handle) => clearInterval(handle));
        clear(timer);
        timer = null;
      }
      cleanupClose?.();
      cleanupClose = null;
    };
  };
  return { tick, flush, start };
}

/* ---------------- Account sync ---------------- */

export type SyncResult = {
  synced: boolean;
  /** True when the account got new data (a push happened). */
  pushed: boolean;
  conflictLine: string;
  conflicts: SessionConflict[];
  /** Items where a newer account edit was merged into the local library. */
  remoteItemsApplied: { sessionId: string; itemKey: string }[];
  library: SessionLibrary;
  error: string;
};

function remoteBase(remote: SessionLibrary): Record<string, Record<string, { value: unknown; updatedAt: number }>> {
  const base: Record<string, Record<string, { value: unknown; updatedAt: number }>> = {};
  for (const session of remote.sessions) {
    base[session.id] = clone(session.items);
  }
  return base;
}

export async function syncSessionLibrary(deps: {
  baseUrl: string;
  token: string;
  online: boolean;
  fetchImpl?: typeof fetch;
  storage?: StorageLike | null;
  now?: number;
}): Promise<SyncResult> {
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage;
  const local = readLocalSessionLibrary(storage);
  const now = deps.now ?? Date.now();
  const idle = (error = ''): SyncResult => ({
    synced: false,
    pushed: false,
    conflictLine: '',
    conflicts: [],
    remoteItemsApplied: [],
    library: local,
    error,
  });
  if (!deps.online || !deps.token || !deps.baseUrl) return idle();
  const doFetch = deps.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!doFetch) return idle('No network');
  const base = deps.baseUrl.replace(/\/+$/, '');
  let remote: SessionLibrary;
  try {
    const response = await doFetch(`${base}${SESSION_API_PATH}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${deps.token}`, Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return idle(`Account session sync returned ${response.status}.`);
    const body = await response.json() as { library?: unknown };
    remote = normalizeSessionLibrary(body?.library ?? null);
  } catch (error) {
    return idle(error instanceof Error ? error.message : 'Offline');
  }
  const merged = mergeSessionLibrary(local, remote, now);
  // Keep the pre-push merge locally first so a failed upload never loses the merge.
  const intermediate: SessionLibrary = normalizeSessionLibrary({
    ...merged.library,
    syncedAt: local.syncedAt,
    base: remoteBase(remote),
  });
  writeLocalSessionLibrary(intermediate, storage);
  if (!merged.needsPush) {
    const done = markSynced(merged.library, now);
    writeLocalSessionLibrary(done, storage);
    return {
      synced: true,
      pushed: false,
      conflictLine: merged.conflictLine,
      conflicts: merged.conflicts,
      remoteItemsApplied: merged.remoteWins,
      library: done,
      error: '',
    };
  }
  try {
    const response = await doFetch(`${base}${SESSION_API_PATH}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${deps.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ library: { sessions: merged.library.sessions, activeId: merged.library.activeId } }),
    });
    if (!response.ok) return { ...idle(`Account session sync returned ${response.status}.`), library: intermediate };
    const body = await response.json().catch(() => ({})) as { library?: unknown };
    const serverLibrary = body?.library ? normalizeSessionLibrary(body.library) : merged.library;
    // Merge once more in case another device wrote while this push was in flight.
    const finalMerge = mergeSessionLibrary(merged.library, serverLibrary, now);
    const done = markSynced(finalMerge.library, now);
    writeLocalSessionLibrary(done, storage);
    const conflicts = [...merged.conflicts, ...finalMerge.conflicts];
    return {
      synced: true,
      pushed: true,
      conflictLine: merged.conflictLine || finalMerge.conflictLine || conflictLine(conflicts),
      conflicts,
      remoteItemsApplied: [...merged.remoteWins, ...finalMerge.remoteWins],
      library: done,
      error: '',
    };
  } catch (error) {
    return {
      ...idle(error instanceof Error ? error.message : 'Offline'),
      library: intermediate,
      conflicts: merged.conflicts,
      remoteItemsApplied: merged.remoteWins,
      conflictLine: merged.conflictLine,
    };
  }
}

/** Short status line for the Sessions panel. */
export function sessionStatusLine(input: {
  online: boolean;
  signedIn: boolean;
  library: SessionLibrary;
  syncing?: boolean;
  conflictLine?: string;
  lastError?: string;
}): string {
  if (input.conflictLine) return input.conflictLine;
  if (input.syncing) return 'Syncing with your account…';
  if (!input.online) return 'Saved on this computer. Syncs when you are back online.';
  if (!input.signedIn) return 'Saved on this computer. Sign in to sync sessions to your account.';
  if (input.lastError) return 'Saved on this computer. Account sync will retry.';
  const active = findSession(input.library, input.library.activeId);
  if (active && input.library.syncedAt >= active.updatedAt && input.library.syncedAt > 0) return 'Saved here and synced to your account.';
  return 'Saved on this computer. Syncs to your account when online.';
}

export function activeSessionName(library: SessionLibrary): string {
  return findSession(library, library.activeId)?.name || PRACTICE_SESSION_NAME;
}

export function sessionNames(library: SessionLibrary): { id: string; name: string; updatedAt: number }[] {
  return library.sessions.map((session) => ({ id: session.id, name: session.name, updatedAt: session.updatedAt }));
}

export { applySessionItems, sessionContentKey };
