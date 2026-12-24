import type { Station } from '../types';

/**
 * Bridge to the FREQ Android media session.
 *
 * In the APK the audio pipeline is native (ExoPlayer inside a media session), so
 * background playback, the lock screen, Bluetooth buttons, the notification and
 * Android Auto all work. The web UI only sends play/pause, volume and retry and
 * mirrors the state that comes back. On the website and in Studio this is
 * unavailable and the browser `<audio>` element is used instead.
 */
export type NativeConnection = 'idle' | 'connecting' | 'live' | 'reconnecting' | 'offline' | 'error';

export interface NativePlaybackState {
  available: boolean;
  playing: boolean;
  buffering: boolean;
  reconnecting: boolean;
  offline: boolean;
  connection: NativeConnection;
  stationId: string | null;
  error: string | null;
  volume?: number;
}

interface FreqNativeBridge {
  openSettings: () => void;
  getListenerUrl?: () => string;
  canPlayInBackground?: () => boolean;
  isNetworkOnline?: () => boolean;
  playbackState?: () => string;
  playStation?: (payload: string) => void;
  updateNowPlaying?: (payload: string) => void;
  pausePlayback?: () => void;
  resumePlayback?: () => void;
  retryPlayback?: () => void;
  stopPlayback?: () => void;
  setVolume?: (volume: number) => void;
}

declare global {
  interface Window {
    FreqNative?: FreqNativeBridge;
    __freqNativeState?: (state: Partial<NativePlaybackState>) => void;
    __freqNativeNetwork?: (online: boolean) => void;
  }
}

const IDLE: NativePlaybackState = {
  available: false,
  playing: false,
  buffering: false,
  reconnecting: false,
  offline: false,
  connection: 'idle',
  stationId: null,
  error: null,
};

let current: NativePlaybackState = IDLE;
let subscribed = false;
const listeners = new Set<(state: NativePlaybackState) => void>();

function connectionFor(state: Omit<NativePlaybackState, 'connection'>): NativeConnection {
  if (state.playing) return 'live';
  if (state.offline) return 'offline';
  if (state.reconnecting) return 'reconnecting';
  if (state.buffering) return 'connecting';
  if (state.error) return 'error';
  return 'idle';
}

function adopt(state: Partial<NativePlaybackState>): void {
  const merged = { ...current, ...state, available: true };
  const { connection: _ignored, ...rest } = merged;
  merged.connection = state.connection && state.connection !== 'idle'
    ? state.connection
    : connectionFor(rest);
  if (!merged.connection) merged.connection = connectionFor(rest);
  current = merged;
  listeners.forEach((notify) => notify(current));
}

/** Native media session attached to this WebView (APK only). */
export function nativePlaybackAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.FreqNative?.canPlayInBackground?.());
  } catch {
    return false;
  }
}

export function currentNativePlayback(): NativePlaybackState {
  return current;
}

/** Subscribe once, then mirror every native state change. */
export function listenToNativePlayback(): void {
  if (subscribed || typeof window === 'undefined') return;
  subscribed = true;
  window.__freqNativeState = (state) => adopt(state);
  let initial: string | undefined;
  try {
    initial = window.FreqNative?.playbackState?.();
  } catch {
    // A failing bridge must degrade to HTML5 audio, never break the interface.
    return;
  }
  if (initial) {
    try {
      adopt(JSON.parse(initial) as Partial<NativePlaybackState>);
    } catch {
      /* malformed state is ignored; the first real event replaces it */
    }
  }
}

export function onNativePlayback(handler: (state: NativePlaybackState) => void): () => void {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}

/** True when Android reports a usable network. Null on the website / older shells. */
export function nativeNetworkOnline(): boolean | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.FreqNative?.isNetworkOnline?.();
    return typeof value === 'boolean' ? value : null;
  } catch {
    return null;
  }
}

/** Listen to Android's network callback (WiFi to 5G switches and signal loss). */
export function subscribeNativeNetwork(handler: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  window.__freqNativeNetwork = (online: boolean) => handler(Boolean(online));
  return () => {
    if (window.__freqNativeNetwork) window.__freqNativeNetwork = undefined;
  };
}

/**
 * Native card payload: station name is the artist, current track is the title.
 * `stationHost` is the relay key (handle for channel 1, handle_2 / handle_3 for
 * extra channels), used for listener presence and the public relay URL.
 */
function nativeStationPayload(station: Station, streamUrl?: string): string {
  return JSON.stringify({
    id: station.id,
    stationName: station.name,
    trackTitle: station.currentTrack || '',
    showTitle: station.showTitle || '',
    host: station.host || '',
    stationHost: station.relayKey || station.host || '',
    ...(streamUrl ? { url: streamUrl } : {}),
  });
}

export function playInNative(station: Station, streamUrl: string): boolean {
  const bridge = typeof window === 'undefined' ? undefined : window.FreqNative;
  if (!bridge?.playStation || !streamUrl) return false;
  try {
    bridge.playStation(nativeStationPayload(station, streamUrl));
  } catch {
    return false;
  }
  return true;
}

/** Update track title / station name without restarting the live stream. */
export function updateNowPlayingInNative(station: Station): boolean {
  const bridge = typeof window === 'undefined' ? undefined : window.FreqNative;
  if (!bridge?.updateNowPlaying) return false;
  try {
    bridge.updateNowPlaying(nativeStationPayload(station));
  } catch {
    return false;
  }
  return true;
}

export function pauseInNative(): void {
  window.FreqNative?.pausePlayback?.();
}

export function resumeInNative(): void {
  window.FreqNative?.resumePlayback?.();
}

/** Tap Retry: ask the native player to reconnect to the same station now. */
export function retryInNative(): void {
  try {
    window.FreqNative?.retryPlayback?.();
  } catch {
    /* fall back to resume */
    window.FreqNative?.resumePlayback?.();
  }
}

export function stopInNative(): void {
  window.FreqNative?.stopPlayback?.();
}

/** Apply the volume slider to the native player (0 to 100). */
export function setVolumeInNative(volumePercent: number): void {
  try {
    const value = Math.max(0, Math.min(1, Number(volumePercent) / 100));
    if (Number.isFinite(value)) window.FreqNative?.setVolume?.(value);
  } catch {
    /* volume stays at the native default */
  }
}
