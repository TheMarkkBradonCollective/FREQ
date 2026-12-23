/**
 * Browser desk Go Live: pure state machine, support checks and station
 * publish payloads. Shared by the /desk panel and Node tests.
 */

export type LivePhase = 'off' | 'connecting' | 'live' | 'stopped';

export type DeskLiveState = {
  phase: LivePhase;
  listeners: number;
  error: string;
};

export function initialLiveState(): DeskLiveState {
  return { phase: 'off', listeners: 0, error: '' };
}

/** Start pressed: off/stopped -> connecting. Ignored while already starting or live. */
export function liveConnecting(state: DeskLiveState): DeskLiveState {
  if (state.phase === 'connecting' || state.phase === 'live') return state;
  return { phase: 'connecting', listeners: 0, error: '' };
}

/** Relay token ready and audio flowing: connecting -> live. */
export function liveStarted(state: DeskLiveState): DeskLiveState {
  if (state.phase !== 'connecting') return state;
  return { phase: 'live', listeners: 0, error: '' };
}

/** Listener count poll: only meaningful while live. */
export function liveListeners(state: DeskLiveState, count: number): DeskLiveState {
  if (state.phase !== 'live') return state;
  const listeners = Math.max(0, Math.floor(Number.isFinite(Number(count)) ? Number(count) : 0));
  return listeners === state.listeners ? state : { ...state, listeners };
}

/** Show ended (owner stop, co-host stop, or a failure): -> stopped with optional reason. */
export function liveStopped(state: DeskLiveState, error = ''): DeskLiveState {
  if (state.phase === 'off') return state;
  return { phase: 'stopped', listeners: 0, error: error || '' };
}

export function liveStatusText(state: DeskLiveState): string {
  switch (state.phase) {
    case 'connecting':
      return 'Connecting…';
    case 'live':
      return `Live for ${state.listeners} ${state.listeners === 1 ? 'listener' : 'listeners'}`;
    case 'stopped':
      return state.error ? `Stopped. ${state.error}` : 'Stopped. Off air.';
    case 'off':
    default:
      return 'Off air';
  }
}

export type BroadcastEnv = {
  secureContext: boolean;
  audioContext: boolean;
  worker: boolean;
  fetch: boolean;
};

/** One plain line when this browser cannot broadcast; empty when it can. */
export function broadcastSupport(env: BroadcastEnv): { ok: boolean; message: string } {
  if (!env.audioContext || !env.fetch) {
    return { ok: false, message: 'This browser cannot capture desk audio for broadcast. Decks, library and mixing still work.' };
  }
  if (!env.worker) {
    return { ok: false, message: 'This browser cannot run the broadcast encoder. Decks, library and mixing still work.' };
  }
  if (!env.secureContext) {
    return { ok: false, message: 'Broadcast needs a secure HTTPS page. Decks, library and mixing still work.' };
  }
  return { ok: true, message: '' };
}

export type GoLiveChannel = {
  id: string;
  name: string;
  host: string;
  genre?: string;
  description?: string;
  relayKey?: string;
  channelSlot?: number;
  isLive?: boolean;
};

/** Relay key for a channel: handle, handle_2 or handle_3. */
export function channelRelayKey(channel: Pick<GoLiveChannel, 'relayKey' | 'host' | 'channelSlot'> | null | undefined, ownerHandle = ''): string {
  if (!channel) return '';
  const explicit = String(channel.relayKey || '').trim().toLowerCase();
  if (explicit) return explicit;
  const handle = String(ownerHandle || channel.host || '').trim().toLowerCase();
  if (!handle) return '';
  const slot = Math.max(1, Math.trunc(Number(channel.channelSlot) || 1));
  return slot > 1 ? `${handle}_${slot}` : handle;
}

export function relayStreamUrl(base: string, relayKey: string): string {
  const root = (base || '').replace(/\/+$/, '');
  return `${root}/api/relay/stream?station=${encodeURIComponent(relayKey)}`;
}

export function stationPageUrl(base: string, stationId: string): string {
  const root = (base || '').replace(/\/+$/, '');
  return `${root}/?station=${encodeURIComponent(stationId)}`;
}

export type StationPublishInput = {
  channel: GoLiveChannel;
  relayKey?: string;
  isLive: boolean;
  base?: string;
  currentTrack?: string | null;
  artworkUrl?: string | null;
};

/**
 * Body for POST /api/stations so the public catalog stays accurate.
 * artworkUrl is only sent when we have one, so a channel keeps its picture
 * when the current track has no embedded art.
 */
export function buildStationPublish(input: StationPublishInput): Record<string, unknown> {
  const { channel, isLive } = input;
  const relayKey = input.relayKey || channelRelayKey(channel);
  const listenUrl = isLive && relayKey && input.base ? relayStreamUrl(input.base, relayKey) : '';
  const payload: Record<string, unknown> = {
    channelId: channel.id,
    name: channel.name,
    host: channel.host || channel.name,
    ...(channel.genre !== undefined ? { genre: channel.genre || '' } : {}),
    ...(channel.description !== undefined ? { description: channel.description || '' } : {}),
    isLive,
    listenUrl,
    currentTrack: isLive ? ((input.currentTrack || '').trim() || null) : null,
  };
  if (input.artworkUrl !== undefined) {
    payload.artworkUrl = input.artworkUrl || null;
  }
  return payload;
}

export type AirDeck = {
  id: 'A' | 'B';
  loadedId?: string | null;
  title: string;
  artist?: string;
  playing: boolean;
};

export type AirTrackInfo = { line: string; artworkTrackId: string | null };

function deckLine(deck: AirDeck): string {
  const title = (deck.title || '').trim();
  const artist = (deck.artist || '').trim();
  if (!title) return '';
  return artist ? `${title} — ${artist}` : title;
}

/** Current song for the station page: playing decks first, else the loaded track. */
export function currentAirTrack(decks: AirDeck[]): AirTrackInfo {
  const playing = decks.filter((deck) => deck.playing && deck.title);
  const chosen = playing.length ? playing : decks.filter((deck) => deck.title);
  const lines = chosen.map(deckLine).filter(Boolean);
  // Avoid duplicates when both decks play the same track.
  const unique = lines.filter((line, index) => lines.indexOf(line) === index);
  return {
    line: unique.join(' / ').slice(0, 180),
    artworkTrackId: chosen.find((deck) => deck.loadedId)?.loadedId ?? null,
  };
}
