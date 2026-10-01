/** One producer, one station, one setup session. */

export type BroadcastPhase = 'pre-stream' | 'on-air' | 'day-closed';

export type CrewSeat = {
  username: string;
  role: string;
};

/** What was on air last time this show was used, for the next diff. */
export type AirSnapshot = {
  showId: string;
  title: string;
  /** "username · Role" lines. */
  crew: string[];
  extended: boolean;
  scenes: string[];
  playlist: string[];
  at: number;
};

export type BroadcastState = {
  /** Internal station UUID. People do not type this. */
  stationId: string;
  /** Public handle without @. People type this. */
  handle: string;
  stationName: string;
  showId: string;
  phase: BroadcastPhase;
  /** Team join is open only in pre-stream. */
  joinOpen: boolean;
  connectKey: string;
  /** Desk ids that have tapped Ready. */
  ready: string[];
  generation: number;
  lastOnAir: AirSnapshot | null;
  /** 10 counts down before off air. 0 stops at once. Default is 10. */
  offAirCountdownSec: 0 | 10;
  /** Fuzzy video for listeners while video is part of this station. */
  videoEnabled: boolean;
  extended: boolean;
  crew: CrewSeat[];
  at: number;
};

export type JoinRequest = {
  key: string;
  handle: string;
  username: string;
  role: string;
  deskExtended: boolean;
};

const EXTENDED_DESKS = new Set(['video', 'broadcast', 'digital']);

export function makeConnectKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let key = '';
  for (let i = 0; i < 6; i += 1) key += alphabet[Math.floor(Math.random() * alphabet.length)];
  return key;
}

export function makeStationId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
}

export function formatHandle(handle: string): string {
  const clean = normalizeHandle(handle);
  return clean ? `@${clean}` : '';
}

export function normalizeCrew(raw: unknown): CrewSeat[] {
  if (!Array.isArray(raw)) return [];
  const seats: CrewSeat[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const username = normalizeHandle(typeof (item as { username?: unknown }).username === 'string' ? (item as { username: string }).username : '');
    const role = typeof (item as { role?: unknown }).role === 'string' ? (item as { role: string }).role.slice(0, 24) : '';
    if (!username || !role) continue;
    seats.push({ username, role });
    if (seats.length >= 24) break;
  }
  return seats;
}

function snapshotOf(raw: unknown): AirSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const snap = raw as Partial<AirSnapshot>;
  return {
    showId: typeof snap.showId === 'string' ? snap.showId.slice(0, 80) : '',
    title: typeof snap.title === 'string' ? snap.title.slice(0, 80) : '',
    crew: Array.isArray(snap.crew) ? snap.crew.filter((item) => typeof item === 'string').slice(0, 24) : [],
    extended: Boolean(snap.extended),
    scenes: Array.isArray(snap.scenes) ? snap.scenes.filter((item) => typeof item === 'string').slice(0, 40) : [],
    playlist: Array.isArray(snap.playlist) ? snap.playlist.filter((item) => typeof item === 'string').slice(0, 40) : [],
    at: typeof snap.at === 'number' ? snap.at : 0,
  };
}

function phaseOf(value: unknown, holdOffAir: boolean): BroadcastPhase {
  if (value === 'on-air') return 'on-air';
  if (value === 'day-closed') return 'day-closed';
  if (value === 'off-air' && holdOffAir) return 'day-closed';
  return 'pre-stream';
}

export function normalizeBroadcast(raw: unknown): BroadcastState {
  const base: BroadcastState = {
    stationId: makeStationId(),
    handle: '',
    stationName: '',
    showId: '',
    phase: 'pre-stream',
    joinOpen: true,
    connectKey: makeConnectKey(),
    ready: [],
    generation: 1,
    lastOnAir: null,
    offAirCountdownSec: 10,
    videoEnabled: false,
    extended: false,
    crew: [],
    at: Date.now(),
  };
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<BroadcastState> & { channelId?: string; channelName?: string; holdOffAir?: boolean; preview?: boolean };
  const phase = phaseOf(body.phase, Boolean(body.holdOffAir));
  const handle = normalizeHandle(typeof body.handle === 'string' ? body.handle : '');
  return {
    stationId: typeof body.stationId === 'string' && body.stationId
      ? body.stationId.slice(0, 80)
      : (typeof body.channelId === 'string' && body.channelId ? body.channelId.slice(0, 80) : base.stationId),
    handle,
    stationName: typeof body.stationName === 'string'
      ? body.stationName.slice(0, 80)
      : (typeof body.channelName === 'string' ? body.channelName.slice(0, 80) : ''),
    showId: typeof body.showId === 'string' ? body.showId.slice(0, 80) : '',
    phase,
    joinOpen: phase === 'pre-stream' && Boolean(typeof body.showId === 'string' && body.showId),
    connectKey: typeof body.connectKey === 'string' && body.connectKey ? body.connectKey.slice(0, 12).toUpperCase() : base.connectKey,
    ready: Array.isArray(body.ready) ? body.ready.filter((item) => typeof item === 'string').slice(0, 32) : [],
    generation: typeof body.generation === 'number' && body.generation > 0 ? Math.floor(body.generation) : 1,
    lastOnAir: snapshotOf(body.lastOnAir),
    offAirCountdownSec: body.offAirCountdownSec === 0 ? 0 : 10,
    videoEnabled: Boolean(body.videoEnabled),
    extended: Boolean(body.extended),
    crew: normalizeCrew(body.crew),
    at: typeof body.at === 'number' ? body.at : Date.now(),
  };
}

