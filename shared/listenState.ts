/**
 * Listener playback states and stream URL safety.
 * Pure functions so the site, the players, and the tests share one source of truth.
 */

export type ListenPhase =
  | 'idle'
  | 'connecting'
  | 'live'
  | 'buffering'
  | 'reconnecting'
  | 'offline'
  | 'error'
  | 'interrupted';

export interface ListenState {
  phase: ListenPhase;
  error?: string;
}

export type ListenEvent =
  | { type: 'play' }
  | { type: 'playing' }
  | { type: 'waiting' }
  | { type: 'ended' }
  | { type: 'pause' }
  | { type: 'interrupted' }
  | { type: 'reconnecting' }
  | { type: 'offline' }
  | { type: 'online' }
  | { type: 'retry' }
  | { type: 'error'; code?: number | null; message?: string; detail?: string };

export const LISTEN_IDLE: ListenState = { phase: 'idle' };

/** Readable text for a media element error. Never just "error". */
export function describeMediaError(code?: number | null, message?: string, detail?: string): string {
  const extra = detail && detail.trim() ? ` (${detail.trim().slice(0, 180)})` : '';
  switch (code) {
    case 1:
      return 'Playback was stopped.';
    case 2:
      return `The stream link did not answer. Check your connection and try again.${extra}`;
    case 3:
      return `The audio stream could not be decoded.${extra}`;
    case 4:
      return `The stream is not available. The host may be off air.${extra}`;
    default:
      if (message && message.trim()) return message.trim().slice(0, 220);
      return 'The stream could not play. Try again.';
  }
}

/** Readable text for a play() promise rejection. */
export function describePlayError(error: { name?: string; message?: string } | null | undefined): string {
  const name = error?.name || '';
  if (name === 'NotAllowedError') return 'Your browser blocked sound. Tap Play again to start the stream.';
  if (name === 'NotSupportedError') return 'This browser cannot play this stream format.';
  if (name === 'AbortError') return 'Playback was interrupted. Tap Play again.';
  const message = error?.message?.trim();
  return message ? `Could not start playback: ${message.slice(0, 180)}` : 'Could not start playback. Tap Play again.';
}

export function nextListenState(state: ListenState, event: ListenEvent): ListenState {
  switch (event.type) {
    case 'play':
      return { phase: 'connecting' };
    case 'playing':
      return { phase: 'live' };
    case 'waiting':
      if (state.phase === 'idle' || state.phase === 'error') return state;
      return { phase: 'buffering' };
    case 'ended':
      if (state.phase === 'idle') return state;
      return { phase: 'error', error: 'The stream ended. The host may have gone off air.' };
    case 'pause':
      return state.phase === 'interrupted' ? state : { phase: 'idle' };
    case 'interrupted':
      if (state.phase === 'idle' || state.phase === 'error') return state;
      return { phase: 'interrupted' };
    case 'reconnecting':
      if (state.phase === 'idle' || state.phase === 'error') return state;
      return { phase: 'reconnecting' };
    case 'offline':
      if (state.phase === 'idle') return state;
      return { phase: 'offline' };
    case 'online':
      if (state.phase === 'offline' || state.phase === 'reconnecting') return { phase: 'connecting' };
      return state;
    case 'retry':
      return state.phase === 'live' ? state : { phase: 'connecting' };
    case 'error':
      return { phase: 'error', error: describeMediaError(event.code, event.message, event.detail) };
    default:
      return state;
  }
}

/** Short text shown next to the player for each state. */
export function listenStatusText(state: ListenState): string {
  switch (state.phase) {
    case 'connecting':
      return 'Connecting to the stream…';
    case 'live':
      return 'Live';
    case 'buffering':
      return 'Buffering…';
    case 'reconnecting':
      return 'Reconnecting to the station…';
    case 'offline':
      return 'You are offline. It will reconnect when the network returns.';
    case 'interrupted':
      return 'Paused by a call or another app. It will resume when audio is free.';
    case 'error':
      return state.error || 'The stream could not play.';
    default:
      return '';
  }
}

/** The four plain player states plus the resting states. */
export type ConnectionLabel = 'Connecting' | 'Live' | 'Reconnecting' | 'Offline' | 'Paused' | 'Can’t play' | 'Stopped';

