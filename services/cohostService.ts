/** Website API client for FREQ 1.4.10 co-host invites, console, station chat and owner panel. */
import { api, apiBase } from './apiClient';
import type {
  ActionLogEntry,
  CohostRole,
  CohostStateSnapshot,
  DriverInfo,
  StationChatMessage,
} from '../shared/cohost';

const SESSIONS_KEY = 'freq.cohost.sessions';

export type CohostSession = {
  stationId: string;
  token: string;
  role: CohostRole;
  displayName: string;
  handle: string;
  expiresAt: string;
  stationName?: string;
};

export class CohostApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
    this.name = 'CohostApiError';
  }
}

function readSessions(): Record<string, CohostSession> {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '{}') as Record<string, CohostSession>;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function readCohostSession(stationId: string): CohostSession | null {
  const found = readSessions()[stationId];
  return found?.token ? found : null;
}

export function readAllCohostSessions(): CohostSession[] {
  return Object.values(readSessions()).filter((item) => item?.stationId && item?.token);
}

export function saveCohostSession(session: CohostSession): void {
  try {
    const all = readSessions();
    all[session.stationId] = session;
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
  } catch { /* storage can be blocked */ }
}

export function clearCohostSession(stationId: string): void {
  try {
    const all = readSessions();
    delete all[stationId];
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(all));
  } catch { /* storage can be blocked */ }
}

async function cohostRequest<T>(
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const base = apiBase();
  if (!base) throw new CohostApiError(0, 'The FREQ API is not configured in this build.');
  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      method: init.method || 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new CohostApiError(0, 'No connection to FREQ. Trying again when you are back online.');
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!response.ok) {
    throw new CohostApiError(response.status, data.error || `Request failed (${response.status})`, data.code);
  }
  return data;
}

export type InviteInfo = {
  ok: boolean;
  valid: boolean;
  status: 'active' | 'expired' | 'revoked' | 'used';
  stationName: string;
  stationId: string;
  artworkUrl: string | null;
  role: CohostRole;
  roleLabel: string;
  target: string;
  singleUse: boolean;
  expiresAt: string | null;
};

export type StationChatBlock = {
  id: string;
  userKey: string;
  displayName: string;
  kind: string;
  createdAt: string | null;
};

export type CohostStateResponse = {
  ok: boolean;
  station: {
    id: string;
    name: string;
    host: string;
    relayKey: string;
    isLive: boolean;
    listeners: number;
    listenUrl: string | null;
    artworkUrl: string | null;
    currentTrack: string | null;
  };
  member: {
    id: string;
    userId: string;
    displayName: string;
    handle: string;
    role: CohostRole;
    roleLabel: string;
    expiresAt: string | null;
  };
  snapshot: CohostStateSnapshot;
  revision: number;
  updatedAt: string | null;
  driver: DriverInfo;
  studioOnline: boolean;
  studioWindowClosed: boolean;
  messages: StationChatMessage[];
  blocked: StationChatBlock[];
  serverNow: number;
};

export async function peekInvite(token: string): Promise<InviteInfo> {
  return api<InviteInfo>(`/cohost/invite?token=${encodeURIComponent(token)}`, { auth: false });
}

export async function claimCohostInvite(token: string): Promise<CohostSession> {
  const data = await api<{
    ok: boolean;
    cohostToken: string;
    member: { id: string; userId: string; displayName: string; handle: string; role: CohostRole; roleLabel: string; expiresAt: string | null };
    station: { id: string; name: string; host: string; relayKey: string; isLive: boolean; listenUrl: string | null };
  }>('/cohost/claim', { method: 'POST', body: { token }, auth: true });
  const session: CohostSession = {
    stationId: data.station.id,
    token: data.cohostToken,
    role: data.member.role,
    displayName: data.member.displayName,
    handle: data.member.handle,
    expiresAt: data.member.expiresAt || '',
    stationName: data.station.name,
  };
  saveCohostSession(session);
  return session;
}

