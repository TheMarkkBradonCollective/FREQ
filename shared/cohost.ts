/**
 * FREQ 1.4.10 remote co-host control: shared policy, validation and shape helpers.
 * Pure functions only (no DOM, no database) so the API, Studio, the website and
 * the unit tests use one source of truth for permissions and invite rules.
 */

export type CohostRole = 'cohost' | 'producer';
export type StationActorRole = 'owner' | CohostRole;

export const COHOST_ROLES: CohostRole[] = ['cohost', 'producer'];
export const COHOST_ROLE_LABEL: Record<CohostRole, string> = {
  cohost: 'Co-host',
  producer: 'Producer',
};
export const DEFAULT_INVITE_HOURS = 24;
export const MAX_INVITE_HOURS = 24 * 30;

// ------------------------------------------------------------------ roles & permissions

export type StationCapability =
  | 'read'
  | 'transport'
  | 'fx'
  | 'mix'
  | 'load'
  | 'relay'
  | 'chat.post'
  | 'chat.moderate'
  | 'manage'
  | 'invite'
  | 'deleteChannel'
  | 'changeHandle'
  | 'billing'
  | 'removeOwner';

const OWNER_CAPS: StationCapability[] = [
  'read', 'transport', 'fx', 'mix', 'load', 'relay', 'chat.post', 'chat.moderate',
  'manage', 'invite', 'deleteChannel', 'changeHandle', 'billing', 'removeOwner',
];
const COHOST_CAPS: StationCapability[] = [
  'read', 'transport', 'fx', 'mix', 'load', 'relay', 'chat.post', 'chat.moderate',
];
const PRODUCER_CAPS: StationCapability[] = ['read', 'chat.post'];

export function normalizeCohostRole(value: unknown): CohostRole | null {
  const text = String(value ?? '').trim().toLowerCase();
  return text === 'cohost' || text === 'producer' ? text : null;
}

export function roleLabel(role: StationActorRole | string | null | undefined): string {
  if (role === 'owner') return 'Owner';
  const normalized = normalizeCohostRole(role);
  return normalized ? COHOST_ROLE_LABEL[normalized] : 'Viewer';
}

/** Capability check for a station actor. Unknown or missing roles get nothing. */
export function roleCan(role: StationActorRole | string | null | undefined, cap: StationCapability): boolean {
  if (role === 'owner') return OWNER_CAPS.includes(cap);
  const normalized = normalizeCohostRole(role);
  if (normalized === 'cohost') return COHOST_CAPS.includes(cap);
  if (normalized === 'producer') return PRODUCER_CAPS.includes(cap);
  return false;
}

export function canReadConsole(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'read');
}
export function canTransport(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'transport');
}
export function canUseFx(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'fx');
}
export function canMix(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'mix');
}
export function canLoadDeck(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'load');
}
export function canControlRelay(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'relay');
}
export function canPostChat(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'chat.post');
}
export function canModerateChat(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'chat.moderate');
}
/** Owner-only: invite, revoke, delete the channel, change handle, billing, remove owner. */
export function canManageCohosts(role: StationActorRole | string | null | undefined): boolean {
  return role === 'owner';
}
export function canInviteCohosts(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'invite');
}
export function canDeleteChannel(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'deleteChannel');
}
export function canChangeHandle(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'changeHandle');
}
export function canSeeBilling(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'billing');
}
export function canRemoveOwner(role: StationActorRole | string | null | undefined): boolean {
  return roleCan(role, 'removeOwner');
}

export function capabilitiesFor(role: StationActorRole | string | null | undefined): StationCapability[] {
  const all: StationCapability[] = [
    'read', 'transport', 'fx', 'mix', 'load', 'relay', 'chat.post', 'chat.moderate',
    'manage', 'invite', 'deleteChannel', 'changeHandle', 'billing', 'removeOwner',
  ];
  return all.filter((cap) => roleCan(role, cap));
}

// ------------------------------------------------------------------ commands

export type ControlCommandKind =
  | 'deck.load'
  | 'deck.play'
  | 'deck.pause'
  | 'deck.cue'
  | 'deck.tempo'
  | 'deck.fx'
  | 'fx.set'
  | 'mix.fader'
  | 'mix.crossfader'
  | 'mix.assign'
  | 'relay.start'
  | 'relay.stop';

