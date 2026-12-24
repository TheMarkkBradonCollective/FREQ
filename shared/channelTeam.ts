/**
 * Channel team: roles, permissions, invites, deck locking and on-air names.
 * Pure functions only, shared by the API, the website and Node tests.
 */
import { CONTROL_COMMAND_KINDS } from './cohost.ts';

export type TeamRole = 'owner' | 'dj' | 'producer' | 'moderator';
export type InviteRole = 'dj' | 'producer' | 'moderator';
export type InviteStatus = 'pending' | 'accepted' | 'declined';

export const TEAM_ROLES: TeamRole[] = ['owner', 'dj', 'producer', 'moderator'];
export const INVITE_ROLES: InviteRole[] = ['dj', 'producer', 'moderator'];
export const TEAM_ROLE_LABEL: Record<TeamRole, string> = {
  owner: 'Owner',
  dj: 'DJ',
  producer: 'Producer',
  moderator: 'Moderator',
};

export type TeamAction =
  | 'view'
  | 'chat'
  | 'load_deck'
  | 'play_deck'
  | 'desk_commands'
  | 'go_live'
  | 'manage_team'
  | 'change_roles'
  | 'remove_members'
  | 'set_decks'
  | 'handover'
  | 'song_requests'
  | 'moderate_chat'
  | 'drop_requests';

export const TEAM_ACTIONS: TeamAction[] = [
  'view', 'chat', 'load_deck', 'play_deck', 'desk_commands', 'go_live',
  'manage_team', 'change_roles', 'remove_members', 'set_decks', 'handover',
  'song_requests', 'moderate_chat', 'drop_requests',
];

export type TeamOptions = { commandsAllowed?: boolean };

export function normalizeTeamRole(value: unknown): TeamRole | null {
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'owner' || text === 'dj' || text === 'producer' || text === 'moderator' ? text : null;
}

export function normalizeInviteRole(value: unknown): InviteRole | null {
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'dj' || text === 'producer' || text === 'moderator' ? text : null;
}

export function teamRoleLabel(role: unknown): string {
  const normalized = normalizeTeamRole(role);
  return normalized ? TEAM_ROLE_LABEL[normalized] : 'Member';
}

/** Role permission check for every channel team action. */
export function teamCan(role: unknown, action: TeamAction, options: TeamOptions = {}): boolean {
  const normalized = normalizeTeamRole(role);
  if (!normalized) return false;
  if (normalized === 'owner') return true;
  if (normalized === 'dj') {
    return ['view', 'chat', 'load_deck', 'play_deck', 'desk_commands', 'go_live'].includes(action);
  }
  if (normalized === 'producer') {
    if (action === 'view' || action === 'chat') return true;
    if (action === 'desk_commands') return options.commandsAllowed === true;
    return false;
  }
  if (normalized === 'moderator') {
    return ['view', 'chat', 'moderate_chat', 'drop_requests'].includes(action);
  }
  return false;
}

const ACTION_PLAIN: Record<TeamAction, { can: string; cannot: string }> = {
  view: { can: 'Watch the live desk and team room', cannot: 'Open the live desk and team room' },
  chat: { can: 'Post in channel chat', cannot: 'Post in channel chat' },
  load_deck: { can: 'Load tracks on their deck', cannot: 'Load tracks on a deck' },
  play_deck: { can: 'Play and pause their deck', cannot: 'Play or pause a deck' },
  desk_commands: { can: 'Use desk commands', cannot: 'Use desk commands' },
  go_live: { can: 'Run the show in FREQ Studio and stop the show', cannot: 'Run or stop the show in FREQ Studio' },
  manage_team: { can: 'Add and remove people', cannot: 'Add or remove people' },
  change_roles: { can: 'Change roles', cannot: 'Change roles' },
  remove_members: { can: 'Remove people from the channel', cannot: 'Remove people from the channel' },
  set_decks: { can: 'Set who holds each deck', cannot: 'Set who holds each deck' },
  handover: { can: 'Hand a deck to someone else during a show', cannot: 'Hand a deck to someone else' },
  song_requests: { can: 'Turn song requests on and off', cannot: 'Turn song requests on and off' },
  moderate_chat: { can: 'Clear chat', cannot: 'Clear chat' },
  drop_requests: { can: 'Drop song requests', cannot: 'Drop song requests' },
};

/** Plain words the team panel shows for each role. */
export function roleAbilities(role: unknown, options: TeamOptions = {}): { can: string[]; cannot: string[] } {
  const can: string[] = [];
  const cannot: string[] = [];
  for (const action of TEAM_ACTIONS) {
    if (action === 'remove_members') continue; // covered by "Add and remove people" for the owner
    if (teamCan(role, action, options)) can.push(ACTION_PLAIN[action].can);
    else cannot.push(ACTION_PLAIN[action].cannot);
  }
  return { can, cannot };
}

// ------------------------------------------------------------------ deck positions

export type DeckId = 'A' | 'B';

export type DeckHolders = {
  deckAUserId?: string | null;
  deckBUserId?: string | null;
};

export function deckHolderId(deck: DeckId, holders: DeckHolders): string {
  return String((deck === 'A' ? holders.deckAUserId : holders.deckBUserId) ?? '').trim();
}

