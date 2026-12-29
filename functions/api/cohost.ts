/**
 * FREQ 1.4.10 API: remote co-host invites, scoped co-host sessions, command queue,
 * live state relay, station chat/moderation and the owner action log.
 * Imported by functions/api/[[path]].ts so the Pages Function and the Worker share it.
 */
import {
  COHOST_ROLE_LABEL,
  appendActionLog,
  authorizeCohostMembership,
  buildActionEntry,
  buildCohostClaims,
  canClaimInvite,
  canModerateChat,
  canPostChat,
  canRunCommand,
  chatKindOf,
  createInvitePlan,
  describeAction,
  inviteStatus,
  mapChatRow,
  normalizeChatName,
  normalizeChatText,
  normalizeCohostRole,
  normalizeCohostSnapshot,
  normalizeInviteTarget,
  resolveDriver,
  roleLabel,
  validateCommand,
  type ActionLogEntry,
  type CohostClaims,
  type CohostRole,
  type DriverInfo,
  type StationChatMessage,
} from '../../shared/cohost.ts';
import {
  applySongRequestVotes,
  buildSongRequestChatLine,
  hostMusicList,
  isOpenSongRequest,
  isSongRequestsEnabled,
  normalizeSongRequestVote,
  rankSongRequests,
  resolveSongRequestStatus,
  validateSongRequest,
  type SongRequest,
  type SongRequestStatus,
  type SongRequestVoteRecord,
} from '../../shared/songRequests.ts';
import { teamDeckLockError, teamLiveNotice, teamPermissionFor, teamPublicFieldsForStation } from './team.ts';
import { publicStreamUrl } from '../../shared/publicLinks.ts';
import { hasThreeJwtParts, isValidJwtHeader } from '../../shared/security.ts';

type Row = Record<string, any>;
type Sql = any;

export type CohostHttpError = new (status: number, msg: string, code?: string) => Error;

export type CohostApiDeps = {
  req: Request;
  env: { JWT_SECRET: string; DATABASE_URL?: string; CORS_ORIGIN?: string };
  sql: Sql;
  url: URL;
  path: string;
  method: string;
  sessionUser: (req: Request, env: any) => Promise<string>;
  json: (data: unknown, status?: number) => Response;
  readBody: <T>(req: Request) => Promise<T>;
  HttpError: CohostHttpError;
};

const enc = new TextEncoder();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STUDIO_ONLINE_MS = 8000;
const ACTIVE_COHOST_ONLINE_MS = 8000;