export const CONTROL_COMMAND_KINDS: ControlCommandKind[] = [
  'deck.load',
  'deck.play',
  'deck.pause',
  'deck.cue',
  'deck.tempo',
  'deck.fx',
  'fx.set',
  'mix.fader',
  'mix.crossfader',
  'mix.assign',
  'relay.start',
  'relay.stop',
];

export const FX_TYPES = ['echo', 'delay', 'reverb', 'flanger'] as const;
export type AllowedFxType = (typeof FX_TYPES)[number];

export type CommandPayload = Record<string, unknown>;
export type CommandValidation =
  | { ok: true; kind: ControlCommandKind; payload: CommandPayload }
  | { ok: false; error: string };

function clamp01(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1, Math.round(n * 1000) / 1000));
}

function deckOf(value: unknown, allowAll = false): 'A' | 'B' | 'C' | 'D' | null {
  const text = String(value ?? '').trim().toUpperCase();
  if (text === 'A' || text === 'B') return text;
  if (allowAll && (text === 'C' || text === 'D')) return text;
  return null;
}

/** Normalize and validate a co-host control command payload. */
export function validateCommand(kindRaw: unknown, rawPayload: unknown): CommandValidation {
  const kind = String(kindRaw ?? '').trim() as ControlCommandKind;
  if (!CONTROL_COMMAND_KINDS.includes(kind)) return { ok: false, error: 'Unknown control command.' };
  const body = rawPayload && typeof rawPayload === 'object' ? (rawPayload as Record<string, unknown>) : {};

  switch (kind) {
    case 'deck.load': {
      const deck = deckOf(body.deck);
      const trackId = typeof body.trackId === 'string' ? body.trackId.trim().slice(0, 200) : '';
      if (!deck) return { ok: false, error: 'Deck must be A or B.' };
      if (!trackId) return { ok: false, error: 'Pick a track from the library.' };
      return { ok: true, kind, payload: { deck, trackId } };
    }
    case 'deck.play':
    case 'deck.pause':
    case 'deck.cue': {
      const deck = deckOf(body.deck);
      if (!deck) return { ok: false, error: 'Deck must be A or B.' };
      return { ok: true, kind, payload: { deck } };
    }
    case 'deck.tempo': {
      const deck = deckOf(body.deck);
      if (!deck) return { ok: false, error: 'Deck must be A or B.' };
      const percent = Number(body.percent);
      if (!Number.isFinite(percent) || percent < -16 || percent > 16) {
        return { ok: false, error: 'Tempo must be between -16% and +16%.' };
      }
      return { ok: true, kind, payload: { deck, percent: Math.round(percent * 100) / 100 } };
    }
    case 'deck.fx': {
      const deck = deckOf(body.deck);
      if (!deck) return { ok: false, error: 'Deck must be A or B.' };
      if (typeof body.on !== 'boolean') return { ok: false, error: 'FX needs on: true or false.' };
      return { ok: true, kind, payload: { deck, on: body.on } };
    }
    case 'fx.set': {
      const type = typeof body.type === 'string' ? body.type.trim().toLowerCase() : null;
      if (type !== null && !(FX_TYPES as readonly string[]).includes(type)) {
        return { ok: false, error: 'FX type must be echo, delay, reverb or flanger.' };
      }
      const payload: CommandPayload = {};
      if (type !== null) payload.type = type;
      if (body.beats !== undefined) {
        const beats = Number(body.beats);
        if (!Number.isFinite(beats) || beats < 0.125 || beats > 16) return { ok: false, error: 'FX beats is out of range.' };
        payload.beats = Math.round(beats * 1000) / 1000;
      }
      if (body.wet !== undefined) {
        const wet = clamp01(body.wet);
        if (wet === null) return { ok: false, error: 'FX wet level must be 0 to 1.' };
        payload.wet = wet;
      }
      if (Object.keys(payload).length === 0) return { ok: false, error: 'FX command has nothing to change.' };
      return { ok: true, kind, payload };
    }
    case 'mix.fader': {
      const deck = deckOf(body.deck, true);
      const value = clamp01(body.value);
      if (!deck) return { ok: false, error: 'Fader channel must be A, B, C or D.' };
      if (value === null) return { ok: false, error: 'Fader level must be 0 to 1.' };
      return { ok: true, kind, payload: { deck, value } };
    }
    case 'mix.crossfader': {
      const value = clamp01(body.value);
      if (value === null) return { ok: false, error: 'Crossfader must be 0 to 1.' };
      return { ok: true, kind, payload: { value } };
    }
    case 'mix.assign': {
      const deck = deckOf(body.deck);
      const value = String(body.value ?? '').trim().toUpperCase();
      if (!deck) return { ok: false, error: 'Deck must be A or B.' };
      if (value !== 'A' && value !== 'B' && value !== 'THRU') return { ok: false, error: 'Assign must be A, B or THRU.' };
      return { ok: true, kind, payload: { deck, value } };
    }
    case 'relay.start':
    case 'relay.stop':
      return { ok: true, kind, payload: {} };
  }
  return { ok: false, error: 'Unknown control command.' };
}