export async function fetchCohostState(session: CohostSession): Promise<CohostStateResponse> {
  try {
    return await cohostRequest<CohostStateResponse>(session.token, '/cohost/state');
  } catch (err) {
    if (err instanceof CohostApiError && err.status === 401) clearCohostSession(session.stationId);
    throw err;
  }
}

export async function sendCohostCommand(
  session: CohostSession,
  kind: string,
  payload: Record<string, unknown> = {},
): Promise<{ ok: boolean; queued: boolean; command: { seq: number; id: string } }> {
  try {
    return await cohostRequest(session.token, '/cohost/command', { method: 'POST', body: { kind, payload } });
  } catch (err) {
    if (err instanceof CohostApiError && err.status === 401) clearCohostSession(session.stationId);
    throw err;
  }
}

export async function postCohostChat(session: CohostSession, text: string): Promise<StationChatMessage> {
  const data = await cohostRequest<{ ok: boolean; message: StationChatMessage }>(session.token, '/cohost/chat', { method: 'POST', body: { text } });
  return data.message;
}

export async function moderateCohostChat(
  session: CohostSession,
  body: { action: 'delete'; messageId: string } | { action: 'block'; userKey: string; displayName?: string } | { action: 'unblock'; blockId: string },
): Promise<void> {
  await cohostRequest(session.token, '/cohost/chat/moderate', { method: 'POST', body });
}

// ------------------------------------------------------------------ public station chat

export async function fetchStationChat(stationId: string): Promise<StationChatMessage[]> {
  const data = await api<{ ok: boolean; messages: StationChatMessage[] }>(`/station-chat?stationId=${encodeURIComponent(stationId)}`, { auth: false });
  return Array.isArray(data.messages) ? data.messages : [];
}

export async function postStationChat(stationId: string, text: string): Promise<StationChatMessage> {
  const data = await api<{ ok: boolean; message: StationChatMessage }>('/station-chat', {
    method: 'POST',
    body: { stationId, text },
    auth: true,
  });
  return data.message;
}

// ------------------------------------------------------------------ owner panel (own FREQ session)

export type OwnerMember = {
  id: string;
  userId: string;
  displayName: string;
  handle: string;
  role: CohostRole;
  roleLabel: string;
  expiresAt: string | null;
  createdAt: string | null;
  lastSeenAt: string | null;
  active: boolean;
  online: boolean;
};

export type OwnerInvite = {
  id: string;
  stationId: string;
  role: CohostRole;
  roleLabel: string;
  target: string;
  targetUserId: string | null;
  maxUses: number;
  useCount: number;
  singleUse: boolean;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
  status: 'active' | 'expired' | 'revoked' | 'used';
};

export type OwnerOverview = {
  ok: boolean;
  station: { id: string; name: string; host: string; relayKey: string; isLive: boolean; listenUrl: string | null };
  ownerName: string;
  cohosts: OwnerMember[];
  invites: OwnerInvite[];
  actions: Array<ActionLogEntry & { id: number; description: string }>;
  driver: DriverInfo | null;
  studioOnline: boolean;
  studioWindowClosed: boolean;
  activeCohosts: number;
  revision: number;
};

export async function fetchOwnerOverview(stationId: string): Promise<OwnerOverview> {
  return api<OwnerOverview>(`/station-cohosts?stationId=${encodeURIComponent(stationId)}`);
}

export async function createOwnerInvite(
  stationId: string,
  input: { role: CohostRole; target?: string; expiresHours?: number; singleUse?: boolean },
): Promise<{ invite: OwnerInvite; link: string }> {
  return api<{ invite: OwnerInvite; link: string }>('/station-cohosts/invites', { method: 'POST', body: { stationId, ...input } });
}

export async function revokeOwnerInvite(stationId: string, inviteId: string): Promise<void> {
  await api('/station-cohosts/invites/revoke', { method: 'POST', body: { stationId, inviteId } });
}

export async function revokeOwnerMember(stationId: string, memberId: string): Promise<void> {
  await api('/station-cohosts/members/revoke', { method: 'POST', body: { stationId, memberId } });
}
