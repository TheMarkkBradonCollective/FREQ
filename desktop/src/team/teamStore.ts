/**
 * FREQ Studio 1.4.14 — Channel team store.
 * Talks to the existing /api/channel-team endpoints with the same rules as
 * the website, keeps one shared snapshot for the team panel, the On air page
 * and the DJ decks, and refreshes lightly while Studio is signed in.
 */
import { useEffect, useSyncExternalStore } from 'react';
import {
  SESSION_ENDED_MESSAGE,
  STUDIO_SESSION_ENDED_EVENT,
  readStudioAccount,
  signOutStudioAccount,
  studioAccountReady,
} from '../liveCatalog';
import type { DeckId, InviteRole } from '../../../shared/channelTeam';
import {
  TEAM_MESSAGE,
  deckLockFor,
  isOldApiStatus,
  plainTeamError,
  teamForStation,
} from './teamLogic';
import type {
  DeckLockInfo,
  DeckPositions,
  HostHistoryEntry,
  TeamInfo,
  TeamInvite,
  TeamState,
  TeamStatus,
} from './teamLogic';

export { deckLockFor } from './teamLogic';
export type { TeamState } from './teamLogic';

export class TeamRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'TeamRequestError';
    this.status = status;
    this.code = code;
  }
}

const INITIAL: TeamState = { stationId: null, status: 'idle', team: null, message: '', updatedAt: 0 };

let state: TeamState = { ...INITIAL };
const listeners = new Set<() => void>();

function emit(next: TeamState) {
  state = next;
  for (const listener of [...listeners]) listener();
}

export function subscribeTeamStore(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getTeamState(): TeamState {
  return state;
}

export function useTeamState(): TeamState {
  return useSyncExternalStore(subscribeTeamStore, getTeamState, getTeamState);
}

/** One primitive so the top bar title only re-renders when the on-air DJ changes. */
export function useTeamOnAirName(): string {
  return useSyncExternalStore(
    subscribeTeamStore,
    () => state.team?.onAirName || '',
    () => '',
  );
}

/** True while the channel's live session is on air on the server. */
export function useTeamLive(): boolean {
  return useSyncExternalStore(
    subscribeTeamStore,
    () => Boolean(state.team?.live),
    () => false,
  );
}

export function useDeckLock(deck: DeckId | string): DeckLockInfo {
  const snapshot = useTeamState();
  return deckLockFor(snapshot, deck);
}

/** Synchronous check used by the desk actions and controller layer. */
export function isDeckLockedNow(deck: string): boolean {
  return deckLockFor(state, deck).locked;
}

function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || '').replace(/\/+$/, '');
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = apiBase();
  const account = readStudioAccount();
  if (!base) throw new TeamRequestError(TEAM_MESSAGE.noConfig, 0, 'no_config');
  if (!account || !studioAccountReady()) throw new TeamRequestError(TEAM_MESSAGE.signedOut, 401, 'signed_out');
  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new TeamRequestError(TEAM_MESSAGE.network, 0, 'network');
  }
  if (response.status === 401) {
    signOutStudioAccount();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STUDIO_SESSION_ENDED_EVENT, { detail: { message: SESSION_ENDED_MESSAGE } }));
    }
    throw new TeamRequestError(SESSION_ENDED_MESSAGE, 401, 'signed_out');
  }
  const body = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!response.ok) {
    throw new TeamRequestError(plainTeamError(response.status, body.code, body.error), response.status, body.code);
  }
  return body;
}

// ------------------------------------------------------------------ polling

let panelOpen = false;
let requestVersion = 0;
let appliedVersion = 0;
let inFlight: Promise<void> | null = null;
let pollTimer: number | null = null;

