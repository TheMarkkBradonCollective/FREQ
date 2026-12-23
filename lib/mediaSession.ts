import { mediaArtworkEntries, mediaCardInfo, type MediaCardSource } from '../shared/mediaCard';

/**
 * Lock-screen, notification and headset controls for the website and installed
 * web app. Uses the HTML audio element as the audio source; the Media Session
 * API only supplies metadata and transport actions, so audio keeps playing
 * when the screen locks or the browser goes to the background.
 */

export type LockScreenPlaybackState = 'none' | 'paused' | 'playing';

export interface LockScreenActionHandlers {
  play: () => void;
  pause: () => void;
  stop?: () => void;
}

interface AudioSessionLike extends EventTarget {
  type?: string;
  state?: string;
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: AudioSessionLike;
}

interface WindowWithWebkitAudioSession extends Window {
  webkitAudioSession?: AudioSessionLike;
}

const ACTION_ACTIONS = [
  'play',
  'pause',
  'stop',
  'seekbackward',
  'seekforward',
  'seekto',
  'previoustrack',
  'nexttrack',
] as const;

function audioSession(): AudioSessionLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as NavigatorWithAudioSession;
  if (nav.audioSession) return nav.audioSession;
  if (typeof window !== 'undefined') return (window as WindowWithWebkitAudioSession).webkitAudioSession ?? null;
  return null;
}

/** Ask iOS Safari for the playback audio session before audio starts. */
export function configureAudioSessionForPlayback(): void {
  try {
    const session = audioSession();
    if (session) session.type = 'playback';
  } catch {
    /* older browsers do not expose the audio session API */
  }
}

/** Current iOS audio session state: 'active', 'interrupted', 'inactive' or ''. */
export function audioSessionState(): string {
  try {
    return audioSession()?.state ?? '';
  } catch {
    return '';
  }
}

/** Watch iOS interruptions (phone calls, Siri, another app taking audio). */
export function watchAudioInterruptions(
  onInterrupted: () => void,
  onResumed: () => void,
): () => void {
  configureAudioSessionForPlayback();
  const session = audioSession();
  if (!session || typeof session.addEventListener !== 'function') return () => undefined;
  let interrupted = false;
  const onStateChange = () => {
    let state = '';
    try {
      state = session.state ?? '';
    } catch {
      return;
    }
    if (state === 'interrupted') {
      if (!interrupted) {
        interrupted = true;
        onInterrupted();
      }
    } else if (state === 'active' && interrupted) {
      interrupted = false;
      onResumed();
    }
  };
  try {
    session.addEventListener('statechange', onStateChange);
  } catch {
    return () => undefined;
  }
  return () => {
    try {
      session.removeEventListener('statechange', onStateChange);
    } catch {
      /* ignore */
    }
  };
}

function lockScreenSession(): MediaSession | null {
  try {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null;
    return navigator.mediaSession ?? null;
  } catch {
    return null;
  }
}

function artworkForBrowser(): MediaImage[] {
  const base = typeof document !== 'undefined' ? document.baseURI : '';
  return mediaArtworkEntries(base);
}

/** Put the FREQ icon, station artist and track title on the lock screen card. */
export function setLockScreenMetadata(source: MediaCardSource): void {
  const session = lockScreenSession();
  if (!session || typeof MediaMetadata === 'undefined') return;
  const card = mediaCardInfo(source);
  try {
    session.metadata = new MediaMetadata({
      title: card.title,
      artist: card.artist,
      album: card.album,
      artwork: artworkForBrowser(),
    });
  } catch {
    /* metadata is best effort */
  }
}

export function setLockScreenPlaybackState(state: LockScreenPlaybackState): void {
  const session = lockScreenSession();
  if (!session) return;
  try {
    session.playbackState = state;
  } catch {
    /* ignore */
  }
}

function safeSetActionHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null): void {
  const session = lockScreenSession();
  if (!session) return;
  try {
    session.setActionHandler(action, handler);
  } catch {
    /* this browser does not support that action */
  }
}

/**
 * Register play, pause and stop. Live radio has no next/previous track or seek
 * position, so those buttons are removed from the card.
 */
export function registerLockScreenActions(handlers: LockScreenActionHandlers): () => void {
  if (!lockScreenSession()) return () => undefined;
  safeSetActionHandler('play', () => handlers.play());
  safeSetActionHandler('pause', () => handlers.pause());
  safeSetActionHandler('stop', handlers.stop ? () => handlers.stop?.() : null);
  for (const action of ACTION_ACTIONS) {
    if (action === 'play' || action === 'pause' || action === 'stop') continue;
    safeSetActionHandler(action, null);
  }
  return () => {
    for (const action of ACTION_ACTIONS) safeSetActionHandler(action, null);
  };
}

/** Hide the card after Stop while keeping play/pause handlers ready for the next play. */
export function hideLockScreenMediaSession(): void {
  const session = lockScreenSession();
  if (!session) return;
  try {
    session.playbackState = 'none';
    session.metadata = null;
  } catch {
    /* ignore */
  }
}

/** Remove the media card after the show ends or the player closes. */
export function clearLockScreenMediaSession(): void {
  const session = lockScreenSession();
  if (!session) return;
  for (const action of ACTION_ACTIONS) safeSetActionHandler(action, null);
  try {
    session.playbackState = 'none';
    session.metadata = null;
  } catch {
    /* ignore */
  }
}