/** Connected desks must tap Ready. Someone who was assigned and never connected does not block. */
export function readyBlock(state: BroadcastState, connectedDeskIds: string[], deskLabels: Record<string, string>): string {
  if (!state.showId) return 'Set up a show before you go on air.';
  if (state.phase === 'day-closed') return 'This station is closed for the day.';
  if (state.phase === 'on-air') return '';
  const missing = connectedDeskIds.filter((id) => !state.ready.includes(id));
  if (!missing.length) return '';
  return `Waiting on Ready: ${missing.map((id) => deskLabels[id] || 'desk').join(', ')}.`;
}

export function joinAllowed(state: BroadcastState | null, request: JoinRequest): string {
  if (!state) return 'FREQ Producer Studio has not opened this station.';
  const handle = normalizeHandle(request.handle);
  if (!state.handle || handle !== state.handle) return 'Station ID does not match this station.';
  if (!state.showId || !state.joinOpen || state.phase !== 'pre-stream') return 'Joining is closed. The station is not in pre-stream.';
  if (!request.key.trim() || request.key.trim().toUpperCase() !== state.connectKey) return 'Connect key does not match this setup.';
  const username = normalizeHandle(request.username);
  const role = request.role.trim();
  const seat = state.crew.find((item) => item.role === role && item.username === username);
  if (!seat) return 'This username is not assigned to that role on the show.';
  if (EXTENDED_DESKS.has(role) && !state.extended) return 'This show does not have Extended on, so this desk cannot connect.';
  if (EXTENDED_DESKS.has(role) && state.extended && !request.deskExtended) return 'This show needs Extended. This desk cannot connect.';
  return '';
}

export function canSwitchShow(state: BroadcastState): string {
  if (state.phase === 'on-air') return 'Switch show only in pre-stream.';
  if (state.phase === 'day-closed') return 'Open the station before you switch shows.';
  return '';
}

function linesOf(items: string[]): string {
  return items.slice().sort().join('\n');
}

/** Flags what changed since the last time this show was on air. */
export function sessionChanges(last: AirSnapshot | null, current: AirSnapshot): string[] {
  if (!last || !last.showId) return ['No earlier on-air session for this show.'];
  if (last.showId !== current.showId) return ['This show has not been on air yet.'];
  const lines: string[] = [];
  if (last.title !== current.title) lines.push(`Show title changed from “${last.title || 'Untitled'}” to “${current.title || 'Untitled'}”.`);
  if (last.extended !== current.extended) lines.push(current.extended ? 'Extended is on. It was off last time.' : 'Extended is off. It was on last time.');
  const lastCrew = new Set(last.crew);
  const currentCrew = new Set(current.crew);
  const added = current.crew.filter((name) => !lastCrew.has(name));
  const missing = last.crew.filter((name) => !currentCrew.has(name));
  if (added.length) lines.push(`Crew added: ${added.join(', ')}.`);
  if (missing.length) lines.push(`Missing people: ${missing.join(', ')}.`);
  if (linesOf(last.crew) !== linesOf(current.crew) && !added.length && !missing.length) {
    lines.push('Crew list or roles changed.');
  }
  const addedScenes = current.scenes.filter((name) => !last.scenes.includes(name));
  const droppedScenes = last.scenes.filter((name) => !current.scenes.includes(name));
  if (addedScenes.length || droppedScenes.length) {
    lines.push(`Video scenes changed${addedScenes.length ? `: added ${addedScenes.slice(0, 4).join(', ')}` : ''}${droppedScenes.length ? `; removed ${droppedScenes.slice(0, 4).join(', ')}` : ''}.`);
  }
  const addedTitles = current.playlist.filter((title) => !last.playlist.includes(title));
  const droppedTitles = last.playlist.filter((title) => !current.playlist.includes(title));
  if (addedTitles.length) lines.push(`Set list added: ${addedTitles.slice(0, 4).join(', ')}${addedTitles.length > 4 ? '…' : ''}.`);
  if (droppedTitles.length) lines.push(`Set list removed: ${droppedTitles.slice(0, 4).join(', ')}${droppedTitles.length > 4 ? '…' : ''}.`);
  if (!lines.length) lines.push('Same show title, crew, Extended, video scenes, and set list as the last time this show was on air.');
  return lines;
}

/** Extended off keeps one show. A new setup replaces that show. Extended on keeps every show. */
export function nextShowList<T extends { id: string }>(shows: T[], next: T, extended: boolean): T[] {
  if (!extended) return [next];
  return [next, ...shows.filter((item) => item.id !== next.id)];
}