/** Only the owner and the Co-host role can run control commands. Producer cannot transport. */
export function canRunCommand(role: StationActorRole | string | null | undefined, kind: string): boolean {
  if (!CONTROL_COMMAND_KINDS.includes(kind as ControlCommandKind)) return false;
  if (role === 'owner') return true;
  return normalizeCohostRole(role) === 'cohost';
}

/** Human summary used in the owner's action log and the co-host console. */
export function describeCommand(kind: string, payload: Record<string, unknown> = {}): string {
  const deck = String(payload.deck ?? '').toUpperCase();
  switch (kind) {
    case 'deck.load':
      return `Loaded a track on Deck ${deck}`;
    case 'deck.play':
      return `Played Deck ${deck}`;
    case 'deck.pause':
      return `Paused Deck ${deck}`;
    case 'deck.cue':
      return `Cued Deck ${deck}`;
    case 'deck.tempo': {
      const pct = Number(payload.percent ?? 0);
      return `Set Deck ${deck} tempo to ${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`;
    }
    case 'deck.fx':
      return `${payload.on ? 'Turned on' : 'Turned off'} FX on Deck ${deck}`;
    case 'fx.set': {
      const bits: string[] = [];
      if (payload.type) bits.push(`type ${String(payload.type)}`);
      if (payload.beats !== undefined) bits.push(`${String(payload.beats)} beat`);
      if (payload.wet !== undefined) bits.push(`${Math.round(Number(payload.wet) * 100)}% wet`);
      return `Changed FX${bits.length ? ` to ${bits.join(', ')}` : ''}`;
    }
    case 'mix.fader':
      return `Set channel ${deck} fader to ${Math.round(Number(payload.value ?? 0) * 100)}%`;
    case 'mix.crossfader':
      return `Moved crossfader to ${Math.round(Number(payload.value ?? 0) * 100)}%`;
    case 'mix.assign':
      return `Assigned Deck ${deck} to ${String(payload.value ?? '')}`;
    case 'relay.start':
      return 'Started the live relay (Go Live)';
    case 'relay.stop':
      return 'Stopped the live relay (Off Air)';
    default:
      return kind;
  }
}

/** Short control label for buttons in the browser console. */
export function commandButtonLabel(kind: string, payload: Record<string, unknown> = {}): string {
  switch (kind) {
    case 'deck.play':
      return `Play Deck ${String(payload.deck ?? '')}`;
    case 'deck.pause':
      return `Pause Deck ${String(payload.deck ?? '')}`;
    case 'deck.cue':
      return `Cue Deck ${String(payload.deck ?? '')}`;
    case 'deck.fx':
      return payload.on ? 'FX on' : 'FX off';
    case 'relay.start':
      return 'Go Live';
    case 'relay.stop':
      return 'Go Off Air';
    default:
      return describeCommand(kind, payload);
  }
}

// ------------------------------------------------------------------ invites

export type InviteStatus = 'active' | 'expired' | 'revoked' | 'used';