/** Commands that belong to one deck and need that deck's holder check. */
export function deckOfTeamCommand(kind: string, payload: Record<string, unknown> = {}): DeckId | null {
  if (!['deck.load', 'deck.play', 'deck.pause', 'deck.cue', 'deck.tempo', 'deck.fx'].includes(kind)) return null;
  const deck = String(payload.deck ?? '').trim().toUpperCase();
  return deck === 'A' || deck === 'B' ? deck : null;
}

/**
 * Only the holder of a deck can load or play it. When a deck has no holder,
 * the owner can still use it as the local host; DJ members need an assignment.
 */
export function canUseDeck(input: {
  role: unknown;
  userId: string;
  deck: DeckId;
  holders: DeckHolders;
}): boolean {
  const role = normalizeTeamRole(input.role);
  if (role !== 'owner' && role !== 'dj') return false;
  const holder = deckHolderId(input.deck, input.holders);
  if (!holder) return role === 'owner';
  return holder === input.userId;
}

export function deckLockError(input: {
  role: unknown;
  userId: string;
  kind: string;
  payload?: Record<string, unknown>;
  holders: DeckHolders;
}): string | null {
  const deck = deckOfTeamCommand(input.kind, input.payload ?? {});
  if (!deck) return null;
  if (canUseDeck({ role: input.role, userId: input.userId, deck, holders: input.holders })) return null;
  return `Only the DJ who holds Deck ${deck} can load or play that deck.`;
}

/** Desk commands each team role may send. Deck locking runs after this check. */
export function canTeamRunCommand(role: unknown, kind: string, options: TeamOptions = {}): boolean {
  if (!CONTROL_COMMAND_KINDS.includes(kind as (typeof CONTROL_COMMAND_KINDS)[number])) return false;
  const normalized = normalizeTeamRole(role);
  if (normalized === 'owner') return true;
  if (normalized === 'dj') return true;
  if (normalized === 'producer' && options.commandsAllowed === true) {
    return ['fx.set', 'mix.fader', 'mix.crossfader', 'mix.assign'].includes(kind);
  }
  return false;
}

export type DeckPositionCheck =
  | { ok: true; deckAUserId: string | null; deckBUserId: string | null }
  | { ok: false; error: string; code: 'not_allowed_holder' };

/** Validate who the owner puts on Deck A and Deck B: owner or DJ members only. */
export function validateDeckPositions(input: {
  ownerId: string;
  djUserIds: string[];
  deckAUserId?: string | null;
  deckBUserId?: string | null;
}): DeckPositionCheck {
  const allowed = new Set([input.ownerId, ...input.djUserIds].filter(Boolean));
  const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const a = clean(input.deckAUserId) || null;
  const b = clean(input.deckBUserId) || null;
  if (a && !allowed.has(a)) return { ok: false, error: 'Deck A needs the owner or a DJ from this channel.', code: 'not_allowed_holder' };
  if (b && !allowed.has(b)) return { ok: false, error: 'Deck B needs the owner or a DJ from this channel.', code: 'not_allowed_holder' };
  return { ok: true, deckAUserId: a, deckBUserId: b };
}

export type DeckHolderView = { userId?: string | null; name?: string | null };

/** Name on air: the DJ holding the decks, then the driver name, then the channel name. */
export function onAirName(input: {
  stationName: string;
  deckA?: DeckHolderView | null;
  deckB?: DeckHolderView | null;
  driverName?: string | null;
}): string {
  const channel = String(input.stationName || '').trim() || 'FREQ channel';
  const clean = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
  const aName = clean(input.deckA?.name);
  const bName = clean(input.deckB?.name);
  const aId = clean(input.deckA?.userId);
  const bId = clean(input.deckB?.userId);
  const a = aId || aName ? { id: aId || aName, name: aName } : null;
  const b = bId || bName ? { id: bId || bName, name: bName } : null;
  if (a && b) {
    if (a.id === b.id) return a.name || b.name || channel;
    const names = [a.name || channel, b.name || channel].filter(Boolean);
    return names.join(' & ');
  }
  if (a) return a.name || channel;
  if (b) return b.name || channel;
  return clean(input.driverName) || channel;
}

/** A public-safe label for one deck: holder name, or empty when no one holds it. */
export function deckHolderLabel(holder: DeckHolderView | null | undefined): string {
  return holder && typeof holder.name === 'string' ? holder.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
}

// ------------------------------------------------------------------ invites & handover

export function normalizeUsername(raw: unknown): string {
  return String(raw ?? '').trim().replace(/^@+/, '').toLowerCase();
}

export function validateInviteUsername(raw: unknown): { ok: true; username: string } | { ok: false; error: string } {
  const username = normalizeUsername(raw);
  if (!username) return { ok: false, error: 'Enter a FREQ username.' };
  if (!/^[a-z0-9_.-]{2,32}$/.test(username)) return { ok: false, error: 'That username does not look right.' };
  return { ok: true, username };
}

export function canRespondToInvite(
  invite: { userId?: string | null; status?: string | null } | null | undefined,
  userId: string,
): boolean {
  return Boolean(invite && invite.status === 'pending' && invite.userId && String(invite.userId) === userId);
}

export function describeHandover(deck: DeckId, toName: string, fromName?: string | null): string {
  const to = String(toName || '').trim() || 'the new DJ';
  const from = String(fromName || '').trim();
  if (from && from !== to) return `Deck ${deck} handed over from ${from} to ${to}.`;
  return `Deck ${deck} handed over to ${to}.`;
}
