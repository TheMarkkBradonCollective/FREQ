import { api } from './apiClient';
import type { CohostRole, CohostStateSnapshot, DriverInfo, StationChatMessage } from '../shared/cohost';
import type { DeckId, InviteRole, InviteStatus, TeamRole } from '../shared/channelTeam';

export type TeamAbilities = { can: string[]; cannot: string[] };

export type TeamMember = {
  userId: string;
  displayName: string;
  handle: string;
  role: TeamRole;
  roleLabel: string;
  commandsAllowed: boolean;
  isOwner: boolean;
  joinedAt: string | null;
};

export type TeamInvite = {
  id: string;
  stationId: string;
  userId: string;
  username: string;
  displayName: string;
  handle: string;
  role: InviteRole;
  roleLabel: string;
  commandsAllowed: boolean;
  status: InviteStatus;
  invitedBy: string;
  stationName?: string;
  createdAt: string | null;
  respondedAt: string | null;
};

export type DeckHolder = { userId: string; name: string } | null;
export type DeckPositions = { A: DeckHolder; B: DeckHolder };

export type ChannelTeam = {
  ok: boolean;
  station: { id: string; name: string; host: string };
  me: {
    userId: string;
    displayName: string;
    handle: string;
    role: TeamRole;
    roleLabel: string;
    commandsAllowed: boolean;
    isOwner: boolean;
    abilities: TeamAbilities;
  };
  members: TeamMember[];
  invites: TeamInvite[];
  deckPositions: DeckPositions;
  live: boolean;
  session: { id: string; live: boolean; startedAt: string | null } | null;
  onAirName: string | null;
};

export type HostHistoryEntry = {
  id: string;
  stationId: string;
  sessionId: string | null;
  userId: string | null;
  displayName: string;
  role: string;
  deck: string;
  startedAt: string | null;
  endedAt: string | null;
};

export type TeamStateResponse = {
  ok: boolean;
  station: {
    id: string; name: string; host: string; relayKey: string; isLive: boolean; listeners: number;
    listenUrl: string | null; artworkUrl: string | null; currentTrack: string | null;
  };
  member: {
    userId: string; displayName: string; handle: string; role: TeamRole; roleLabel: string;
    commandsAllowed: boolean; abilities: TeamAbilities;
  };
  snapshot: CohostStateSnapshot;
  revision: number;
  updatedAt: string | null;
  driver: DriverInfo;
  onAirName: string | null;
  deckPositions: DeckPositions;
  live: boolean;
  studioOnline: boolean;
  studioWindowClosed: boolean;
  messages: StationChatMessage[];
  serverNow: number;
};

export type MyTeam = {
  stationId: string;
  stationName: string;
  host: string;
  role: TeamRole;
  roleLabel: string;
  commandsAllowed: boolean;
  joinedAt: string | null;
};

export async function fetchMyTeams(): Promise<MyTeam[]> {
  const data = await api<{ teams?: MyTeam[] }>('/channel-team/memberships');
  return Array.isArray(data.teams) ? data.teams : [];
}

export async function fetchMyTeamInvites(): Promise<TeamInvite[]> {
  const data = await api<{ invites?: TeamInvite[] }>('/channel-team/invites');
  return Array.isArray(data.invites) ? data.invites : [];
}

export async function acceptTeamInvite(inviteId: string): Promise<{ station: { id: string; name: string }; member: TeamMember }> {
  return api<{ station: { id: string; name: string }; member: TeamMember }>('/channel-team/invites/accept', {
    method: 'POST',
    body: { inviteId },
  });
}

export async function declineTeamInvite(inviteId: string): Promise<void> {
  await api('/channel-team/invites/decline', { method: 'POST', body: { inviteId } });
}

export async function fetchChannelTeam(stationId: string): Promise<ChannelTeam> {
  return api<ChannelTeam>(`/channel-team?stationId=${encodeURIComponent(stationId)}`);
}

export async function inviteTeamMember(
  stationId: string,
  input: { username: string; role: InviteRole; commandsAllowed?: boolean },
): Promise<{ invite: TeamInvite }> {
  return api<{ invite: TeamInvite }>('/channel-team/invites', {
    method: 'POST',
    body: { stationId, username: input.username, role: input.role, commandsAllowed: Boolean(input.commandsAllowed) },
  });
}

export async function cancelTeamInvite(stationId: string, inviteId: string): Promise<void> {
  await api('/channel-team/invites/cancel', { method: 'POST', body: { stationId, inviteId } });
}

export async function setTeamMemberRole(
  stationId: string,
  userId: string,
  role: InviteRole,
  commandsAllowed?: boolean,
): Promise<{ member: TeamMember }> {
  return api<{ member: TeamMember }>('/channel-team/members/role', {
    method: 'POST',
    body: { stationId, userId, role, commandsAllowed },
  });
}

export async function setTeamMemberCommands(
  stationId: string,
  userId: string,
  commandsAllowed: boolean,
): Promise<{ member: TeamMember }> {
  return api<{ member: TeamMember }>('/channel-team/members/commands', {
    method: 'POST',
    body: { stationId, userId, commandsAllowed },
  });
}

export async function removeTeamMember(stationId: string, userId: string): Promise<void> {
  await api('/channel-team/members/remove', { method: 'POST', body: { stationId, userId } });
}

export async function setDeckPositions(
  stationId: string,
  deckAUserId: string | null,
  deckBUserId: string | null,
): Promise<{ deckPositions: DeckPositions; onAirName: string }> {
  return api<{ deckPositions: DeckPositions; onAirName: string }>('/channel-team/decks', {
    method: 'POST',
    body: { stationId, deckAUserId, deckBUserId },
  });
}

export async function handoverDeck(
  stationId: string,
  deck: DeckId,
  userId: string | null,
): Promise<{ message: string; deckPositions: DeckPositions; onAirName: string }> {
  return api<{ message: string; deckPositions: DeckPositions; onAirName: string }>('/channel-team/decks/handover', {
    method: 'POST',
    body: { stationId, deck, userId },
  });
}

export async function markTeamLive(stationId: string, live: boolean): Promise<void> {
  await api('/channel-team/live', { method: 'POST', body: { stationId, live } });
}

export async function fetchTeamState(stationId: string): Promise<TeamStateResponse> {
  return api<TeamStateResponse>(`/channel-team/state?stationId=${encodeURIComponent(stationId)}`);
}

export async function sendTeamCommand(
  stationId: string,
  kind: string,
  payload: Record<string, unknown> = {},
): Promise<{ ok: boolean; queued: boolean }> {
  return api<{ ok: boolean; queued: boolean }>('/channel-team/command', {
    method: 'POST',
    body: { stationId, kind, payload },
  });
}

export async function clearTeamChat(stationId: string): Promise<{ cleared: number }> {
  return api<{ cleared: number }>('/channel-team/chat/clear', { method: 'POST', body: { stationId } });
}

export async function fetchHostHistory(stationId: string): Promise<HostHistoryEntry[]> {
  const data = await api<{ history?: HostHistoryEntry[] }>(`/channel-team/history?stationId=${encodeURIComponent(stationId)}`, { auth: false });
  return Array.isArray(data.history) ? data.history : [];
}

export function cohostRoleLabelForTeam(role: TeamRole): CohostRole | 'owner' {
  if (role === 'owner') return 'owner';
  if (role === 'producer') return 'producer';
  return 'cohost';
}