export type InviteLike = {
  role?: unknown;
  expiresAt?: number | string | Date;
  revokedAt?: number | string | Date | null;
  useCount?: number | null;
  maxUses?: number | null;
  target?: string | null;
  targetUserId?: string | null;
};

export type InvitePlanInput = {
  role?: unknown;
  target?: unknown;
  expiresHours?: unknown;
  singleUse?: unknown;
  now?: number;
};

export type InvitePlan = {
  role: CohostRole;
  target: string;
  expiresHours: number;
  expiresAt: number;
  singleUse: boolean;
  maxUses: number;
};

export type InvitePlanResult =
  | { ok: true; plan: InvitePlan }
  | { ok: false; error: string };

function toMillis(value: number | string | Date | null | undefined): number {
  if (value === null || value === undefined) return NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value < 1e12 ? value * 1000 : value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function normalizeInviteTarget(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  if (text.includes('@') && !text.startsWith('@')) return text.toLowerCase();
  return `@${text.replace(/^@+/, '').toLowerCase()}`;
}

/** Create-time plan for an invite: role, expiry (default 24h), single use by default. */
export function createInvitePlan(input: InvitePlanInput): InvitePlanResult {
  const role = normalizeCohostRole(input.role ?? 'cohost');
  if (!role) return { ok: false, error: 'Role must be Co-host or Producer.' };
  const target = normalizeInviteTarget(input.target);
  if (target) {
    const valid = target.startsWith('@')
      ? /^@[a-z0-9_.-]{2,32}$/.test(target)
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target);
    if (!valid) return { ok: false, error: 'Enter a FREQ username or a valid email address.' };
  }
  let expiresHours = Number(input.expiresHours);
  if (!Number.isFinite(expiresHours) || expiresHours <= 0) expiresHours = DEFAULT_INVITE_HOURS;
  expiresHours = Math.min(MAX_INVITE_HOURS, Math.max(1, Math.round(expiresHours * 100) / 100));
  const now = input.now ?? Date.now();
  const singleUse = input.singleUse === undefined ? true : Boolean(input.singleUse);
  return {
    ok: true,
    plan: {
      role,
      target,
      expiresHours,
      expiresAt: now + expiresHours * 60 * 60 * 1000,
      singleUse,
      maxUses: singleUse ? 1 : 25,
    },
  };
}

