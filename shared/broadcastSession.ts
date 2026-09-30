import { ASSIGN_ROLES, type StationDetails } from './stationDetails';

/** Where the show is for the crew and for listeners. */
export type BroadcastPhase = 'green-room' | 'on-air' | 'off-air';

/** What was on the air last time, so the next session can show what changed. */
export type AirSnapshot = {
  showId: string;
  title: string;
  crew: string[];
  playlist: string[];
  at: number;
};

export type BroadcastState = {
  /** Permanent channel on this computer. */
  channelId: string;
  channelName: string;
  /** Open show under that channel. */
  showId: string;
  phase: BroadcastPhase;
  /** Listeners can hear a fuzzy preview while the show is in the green room. */
  preview: boolean;
  /** Crew can connect only while the show is in the green room. */
  joinOpen: boolean;
  connectKey: string;
  /** Roles that have marked Ready. */
  ready: string[];
  /** Bumped when the open show changes so linked desks must connect again. */
  generation: number;
  lastOnAir: AirSnapshot | null;
  /** 0 stops the public stream immediately. 10 counts down first. */
  offAirCountdownSec: 0 | 10;
  /** Stay off air until someone opens the green room again. */
  holdOffAir: boolean;
  at: number;
};

const EXTENDED_ONLY = new Set(['video', 'broadcast', 'digital']);

export function makeConnectKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let key = '';
  for (let i = 0; i < 6; i += 1) key += alphabet[Math.floor(Math.random() * alphabet.length)];
  return key;
}

export function makeChannelId(): string {
  return `channel-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Host is always required. Anyone the producer assigned with “add someone” must be Ready too. */
export function requiredReadyRoles(details: StationDetails, extended: boolean): string[] {
  return ASSIGN_ROLES.filter((role) => {
    if (!extended && EXTENDED_ONLY.has(role)) return false;
    return role === 'host' || details.modes[role] === 'someone';
  });
}

export function readyBlock(state: BroadcastState, required: string[], labels: Record<string, string>): string {
  if (!state.showId) return 'Set up a show before you go on air.';
  if (state.phase === 'off-air' && state.holdOffAir) return 'This channel is off air. Open the green room before you go on air.';
  const missing = required.filter((role) => !state.ready.includes(role));
  if (!missing.length) return '';
  return `Waiting on Ready: ${missing.map((role) => labels[role] || role).join(', ')}.`;
}

export function normalizeBroadcast(raw: unknown): BroadcastState {
  const channelId = makeChannelId();
  const connectKey = makeConnectKey();
  const base: BroadcastState = {
    channelId,
    channelName: '',
    showId: '',
    phase: 'green-room',
    preview: false,
    joinOpen: true,
    connectKey,
    ready: [],
    generation: 1,
    lastOnAir: null,
    offAirCountdownSec: 0,
    holdOffAir: false,
    at: Date.now(),
  };
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<BroadcastState>;
  const ready = Array.isArray(body.ready) ? body.ready.filter((item) => typeof item === 'string').slice(0, 16) : [];
  const phase: BroadcastPhase = body.phase === 'on-air' || body.phase === 'off-air' || body.phase === 'green-room' ? body.phase : 'green-room';
  let lastOnAir: AirSnapshot | null = null;
  if (body.lastOnAir && typeof body.lastOnAir === 'object') {
    const snap = body.lastOnAir;
    lastOnAir = {
      showId: typeof snap.showId === 'string' ? snap.showId.slice(0, 80) : '',
      title: typeof snap.title === 'string' ? snap.title.slice(0, 80) : '',
      crew: Array.isArray(snap.crew) ? snap.crew.filter((item) => typeof item === 'string').slice(0, 24) : [],
      playlist: Array.isArray(snap.playlist) ? snap.playlist.filter((item) => typeof item === 'string').slice(0, 40) : [],
      at: typeof snap.at === 'number' ? snap.at : 0,
    };
  }
  return {
    channelId: typeof body.channelId === 'string' && body.channelId ? body.channelId.slice(0, 80) : base.channelId,
    channelName: typeof body.channelName === 'string' ? body.channelName.slice(0, 80) : '',
    showId: typeof body.showId === 'string' ? body.showId.slice(0, 80) : '',
    phase,
    preview: Boolean(body.preview),
    joinOpen: typeof body.joinOpen === 'boolean' ? body.joinOpen : phase === 'green-room',
    connectKey: typeof body.connectKey === 'string' && body.connectKey ? body.connectKey.slice(0, 12).toUpperCase() : base.connectKey,
    ready,
    generation: typeof body.generation === 'number' && body.generation > 0 ? Math.floor(body.generation) : 1,
    lastOnAir,
    offAirCountdownSec: body.offAirCountdownSec === 10 ? 10 : 0,
    holdOffAir: Boolean(body.holdOffAir),
    at: typeof body.at === 'number' ? body.at : Date.now(),
  };
}

export function joinAllowed(state: BroadcastState | null, key: string): string {
  if (!state || !state.showId) return '';
  if (!state.joinOpen || state.phase !== 'green-room') return 'Joining is closed. The show is not in the green room.';
  if (state.connectKey && key.trim().toUpperCase() !== state.connectKey) return 'Connect key does not match this show.';
  return '';
}

export function sessionChanges(last: AirSnapshot | null, current: AirSnapshot): string[] {
  if (!last) return ['No earlier on-air session for this show.'];
  if (last.showId !== current.showId) return ['This show has not been on air yet.'];
  const lines: string[] = [];
  if (last.title !== current.title) lines.push(`Title changed from “${last.title || 'Untitled'}” to “${current.title || 'Untitled'}”.`);
  const addedCrew = current.crew.filter((name) => !last.crew.includes(name));
  const droppedCrew = last.crew.filter((name) => !current.crew.includes(name));
  if (addedCrew.length) lines.push(`Crew added: ${addedCrew.join(', ')}.`);
  if (droppedCrew.length) lines.push(`Crew dropped: ${droppedCrew.join(', ')}.`);
  const addedTitles = current.playlist.filter((title) => !last.playlist.includes(title));
  const droppedTitles = last.playlist.filter((title) => !current.playlist.includes(title));
  if (addedTitles.length) lines.push(`Set list added: ${addedTitles.slice(0, 4).join(', ')}${addedTitles.length > 4 ? '…' : ''}.`);
  if (droppedTitles.length) lines.push(`Set list removed: ${droppedTitles.slice(0, 4).join(', ')}${droppedTitles.length > 4 ? '…' : ''}.`);
  if (!lines.length) lines.push('Same title, crew, and set list as the last time this show was on air.');
  return lines;
}
