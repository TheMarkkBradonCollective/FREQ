/** FREQ Studio owner-side API client for the 1.4.10 Co-hosts panel. */
import { publicSiteBase, readStudioAccount } from './liveCatalog';
import { type CohostRole, type DriverInfo } from '../../shared/cohost';

function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || publicSiteBase()).replace(/\/+$/, '');
}

async function ownerRequest<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const account = readStudioAccount();
  if (!account?.access_token) throw new Error('Sign in with your FREQ account on the Station tab first.');
  const base = apiBase();
  if (!base) throw new Error('FREQ is not configured in this build.');
  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      method: init.method || 'GET',
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new Error('No connection to FREQ. Try again when you are online.');
  }
  const body = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your Studio FREQ session ended. Sign in again on the Station tab.');
    throw new Error(body.error || `Request failed (${response.status}).`);
  }
  return body;
}

export type OwnerCohostMember = {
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

export type OwnerCohostInvite = {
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

export type OwnerActionItem = {
  id: number;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  description: string;
  detail: Record<string, unknown>;
  createdAt: string | null;
};

export type OwnerCohostOverview = {
  ok: boolean;
  station: { id: string; name: string; host: string; relayKey: string; isLive: boolean; listenUrl: string | null };
  ownerName: string;
  cohosts: OwnerCohostMember[];
  invites: OwnerCohostInvite[];
  actions: OwnerActionItem[];
  driver: DriverInfo | null;
  studioOnline: boolean;
  studioWindowClosed: boolean;
  activeCohosts: number;
  revision: number;
  serverNow: number;
};

export async function fetchCohostOverview(stationId: string): Promise<OwnerCohostOverview> {
  return ownerRequest<OwnerCohostOverview>(`/station-cohosts?stationId=${encodeURIComponent(stationId)}`);
}

export async function createCohostInvite(
  stationId: string,
  input: { role: CohostRole; target?: string; expiresHours?: number; singleUse?: boolean },
): Promise<{ invite: OwnerCohostInvite; link: string }> {
  return ownerRequest<{ invite: OwnerCohostInvite; link: string }>('/station-cohosts/invites', {
    method: 'POST',
    body: { stationId, ...input },
  });
}

export async function revokeCohostInvite(stationId: string, inviteId: string): Promise<void> {
  await ownerRequest('/station-cohosts/invites/revoke', { method: 'POST', body: { stationId, inviteId } });
}

export async function revokeCohostMember(stationId: string, memberId: string): Promise<void> {
  await ownerRequest('/station-cohosts/members/revoke', { method: 'POST', body: { stationId, memberId } });
}
