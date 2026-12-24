/**
 * Offline practice mode rules and live-show reconnect rules (FREQ 1.4.19).
 *
 * Pure functions so both Studio and the Chromebook desk can use the same plain
 * labels, Go Live lock, reconnect offer and dropped-connection handling.
 */

export const PRACTICE_LABEL = 'Practice, not live';
export const GO_LIVE_OFFLINE_LINE = 'Connect to the internet to go on air';
export const RECONNECTING_LINE = 'Reconnecting… Your mix keeps playing on this computer.';
export const ON_AIR_LABEL = 'ON AIR';

export type ShowConnectionState =
  | 'idle'
  | 'starting'
  | 'live'
  | 'reconnecting'
  | 'stopping'
  | 'error';

export type PracticeModeInput = {
  online: boolean;
  /** True while the show is live/starting/reconnecting (not the cached public phase). */
  broadcasting?: boolean;
  starting?: boolean;
  reconnecting?: boolean;
  signedIn?: boolean;
  /** True when the computer just came back online and is not live. */
  reconnected?: boolean;
};

export type PracticeModeState = {
  practice: boolean;
  /** True only when actually broadcasting. Cached or stale "on air" flags never set this. */
  showOnAir: boolean;
  headerLabel: string;
  onAirLabel: string;
  showListenerCounts: boolean;
  showLiveBadges: boolean;
  goLiveLocked: boolean;
  goLiveLockLine: string;
  reconnectOffer: boolean;
  headerTimer: boolean;
  statusLine: string;
};

/**
 * Plain-label rules:
 *  - Offline and not in a show: header says "Practice, not live".
 *  - Go Live is locked offline with one line: "Connect to the internet to go on air".
 *  - Listener counts and live badges are hidden offline.
 *  - Only a real broadcast shows ON AIR. A dropped live show says "Reconnecting…".
 */
export function practiceMode(input: PracticeModeInput): PracticeModeState {
  const online = Boolean(input.online);
  const broadcasting = Boolean(input.broadcasting);
  const starting = Boolean(input.starting);
  const reconnecting = Boolean(input.reconnecting) && (broadcasting || !online);
  const showOnAir = online && broadcasting && !starting && !reconnecting;
  const practice = !online && !reconnecting;
  const goLiveLocked = !online;
  const headerLabel = reconnecting
    ? 'Reconnecting…'
    : practice
      ? PRACTICE_LABEL
      : showOnAir
        ? ON_AIR_LABEL
        : starting
          ? 'Going live…'
          : 'Off air';
  const statusLine = reconnecting
    ? RECONNECTING_LINE
    : practice
      ? 'Practice, not live. Decks, mixer, FX, loops, cues, recordings, controllers and session saving work with no internet.'
      : showOnAir
        ? 'You are on air.'
        : starting
          ? 'Going live…'
          : 'Off air. Ready when you are.';
  return {
    practice,
    showOnAir,
    headerLabel,
    onAirLabel: headerLabel,
    showListenerCounts: online && broadcasting && !reconnecting && !starting,
    showLiveBadges: online && broadcasting && !reconnecting && !starting,
    goLiveLocked,
    goLiveLockLine: goLiveLocked ? GO_LIVE_OFFLINE_LINE : '',
    reconnectOffer: Boolean(input.reconnected) && online && !broadcasting && !starting,
    headerTimer: broadcasting && !starting,
    statusLine,
  };
}

export type StreamStatusLike = {
  state: string;
  error?: string;
  startedAt?: number;
};

/** A status that should keep the show state and timer (including relay reconnect). */
export function isShowStatus(state: string): boolean {
  return state === 'starting' || state === 'live' || state === 'reconnecting';
}

/** A status where the DJ is still in the show but the relay is being reconnected. */
export function isReconnectingStatus(state: string): boolean {
  return state === 'reconnecting';
}

/** Read a live stream status into the plain Studio flags. */
export function showStateFromStatus(
  status: StreamStatusLike | null | undefined,
  online: boolean,
): { showActive: boolean; live: boolean; reconnecting: boolean; starting: boolean; error: string } {
  const state = status?.state ?? 'idle';
  const showActive = isShowStatus(state);
  const reconnecting = state === 'reconnecting' || (showActive && !online && state !== 'starting');
  return {
    showActive,
    live: state === 'live' || state === 'reconnecting' || state === 'starting',
    reconnecting,
    starting: state === 'starting',
    error: state === 'error' ? status?.error || 'Stream error' : '',
  };
}

export type ReconnectPlan = {
  /** Sync local session/settings to the account without blocking the desk. */
  quietlySync: boolean;
  /** Keep local decks playing through the reconnect. */
  keepLocalPlayback: boolean;
  /** Offer Go Live again instead of starting it for the DJ. */
  offerGoLive: boolean;
  /** Ask the encoder to resume the relay upload when it dropped during a show. */
  resumeStream: boolean;
  /** Keep the show state and timer while the relay is down. */
  keepShowState: boolean;
  notice: string;
};

/**
 * What happens when the internet comes back.
 *  - Not in a show: sync quietly and offer Go Live.
 *  - In a show with a dropped relay: keep state/local playback and resume the stream.
 */
export function planReconnect(input: {
  online: boolean;
  wasOnline: boolean;
  broadcasting: boolean;
  reconnecting?: boolean;
}): ReconnectPlan | null {
  if (!input.online || input.wasOnline) return null;
  if (input.broadcasting || input.reconnecting) {
    return {
      quietlySync: true,
      keepLocalPlayback: true,
      offerGoLive: false,
      resumeStream: true,
      keepShowState: true,
      notice: RECONNECTING_LINE,
    };
  }
  return {
    quietlySync: true,
    keepLocalPlayback: true,
    offerGoLive: true,
    resumeStream: false,
    keepShowState: false,
    notice: 'Back online. Sessions and settings are syncing. Go live when you are ready.',
  };
}

/** Plain line shown when a live relay upload drops. */
export function liveDropPlan(): { keepShowState: true; keepLocalPlayback: true; resumeWhenRelayBack: true; notice: string } {
  return {
    keepShowState: true,
    keepLocalPlayback: true,
    resumeWhenRelayBack: true,
    notice: RECONNECTING_LINE,
  };
}

/* ---------------- Practice recording (local file, works offline) ---------------- */

/** Recording goes straight to local disk; it never needs the internet. */
export function canRecordOffline(): boolean {
  return true;
}

export function practiceRecordingName(at = Date.now()): string {
  const date = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  return `FREQ-practice-${stamp}.webm`;
}

/** Desktop Studio asks where to save; a browser desk falls back to a download. */
export function recordingSaveChannel(input: { online: boolean; desktopBridge: boolean }): 'local-file-dialog' | 'browser-download' {
  return input.desktopBridge ? 'local-file-dialog' : 'browser-download';
}

export function recordingSavedLine(result: { channel: string; path?: string; canceled?: boolean }): string {
  if (result.canceled) return 'Recording was not saved.';
  if (result.channel === 'local-file-dialog') {
    return result.path ? `Practice mix saved to ${result.path}` : 'Practice mix saved on this computer.';
  }
  return 'Practice mix saved to your Downloads folder.';
}