const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sha256Hex(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return [...buf].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signCohostJwt(env: { JWT_SECRET: string }, claims: CohostClaims): Promise<string> {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('Server is missing JWT_SECRET.');
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify(claims)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.JWT_SECRET), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

async function verifyCohostJwt(env: { JWT_SECRET: string }, token: string): Promise<CohostClaims | null> {
  if (!env.JWT_SECRET || !hasThreeJwtParts(token)) return null;
  const [head, body, sig] = token.split('.');
  // Pin the algorithm and type before the HMAC check (rejects alg none and RS256).
  if (!isValidJwtHeader(head)) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.JWT_SECRET), unb64u(sig), enc.encode(`${head}.${body}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(unb64u(body))) as CohostClaims;
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ schema

let cohostSchemaReady = false;

/** Make sure the 1.4.10 co-host, chat and action-log schema exists once per isolate. */
export async function ensureCohostSchema(sql: Sql): Promise<boolean> {
  if (cohostSchemaReady) return true;
  try {
    await sql`create table if not exists station_cohosts (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid not null references profiles(id) on delete cascade,
      role text not null check (role in ('cohost', 'producer')),
      invite_id uuid,
      invited_by uuid,
      display_name text not null default '',
      handle text not null default '',
      expires_at timestamptz not null,
      revoked_at timestamptz,
      last_seen_at timestamptz,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (station_id, user_id)
    )`;
    await sql`create index if not exists station_cohosts_station_idx on station_cohosts(station_id)`;
    await sql`create index if not exists station_cohosts_user_idx on station_cohosts(user_id)`;
    await sql`create table if not exists station_cohost_invites (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      token_hash text not null unique,
      role text not null check (role in ('cohost', 'producer')),
      target text not null default '',
      target_user_id uuid,
      max_uses integer not null default 1,
      use_count integer not null default 0,
      expires_at timestamptz not null,
      revoked_at timestamptz,
      created_by uuid not null,
      created_at timestamptz not null default now(),
      last_used_at timestamptz
    )`;
    await sql`create index if not exists station_cohost_invites_station_idx on station_cohost_invites(station_id, created_at desc)`;
    await sql`create table if not exists station_cohost_commands (
      seq bigserial primary key,
      id uuid not null default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      actor_user_id uuid,
      member_id uuid,
      actor_name text not null default '',
      actor_role text not null,
      kind text not null,
      payload jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now(),
      delivered_at timestamptz,
      applied_at timestamptz,
      result jsonb,
      error text
    )`;
    await sql`create index if not exists station_cohost_commands_pending_idx on station_cohost_commands(station_id, applied_at, seq)`;
    await sql`create table if not exists station_cohost_state (
      station_id uuid primary key references stations(id) on delete cascade,
      state jsonb not null default '{}'::jsonb,
      revision bigint not null default 0,
      driver jsonb,
      studio_online_at timestamptz,
      studio_window_closed boolean not null default false,
      updated_at timestamptz not null default now()
    )`;
    await sql`create table if not exists station_cohost_actions (
      id bigserial primary key,
      station_id uuid not null references stations(id) on delete cascade,
      actor_user_id uuid,
      actor_name text not null default '',
      actor_role text not null default '',
      action text not null,
      detail jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    )`;
    await sql`create index if not exists station_cohost_actions_station_idx on station_cohost_actions(station_id, created_at desc)`;
    await sql`create table if not exists station_chat_messages (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid,
      author_key text not null default '',
      author_name text not null default '',
      body text not null,
      kind text not null default 'listener',
      created_at timestamptz not null default now(),
      deleted_at timestamptz,
      deleted_by uuid,
      deleted_by_name text
    )`;
    await sql`create index if not exists station_chat_messages_station_idx on station_chat_messages(station_id, created_at desc)`;
    await sql`create table if not exists station_chat_blocks (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_key text not null,
      display_name text not null default '',
      kind text not null default 'block',
      created_at timestamptz not null default now(),
      unique (station_id, user_key)
    )`;
    await sql`create table if not exists station_rate_limits (
      key text primary key,
      window_start timestamptz not null default now(),
      count integer not null default 0
    )`;
    await sql`alter table stations add column if not exists song_requests_enabled boolean not null default false`;
    await sql`create table if not exists station_song_requests (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid,
      requester_name text not null default '',
      track_id text not null,
      track_title text not null default '',
      track_artist text not null default '',
      status text not null default 'pending' check (status in ('pending', 'accepted', 'dismissed')),
      created_at timestamptz not null default now(),
      resolved_at timestamptz,
      resolved_by uuid
    )`;
    await sql`create index if not exists station_song_requests_station_idx on station_song_requests(station_id, created_at desc)`;
    await sql`create index if not exists station_song_requests_pending_idx on station_song_requests(station_id, status, created_at desc)`;
    // Votes are additive: if this table cannot be created yet, the rest of the API still starts.
    try {
      await sql`create table if not exists station_song_request_votes (
        request_id uuid not null references station_song_requests(id) on delete cascade,
        user_id uuid not null references profiles(id) on delete cascade,
        value smallint not null check (value in (-1, 1)),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (request_id, user_id)
      )`;
      await sql`create index if not exists station_song_request_votes_user_idx on station_song_request_votes(user_id)`;
    } catch (e) {
      console.error('song request votes schema', e instanceof Error ? e.message : 'failed');
    }
    cohostSchemaReady = true;
    return true;
  } catch (e) {
    console.error('cohost schema', e instanceof Error ? e.message : 'failed');
    return false;
  }
}

// ------------------------------------------------------------------ helpers

function parseJsonb<T>(value: unknown, fallback: T): T {
  if (value && typeof value === 'object') return value as T;
  if (typeof value === 'string' && value.trim()) {
    try { return JSON.parse(value) as T; } catch { return fallback; }
  }
  return fallback;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function millis(value: unknown): number {
  const d = value ? Date.parse(String(value)) : NaN;
  return Number.isFinite(d) ? d : 0;
}

export async function rateLimit(sql: Sql, key: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const cutoff = new Date(Date.now() - windowSec * 1000).toISOString();
    const rows = (await sql`
      insert into station_rate_limits (key, window_start, count)
      values (${key}, now(), 1)
      on conflict (key) do update set
        count = case when station_rate_limits.window_start <= ${cutoff}::timestamptz then 1 else station_rate_limits.count + 1 end,
        window_start = case when station_rate_limits.window_start <= ${cutoff}::timestamptz then now() else station_rate_limits.window_start end
      returning count`) as Row[];
    return Number(rows[0]?.count ?? 0) <= limit;
  } catch (e) {
    console.error('rate limit', e instanceof Error ? e.message : 'failed');
    return true;
  }
}

async function readProfile(sql: Sql, uid: string): Promise<Row | null> {
  const rows = (await sql`select id, email, display_name, handle from profiles where id = ${uid}`) as Row[];
  return rows[0] ?? null;
}

async function logAction(
  sql: Sql,
  input: {
    stationId: string;
    actorUserId?: string | null;
    actorName?: string | null;
    actorRole?: string | null;
    action: string;
    detail?: Record<string, unknown>;
  },
): Promise<ActionLogEntry> {
  const entry = buildActionEntry(input);
  try {
    await sql`
      insert into station_cohost_actions (station_id, actor_user_id, actor_name, actor_role, action, detail)
      values (${entry.stationId}::uuid, ${entry.actorUserId}, ${entry.actorName}, ${entry.actorRole}, ${entry.action}, ${JSON.stringify(entry.detail)}::jsonb)`;
  } catch (e) {
    console.error('action log', e instanceof Error ? e.message : 'failed');
  }
  return entry;
}

function mapCommand(row: Row) {
  return {
    seq: Number(row.seq),
    id: String(row.id),
    stationId: String(row.station_id),
    kind: String(row.kind),
    payload: parseJsonb<Record<string, unknown>>(row.payload, {}),
    actorName: String(row.actor_name || ''),
    actorRole: normalizeCohostRole(row.actor_role) ?? String(row.actor_role || ''),
    actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
    memberId: row.member_id ? String(row.member_id) : null,
    createdAt: iso(row.created_at),
  };
}

function mapInvite(row: Row) {
  const like = {
    role: row.role,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    useCount: Number(row.use_count || 0),
    maxUses: Number(row.max_uses || 1),
    target: row.target,
    targetUserId: row.target_user_id,
  };
  const status = inviteStatus(like);
  return {
    id: String(row.id),
    stationId: String(row.station_id),
    role: normalizeCohostRole(row.role) ?? 'cohost',
    roleLabel: roleLabel(row.role),
    target: String(row.target || ''),
    targetUserId: row.target_user_id ? String(row.target_user_id) : null,
    maxUses: Number(row.max_uses || 1),
    useCount: Number(row.use_count || 0),
    singleUse: Number(row.max_uses || 1) === 1,
    expiresAt: iso(row.expires_at),
    revokedAt: iso(row.revoked_at),
    createdAt: iso(row.created_at),
    lastUsedAt: iso(row.last_used_at),
    status,
  };
}

function mapCohostMember(row: Row) {
  const now = Date.now();
  const expires = millis(row.expires_at);
  const lastSeen = millis(row.last_seen_at);
  return {
    id: String(row.id),
    userId: String(row.user_id),
    displayName: String(row.display_name || row.profile_name || row.handle || 'Someone'),
    handle: String(row.handle || row.profile_handle || ''),
    role: normalizeCohostRole(row.role) ?? 'cohost',
    roleLabel: roleLabel(row.role),
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
    lastSeenAt: iso(row.last_seen_at),
    active: !row.revoked_at && expires > now,
    online: !row.revoked_at && expires > now && lastSeen > 0 && now - lastSeen < ACTIVE_COHOST_ONLINE_MS,
  };
}

function mapBlock(row: Row) {
  return {
    id: String(row.id),
    userKey: String(row.user_key || ''),
    displayName: String(row.display_name || 'Viewer'),
    kind: String(row.kind || 'block'),
    createdAt: iso(row.created_at),
  };
}

function mapSongRequestRow(row: Row): SongRequest {
  const status: SongRequestStatus = row.status === 'accepted' || row.status === 'dismissed' ? row.status : 'pending';
  return {
    id: String(row.id || ''),
    stationId: String(row.station_id || ''),
    requesterName: String(row.requester_name || 'Listener'),
    trackId: String(row.track_id || ''),
    trackTitle: String(row.track_title || 'Untitled track'),
    trackArtist: String(row.track_artist || ''),
    status,
    createdAt: iso(row.created_at) || '',
    resolvedAt: iso(row.resolved_at),
    score: Number(row.score || 0),
    myVote: normalizeSongRequestVote(row.my_vote),
  };
}

async function readStationSongRequestVotes(sql: Sql, stationId: string): Promise<SongRequestVoteRecord[]> {
  try {
    const rows = (await sql`select v.request_id, v.user_id, v.value
      from station_song_request_votes v
      join station_song_requests r on r.id = v.request_id
      where r.station_id = ${stationId}::uuid`) as Row[];
    return rows.map((row) => ({
      requestId: String(row.request_id || ''),
      userId: String(row.user_id || ''),
      value: Number(row.value),
    }));
  } catch {
    // The votes table can be missing on an older database. The board still loads with score 0.
    return [];
  }
}

async function readRequestScore(sql: Sql, requestId: string): Promise<number | null> {
  try {
    const rows = (await sql`select coalesce(sum(value), 0)::int as score from station_song_request_votes where request_id = ${requestId}::uuid`) as Row[];
    return Number(rows[0]?.score || 0);
  } catch {
    return null;
  }
}

async function optionalViewerId(deps: CohostApiDeps): Promise<string> {
  try {
    return await deps.sessionUser(deps.req, deps.env);
  } catch {
    return '';
  }
}

async function canManageSongRequestsFor(sql: Sql, station: Row, viewerId: string): Promise<boolean> {
  if (!viewerId) return false;
  if (String(station.owner_id) === viewerId) return true;
  const permission = await teamPermissionFor(sql, String(station.id), viewerId);
  return permission?.role === 'moderator';
}

async function readStation(sql: Sql, stationId: string): Promise<Row | null> {
  if (!UUID_RE.test(stationId)) return null;
  const rows = (await sql`
    select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
           artwork_url, relay_key, channel_slot, song_requests_enabled, updated_at
    from stations where id = ${stationId}::uuid`) as Row[];
  return rows[0] ?? null;
}

function publicStation(row: Row, base: string) {
  const relayKey = String(row.relay_key || row.host_name || '').trim().toLowerCase();
  return {
    id: String(row.id),
    name: String(row.name || 'FREQ station'),
    host: String(row.host_name || ''),
    relayKey,
    isLive: Boolean(row.is_live),
    listeners: Number(row.listeners || 0),
    listenUrl: publicStreamUrl(row.listen_url, base, relayKey) || null,
    artworkUrl: row.artwork_url ? String(row.artwork_url) : null,
    currentTrack: row.current_track ? String(row.current_track) : null,
  };
}

async function readStateRow(sql: Sql, stationId: string): Promise<Row | null> {
  const rows = (await sql`select station_id, state, revision, driver, studio_online_at, studio_window_closed, updated_at
    from station_cohost_state where station_id = ${stationId}::uuid`) as Row[];
  return rows[0] ?? null;
}

async function latestCommandRow(sql: Sql, stationId: string): Promise<Row | null> {
  const rows = (await sql`select seq, actor_user_id, member_id, actor_name, actor_role, kind, payload, created_at
    from station_cohost_commands where station_id = ${stationId}::uuid order by seq desc limit 1`) as Row[];
  return rows[0] ?? null;
}

function driverFor(ownerName: string, snapshot: { ownerActiveAt?: number }, command: Row | null): DriverInfo {
  return resolveDriver({
    ownerName,
    ownerActiveAt: Number(snapshot.ownerActiveAt || 0),
    latestCommand: command
      ? {
          actorRole: String(command.actor_role || 'cohost'),
          actorName: String(command.actor_name || ''),
          memberId: command.member_id ? String(command.member_id) : null,
          createdAt: millis(command.created_at),
        }
      : null,
  });
}

function studioOnline(row: Row | null): boolean {
  if (!row?.studio_online_at) return false;
  return Date.now() - millis(row.studio_online_at) < STUDIO_ONLINE_MS;
}

async function listMessages(sql: Sql, stationId: string, limit = 80): Promise<StationChatMessage[]> {
  const rows = (await sql`select id, station_id, user_id, author_key, author_name, body, kind, created_at, deleted_at, deleted_by, deleted_by_name
    from station_chat_messages where station_id = ${stationId}::uuid order by created_at desc, id desc limit ${limit}`) as Row[];
  return rows.reverse().map((row) => mapChatRow(row));
}

async function listBlocks(sql: Sql, stationId: string): Promise<ReturnType<typeof mapBlock>[]> {
  const rows = (await sql`select id, user_key, display_name, kind, created_at from station_chat_blocks
    where station_id = ${stationId}::uuid order by created_at desc limit 60`) as Row[];
  return rows.map(mapBlock);
}

async function activeCohostCount(sql: Sql, stationId: string): Promise<number> {
  const rows = (await sql`select count(*)::int as count from station_cohosts
    where station_id = ${stationId}::uuid and revoked_at is null and expires_at > now()`) as Row[];
  return Number(rows[0]?.count || 0);
}

/** Owner check used by invite, revoke, panel and Studio runtime endpoints. */
/** Owner or channel moderator: used for song request list and dismiss actions. */
async function requireRequestManager(deps: CohostApiDeps, stationIdRaw: unknown): Promise<{
  uid: string;
  profile: Row;
  station: Row;
}> {
  const { req, env, sql, sessionUser, HttpError } = deps;
  const stationId = String(stationIdRaw ?? '').trim();
  if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
  const uid = await sessionUser(req, env);
  const station = await readStation(sql, stationId);
  if (!station) throw new HttpError(404, 'Station not found.');
  if (String(station.owner_id) !== uid) {
    const permission = await teamPermissionFor(sql, stationId, uid);
    if (permission?.role !== 'moderator') {
      throw new HttpError(403, 'Only the channel owner or a moderator can manage song requests.', 'owner_only');
    }
  }
  const profile = (await readProfile(sql, uid)) ?? { id: uid, display_name: '', handle: '', email: '' };
  return { uid, profile, station };
}

async function requireOwner(deps: CohostApiDeps, stationIdRaw: unknown): Promise<{
  uid: string;
  profile: Row;
  station: Row;
}> {
  const { req, env, sql, sessionUser, HttpError } = deps;
  const stationId = String(stationIdRaw ?? '').trim();
  if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
  const uid = await sessionUser(req, env);
  const station = await readStation(sql, stationId);
  if (!station) throw new HttpError(404, 'Station not found.');
  if (String(station.owner_id) !== uid) {
    throw new HttpError(403, 'Only the station owner can manage co-hosts, billing, the handle or channel settings.', 'owner_only');
  }
  const profile = (await readProfile(sql, uid)) ?? { id: uid, display_name: '', handle: '', email: '' };
  return { uid, profile, station };
}

type CohostAuth = {
  uid: string;
  memberId: string;
  stationId: string;
  role: CohostRole;
  displayName: string;
  handle: string;
  email: string;
  member: Row;
  station: Row;
};

/** Verify a co-host-scoped JWT and the live membership row on every request. */
async function cohostAuth(deps: CohostApiDeps, req: Request): Promise<CohostAuth> {
  const { env, sql, HttpError } = deps;
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Co-host session is missing. Open your invite link again.', 'cohost_missing');
  const claims = await verifyCohostJwt(env, token);
  if (!claims) throw new HttpError(401, 'This co-host session is not valid. Open your invite link again.', 'invalid_cohost_token');
  let rows: Row[] = [];
  if (claims.sid && UUID_RE.test(String(claims.sid))) {
    rows = (await sql`
      select m.id, m.station_id, m.user_id, m.role, m.expires_at, m.revoked_at, m.last_seen_at, m.created_at,
             p.display_name, p.handle, p.email,
             s.owner_id, s.name as station_name, s.host_name, s.relay_key, s.is_live, s.listeners, s.listen_url, s.artwork_url, s.current_track
      from station_cohosts m
      join profiles p on p.id = m.user_id
      join stations s on s.id = m.station_id
      where m.id = ${String(claims.sid)}::uuid`) as Row[];
  }
  const row = rows[0];
  const membership = row
    ? {
        id: String(row.id),
        stationId: String(row.station_id),
        userId: String(row.user_id),
        role: row.role,
        expiresAt: row.expires_at,
        revokedAt: row.revoked_at,
      }
    : null;
  const check = authorizeCohostMembership(membership, claims);
  if (!check.ok) {
    const code = check.code === 'expired' ? 'cohost_expired' : check.code === 'role_changed' ? 'cohost_role_changed' : 'cohost_revoked';
    throw new HttpError(401, check.message, code);
  }
  const station = {
    id: String(row.station_id),
    owner_id: row.owner_id,
    name: row.station_name,
    host_name: row.host_name,
    relay_key: row.relay_key,
    is_live: row.is_live,
    listeners: row.listeners,
    listen_url: publicStreamUrl(row.listen_url, deps.url.origin, String(row.relay_key || row.host_name || '')),
    artwork_url: row.artwork_url,
    current_track: row.current_track,
  };
  return {
    uid: String(row.user_id),
    memberId: String(row.id),
    stationId: String(row.station_id),
    role: check.role,
    displayName: String(row.display_name || row.handle || 'Someone'),
    handle: String(row.handle || ''),
    email: String(row.email || ''),
    member: row,
    station,
  };
}

async function ownerOverview(sql: Sql, station: Row, profile: Row, base: string) {
  const stationId = String(station.id);
  const [cohostRows, inviteRows, actionRows, stateRow, commandRow, activeCount] = await Promise.all([
    sql`select m.*, p.display_name as profile_name, p.handle as profile_handle
        from station_cohosts m left join profiles p on p.id = m.user_id
        where m.station_id = ${stationId}::uuid and m.revoked_at is null
        order by m.created_at asc` as Promise<Row[]>,
    sql`select * from station_cohost_invites where station_id = ${stationId}::uuid
        order by created_at desc limit 30` as Promise<Row[]>,
    sql`select id, actor_user_id, actor_name, actor_role, action, detail, created_at
        from station_cohost_actions where station_id = ${stationId}::uuid
        order by created_at desc, id desc limit 100` as Promise<Row[]>,
    readStateRow(sql, stationId),
    latestCommandRow(sql, stationId),
    activeCohostCount(sql, stationId),
  ]);
  const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
  const ownerName = String(profile.display_name || profile.handle || 'Someone');
  const driver = stateRow?.driver
    ? parseJsonb<DriverInfo>(stateRow.driver, resolveDriver({ ownerName, ownerActiveAt: snapshot.ownerActiveAt, latestCommand: null }))
    : driverFor(ownerName, snapshot, commandRow);
  const actions = actionRows.map((row) => {
    const detail = parseJsonb<Record<string, unknown>>(row.detail, {});
    return {
      id: Number(row.id),
      actorUserId: row.actor_user_id ? String(row.actor_user_id) : null,
      actorName: String(row.actor_name || 'Unknown'),
      actorRole: String(row.actor_role || ''),
      action: String(row.action || ''),
      description: describeAction(String(row.action || ''), detail),
      detail,
      createdAt: iso(row.created_at),
    };
  });
  return {
    station: {
      id: stationId,
      name: String(station.name || 'FREQ station'),
      host: String(station.host_name || ''),
      relayKey: String(station.relay_key || station.host_name || '').trim().toLowerCase(),
      isLive: Boolean(station.is_live),
      listenUrl: publicStreamUrl(station.listen_url, base, String(station.relay_key || station.host_name || '')) || null,
    },
    ownerName,
    cohosts: cohostRows.map(mapCohostMember),
    invites: inviteRows.map(mapInvite),
    actions,
    driver,
    studioOnline: studioOnline(stateRow),
    studioWindowClosed: Boolean(stateRow?.studio_window_closed),
    activeCohosts: activeCount,
    liveState: snapshot,
    revision: Number(stateRow?.revision || 0),
    serverNow: Date.now(),
  };
}

// ------------------------------------------------------------------ route handler

/**
 * Returns a Response when the path belongs to the 1.4.10 co-host/chat routes,
 * otherwise null so the main API handler continues.
 */
export async function handleCohostRequest(deps: CohostApiDeps): Promise<Response | null> {
  const { req, env, sql, url, path, method: m, sessionUser, json, readBody, HttpError } = deps;
  const relevant =
    path === '/station-chat' ||
    path === '/station-driver' ||
    path.startsWith('/station-song-requests') ||
    path === '/station-cohosts' ||
    path.startsWith('/station-cohosts/') ||
    path === '/cohost/invite' ||
    path.startsWith('/cohost/');
  if (!relevant) return null;

  // ---------------------------------------------------------------- public invite info
  if (path === '/cohost/invite' && m === 'GET') {
    const token = (url.searchParams.get('token') || '').trim();
    if (!token) throw new HttpError(400, 'Invite token is required.');
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    if (!(await rateLimit(sql, `invite-check:${ip}`, 60, 60))) throw new HttpError(429, 'Too many invite checks. Wait a minute.', 'rate_limited');
    const hash = await sha256Hex(token);
    const rows = (await sql`select i.*, s.name as station_name, s.artwork_url as station_artwork
      from station_cohost_invites i join stations s on s.id = i.station_id where i.token_hash = ${hash}`) as Row[];
    const invite = rows[0];
    if (!invite) throw new HttpError(404, 'Invite link not found.', 'invite_not_found');
    const status = inviteStatus({
      role: invite.role,
      expiresAt: invite.expires_at,
      revokedAt: invite.revoked_at,
      useCount: Number(invite.use_count || 0),
      maxUses: Number(invite.max_uses || 1),
      target: invite.target,
      targetUserId: invite.target_user_id,
    });
    return json({
      ok: true,
      valid: status === 'active',
      status,
      stationName: String(invite.station_name || 'FREQ station'),
      stationId: String(invite.station_id),
      artworkUrl: invite.station_artwork ? String(invite.station_artwork) : null,
      role: normalizeCohostRole(invite.role) ?? 'cohost',
      roleLabel: roleLabel(invite.role),
      singleUse: Number(invite.max_uses || 1) === 1,
      expiresAt: iso(invite.expires_at),
    });
  }

  // ---------------------------------------------------------------- claim invite (own FREQ session)
  if (path === '/cohost/claim' && m === 'POST') {
    const uid = await sessionUser(req, env);
    const profile = await readProfile(sql, uid);
    if (!profile) throw new HttpError(404, 'Account not found.');
    const body = await readBody<{ token?: string }>(req);
    const token = String(body.token || '').trim();
    if (!token) throw new HttpError(400, 'Invite token is required.');
    if (!(await rateLimit(sql, `claim:${uid}`, 20, 600))) throw new HttpError(429, 'Too many invite attempts. Try again in a few minutes.', 'rate_limited');
    const hash = await sha256Hex(token);
    const inviteRows = (await sql`select * from station_cohost_invites where token_hash = ${hash}`) as Row[];
    const invite = inviteRows[0];
    if (!invite) throw new HttpError(404, 'Invite link not found.', 'invite_not_found');
    const station = await readStation(sql, String(invite.station_id));
    if (!station) throw new HttpError(404, 'This station no longer exists.', 'station_missing');
    const targetUserId = invite.target_user_id ? String(invite.target_user_id) : null;
    const check = canClaimInvite(
      {
        role: invite.role,
        expiresAt: invite.expires_at,
        revokedAt: invite.revoked_at,
        useCount: Number(invite.use_count || 0),
        maxUses: Number(invite.max_uses || 1),
        target: invite.target,
        targetUserId,
      },
      { userId: uid, email: String(profile.email || ''), handle: String(profile.handle || '') },
      String(station.owner_id),
    );
    if (!check.ok) {
      const status = check.code === 'used' ? 409 : check.code === 'expired' || check.code === 'revoked' ? 410 : 403;
      throw new HttpError(status, check.message, check.code);
    }
    const role = normalizeCohostRole(invite.role);
    if (!role) throw new HttpError(400, 'This invite has an invalid role.', 'invalid_role');
    // Consume one use atomically so two people cannot redeem a single-use link together.
    const consumed = (await sql`update station_cohost_invites
      set use_count = use_count + 1, last_used_at = now()
      where id = ${String(invite.id)}::uuid and revoked_at is null and expires_at > now() and use_count < max_uses
      returning id, expires_at`) as Row[];
    if (!consumed.length) throw new HttpError(409, 'This invite link has already been used.', 'used');
    const expiresAt = consumed[0].expires_at ? String(consumed[0].expires_at) : String(invite.expires_at);
    const memberRows = (await sql`insert into station_cohosts
      (station_id, user_id, role, invite_id, invited_by, display_name, handle, expires_at, revoked_at, last_seen_at)
      values (${String(station.id)}::uuid, ${uid}::uuid, ${role}, ${String(invite.id)}::uuid, ${String(invite.created_by)}::uuid,
              ${String(profile.display_name || profile.handle || 'Someone')}, ${String(profile.handle || '')}, ${expiresAt}::timestamptz, null, now())
      on conflict (station_id, user_id) do update set
        role = excluded.role, invite_id = excluded.invite_id, invited_by = excluded.invited_by,
        display_name = excluded.display_name, handle = excluded.handle, expires_at = excluded.expires_at,
        revoked_at = null, updated_at = now(), last_seen_at = now()
      returning id, station_id, user_id, role, expires_at`) as Row[];
    const member = memberRows[0];
    const memberId = String(member.id);
    const expiresMs = millis(member.expires_at);
    const claims = buildCohostClaims({ membershipId: memberId, stationId: String(station.id), userId: uid, role, expiresAt: expiresMs });
    const cohostToken = await signCohostJwt(env, claims);
    await logAction(sql, {
      stationId: String(station.id),
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: role,
      action: 'invite.claim',
      detail: { inviteId: String(invite.id), role, roleLabel: COHOST_ROLE_LABEL[role] },
    });
    return json({
      ok: true,
      cohostToken,
      member: {
        id: memberId,
        userId: uid,
        displayName: String(profile.display_name || profile.handle || 'Someone'),
        handle: String(profile.handle || ''),
        role,
        roleLabel: roleLabel(role),
        expiresAt: iso(member.expires_at),
      },
      station: publicStation(station, url.origin),
      consoleUrl: `${url.origin}/?station=${String(station.id)}&console=1`,
    });
  }

  // ---------------------------------------------------------------- co-host state / chat poll
  if (path === '/cohost/state' && m === 'GET') {
    const auth = await cohostAuth(deps, req);
    await sql`update station_cohosts set last_seen_at = now()
      where id = ${auth.memberId}::uuid and (last_seen_at is null or last_seen_at < now() - interval '4 seconds')`;
    const [stateRow, commandRow, messages, blocks] = await Promise.all([
      readStateRow(sql, auth.stationId),
      latestCommandRow(sql, auth.stationId),
      listMessages(sql, auth.stationId, 80),
      listBlocks(sql, auth.stationId),
    ]);
    const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    const ownerProfile = (await readProfile(sql, String(auth.station.owner_id))) ?? { display_name: '' };
    const ownerName = String(ownerProfile.display_name || ownerProfile.handle || 'Someone');
    const driver = stateRow?.driver
      ? parseJsonb<DriverInfo>(stateRow.driver, resolveDriver({ ownerName, ownerActiveAt: snapshot.ownerActiveAt, latestCommand: null }))
      : driverFor(ownerName, snapshot, commandRow);
    // Keep the driver label current even before Studio publishes again.
    const liveDriver = driverFor(ownerName, snapshot, commandRow);
    return json({
      ok: true,
      station: publicStation(auth.station, deps.url.origin),
      member: {
        id: auth.memberId,
        userId: auth.uid,
        displayName: auth.displayName,
        handle: auth.handle,
        role: auth.role,
        roleLabel: roleLabel(auth.role),
        expiresAt: iso(auth.member.expires_at),
      },
      snapshot,
      revision: Number(stateRow?.revision || 0),
      updatedAt: iso(stateRow?.updated_at),
      driver: liveDriver ?? driver,
      studioOnline: studioOnline(stateRow),
      studioWindowClosed: Boolean(stateRow?.studio_window_closed),
      messages,
      blocked: blocks,
      serverNow: Date.now(),
    });
  }

  // ---------------------------------------------------------------- co-host control command
  if (path === '/cohost/command' && m === 'POST') {
    const auth = await cohostAuth(deps, req);
    const body = await readBody<{ kind?: string; payload?: unknown }>(req);
    const kindRaw = String(body.kind || '').trim();
    if (!(await rateLimit(sql, `cmd:${auth.memberId}`, 45, 10))) {
      throw new HttpError(429, 'Slow down: too many co-host actions. Try again in a few seconds.', 'rate_limited');
    }
    if (!canRunCommand(auth.role, kindRaw)) {
      const reason = auth.role === 'producer' ? 'Producer role is read + chat only' : 'This action is not available';
      await logAction(sql, {
        stationId: auth.stationId,
        actorUserId: auth.uid,
        actorName: auth.displayName,
        actorRole: auth.role,
        action: 'command.rejected',
        detail: { kind: kindRaw, reason },
      });
      throw new HttpError(403, 'Producers can read and post in chat, but cannot control the decks or relay.', 'role_forbidden');
    }
    const check = validateCommand(kindRaw, body.payload);
    if (!check.ok) throw new HttpError(400, check.error, 'bad_command');
    const lock = await teamDeckLockError(sql, auth.stationId, auth.uid, check.kind, check.payload);
    if (lock) throw new HttpError(403, lock, 'deck_locked');
    const rows = (await sql`insert into station_cohost_commands
      (station_id, actor_user_id, member_id, actor_name, actor_role, kind, payload)
      values (${auth.stationId}::uuid, ${auth.uid}::uuid, ${auth.memberId}::uuid, ${auth.displayName}, ${auth.role}, ${check.kind}, ${JSON.stringify(check.payload)}::jsonb)
      returning seq, id, station_id, actor_user_id, member_id, actor_name, actor_role, kind, payload, created_at`) as Row[];
    const command = mapCommand(rows[0]);
    await logAction(sql, {
      stationId: auth.stationId,
      actorUserId: auth.uid,
      actorName: auth.displayName,
      actorRole: auth.role,
      action: 'command',
      detail: { kind: command.kind, payload: command.payload, commandId: command.id },
    });
    if (check.kind === 'relay.start') await teamLiveNotice(sql, auth.stationId, auth.uid, true);
    if (check.kind === 'relay.stop') await teamLiveNotice(sql, auth.stationId, auth.uid, false);
    return json({ ok: true, queued: true, command }, 202);
  }

  // ---------------------------------------------------------------- co-host chat post
  if (path === '/cohost/chat' && m === 'POST') {
    const auth = await cohostAuth(deps, req);
    if (!canPostChat(auth.role)) throw new HttpError(403, 'You cannot post in this station chat.', 'role_forbidden');
    if (!(await rateLimit(sql, `chat:${auth.memberId}`, 12, 10))) {
      throw new HttpError(429, 'Slow down: too many chat messages.', 'rate_limited');
    }
    const body = await readBody<{ text?: string }>(req);
    const text = normalizeChatText(body.text, 400);
    if (!text) throw new HttpError(400, 'Write a message first.');
    const kind = auth.role === 'producer' ? 'producer' : 'cohost';
    const rows = (await sql`insert into station_chat_messages (station_id, user_id, author_key, author_name, body, kind)
      values (${auth.stationId}::uuid, ${auth.uid}::uuid, ${`user:${auth.uid}`}, ${auth.displayName}, ${text}, ${kind})
      returning *`) as Row[];
    const message = mapChatRow(rows[0]);
    await logAction(sql, {
      stationId: auth.stationId,
      actorUserId: auth.uid,
      actorName: auth.displayName,
      actorRole: auth.role,
      action: 'chat.post',
      detail: { preview: text.slice(0, 120) },
    });
    return json({ ok: true, message }, 201);
  }

  // ---------------------------------------------------------------- co-host chat moderation
  if (path === '/cohost/chat/moderate' && m === 'POST') {
    const auth = await cohostAuth(deps, req);
    if (!canModerateChat(auth.role)) {
      throw new HttpError(403, 'Producers can read and post in chat, but cannot moderate.', 'role_forbidden');
    }
    if (!(await rateLimit(sql, `mod:${auth.memberId}`, 40, 10))) {
      throw new HttpError(429, 'Slow down: too many moderation actions.', 'rate_limited');
    }
    const body = await readBody<{ action?: string; messageId?: string; userKey?: string; displayName?: string; blockId?: string }>(req);
    const action = String(body.action || '').trim();
    if (action === 'delete') {
      const messageId = String(body.messageId || '').trim();
      if (!UUID_RE.test(messageId)) throw new HttpError(400, 'A valid messageId is required.');
      const before = (await sql`select id, author_name, body, user_id from station_chat_messages
        where id = ${messageId}::uuid and station_id = ${auth.stationId}::uuid and deleted_at is null`) as Row[];
      if (!before[0]) throw new HttpError(404, 'Message not found or already removed.');
      await sql`update station_chat_messages set deleted_at = now(), deleted_by = ${auth.uid}::uuid, deleted_by_name = ${auth.displayName}
        where id = ${messageId}::uuid and station_id = ${auth.stationId}::uuid`;
      await logAction(sql, {
        stationId: auth.stationId,
        actorUserId: auth.uid,
        actorName: auth.displayName,
        actorRole: auth.role,
        action: 'chat.delete',
        detail: { messageId, authorName: String(before[0].author_name || ''), preview: String(before[0].body || '').slice(0, 80) },
      });
      return json({ ok: true });
    }
    if (action === 'block') {
      const userKey = String(body.userKey || '').trim().slice(0, 120);
      if (!userKey) throw new HttpError(400, 'A viewer key is required.');
      if (userKey === `user:${String(auth.station.owner_id)}`) throw new HttpError(400, 'The station owner cannot be blocked.');
      const displayName = normalizeChatName(body.displayName);
      await sql`insert into station_chat_blocks (station_id, user_key, display_name, kind)
        values (${auth.stationId}::uuid, ${userKey}, ${displayName}, 'block')
        on conflict (station_id, user_key) do update set display_name = excluded.display_name, kind = 'block', created_at = now()`;
      await logAction(sql, {
        stationId: auth.stationId,
        actorUserId: auth.uid,
        actorName: auth.displayName,
        actorRole: auth.role,
        action: 'chat.block',
        detail: { userKey, displayName },
      });
      return json({ ok: true });
    }
    if (action === 'unblock') {
      const blockId = String(body.blockId || '').trim();
      if (!UUID_RE.test(blockId)) throw new HttpError(400, 'A valid blockId is required.');
      const before = (await sql`select id, user_key, display_name from station_chat_blocks where id = ${blockId}::uuid and station_id = ${auth.stationId}::uuid`) as Row[];
      if (!before[0]) throw new HttpError(404, 'Blocked viewer not found.');
      await sql`delete from station_chat_blocks where id = ${blockId}::uuid and station_id = ${auth.stationId}::uuid`;
      await logAction(sql, {
        stationId: auth.stationId,
        actorUserId: auth.uid,
        actorName: auth.displayName,
        actorRole: auth.role,
        action: 'chat.unblock',
        detail: { userKey: String(before[0].user_key || ''), displayName: String(before[0].display_name || '') },
      });
      return json({ ok: true });
    }
    throw new HttpError(400, 'Unknown moderation action.');
  }

  // ---------------------------------------------------------------- public station chat
  if (path === '/station-chat' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const messages = await listMessages(sql, stationId, 80);
    return json({ ok: true, messages });
  }

  if (path === '/station-chat' && m === 'POST') {
    const uid = await sessionUser(req, env);
    const profile = await readProfile(sql, uid);
    if (!profile) throw new HttpError(404, 'Account not found.');
    const body = await readBody<{ stationId?: string; text?: string }>(req);
    const stationId = String(body.stationId || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    if (!(await rateLimit(sql, `chat:public:${uid}:${stationId}`, 5, 60))) {
      throw new HttpError(429, 'You can send 5 messages a minute. Wait a moment, then try again.', 'rate_limited');
    }
    const text = normalizeChatText(body.text, 400);
    if (!text) throw new HttpError(400, 'Write a message first.');
    const authorKey = `user:${uid}`;
    const blocked = (await sql`select 1 from station_chat_blocks where station_id = ${stationId}::uuid and user_key = ${authorKey} limit 1`) as Row[];
    if (blocked.length) throw new HttpError(403, 'You are blocked from posting in this station chat.', 'chat_blocked');
    let kind = 'listener';
    if (String(station.owner_id) === uid) kind = 'host';
    else {
      const member = (await sql`select role from station_cohosts
        where station_id = ${stationId}::uuid and user_id = ${uid}::uuid and revoked_at is null and expires_at > now() limit 1`) as Row[];
      if (member[0]) kind = normalizeCohostRole(member[0].role) === 'producer' ? 'producer' : 'cohost';
    }
    const rows = (await sql`insert into station_chat_messages (station_id, user_id, author_key, author_name, body, kind)
      values (${stationId}::uuid, ${uid}::uuid, ${authorKey}, ${String(profile.display_name || profile.handle || 'Listener')}, ${text}, ${kind})
      returning *`) as Row[];
    return json({ ok: true, message: mapChatRow(rows[0]) }, 201);
  }

  // ---------------------------------------------------------------- song requests: public host music list
  if (path === '/station-song-requests' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    const enabled = isSongRequestsEnabled(station.song_requests_enabled);
    if (!enabled) return json({ ok: true, enabled: false, tracks: [] });
    const stateRow = await readStateRow(sql, stationId);
    const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    return json({ ok: true, enabled: true, tracks: hostMusicList(snapshot, true) });
  }

  // ---------------------------------------------------------------- song requests: owner on/off switch
  if (path === '/station-song-requests/setting' && m === 'POST') {
    const body = await readBody<{ stationId?: string; enabled?: unknown }>(req);
    const { station } = await requireOwner(deps, body.stationId);
    if (typeof body.enabled !== 'boolean') throw new HttpError(400, 'Set song requests to on or off.');
    await sql`update stations set song_requests_enabled = ${body.enabled} where id = ${String(station.id)}::uuid`;
    return json({ ok: true, enabled: body.enabled });
  }

  // ---------------------------------------------------------------- song requests: listener posts one
  if (path === '/station-song-requests' && m === 'POST') {
    const uid = await sessionUser(req, env);
    const profile = await readProfile(sql, uid);
    if (!profile) throw new HttpError(404, 'Account not found.');
    const body = await readBody<{ stationId?: string; trackId?: string }>(req);
    const stationId = String(body.stationId || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    if (!(await rateLimit(sql, `song-request:${uid}:${stationId}`, 5, 60))) {
      throw new HttpError(429, 'Slow down: too many song requests. Try again in a minute.', 'rate_limited');
    }
    const enabled = isSongRequestsEnabled(station.song_requests_enabled);
    const stateRow = await readStateRow(sql, stationId);
    const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    const tracks = hostMusicList(snapshot, enabled);
    const check = validateSongRequest({ signedIn: true, enabled, library: tracks, trackId: body.trackId });
    if (!check.ok) throw new HttpError(check.code === 'requests_off' ? 403 : 400, check.error, check.code);
    const track = check.track;
    const requesterName = String(profile.display_name || profile.handle || profile.email || 'Listener').trim().slice(0, 60) || 'Listener';
    const authorKey = `user:${uid}`;
    const blocked = (await sql`select 1 from station_chat_blocks where station_id = ${stationId}::uuid and user_key = ${authorKey} limit 1`) as Row[];
    if (blocked.length) throw new HttpError(403, 'You are blocked from posting in this station chat.', 'chat_blocked');
    const duplicate = (await sql`select 1 from station_song_requests
      where station_id = ${stationId}::uuid and user_id = ${uid}::uuid and track_id = ${track.id} and status = 'pending' limit 1`) as Row[];
    if (duplicate.length) throw new HttpError(409, 'You already requested that song.', 'duplicate_request');
    const rows = (await sql`insert into station_song_requests
      (station_id, user_id, requester_name, track_id, track_title, track_artist)
      values (${stationId}::uuid, ${uid}::uuid, ${requesterName}, ${track.id}, ${track.title}, ${track.artist})
      returning *`) as Row[];
    const request = mapSongRequestRow(rows[0]);
    try {
      const line = buildSongRequestChatLine(requesterName, track);
      await sql`insert into station_chat_messages (station_id, user_id, author_key, author_name, body, kind)
        values (${stationId}::uuid, ${uid}::uuid, ${authorKey}, ${requesterName}, ${line}, 'listener')`;
    } catch { /* the live chat line is optional */ }
    return json({ ok: true, request, message: 'Request sent to the host.' }, 201);
  }

  // ---------------------------------------------------------------- song requests: ranked public board
  if (path === '/station-song-requests/board' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    const viewerId = await optionalViewerId(deps);
    const canManage = await canManageSongRequestsFor(sql, station, viewerId);
    const enabled = isSongRequestsEnabled(station.song_requests_enabled);
    if (!enabled) return json({ ok: true, enabled: false, requests: [], canManage });
    const rows = (await sql`select * from station_song_requests
      where station_id = ${stationId}::uuid and status = 'pending' order by created_at asc limit 200`) as Row[];
    const open = rows.map(mapSongRequestRow).filter(isOpenSongRequest);
    const votes = await readStationSongRequestVotes(sql, stationId);
    const requests = rankSongRequests(applySongRequestVotes(open, votes, viewerId || null));
    return json({ ok: true, enabled: true, requests, canManage });
  }

  // ---------------------------------------------------------------- song requests: one vote per person
  if ((path === '/station-song-requests/vote' || path === '/station-song-requests/vote/remove') && m === 'POST') {
    const removing = path.endsWith('/remove');
    const uid = await sessionUser(req, env);
    const body = await readBody<{ stationId?: string; requestId?: string; value?: unknown }>(req);
    const stationId = String(body.stationId || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    if (!isSongRequestsEnabled(station.song_requests_enabled)) {
      throw new HttpError(403, 'Song requests are off for this channel.', 'requests_off');
    }
    if (!(await rateLimit(sql, `vote:${uid}`, 90, 60))) {
      throw new HttpError(429, 'Slow down: too many votes. Try again in a minute.', 'rate_limited');
    }
    const requestId = String(body.requestId || '').trim();
    if (!UUID_RE.test(requestId)) throw new HttpError(400, 'A valid requestId is required.');
    const vote = removing ? null : normalizeSongRequestVote(body.value);
    if (!removing && vote === null) throw new HttpError(400, 'Vote must be +1 or -1.', 'bad_vote');
    const openRows = (await sql`select * from station_song_requests
      where id = ${requestId}::uuid and station_id = ${stationId}::uuid and status = 'pending' limit 1`) as Row[];
    const open = openRows[0];
    if (!open) throw new HttpError(404, 'That song request is not open.', 'request_not_open');
    try {
      if (removing) {
        await sql`delete from station_song_request_votes where request_id = ${requestId}::uuid and user_id = ${uid}::uuid`;
      } else {
        await sql`insert into station_song_request_votes (request_id, user_id, value)
          values (${requestId}::uuid, ${uid}::uuid, ${vote})
          on conflict (request_id, user_id) do update set value = excluded.value, updated_at = now()`;
      }
    } catch (e) {
      console.error('song request vote write', e instanceof Error ? e.message : 'failed');
      throw new HttpError(503, 'Voting is not ready yet. Try again in a moment.', 'votes_unavailable');
    }
    const score = (await readRequestScore(sql, requestId)) ?? 0;
    const request: SongRequest = { ...mapSongRequestRow(open), score, myVote: removing ? null : vote };
    return json({ ok: true, request });
  }

  // ---------------------------------------------------------------- song requests: owner list
  if (path === '/station-song-requests/host' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    const { uid, station } = await requireRequestManager(deps, stationId);
    const rows = (await sql`select * from station_song_requests
      where station_id = ${String(station.id)}::uuid order by created_at desc limit 60`) as Row[];
    const votes = await readStationSongRequestVotes(sql, String(station.id));
    return json({
      ok: true,
      enabled: isSongRequestsEnabled(station.song_requests_enabled),
      requests: applySongRequestVotes(rows.map(mapSongRequestRow), votes, uid),
    });
  }

  // ---------------------------------------------------------------- song requests: owner accept or dismiss
  if (path === '/station-song-requests/resolve' && m === 'POST') {
    const body = await readBody<{ stationId?: string; requestId?: string; action?: string }>(req);
    const { uid, station } = await requireRequestManager(deps, body.stationId);
    const stationId = String(station.id);
    const requestId = String(body.requestId || '').trim();
    if (!UUID_RE.test(requestId)) throw new HttpError(400, 'A valid requestId is required.');
    const resolved = resolveSongRequestStatus(body.action);
    if (!resolved.ok) throw new HttpError(400, resolved.error, resolved.code);
    const rows = (await sql`update station_song_requests
      set status = ${resolved.status}, resolved_at = now(), resolved_by = ${uid}::uuid
      where id = ${requestId}::uuid and station_id = ${stationId}::uuid
      returning *`) as Row[];
    if (!rows[0]) throw new HttpError(404, 'Song request not found.');
    const votes = await readStationSongRequestVotes(sql, stationId);
    const [request] = applySongRequestVotes([mapSongRequestRow(rows[0])], votes, uid);
    return json({ ok: true, request });
  }

  // ---------------------------------------------------------------- public driver/studio status
  if (path === '/station-driver' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const station = await readStation(sql, stationId);
    if (!station) throw new HttpError(404, 'Station not found.');
    const stateRow = await readStateRow(sql, stationId);
    const commandRow = await latestCommandRow(sql, stationId);
    const ownerProfile = (await readProfile(sql, String(station.owner_id))) ?? { display_name: '', handle: '' };
    const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    const team = await teamPublicFieldsForStation(sql, stationId, String(station.name || ''));
    return json({
      ok: true,
      driver: driverFor(String(ownerProfile.display_name || ownerProfile.handle || 'Someone'), snapshot, commandRow),
      studioOnline: studioOnline(stateRow),
      studioWindowClosed: Boolean(stateRow?.studio_window_closed),
      live: snapshot.live,
      streamState: snapshot.streamState,
      ...team,
    });
  }

  // ---------------------------------------------------------------- owner: co-host panel
  if (path === '/station-cohosts' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    const { station, profile } = await requireOwner(deps, stationId);
    const overview = await ownerOverview(sql, station, profile, url.origin);
    return json({ ok: true, ...overview });
  }

  // ---------------------------------------------------------------- owner: create invite
  if (path === '/station-cohosts/invites' && m === 'POST') {
    const body = await readBody<{ stationId?: string; role?: string; target?: string; expiresHours?: number; singleUse?: boolean }>(req);
    const { uid, profile, station } = await requireOwner(deps, body.stationId);
    if (!(await rateLimit(sql, `invite:${uid}`, 30, 3600))) {
      throw new HttpError(429, 'Too many invites created. Wait a little before making more.', 'rate_limited');
    }
    const planned = createInvitePlan({
      role: body.role,
      target: body.target,
      expiresHours: body.expiresHours,
      singleUse: body.singleUse,
    });
    if (!planned.ok) throw new HttpError(400, planned.error, 'bad_invite');
    const plan = planned.plan;
    let targetUserId: string | null = null;
    let targetLabel = plan.target;
    if (plan.target) {
      const rows = plan.target.startsWith('@')
        ? ((await sql`select id, handle, display_name from profiles where lower(handle) = ${plan.target.slice(1)} limit 1`) as Row[])
        : ((await sql`select id, handle, display_name from profiles where lower(email) = ${plan.target} limit 1`) as Row[]);
      if (rows[0]) {
        targetUserId = String(rows[0].id);
        targetLabel = rows[0].handle ? `@${String(rows[0].handle)}` : plan.target;
        if (targetUserId === uid) throw new HttpError(400, 'You already own this station. Invite another FREQ account.');
      }
    }
    const token = randomToken(32);
    const tokenHash = await sha256Hex(token);
    const rows = (await sql`insert into station_cohost_invites
      (station_id, token_hash, role, target, target_user_id, max_uses, expires_at, created_by)
      values (${String(station.id)}::uuid, ${tokenHash}, ${plan.role}, ${targetLabel}, ${targetUserId}, ${plan.maxUses}, ${new Date(plan.expiresAt).toISOString()}::timestamptz, ${uid}::uuid)
      returning *`) as Row[];
    const invite = mapInvite(rows[0]);
    const link = `${url.origin}/?station=${String(station.id)}&cohost=${token}`;
    await logAction(sql, {
      stationId: String(station.id),
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'invite.create',
      detail: { inviteId: invite.id, role: invite.role, target: targetLabel || 'anyone', expiresAt: invite.expiresAt, singleUse: plan.singleUse },
    });
    return json({ ok: true, invite, link, token, inviteUrl: link }, 201);
  }

  // ---------------------------------------------------------------- owner: revoke invite before use
  if ((path === '/station-cohosts/invites/revoke' && m === 'POST') || (path.startsWith('/station-cohosts/invites/') && m === 'DELETE')) {
    const body = m === 'DELETE' ? {} : await readBody<{ stationId?: string; inviteId?: string }>(req);
    const inviteId = m === 'DELETE' ? decodeURIComponent(path.split('/').pop() || '') : String(body.inviteId || '');
    const stationId = m === 'DELETE' ? (url.searchParams.get('stationId') || '') : String(body.stationId || '');
    const { uid, profile, station } = await requireOwner(deps, stationId);
    if (!UUID_RE.test(inviteId)) throw new HttpError(400, 'A valid inviteId is required.');
    const before = (await sql`select id, target, role from station_cohost_invites where id = ${inviteId}::uuid and station_id = ${String(station.id)}::uuid`) as Row[];
    if (!before[0]) throw new HttpError(404, 'Invite not found.');
    const updated = (await sql`update station_cohost_invites set revoked_at = now()
      where id = ${inviteId}::uuid and station_id = ${String(station.id)}::uuid and revoked_at is null and use_count = 0
      returning id`) as Row[];
    if (!updated.length) throw new HttpError(409, 'This invite was already used or revoked. Remove the co-host instead.', 'invite_not_revocable');
    await logAction(sql, {
      stationId: String(station.id),
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'invite.revoke',
      detail: { inviteId, target: String(before[0].target || 'anyone') },
    });
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- owner: revoke a co-host (live immediately)
  if (path === '/station-cohosts/members/revoke' && m === 'POST') {
    const body = await readBody<{ stationId?: string; memberId?: string }>(req);
    const { uid, profile, station } = await requireOwner(deps, body.stationId);
    const memberId = String(body.memberId || '').trim();
    if (!UUID_RE.test(memberId)) throw new HttpError(400, 'A valid memberId is required.');
    const before = (await sql`select id, user_id, role, display_name from station_cohosts
      where id = ${memberId}::uuid and station_id = ${String(station.id)}::uuid and revoked_at is null`) as Row[];
    if (!before[0]) throw new HttpError(404, 'Co-host not found or already removed.');
    await sql`update station_cohosts set revoked_at = now(), updated_at = now()
      where id = ${memberId}::uuid and station_id = ${String(station.id)}::uuid and revoked_at is null`;
    await logAction(sql, {
      stationId: String(station.id),
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'member.revoke',
      detail: { memberId, targetName: String(before[0].display_name || 'Someone'), targetRole: String(before[0].role || 'cohost') },
    });
    return json({ ok: true, revoked: true });
  }

  // ---------------------------------------------------------------- owner: Studio runtime publish + command poll
  if (path === '/station-cohosts/runtime' && (m === 'POST' || m === 'GET')) {
    const body = m === 'POST'
      ? await readBody<{
          stationId?: string;
          snapshot?: unknown;
          windowClosed?: boolean;
          ownerActiveAt?: number;
          acks?: Array<{ seq?: number; ok?: boolean; error?: string }>;
          error?: string | null;
        }>(req)
      : { stationId: url.searchParams.get('stationId') || undefined };
    const { uid, profile, station } = await requireOwner(deps, body.stationId);
    const stationId = String(station.id);
    const ownerName = String(profile.display_name || profile.handle || 'Someone');
    if (m === 'POST') {
      const acks = Array.isArray(body.acks) ? body.acks.slice(0, 40) : [];
      for (const ack of acks) {
        const seq = Number(ack?.seq);
        if (!Number.isSafeInteger(seq) || seq <= 0) continue;
        await sql`update station_cohost_commands
          set applied_at = now(), result = ${JSON.stringify({ ok: ack.ok !== false })}::jsonb, error = ${ack.error ? String(ack.error).slice(0, 300) : null}
          where seq = ${seq} and station_id = ${stationId}::uuid and applied_at is null`;
      }
      const commandRow = await latestCommandRow(sql, stationId);
      const currentState = await readStateRow(sql, stationId);
      const existingSnapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(currentState?.state, {}));
      const hasSnapshot = body.snapshot !== undefined && body.snapshot !== null && typeof body.snapshot === 'object';
      const snapshot = hasSnapshot ? normalizeCohostSnapshot(body.snapshot) : existingSnapshot;
      if (body.ownerActiveAt !== undefined && Number.isFinite(Number(body.ownerActiveAt))) {
        snapshot.ownerActiveAt = Math.max(snapshot.ownerActiveAt, Number(body.ownerActiveAt));
      }
      const driver = driverFor(ownerName, snapshot, commandRow);
      const windowClosed = Boolean(body.windowClosed);
      if (hasSnapshot) {
        await sql`insert into station_cohost_state (station_id, state, revision, driver, studio_online_at, studio_window_closed, updated_at)
          values (${stationId}::uuid, ${JSON.stringify(snapshot)}::jsonb, 1, ${JSON.stringify(driver)}::jsonb, now(), ${windowClosed}, now())
          on conflict (station_id) do update set
            state = excluded.state,
            revision = station_cohost_state.revision + 1,
            driver = excluded.driver,
            studio_online_at = now(),
            studio_window_closed = excluded.studio_window_closed,
            updated_at = now()`;
      } else {
        await sql`insert into station_cohost_state (station_id, state, revision, driver, studio_online_at, studio_window_closed, updated_at)
          values (${stationId}::uuid, ${JSON.stringify(snapshot)}::jsonb, 1, ${JSON.stringify(driver)}::jsonb, now(), ${windowClosed}, now())
          on conflict (station_id) do update set
            driver = excluded.driver,
            studio_online_at = now(),
            studio_window_closed = excluded.studio_window_closed,
            updated_at = now()`;
      }
    }
    await sql`update station_cohost_commands set delivered_at = coalesce(delivered_at, now())
      where station_id = ${stationId}::uuid and applied_at is null and delivered_at is null`;
    const [pendingRows, stateRow, count, commandRow] = await Promise.all([
      sql`select seq, id, station_id, actor_user_id, member_id, actor_name, actor_role, kind, payload, created_at
          from station_cohost_commands where station_id = ${stationId}::uuid and applied_at is null
          order by seq asc limit 25` as Promise<Row[]>,
      readStateRow(sql, stationId),
      activeCohostCount(sql, stationId),
      latestCommandRow(sql, stationId),
    ]);
    const snapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    const driver = driverFor(ownerName, snapshot, commandRow);
    return json({
      ok: true,
      pending: pendingRows.map(mapCommand),
      activeCohosts: count,
      driver,
      revision: Number(stateRow?.revision || 0),
      studioOnline: studioOnline(stateRow),
      studioWindowClosed: Boolean(stateRow?.studio_window_closed),
      serverNow: Date.now(),
    });
  }

  // Any other cohost-prefixed route is not a real endpoint.
  if (path.startsWith('/cohost/') || path.startsWith('/station-cohosts/')) {
    throw new HttpError(404, 'Not found');
  }
  return null;
}

/** Driver fields added to public GET /api/stations rows (from station_cohost_state). */
export function publicDriverFields(driverRaw: unknown, studioOnlineAt: unknown, windowClosed: unknown, now = Date.now()) {
  const driver = parseJsonb<DriverInfo | null>(driverRaw, null);
  const online = studioOnlineAt ? now - millis(studioOnlineAt) < STUDIO_ONLINE_MS : false;
  return {
    driver_name: driver?.name ?? null,
    driver_role: driver?.role ?? null,
    driver_at: typeof driver?.at === 'number' ? driver.at : null,
    studio_online: online,
    studio_window_closed: Boolean(windowClosed),
  };
}

export { appendActionLog, chatKindOf, normalizeInviteTarget };