/** Current state of an invite link at a point in time. */
export function inviteStatus(invite: InviteLike, now: number = Date.now()): InviteStatus {
  if (invite.revokedAt && Number.isFinite(toMillis(invite.revokedAt))) return 'revoked';
  const expiresAt = toMillis(invite.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return 'expired';
  const maxUses = Math.max(1, Number(invite.maxUses ?? 1) || 1);
  if (Number(invite.useCount ?? 0) >= maxUses) return 'used';
  return 'active';
}

export type ClaimerIdentity = {
  userId: string;
  email?: string | null;
  handle?: string | null;
};

export type ClaimCheck =
  | { ok: true }
  | { ok: false; code: 'expired' | 'revoked' | 'used' | 'target_mismatch' | 'owner_cannot_claim' | 'invalid_role'; message: string };

/** Whether a signed-in user may claim this invite right now. */
export function canClaimInvite(
  invite: InviteLike,
  claimer: ClaimerIdentity,
  ownerId: string | null | undefined,
  now: number = Date.now(),
): ClaimCheck {
  if (!normalizeCohostRole(invite.role)) return { ok: false, code: 'invalid_role', message: 'This invite has an invalid role.' };
  if (ownerId && claimer.userId === ownerId) {
    return { ok: false, code: 'owner_cannot_claim', message: 'You already own this station.' };
  }
  const status = inviteStatus(invite, now);
  if (status === 'revoked') return { ok: false, code: 'revoked', message: 'This invite link was revoked by the station owner.' };
  if (status === 'expired') return { ok: false, code: 'expired', message: 'This invite link has expired. Ask the owner for a new link.' };
  if (status === 'used') return { ok: false, code: 'used', message: 'This invite link has already been used.' };

  const targetUserId = invite.targetUserId ? String(invite.targetUserId) : '';
  if (targetUserId) {
    if (targetUserId !== claimer.userId) {
      return { ok: false, code: 'target_mismatch', message: 'This invite was sent to a different FREQ account.' };
    }
    return { ok: true };
  }
  const target = normalizeInviteTarget(invite.target);
  if (!target) return { ok: true };
  if (target.startsWith('@')) {
    const wanted = target.slice(1);
    const handle = String(claimer.handle ?? '').trim().replace(/^@+/, '').toLowerCase();
    if (!handle || handle !== wanted) {
      return { ok: false, code: 'target_mismatch', message: `This invite is for ${target}. Sign in as that account to accept it.` };
    }
    return { ok: true };
  }
  const email = String(claimer.email ?? '').trim().toLowerCase();
  if (!email || email !== target) {
    return { ok: false, code: 'target_mismatch', message: `This invite is for ${target}. Sign in as that account to accept it.` };
  }
  return { ok: true };
}

// ------------------------------------------------------------------ co-host token / membership checks

export type MembershipLike = {
  id: string;
  stationId: string;
  userId: string;
  role: unknown;
  expiresAt: number | string | Date;
  revokedAt?: number | string | Date | null;
};

export type CohostClaims = {
  typ?: string;
  sub?: string;
  sid?: string;
  stationId?: string;
  role?: string;
  iat?: number;
  /** JWT expiry in seconds since epoch. */
  exp?: number;
};

export type CohostAuthResult =
  | { ok: true; role: CohostRole }
  | { ok: false; code: 'invalid_token' | 'revoked' | 'expired' | 'role_changed' | 'wrong_station'; message: string };

/**
 * Server-side check run on every co-host API request. A revoked membership or an
 * expired invite/membership is refused at once even if the token signature is valid.
 */
export function authorizeCohostMembership(
  membership: MembershipLike | null | undefined,
  claims: CohostClaims | null | undefined,
  now: number = Date.now(),
): CohostAuthResult {
  if (!claims || claims.typ !== 'cohost' || !claims.sid || !claims.sub || !claims.stationId) {
    return { ok: false, code: 'invalid_token', message: 'This co-host session is not valid. Sign in again.' };
  }
  if (!membership || membership.id !== claims.sid || membership.userId !== claims.sub) {
    return { ok: false, code: 'revoked', message: 'Your co-host access was revoked by the station owner.' };
  }
  if (membership.stationId !== claims.stationId) {
    return { ok: false, code: 'wrong_station', message: 'This co-host session belongs to another station.' };
  }
  if (membership.revokedAt && Number.isFinite(toMillis(membership.revokedAt))) {
    return { ok: false, code: 'revoked', message: 'Your co-host access was revoked by the station owner.' };
  }
  const expiresAt = toMillis(membership.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) {
    return { ok: false, code: 'expired', message: 'Your co-host invite has expired. Ask the owner for a new link.' };
  }
  if (!claims.exp || claims.exp * 1000 <= now) {
    return { ok: false, code: 'expired', message: 'Your co-host invite has expired. Ask the owner for a new link.' };
  }
  const role = normalizeCohostRole(membership.role);
  if (!role) return { ok: false, code: 'role_changed', message: 'Your co-host role is no longer valid.' };
  if (claims.role && normalizeCohostRole(claims.role) !== role) {
    return { ok: false, code: 'role_changed', message: 'Your co-host role changed. Open the invite link again.' };
  }
  return { ok: true, role };
}

/** Claims stored in the co-host-scoped JWT (separate from the owner's account session). */
export function buildCohostClaims(input: {
  membershipId: string;
  stationId: string;
  userId: string;
  role: CohostRole;
  expiresAt: number;
  now?: number;
}): CohostClaims {
  const now = input.now ?? Date.now();
  return {
    typ: 'cohost',
    sid: input.membershipId,
    stationId: input.stationId,
    sub: input.userId,
    role: input.role,
    iat: Math.floor(now / 1000),
    exp: Math.floor(input.expiresAt / 1000),
  };
}

// ------------------------------------------------------------------ action log

export type ActionLogEntry = {
  id?: string | number;
  stationId: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: string;
  action: string;
  detail: Record<string, unknown>;
  createdAt: string;
};

export function buildActionEntry(input: {
  id?: string | number;
  stationId: string;
  actorUserId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  action: string;
  detail?: Record<string, unknown>;
  createdAt?: number | string | Date;
}): ActionLogEntry {
  const at = input.createdAt === undefined ? new Date() : new Date(toMillis(input.createdAt));
  return {
    ...(input.id !== undefined ? { id: input.id } : {}),
    stationId: String(input.stationId),
    actorUserId: input.actorUserId ? String(input.actorUserId) : null,
    actorName: (String(input.actorName ?? '').trim() || 'Unknown').slice(0, 80),
    actorRole: (String(input.actorRole ?? '').trim() || 'viewer').slice(0, 24),
    action: String(input.action ?? '').trim().slice(0, 80) || 'unknown',
    detail: input.detail && typeof input.detail === 'object' ? { ...input.detail } : {},
    createdAt: Number.isFinite(at.getTime()) ? at.toISOString() : new Date().toISOString(),
  };
}

/** Append an entry to an action log, newest first, capped at limit. */
export function appendActionLog(existing: ActionLogEntry[], entry: ActionLogEntry, limit = 200): ActionLogEntry[] {
  return [entry, ...existing].slice(0, Math.max(1, limit));
}

/** Readable "who did what, when" line for the owner panels. */
export function describeAction(action: string, detail: Record<string, unknown> = {}): string {
  switch (action) {
    case 'invite.create': {
      const role = roleLabel(String(detail.role ?? ''));
      const target = detail.target && detail.target !== 'anyone' ? ` for ${String(detail.target)}` : '';
      return `Created a ${role} invite${target}`;
    }
    case 'invite.claim':
      return `Joined as ${roleLabel(String(detail.role ?? ''))} using an invite link`;
    case 'invite.revoke':
      return `Revoked invite${detail.target && detail.target !== 'anyone' ? ` for ${String(detail.target)}` : ''}`;
    case 'member.revoke':
      return `Removed ${String(detail.targetName || 'a co-host')} (${roleLabel(String(detail.targetRole ?? ''))})`;
    case 'member.extend':
      return `Updated ${String(detail.targetName || 'a co-host')} to ${roleLabel(String(detail.role ?? ''))}`;
    case 'chat.post':
      return `Posted in station chat${detail.preview ? `: "${String(detail.preview)}"` : ''}`;
    case 'chat.delete':
      return `Removed a chat message${detail.authorName ? ` from ${String(detail.authorName)}` : ''}`;
    case 'chat.block':
      return `Blocked ${String(detail.displayName || detail.userKey || 'a viewer')} from station chat`;
    case 'chat.unblock':
      return `Unblocked ${String(detail.displayName || detail.userKey || 'a viewer')} in station chat`;
    case 'command': {
      const kind = String(detail.kind ?? '');
      const payload = detail.payload && typeof detail.payload === 'object' ? (detail.payload as Record<string, unknown>) : {};
      return describeCommand(kind, payload);
    }
    case 'command.rejected':
      return `Attempted ${String(detail.kind ?? 'a control action')} (refused: ${String(detail.reason ?? 'not allowed')})`;
    case 'relay.start':
      return 'Went live on the relay';
    case 'relay.stop':
      return 'Took the station off air';
    default:
      return action.replace(/[._]/g, ' ');
  }
}

// ------------------------------------------------------------------ driver

export type DriverInfo = {
  role: 'owner' | CohostRole;
  name: string;
  memberId?: string | null;
  at: number;
};

export function resolveDriver(input: {
  ownerName: string;
  ownerActiveAt?: number | null;
  latestCommand?: { actorRole: string; actorName: string; memberId?: string | null; createdAt: number } | null;
}): DriverInfo {
  const ownerAt = Number.isFinite(Number(input.ownerActiveAt)) ? Number(input.ownerActiveAt) : 0;
  const command = input.latestCommand;
  if (command && command.createdAt > ownerAt) {
    const role = normalizeCohostRole(command.actorRole) ?? 'cohost';
    return {
      role,
      name: command.actorName || roleLabel(role),
      memberId: command.memberId ?? null,
      at: command.createdAt,
    };
  }
  return { role: 'owner', name: input.ownerName || 'Owner', memberId: null, at: ownerAt || Date.now() };
}

export function describeDriver(driver: DriverInfo | null | undefined): string {
  if (!driver) return 'Owner';
  if (driver.role === 'owner') return `Owner${driver.name ? ` (${driver.name})` : ''}`;
  return `${roleLabel(driver.role)} ${driver.name || ''}`.trim();
}

// ------------------------------------------------------------------ state snapshot

export type DeckView = {
  trackId: string | null;
  title: string;
  artist: string;
  positionSec: number;
  durationSec: number;
  playing: boolean;
  bpm: number;
  key: string;
  fxOn: boolean;
  hasTrack: boolean;
};

export type LibraryItem = {
  id: string;
  title: string;
  artist: string;
  bpm: number | null;
  key: string;
  durationSec: number | null;
};

export type CohostStateSnapshot = {
  version: 1;
  at: number;
  live: boolean;
  streamState: string;
  showTitle: string;
  currentTrack: string;
  activeDecks: string[];
  decks: { A: DeckView; B: DeckView };
  fader: Record<string, number>;
  crossfader: number;
  assign: Record<string, string>;
  fx: { type: string; beats: number; wet: number };
  controller: { name: string; connected: boolean };
  library: LibraryItem[];
  ownerActiveAt: number;
};

function clampText(value: unknown, max = 160): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
function finiteOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function clampUnit(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, Math.round(n * 1000) / 1000)) : fallback;
}

