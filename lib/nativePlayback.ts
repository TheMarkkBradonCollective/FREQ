import type { Station } from '../types';

/**
 * Bridge to the FREQ Android media session.
 *
 * In the APK the audio pipeline is native (ExoPlayer inside a media session), so
 * background playback, the lock screen, Bluetooth buttons, the notification and
 * Android Auto all work. The web UI only sends play/pause and mirrors the state
 * that comes back. On the website and in Studio this is unavailable and the
 * browser `<audio>` element is used instead.
 */
export interface NativePlaybackState {
  available: boolean;
  playing: boolean;
  buffering: boolean;
  stationId: string | null;
  error: string | null;
}

interface FreqNativeBridge {
  openSettings: () => void;
  getListenerUrl?: () => string;
  canPlayInBackground?: () => boolean;
  playbackState?: () => string;
  playStation?: (payload: string) => void;
  updateNowPlaying?: (payload: string) => void;
  pausePlayback?: () => void;
  resumePlayback?: () => void;
  stopPlayback?: () => void;
}

declare global {
  interface Window {
    FreqNative?: FreqNativeBridge;
    __freqNativeState?: (state: NativePlaybackState) => void;
  }
}

const IDLE: NativePlaybackState = {
  available: false,
  playing: false,
  buffering: false,
  stationId: null,
  error: null,
};

let current: NativePlaybackState = IDLE;
let subscribed = false;
const listeners = new Set<(state: NativePlaybackState) => void>();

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
  window.__freqNativeState = (state) => {
    current = { ...current, ...state, available: true };
    listeners.forEach((notify) => notify(current));
  };
  let initial: string | undefined;
  try {
    initial = window.FreqNative?.playbackState?.();
  } catch {
    // A failing bridge must degrade to HTML5 audio, never break the interface.
    return;
  }
  if (initial) {
    try {
      window.__freqNativeState(JSON.parse(initial) as NativePlaybackState);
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

/**
 * Native card payload: station name is the artist, current track is the title.
 * `stationHost` is the relay key (handle for channel 1, handle_2 / handle_3 for
 * extra channels), used for listener presence.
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

export function stopInNative(): void {
  window.FreqNative?.stopPlayback?.();
}