export function connectionLabel(phase: ListenPhase): ConnectionLabel {
  switch (phase) {
    case 'connecting':
    case 'buffering':
      return 'Connecting';
    case 'live':
      return 'Live';
    case 'reconnecting':
      return 'Reconnecting';
    case 'offline':
      return 'Offline';
    case 'interrupted':
      return 'Paused';
    case 'error':
      return 'Can’t play';
    default:
      return 'Stopped';
  }
}

/** True while the listener still wants sound (play, buffer or reconnect). */
export function wantsAudioPhase(phase: ListenPhase): boolean {
  return phase === 'connecting' || phase === 'live' || phase === 'buffering' || phase === 'reconnecting' || phase === 'offline';
}

/** Reconnect backoff shared with the Android ReconnectPolicy: 1, 2, 4, 8, then 15 seconds. */
export function reconnectDelayMs(attempt: number): number {
  if (!Number.isFinite(attempt) || attempt <= 1) return 1_000;
  const delay = 1_000 * 2 ** Math.min(attempt - 1, 8);
  return Math.min(delay, 15_000);
}

export interface NativeListenSnapshot {
  available?: boolean;
  playing?: boolean;
  buffering?: boolean;
  reconnecting?: boolean;
  offline?: boolean;
  connection?: string | null;
  error?: string | null;
}

/**
 * Map the native Android media session state to the plain player states.
 * A station that is not the open one never takes over this screen.
 */
export function listenFromNative(state: NativeListenSnapshot, ownsStation = true): ListenState {
  if (!ownsStation) return LISTEN_IDLE;
  if (state.playing) return { phase: 'live' };
  if (state.offline || state.connection === 'offline') return { phase: 'offline' };
  if (state.reconnecting || state.connection === 'reconnecting') return { phase: 'reconnecting' };
  if (state.buffering || state.connection === 'connecting') return { phase: 'connecting' };
  if (state.error) return { phase: 'error', error: state.error };
  if (state.connection === 'error') return { phase: 'error', error: state.error || 'Playback stopped. Tap play to try again.' };
  return LISTEN_IDLE;
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return true;
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return true;
  return false;
}

export interface StreamUrlContext {
  /** The page origin, e.g. https://freq.example. */
  origin: string;
  /** True only on the Studio WiFi page or with a saved local host (APK link). */
  localSession: boolean;
  /** Saved LAN host (APK), if any. */
  localHost?: string;
}

/**
 * Pick a stream URL that the page is allowed to fetch.
 * A public HTTPS page never fetches http:// or LAN/mDNS links, so the browser
 * never asks the listener for local network or local data access.
 */
export function resolveStreamUrl(raw: string | null | undefined, ctx: StreamUrlContext): string {
  const value = (raw || '').trim();
  if (!value) return '';
  let url: URL;
  try {
    url = new URL(value, ctx.origin);
  } catch {
    return '';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  const pageIsHttps = ctx.origin.startsWith('https:');
  const privateHost = isPrivateHost(url.hostname);
  const savedLocal = ctx.localHost ? (() => {
    try {
      const host = new URL(ctx.localHost);
      return host.host === url.host && host.protocol === url.protocol;
    } catch {
      return false;
    }
  })() : false;
  if (privateHost || savedLocal) {
    return ctx.localSession ? url.toString() : '';
  }
  if (pageIsHttps && url.protocol === 'http:') return '';
  return url.toString();
}

/** LAN link for the Studio WiFi page or a saved local host. */
export function localStreamUrl(ctx: StreamUrlContext): string {
  if (!ctx.localSession) return '';
  if (ctx.localHost) return `${ctx.localHost.replace(/\/+$/, '')}/live.mp3`;
  try {
    const url = new URL(ctx.origin);
    if (isPrivateHost(url.hostname)) return `${url.origin}/live.mp3`;
  } catch {
    /* not a URL */
  }
  return '';
}

/** Public relay URL on the FREQ Worker. Same origin for the site, so no CORS or LAN prompt. */
export function relayStreamUrl(base: string, station: string): string {
  const root = base.replace(/\/+$/, '');
  return `${root}/api/relay/stream?station=${encodeURIComponent(station.trim().toLowerCase())}`;
}

/** Ingest URL the Studio desktop app posts its MP3 stream to. */
export function relayIngestUrl(base: string, station: string): string {
  const root = base.replace(/\/+$/, '');
  return `${root}/api/relay/ingest?station=${encodeURIComponent(station.trim().toLowerCase())}`;
}