function emptyDeckView(): DeckView {
  return { trackId: null, title: '', artist: '', positionSec: 0, durationSec: 0, playing: false, bpm: 0, key: '', fxOn: false, hasTrack: false };
}

export function emptyCohostSnapshot(): CohostStateSnapshot {
  return {
    version: 1,
    at: 0,
    live: false,
    streamState: 'idle',
    showTitle: '',
    currentTrack: '',
    activeDecks: ['A', 'B'],
    decks: { A: emptyDeckView(), B: emptyDeckView() },
    fader: { A: 1, B: 1, C: 0, D: 0 },
    crossfader: 0.5,
    assign: { A: 'A', B: 'B' },
    fx: { type: 'echo', beats: 1, wet: 0.45 },
    controller: { name: '', connected: false },
    library: [],
    ownerActiveAt: 0,
  };
}

function normalizeDeckView(raw: unknown): DeckView {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const trackId = typeof body.trackId === 'string' && body.trackId.trim() ? body.trackId.trim().slice(0, 200) : null;
  return {
    trackId,
    title: clampText(body.title, 160),
    artist: clampText(body.artist, 120),
    positionSec: Math.max(0, finiteOr(body.positionSec, 0)),
    durationSec: Math.max(0, finiteOr(body.durationSec, 0)),
    playing: body.playing === true,
    bpm: Math.max(0, Math.min(400, finiteOr(body.bpm, 0))),
    key: clampText(body.key, 24),
    fxOn: body.fxOn === true,
    hasTrack: body.hasTrack === true || (body.hasTrack === undefined && Boolean(trackId)),
  };
}