function stopPoll() {
  if (pollTimer !== null) {
    window.clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function pollDelay(): number {
  if (state.status === 'unavailable' || state.status === 'signed-out' || state.status === 'no-station') return 60000;
  if (state.status === 'error') return 15000;
  // Light polling: faster only while the Channel team panel is open.
  return panelOpen ? 4000 : 12000;
}

function ensurePolling() {
  if (typeof window === 'undefined' || pollTimer !== null || typeof document === 'undefined') return;
  if (!state.stationId) return;
  const tick = () => {
    pollTimer = null;
    if (!state.stationId) return;
    if (panelOpen || document.visibilityState !== 'hidden') void refreshTeam();
    if (state.stationId && typeof window !== 'undefined') {
      pollTimer = window.setTimeout(tick, pollDelay());
    }
  };
  pollTimer = window.setTimeout(tick, pollDelay());
}

/** Called by the team panel while it is open. */
export function setTeamPanelOpen(open: boolean) {
  if (panelOpen === open) return;
  panelOpen = open;
  if (!state.stationId) return;
  stopPoll();
  ensurePolling();
  if (open) void refreshTeam();
}

// ------------------------------------------------------------------ sync + fetch

/** Keep the team snapshot tied to the selected channel and signed-in account. */
export function syncTeamStation(stationId: string | null, accountKey: string) {
  if (!accountKey) {
    stopPoll();
    if (state.status !== 'signed-out' || state.team || state.stationId !== null) {
      appliedVersion = ++requestVersion;
      emit({ stationId: null, status: 'signed-out', team: null, message: TEAM_MESSAGE.signedOut, updatedAt: 0 });
    }
    return;
  }
  if (!stationId) {
    stopPoll();
    if (state.status !== 'no-station' || state.team || state.stationId !== null) {
      appliedVersion = ++requestVersion;
      emit({ stationId: null, status: 'no-station', team: null, message: TEAM_MESSAGE.noStation, updatedAt: 0 });
    }
    return;
  }
  const changed = state.stationId !== stationId || !state.team || state.team.me.userId !== accountKey;
  if (changed) {
    appliedVersion = ++requestVersion;
    emit({ stationId, status: 'loading', team: null, message: TEAM_MESSAGE.loading, updatedAt: 0 });
  }
  ensurePolling();
  void refreshTeam();
}

export async function refreshTeam(): Promise<void> {
  const stationId = state.stationId;
  if (!stationId) return;
  const account = readStudioAccount();
  if (!account || !studioAccountReady()) {
    stopPoll();
    emit({ stationId: null, status: 'signed-out', team: null, message: TEAM_MESSAGE.signedOut, updatedAt: Date.now() });
    return;
  }
  if (!apiBase()) {
    stopPoll();
    emit({ ...state, status: 'unavailable', team: null, message: TEAM_MESSAGE.noConfig, updatedAt: Date.now() });
    return;
  }
  if (inFlight) {
    await inFlight;
    // A newer refresh was requested while the old one ran (for example after a team action).
    if (state.stationId === stationId) return refreshTeam();
    return;
  }
  const version = ++requestVersion;
  const task = (async () => {
    try {
      const raw = await request<TeamInfo & { ok: boolean }>(`/channel-team?stationId=${encodeURIComponent(stationId)}`);
      if (state.stationId !== stationId || version < appliedVersion) return;
      if (readStudioAccount()?.user_id !== account.user_id) return;
      appliedVersion = version;
      const team: TeamInfo = {
        ...raw,
        members: Array.isArray(raw.members) ? raw.members : [],
        invites: Array.isArray(raw.invites) ? raw.invites : [],
        deckPositions: raw.deckPositions && typeof raw.deckPositions === 'object'
          ? raw.deckPositions
          : { A: null, B: null },
      };
      emit({ stationId, status: 'ready', team, message: '', updatedAt: Date.now() });
    } catch (error) {
      if (state.stationId !== stationId) return;
      if (error instanceof TeamRequestError) {
        if (error.status === 401 || error.code === 'signed_out') {
          stopPoll();
          emit({ stationId: null, status: 'signed-out', team: null, message: TEAM_MESSAGE.signedOut, updatedAt: Date.now() });
          return;
        }
        if (error.code === 'no_config') {
          stopPoll();
          emit({ ...state, status: 'unavailable', team: null, message: error.message, updatedAt: Date.now() });
          return;
        }
        if (isOldApiStatus(error.status) || error.code === 'team_unavailable') {
          emit({ ...state, status: 'unavailable', team: null, message: error.message, updatedAt: Date.now() });
          return;
        }
        // Network or server trouble: keep the last team so decks and the on-air name stay steady.
        const keep = state.team ? 'ready' as TeamStatus : 'error' as TeamStatus;
        emit({ ...state, status: keep, message: error.message, updatedAt: state.updatedAt });
        return;
      }
      const keep = state.team ? 'ready' as TeamStatus : 'error' as TeamStatus;
      emit({ ...state, status: keep, message: TEAM_MESSAGE.network, updatedAt: state.updatedAt });
    }
  })();
  inFlight = task;
  try {
    await task;
  } finally {
    if (inFlight === task) inFlight = null;
  }
}

function patchTeam(stationId: string, patch: Partial<TeamInfo>) {
  if (state.stationId !== stationId || !state.team) return;
  appliedVersion = ++requestVersion;
  emit({ ...state, status: 'ready', team: { ...state.team, ...patch }, message: '', updatedAt: Date.now() });
}

function queueRefresh() {
  // Ignore any GET that was already on the wire before this action.
  appliedVersion = ++requestVersion;
  if (state.stationId) void refreshTeam();
}

export function refreshTeamNow(): Promise<void> {
  queueRefresh();
  return inFlight ?? Promise.resolve();
}

export async function fetchHostHistory(stationId: string): Promise<HostHistoryEntry[]> {
  const data = await request<{ history?: HostHistoryEntry[] }>(`/channel-team/history?stationId=${encodeURIComponent(stationId)}`);
  return Array.isArray(data.history) ? data.history : [];
}

// ------------------------------------------------------------------ owner actions

export async function inviteTeamMember(
  stationId: string,
  input: { username: string; role: InviteRole; commandsAllowed?: boolean },
): Promise<{ invite: TeamInvite }> {
  const result = await request<{ invite: TeamInvite }>('/channel-team/invites', {
    method: 'POST',
    body: JSON.stringify({
      stationId,
      username: input.username,
      role: input.role,
      commandsAllowed: Boolean(input.commandsAllowed),
    }),
  });
  queueRefresh();
  return result;
}

export async function cancelTeamInvite(stationId: string, inviteId: string): Promise<void> {
  await request('/channel-team/invites/cancel', {
    method: 'POST',
    body: JSON.stringify({ stationId, inviteId }),
  });
  queueRefresh();
}

export async function setTeamMemberRole(
  stationId: string,
  userId: string,
  role: InviteRole,
  commandsAllowed?: boolean,
): Promise<void> {
  await request('/channel-team/members/role', {
    method: 'POST',
    body: JSON.stringify({ stationId, userId, role, commandsAllowed }),
  });
  queueRefresh();
}

export async function setTeamMemberCommands(
  stationId: string,
  userId: string,
  commandsAllowed: boolean,
): Promise<void> {
  await request('/channel-team/members/commands', {
    method: 'POST',
    body: JSON.stringify({ stationId, userId, commandsAllowed }),
  });
  queueRefresh();
}

export async function removeTeamMember(stationId: string, userId: string): Promise<void> {
  await request('/channel-team/members/remove', {
    method: 'POST',
    body: JSON.stringify({ stationId, userId }),
  });
  queueRefresh();
}

export async function setDeckPositions(
  stationId: string,
  deckAUserId: string | null,
  deckBUserId: string | null,
): Promise<{ deckPositions: DeckPositions; onAirName: string }> {
  const result = await request<{ deckPositions: DeckPositions; onAirName: string }>('/channel-team/decks', {
    method: 'POST',
    body: JSON.stringify({ stationId, deckAUserId, deckBUserId }),
  });
  // Apply at once so Studio's deck locks and on-air name change without waiting for the next poll.
  patchTeam(stationId, { deckPositions: result.deckPositions, onAirName: result.onAirName });
  queueRefresh();
  return result;
}

export async function handoverDeck(
  stationId: string,
  deck: DeckId,
  userId: string | null,
): Promise<{ message: string; deckPositions: DeckPositions; onAirName: string }> {
  const result = await request<{ message: string; deckPositions: DeckPositions; onAirName: string }>('/channel-team/decks/handover', {
    method: 'POST',
    body: JSON.stringify({ stationId, deck, userId }),
  });
  patchTeam(stationId, { deckPositions: result.deckPositions, onAirName: result.onAirName });
  queueRefresh();
  return result;
}

// ------------------------------------------------------------------ live session

export async function markTeamLive(
  stationId: string,
  live: boolean,
): Promise<{ ok: boolean; live: boolean; session: { id: string; live: boolean } | null }> {
  const result = await request<{ ok: boolean; live: boolean; session: { id: string; live: boolean } | null }>('/channel-team/live', {
    method: 'POST',
    body: JSON.stringify({ stationId, live }),
  });
  if (state.stationId === stationId) {
    patchTeam(stationId, { live: result.live, session: result.session ? { ...result.session, startedAt: state.team?.session?.startedAt ?? null } : state.team?.session ?? null });
    queueRefresh();
  }
  return result;
}

/** Used by Go live / End show. Old API, offline or no team never stops the stream. */
export async function markTeamLiveQuiet(stationId: string, live: boolean): Promise<void> {
  try {
    await markTeamLive(stationId, live);
  } catch {
    /* keep the show going; the team panel shows the plain message */
  }
}

// Empty-deck holder display helper used by the On air panel (same rules as the API).
export function deckHoldersSummary(team: TeamInfo | null): string {
  if (!team) return '';
  const a = team.deckPositions?.A?.name || 'No one';
  const b = team.deckPositions?.B?.name || 'No one';
  return `Deck A: ${a} · Deck B: ${b}`;
}

// ------------------------------------------------------------------ React session hook

/** Called once in App: keeps the team store tied to the selected channel and account. */
export function useTeamSession(stationId: string | null, active: boolean): void {
  const account = active ? readStudioAccount() : null;
  const key = account && studioAccountReady() ? String(account.user_id) : '';
  useEffect(() => {
    syncTeamStation(active ? stationId : null, key);
  }, [stationId, active, key]);
}

/** Team for a specific channel only (guards against a short station switch). */
export function selectTeamForChannel(snapshot: TeamState, stationId: string | null | undefined) {
  return teamForStation(snapshot, stationId ?? null);
}

if (typeof window !== 'undefined') {
  window.addEventListener(STUDIO_SESSION_ENDED_EVENT, () => {
    stopPoll();
    appliedVersion = ++requestVersion;
    emit({ stationId: null, status: 'signed-out', team: null, message: TEAM_MESSAGE.signedOut, updatedAt: Date.now() });
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.stationId) void refreshTeam();
    });
  }
}
