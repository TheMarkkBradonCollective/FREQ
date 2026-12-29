/** One producer, one station, one setup session. */

import { deskLines, gearLines, soundLines, type SoundSnap } from './studioDiff.ts';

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
  playlist: string[];
  at: number;
  sound: SoundSnap | null;
  /** DJ controllers and other gear that were plugged in. */
  gear: string[];
  /** Role labels that had a connected desk. */
  desks: string[];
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

const EXTENDED_DESKS = new Set(['broadcast', 'digital']);

export function makeConnectKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  // 32 letters divides 256 evenly, so each character has the same chance.
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((value) => alphabet[value % alphabet.length]).join('');
}

export function makeStationId(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

function stringList(raw: unknown, limit: number): string[] {
  return Array.isArray(raw) ? raw.filter((item) => typeof item === 'string').slice(0, limit) : [];
}

function soundOf(raw: unknown): SoundSnap | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Partial<SoundSnap>;
  const strips = Array.isArray(body.strips) ? body.strips : [];
  return {
    strips: strips.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const strip = item as SoundSnap['strips'][number];
      if (typeof strip.id !== 'string') return [];
      return [{
        id: strip.id.slice(0, 80),
        name: typeof strip.name === 'string' ? strip.name.slice(0, 60) : 'Strip',
        fader: Number.isFinite(strip.fader) ? strip.fader : 0,
        mute: Boolean(strip.mute),
        solo: Boolean(strip.solo),
        pan: Number.isFinite(strip.pan) ? strip.pan : 0,
        device: typeof strip.device === 'string' ? strip.device.slice(0, 80) : '',
      }];
    }).slice(0, 64),
    master: Number.isFinite(body.master) ? Number(body.master) : 1,
    sampleRate: body.sampleRate === 48000 ? 48000 : 44100,
    bitrate: body.bitrate === 128 || body.bitrate === 320 ? body.bitrate : 192,
    format: body.format === 'aac' ? 'aac' : 'mp3',
    controllers: stringList(body.controllers, 12),
  };
}

export function normalizeAirSnapshot(raw: unknown): AirSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const snap = raw as Partial<AirSnapshot>;
  return {
    showId: typeof snap.showId === 'string' ? snap.showId.slice(0, 80) : '',
    title: typeof snap.title === 'string' ? snap.title.slice(0, 80) : '',
    crew: stringList(snap.crew, 24),
    extended: Boolean(snap.extended),
    playlist: stringList(snap.playlist, 40),
    at: typeof snap.at === 'number' ? snap.at : 0,
    sound: soundOf(snap.sound),
    gear: stringList(snap.gear, 12),
    desks: stringList(snap.desks, 16),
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
    lastOnAir: normalizeAirSnapshot(body.lastOnAir),
    offAirCountdownSec: body.offAirCountdownSec === 0 ? 0 : 10,
    extended: Boolean(body.extended),
    crew: normalizeCrew(body.crew),
    at: typeof body.at === 'number' ? body.at : Date.now(),
  };
}

/** Connected desks must tap Ready. Someone who was assigned and never connected does not block. */
export function readyBlock(state: BroadcastState, connectedDeskIds: string[], deskLabels: Record<string, string>): string {
  if (!state.showId) return 'Set up a show in FREQ Studio first.';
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

/**
 * Red lines for pre-stream only. Going on air saves the current board,
 * so the next pre-stream measures against that setup. An empty list means nothing differs.
 */
export function sessionChanges(last: AirSnapshot | null, current: AirSnapshot): string[] {
  if (!last || !last.showId || last.showId !== current.showId) return [];
  const lines: string[] = [];
  if (Boolean(last.extended) !== Boolean(current.extended)) {
    lines.push(current.extended ? 'Extended is on. It was off last time.' : 'Extended is off. It was on last time.');
  }
  if (last.sound && current.sound) lines.push(...soundLines(last.sound, current.sound));
  lines.push(...gearLines(last.gear ?? [], current.gear ?? []));
  lines.push(...deskLines(last.desks ?? [], current.desks ?? []));
  return lines;
}

/** Extended off keeps one show. A new setup replaces that show. Extended on keeps every show. */
export function nextShowList<T extends { id: string }>(shows: T[], next: T, extended: boolean): T[] {
  if (!extended) return [next];
  return [next, ...shows.filter((item) => item.id !== next.id)];
}
