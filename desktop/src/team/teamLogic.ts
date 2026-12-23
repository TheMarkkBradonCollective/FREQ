/**
 * FREQ Studio 1.4.14 — Channel team logic.
 * Pure helpers only (no DOM, no network) so the desktop tests can run them
 * in Node and the Studio screens share one set of rules.
 * The role matrix, deck holder rules and on-air name come from
 * shared/channelTeam.ts so Studio matches the website and API exactly.
 */
import {
  canUseDeck,
  deckHolderLabel,
  teamCan,
  teamRoleLabel,
} from '../../../shared/channelTeam.ts';
import type { DeckId, InviteRole, InviteStatus, TeamRole } from '../../../shared/channelTeam.ts';

export type { DeckId, InviteRole, InviteStatus, TeamRole };
export { teamCan, teamRoleLabel, canUseDeck };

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

export type TeamInfo = {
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

export type TeamStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'signed-out' | 'no-station' | 'error';

export type TeamState = {
  stationId: string | null;
  status: TeamStatus;
  team: TeamInfo | null;
  message: string;
  updatedAt: number;
};

/** Short plain messages. They never block the rest of Studio. */
export const TEAM_MESSAGE = {
  signedOut: 'Sign in to FREQ on the Station tab to use the channel team.',
  noStation: 'This account has no channel yet. Make a channel on the FREQ site to start a team.',
  noConfig: 'Channel team needs the FREQ cloud address in this build. Everything else keeps working.',
  oldApi: 'This FREQ server does not have channel teams yet. Everything else keeps working.',
  starting: 'Channel team is starting on the server. Try again in a moment.',
  network: 'Could not reach FREQ for team updates. The desk still works.',
  failed: 'That team action did not go through. Try again.',
  loading: 'Loading channel team…',
} as const;

/** Turn an API status and message into a short plain line for Studio. */
export function plainTeamError(status: number, code?: string, serverMessage?: string): string {
  if (status === 401 || code === 'signed_out') return TEAM_MESSAGE.signedOut;
  if (code === 'no_config') return TEAM_MESSAGE.noConfig;
  if (status === 0) return TEAM_MESSAGE.network;
  if (status === 404 || status === 405 || status === 501) return TEAM_MESSAGE.oldApi;
  if (status === 503 || code === 'team_unavailable') return TEAM_MESSAGE.starting;
  const clean = String(serverMessage || '').trim();
  if (clean) return clean;
  return TEAM_MESSAGE.failed;
}

export function isOldApiStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501 || status === 503;
}

export function teamStatusMessage(state: Pick<TeamState, 'status' | 'message'>): string {
  if (state.status === 'idle' || state.status === 'loading') return TEAM_MESSAGE.loading;
  if (state.status === 'ready') return state.message || '';
  return state.message || TEAM_MESSAGE.failed;
}

/** Keep a team only for the channel that is selected in Studio. */
export function teamForStation(
  state: Pick<TeamState, 'stationId' | 'team'>,
  stationId?: string | null,
): TeamInfo | null {
  if (!state.team || !stationId) return null;
  if (state.stationId !== stationId) return null;
  return state.team;
}

export type DeckLockInfo = {
  locked: boolean;
  deck: DeckId | null;
  holderId: string;
  holderName: string;
  title: string;
  line: string;
};

function unlocked(deck: DeckId | null, holderId = '', holderName = ''): DeckLockInfo {
  return { locked: false, deck, holderId, holderName, title: '', line: '' };
}

/**
 * Deck lock for Studio's own decks.
 * Reuses canUseDeck from shared/channelTeam.ts:
 * - a deck with a holder is locked to everyone except that holder;
 * - an empty deck is free for the owner, but a DJ member needs an assignment;
 * - producers and moderators never load or play a deck.
 * No team, signed out, old API or decks C/D are never locked.
 */
export function deckLockFor(state: Pick<TeamState, 'team'>, deck: string): DeckLockInfo {
  if (deck !== 'A' && deck !== 'B') return unlocked(null);
  const team = state.team;
  if (!team || !team.me || !team.deckPositions) return unlocked(deck as DeckId);
  const type = deck as DeckId;
  const holder = team.deckPositions[type] ?? null;
  const holderName = holder ? deckHolderLabel(holder) : '';
  const holderId = holder?.userId ? String(holder.userId) : '';
  const holders = {
    deckAUserId: team.deckPositions.A?.userId ?? null,
    deckBUserId: team.deckPositions.B?.userId ?? null,
  };
  const allowed = canUseDeck({ role: team.me.role, userId: team.me.userId, deck: type, holders });
  if (allowed) return unlocked(type, holderId, holderName);

  let line: string;
  if (holder && holder.userId !== team.me.userId) {
    line = `Locked to ${holderName}. Only the holder can load or play Deck ${type}.`;
  } else if (team.me.role === 'dj') {
    line = `No one holds Deck ${type} yet. Ask the owner to assign it to you.`;
  } else {
    line = `Only the owner or a DJ can load or play Deck ${type}.`;
  }
  return { locked: true, deck: type, holderId, holderName, title: `Deck ${type} locked`, line };
}

/** Members the owner can put on Deck A or Deck B: themselves and the DJs. */
export function holderOptions(team: TeamInfo | null): TeamMember[] {
  if (!team || !Array.isArray(team.members)) return [];
  return team.members.filter((member) => member.isOwner || member.role === 'owner' || member.role === 'dj');
}

export function holderNameOf(team: TeamInfo | null, deck: DeckId): string {
  const holder = team?.deckPositions?.[deck] ?? null;
  return holder ? deckHolderLabel(holder) : '';
}

/** The name shown for the live session: DJ name, DJ A & DJ B, or the channel name. */
export function onAirDisplay(input: {
  onAirName?: string | null;
  channelName?: string | null;
  onAir?: boolean;
}): string {
  const channel = String(input.channelName || '').trim() || 'FREQ channel';
  const liveName = input.onAir === false ? '' : String(input.onAirName || '').trim();
  return liveName || channel;
}

export function onAirLabel(input: {
  team: (Pick<TeamInfo, 'onAirName'> & { station?: { name?: string } }) | null;
  channelName?: string | null;
  onAir?: boolean;
}): string {
  return onAirDisplay({
    onAirName: input.team?.onAirName,
    channelName: input.channelName || input.team?.station?.name,
    onAir: input.onAir,
  });
}

/** Permission checks for Studio, reusing teamCan for every role. */
export function teamPermissions(role: TeamRole | null | undefined, commandsAllowed = false) {
  const options = { commandsAllowed };
  return {
    isOwner: teamCan(role, 'manage_team', options),
    canManageTeam: teamCan(role, 'manage_team', options),
    canChangeRoles: teamCan(role, 'change_roles', options),
    canRemoveMembers: teamCan(role, 'remove_members', options),
    canSetDecks: teamCan(role, 'set_decks', options),
    canHandover: teamCan(role, 'handover', options),
    canGoLive: teamCan(role, 'go_live', options),
    canLoadDeck: teamCan(role, 'load_deck', options),
    canPlayDeck: teamCan(role, 'play_deck', options),
    canDeskCommands: teamCan(role, 'desk_commands', options),
    canModerateChat: teamCan(role, 'moderate_chat', options),
  };
}

export type TeamPermissions = ReturnType<typeof teamPermissions>;

export function teamPermissionsFor(team: TeamInfo | null): TeamPermissions {
  return teamPermissions(team?.me?.role, Boolean(team?.me?.commandsAllowed));
}