function normalizeLibrary(raw: unknown): LibraryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: LibraryItem[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const body = item as Record<string, unknown>;
    const id = typeof body.id === 'string' ? body.id.trim().slice(0, 200) : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const bpm = body.bpm === null || body.bpm === undefined || body.bpm === '' ? null : finiteOr(body.bpm, 0);
    const durationSec = body.durationSec === null || body.durationSec === undefined || body.durationSec === ''
      ? null
      : Math.max(0, finiteOr(body.durationSec, 0));
    out.push({
      id,
      title: clampText(body.title, 160) || 'Untitled track',
      artist: clampText(body.artist, 120),
      bpm: bpm && bpm > 0 ? bpm : null,
      key: clampText(body.key, 24),
      durationSec: durationSec && durationSec > 0 ? durationSec : null,
    });
    if (out.length >= 250) break;
  }
  return out;
}

/** Sanitize a state snapshot published by Studio before storing or showing it. */
export function normalizeCohostSnapshot(raw: unknown): CohostStateSnapshot {
  const base = emptyCohostSnapshot();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Record<string, unknown>;
  const decks = body.decks && typeof body.decks === 'object' ? (body.decks as Record<string, unknown>) : {};
  const faderRaw = body.fader && typeof body.fader === 'object' ? (body.fader as Record<string, unknown>) : {};
  const assignRaw = body.assign && typeof body.assign === 'object' ? (body.assign as Record<string, unknown>) : {};
  const fxRaw = body.fx && typeof body.fx === 'object' ? (body.fx as Record<string, unknown>) : {};
  const ctrlRaw = body.controller && typeof body.controller === 'object' ? (body.controller as Record<string, unknown>) : {};
  const activeDecks = Array.isArray(body.activeDecks)
    ? body.activeDecks.map((d) => String(d).toUpperCase()).filter((d) => ['A', 'B', 'C', 'D'].includes(d)).slice(0, 4)
    : base.activeDecks;
  return {
    version: 1,
    at: Math.max(0, finiteOr(body.at, 0)),
    live: Boolean(body.live),
    streamState: clampText(body.streamState, 24) || 'idle',
    showTitle: clampText(body.showTitle, 140),
    currentTrack: clampText(body.currentTrack, 180),
    activeDecks: activeDecks.length ? activeDecks : base.activeDecks,
    decks: { A: normalizeDeckView(decks.A), B: normalizeDeckView(decks.B) },
    fader: {
      A: clampUnit(faderRaw.A, 1),
      B: clampUnit(faderRaw.B, 1),
      C: clampUnit(faderRaw.C, 0),
      D: clampUnit(faderRaw.D, 0),
    },
    crossfader: clampUnit(body.crossfader, 0.5),
    assign: {
      A: ['A', 'B', 'THRU'].includes(String(assignRaw.A).toUpperCase()) ? String(assignRaw.A).toUpperCase() : 'A',
      B: ['A', 'B', 'THRU'].includes(String(assignRaw.B).toUpperCase()) ? String(assignRaw.B).toUpperCase() : 'B',
    },
    fx: {
      type: (FX_TYPES as readonly string[]).includes(String(fxRaw.type)) ? String(fxRaw.type) : 'echo',
      beats: Math.max(0.125, Math.min(16, finiteOr(fxRaw.beats, 1))),
      wet: clampUnit(fxRaw.wet, 0.45),
    },
    controller: {
      name: clampText(ctrlRaw.name, 120),
      connected: Boolean(ctrlRaw.connected),
    },
    library: normalizeLibrary(body.library),
    ownerActiveAt: Math.max(0, finiteOr(body.ownerActiveAt, 0)),
  };
}

