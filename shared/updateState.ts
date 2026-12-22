/**
 * Auto-update state machine for FREQ Studio.
 * Pure functions: no Electron, no network, no timers. Easy to test.
 */

export type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'ready' | 'latest' | 'error';

export interface UpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  /** Newest version found on GitHub Releases. */
  version: string | null;
  /** Download progress, 0..100. */
  percent: number;
  /** True while a broadcast is on air. Installs are held until it ends. */
  onAir: boolean;
  lastCheckAt: number | null;
  /** Last error text, shown in Settings. */
  error: string | null;
  /** Small one-time failure notice. Null after it is dismissed. */
  failureNotice: string | null;
  /** True once a failure notice was shown in this session. */
  failureNotified: boolean;
  /** Remembered version whose "Update ready" notice was already shown. */
  lastSeenVersion: string | null;
  /** Version the user put off with Later. */
  dismissedVersion: string | null;
  /** Version whose "Update ready" notice is visible right now. */
  noticeVersion: string | null;
}

export type UpdateEvent =
  | { type: 'check-start' }
  | { type: 'latest'; now: number }
  | { type: 'found'; version: string; now: number }
  | { type: 'progress'; percent: number }
  | { type: 'downloaded'; version: string; now: number }
  | { type: 'error'; message: string; now: number }
  | { type: 'set-on-air'; onAir: boolean }
  | { type: 'dismiss' }
  | { type: 'dismiss-failure' };

export const UPDATE_READY_TITLE = 'Update ready';
export const UPDATE_READY_ON_AIR = 'Update ready. It will install when you go off air.';
export const UPDATE_FAILURE_NOTICE = 'Could not check for updates. FREQ keeps working and will try again later.';

export function createUpdateState(currentVersion: string, lastSeenVersion: string | null = null): UpdateState {
  return {
    phase: 'idle',
    currentVersion,
    version: null,
    percent: 0,
    onAir: false,
    lastCheckAt: null,
    error: null,
    failureNotice: null,
    failureNotified: false,
    lastSeenVersion,
    dismissedVersion: null,
    noticeVersion: null,
  };
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function raiseFailure(state: UpdateState, message: string): UpdateState {
  // Say it once per session. Repeated failures stay quiet.
  const show = !state.failureNotified;
  return {
    ...state,
    failureNotice: show ? UPDATE_FAILURE_NOTICE : state.failureNotice,
    failureNotified: true,
    error: message,
  };
}

export function reduceUpdate(state: UpdateState, event: UpdateEvent): UpdateState {
  switch (event.type) {
    case 'check-start': {
      if (state.phase === 'ready' || state.phase === 'downloading' || state.phase === 'checking') return state;
      return { ...state, phase: 'checking', error: null };
    }
    case 'latest': {
      if (state.phase === 'ready') return { ...state, lastCheckAt: event.now, error: null };
      return {
        ...state,
        phase: 'latest',
        version: null,
        percent: 0,
        lastCheckAt: event.now,
        error: null,
        noticeVersion: null,
        failureNotice: state.failureNotified ? null : state.failureNotice,
      };
    }
    case 'found': {
      if (state.phase === 'ready' && state.version === event.version) return state;
      return {
        ...state,
        phase: 'downloading',
        version: event.version,
        percent: 0,
        lastCheckAt: event.now,
        error: null,
        dismissedVersion: state.dismissedVersion === event.version ? state.dismissedVersion : null,
        noticeVersion: state.noticeVersion === event.version ? state.noticeVersion : null,
      };
    }
    case 'progress': {
      if (state.phase === 'ready') return state;
      return {
        ...state,
        phase: 'downloading',
        percent: clampPercent(event.percent),
      };
    }
    case 'downloaded': {
      const seen = state.lastSeenVersion === event.version;
      // A version whose notice was already shown stays quiet after a failed
      // download and retry. New versions show the notice once.
      const noticeVersion = seen ? null : event.version;
      return {
        ...state,
        phase: 'ready',
        version: event.version,
        percent: 100,
        lastCheckAt: event.now,
        error: null,
        noticeVersion,
        lastSeenVersion: event.version,
      };
    }
    case 'error': {
      return {
        ...raiseFailure(state, event.message),
        phase: 'error',
        lastCheckAt: event.now,
        percent: 0,
        noticeVersion: null,
      };
    }
    case 'set-on-air': {
      if (state.onAir === event.onAir) return state;
      return { ...state, onAir: event.onAir };
    }
    case 'dismiss': {
      if (state.phase !== 'ready' || !state.version) return state;
      return { ...state, dismissedVersion: state.version, noticeVersion: null };
    }
    case 'dismiss-failure': {
      if (!state.failureNotice) return state;
      return { ...state, failureNotice: null };
    }
    default:
      return state;
  }
}

export interface UpdateNoticeModel {
  version: string;
  title: string;
  detail: string;
  canRestart: boolean;
}

/** The calm "Update ready" notice. Null when there is nothing to show. */
export function updateNotice(state: UpdateState): UpdateNoticeModel | null {
  if (state.phase !== 'ready' || !state.version) return null;
  if (state.noticeVersion !== state.version) return null;
  if (state.dismissedVersion === state.version) return null;
  return {
    version: state.version,
    title: UPDATE_READY_TITLE,
    detail: state.onAir ? UPDATE_READY_ON_AIR : `Version ${state.version} is ready. Restart to use it.`,
    canRestart: !state.onAir,
  };
}

export type InstallDecision =
  | { allowed: true }
  | { allowed: false; blockedByShow: boolean; reason: string };

/** Decide if "Restart and update" may install right now. */
export function installDecision(state: UpdateState): InstallDecision {
  if (state.phase !== 'ready') {
    return { allowed: false, blockedByShow: false, reason: 'No update is ready.' };
  }
  if (state.onAir) {
    return { allowed: false, blockedByShow: true, reason: UPDATE_READY_ON_AIR };
  }
  return { allowed: true };
}

/** Last check result for the Settings row. */
export function lastCheckLabel(state: UpdateState): string {
  switch (state.phase) {
    case 'checking':
      return 'Checking for updates…';
    case 'downloading':
      return state.version
        ? `Downloading version ${state.version}… ${state.percent}%`
        : 'Downloading update…';
    case 'ready':
      return state.version ? `Version ${state.version} is ready. Restart to update.` : 'Update ready.';
    case 'latest':
      return 'You are on the latest version.';
    case 'error':
      return state.error ? `Last check failed: ${state.error}` : 'Last check failed.';
    default:
      return 'Not checked yet.';
  }
}

/** Small text for the release link. */
export function releaseTagUrl(version: string | null): string {
  const base = 'https://github.com/TheMarkkBradonCollective/FREQ/releases';
  return version ? `${base}/tag/v${version}` : `${base}/latest`;
}