// ------------------------------------------------------------------ chat helpers

export type StationChatKind = 'listener' | 'host' | 'cohost' | 'producer';

export type StationChatMessage = {
  id: string;
  stationId: string;
  userId: string | null;
  authorKey: string;
  authorName: string;
  body: string;
  kind: StationChatKind;
  createdAt: string;
  deleted: boolean;
};

export function normalizeChatText(raw: unknown, max = 400): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, max);
}

export function normalizeChatName(raw: unknown, fallback = 'Listener'): string {
  const text = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  return text || fallback;
}

export function chatKindOf(value: unknown): StationChatKind {
  return value === 'host' || value === 'cohost' || value === 'producer' ? value : 'listener';
}

export function mapChatRow(row: Record<string, unknown>): StationChatMessage {
  const deleted = Boolean(row.deleted_at);
  const kind = chatKindOf(row.kind);
  return {
    id: String(row.id ?? ''),
    stationId: String(row.station_id ?? ''),
    userId: row.user_id ? String(row.user_id) : null,
    authorKey: String(row.author_key ?? ''),
    authorName: normalizeChatName(row.author_name),
    body: deleted ? '' : String(row.body ?? ''),
    kind,
    createdAt: row.created_at ? new Date(row.created_at as string).toISOString() : new Date().toISOString(),
    deleted,
  };
}

export function inviteStatusLabel(status: InviteStatus): string {
  switch (status) {
    case 'revoked':
      return 'Revoked';
    case 'expired':
      return 'Expired';
    case 'used':
      return 'Used';
    default:
      return 'Active';
  }
}
