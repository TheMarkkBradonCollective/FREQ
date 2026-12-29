/**
 * FREQ API — Cloudflare Pages Function (catch-all for /api/*), backed by Neon Postgres.
 * Secrets (set with `wrangler pages secret put`, never in the repo):
 *   DATABASE_URL  Neon connection string
 *   JWT_SECRET    32+ random chars, signs session tokens
 * Optional var: CORS_ORIGIN (default *).
 */
import { neon } from '@neondatabase/serverless';
import { SESSION_REVOKED_BY_NEW_LOGIN, sessionRejection } from '../../shared/activeSession';
import {
  MAX_CHANNELS,
  channelRelayKey,
  normalizeLiveBreakdown,
  type StationChannel,
} from '../../shared/liveBreakdown';
import { ensureCohostSchema, handleCohostRequest, publicDriverFields, rateLimit } from './cohost';
import { ensureHostingSchema, handleHostingRequest, requireHostingApproval } from './hosting';
import { ensureTeamSchema, handleTeamRequest, teamPublicFieldsForStations } from './team';
import { ensureStudioSessionSchema, handleStudioSessionRequest } from './studioSessions';
import { isPublicHost, publicStationShareUrl, publicStreamUrl, safeStoredStreamUrl } from '../../shared/publicLinks';
import { validateAccountPatch } from '../../shared/accountValidation';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../../shared/passwordRules';
import {
  MAX_JSON_BODY_CHARS,
  hasThreeJwtParts,
  isValidJwtHeader,
  normalizeIdentity,
  parseJsonBody,
} from '../../shared/security';

interface Env { DATABASE_URL: string; JWT_SECRET: string; CORS_ORIGIN?: string }
type Ctx = { request: Request; env: Env };
type Sql = ReturnType<typeof neon<false, false>>;
type Row = Record<string, any>;

class HttpError extends Error {
  constructor(public status: number, msg: string, public code?: string) { super(msg); }
}

const PLAN_LABELS: Record<string, string> = { free: 'Free Listener', creator: 'Creator', pro: 'Pro' };
const RANK: Record<string, number> = { support: 1, moderator: 2, admin: 3, manager: 4, director: 5, founder: 6 };
const enc = new TextEncoder();

// ------------------------------------------------------------------ crypto helpers
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function timingEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

const PBKDF2_ITER = 100_000; // Workers caps PBKDF2 at 100k iterations
async function pbkdf2(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256));
}
async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64u(salt)}$${b64u(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}
async function verifyPassword(password: string, stored: string) {
  try {
    const [scheme, iter, salt, hash] = String(stored || '').split('$');
    if (scheme !== 'pbkdf2' || !salt || !hash) return false;
    return timingEqual(await pbkdf2(password, unb64u(salt), Number(iter)), unb64u(hash));
  } catch {
    return false;
  }
}

async function hmacKey(secret: string) {
  if (!secret || secret.length < 32) throw new HttpError(500, 'Server is missing JWT_SECRET.');
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function sha256Hex(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function signJwt(env: Env, sub: string, email: string, sid: string) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify({ sub, email, sid, iat: now, exp: now + 60 * 60 * 24 * 30 })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env.JWT_SECRET), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${b64u(sig)}`;
}

/** Revoke every older active session for the account, then create the new token. */
async function createSession(sql: Sql, env: Env, userId: string, email: string) {
  const sid = crypto.randomUUID();
  const token = await signJwt(env, userId, email, sid);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 24 * 30 * 1000).toISOString();
  await sql`
    with revoked as (
      update sessions set revoked_at = now(), revoked_reason = ${SESSION_REVOKED_BY_NEW_LOGIN}
      where user_id = ${userId} and revoked_at is null
      returning id
    )
    insert into sessions (id, user_id, token_hash, expires_at)
    values (${sid}, ${userId}, ${tokenHash}, ${expiresAt}::timestamptz)`;
  return token;
}

async function sessionUser(sql: Sql, req: Request, env: Env): Promise<string> {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token || !hasThreeJwtParts(token)) throw new HttpError(401, 'Not signed in', 'not_signed_in');
  const [head, body, sig] = token.split('.');
  // Pin the JWT algorithm: reject alg none, RS256 or a missing typ before checking the HMAC.
  if (!isValidJwtHeader(head)) throw new HttpError(401, 'Invalid session', 'session_revoked');
  let ok = false;
  try {
    ok = await crypto.subtle.verify('HMAC', await hmacKey(env.JWT_SECRET), unb64u(sig), enc.encode(`${head}.${body}`));
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(401, 'Invalid session', 'session_revoked');
  let claims: { sub?: string; exp?: number; sid?: string };
  try {
    claims = JSON.parse(new TextDecoder().decode(unb64u(body))) as { sub?: string; exp?: number; sid?: string };
  } catch {
    throw new HttpError(401, 'Invalid session', 'session_revoked');
  }
  if (!claims || typeof claims !== 'object' || !claims.sub || !claims.exp || claims.exp < Date.now() / 1000) throw new HttpError(401, 'Session expired. Sign in again.', 'session_expired');
  if (!claims.sid) throw new HttpError(401, 'Session is no longer active. Sign in again.', 'session_revoked');
  const rows = (await sql`
    select s.id, s.user_id, s.created_at, s.revoked_at, s.revoked_reason, s.expires_at,
      (select n.id from sessions n
        where n.user_id = s.user_id and n.revoked_at is null
          and (n.created_at > s.created_at or (n.created_at = s.created_at and n.id > s.id))
        order by n.created_at desc, n.id desc limit 1) as newer_active_id
    from sessions s
    where s.id = ${claims.sid} and s.user_id = ${claims.sub}`) as Row[];
  const row = rows[0];
  const record = row
    ? {
        id: String(row.id),
        userId: String(row.user_id),
        createdAt: new Date(row.created_at).getTime(),
        expiresAt: new Date(row.expires_at).getTime(),
        revokedAt: row.revoked_at ? new Date(row.revoked_at).getTime() : null,
        revokedReason: row.revoked_reason ?? null,
      }
    : null;
  const newestActiveId = row ? (row.newer_active_id ?? row.id) : null;
  const rejection = sessionRejection(record, newestActiveId, Date.now());
  if (rejection) {
    if (rejection.code === 'session_replaced' && row && !row.revoked_at) {
      await sql`update sessions set revoked_at = now(), revoked_reason = ${SESSION_REVOKED_BY_NEW_LOGIN} where id = ${row.id} and revoked_at is null`;
    }
    throw new HttpError(401, rejection.message, rejection.code);
  }
  return claims.sub;
}

// ------------------------------------------------------------------ data helpers
async function readAccount(sql: Sql, id: string, base: string) {
  const rows = (await sql`
    select p.*, s.mount, s.bitrate_kbps, s.public_listen_url, s.stream_key, s.icecast_host, s.icecast_port,
           b.plan_id, b.plan_label, b.status, b.renews_at, b.payment_method_last4,
           m.role as staff_role, m.title as staff_title, m.assigned_at as staff_assigned_at
    from profiles p
    join stream_settings s on s.user_id = p.id
    join billing b on b.user_id = p.id
    left join staff_members m on m.user_id = p.id
    where p.id = ${id}`) as Row[];
  const r = rows[0];
  if (!r) throw new HttpError(404, 'Account not found');
  return {
    id: r.id, email: r.email, displayName: r.display_name, handle: r.handle, createdAt: r.created_at,
    hasStation: r.has_station, stationName: r.station_name ?? undefined,
    activeChannelId: r.active_channel_id ?? null,
    stream: {
      mount: r.mount, bitrateKbps: r.bitrate_kbps,
      publicListenUrl: safeStoredStreamUrl(r.public_listen_url, base) || publicStationShareUrl(null, base),
      streamKey: r.stream_key,
      icecastHost: isPublicHost(String(r.icecast_host || '')) ? r.icecast_host : '',
      icecastPort: r.icecast_port,
    },
    billing: {
      planId: r.plan_id, planLabel: r.plan_label, status: r.status,
      renewsAt: r.renews_at ?? undefined, paymentMethodLast4: r.payment_method_last4 ?? undefined,
    },
    staff: r.staff_role ? { role: r.staff_role, title: r.staff_title ?? undefined, assignedAt: r.staff_assigned_at } : undefined,
  };
}

async function staffRank(sql: Sql, id: string) {
  const rows = (await sql`select role from staff_members where user_id = ${id}`) as Row[];
  const role = rows[0] ? String(rows[0].role || '') : '';
  return role && Object.hasOwn(RANK, role) ? RANK[role] : 0;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
async function readBody<T>(req: Request): Promise<T> {
  // One strict way to read JSON: cap the size, then parse with prototype keys removed.
  const declared = Number(req.headers.get('Content-Length') || 0);
  if (Number.isFinite(declared) && declared > MAX_JSON_BODY_CHARS) return {} as T;
  try {
    const text = await req.text();
    const parsed = parseJsonBody<T>(text);
    return parsed && typeof parsed === 'object' ? parsed : ({} as T);
  } catch {
    return {} as T;
  }
}

// ------------------------------------------------------------------ listening history / charts
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Split a station current-track string into artist and title ("Artist - Title"). */
function splitTrack(raw: string): { title: string; artist: string } {
  const text = raw.replace(/\s+/g, ' ').trim().slice(0, 180);
  const match = text.match(/^(.{1,80}?)\s+[-\u2013\u2014|]\s+(.{1,140})$/);
  if (match) return { artist: match[1].trim(), title: match[2].trim() };
  return { artist: '', title: text };
}

function parsePlay(row: Row) {
  const fullTitle = String(row.track_title || '');
  const parts = splitTrack(fullTitle);
  return {
    id: String(row.id || ''),
    title: parts.title,
    artist: parts.artist,
    fullTitle,
    stationId: row.station_id ? String(row.station_id) : null,
    stationName: String(row.station_name || 'FREQ station'),
    hostName: String(row.host_name || ''),
    genre: String(row.genre || ''),
    isLive: Boolean(row.is_live),
    listeners: Number(row.listeners || 0),
    playedAt: new Date(row.played_at).toISOString(),
  };
}

// ------------------------------------------------------------------ channels / ratings / follows
let channelSchemaReady = false;
/**
 * Make sure the 1.4.8 channel, rating and follow schema exists once per isolate
 * (db/migrations/20261224_channels_breakdown.sql). Safe to run on every boot.
 */
async function ensureChannelSchema(sql: Sql): Promise<boolean> {
  if (channelSchemaReady) return true;
  try {
    await sql`alter table stations drop constraint if exists stations_owner_id_key`;
    await sql`alter table stations add column if not exists relay_key text`;
    await sql`alter table stations add column if not exists channel_slot integer not null default 1`;
    await sql`alter table stations add column if not exists live_breakdown jsonb`;
    await sql`alter table profiles add column if not exists active_channel_id uuid`;
    await sql`update stations set relay_key = host_name where relay_key is null and host_name <> ''`;
    await sql`create index if not exists stations_owner_idx on stations(owner_id, channel_slot)`;
    await sql`create index if not exists stations_relay_key_idx on stations(relay_key)`;
    await sql`create table if not exists station_ratings (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid not null references profiles(id) on delete cascade,
      rating integer not null check (rating between 1 and 5),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (station_id, user_id)
    )`;
    await sql`create index if not exists station_ratings_station_idx on station_ratings(station_id)`;
    await sql`create table if not exists station_follows (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid not null references profiles(id) on delete cascade,
      created_at timestamptz not null default now(),
      unique (station_id, user_id)
    )`;
    await sql`create index if not exists station_follows_station_idx on station_follows(station_id)`;
    channelSchemaReady = true;
    return true;
  } catch (e) {
    console.error('channel schema', e instanceof Error ? e.message : 'failed');
    return false;
  }
}

function breakdownOf(value: unknown) {
  let raw = value;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch { raw = null; }
  }
  return normalizeLiveBreakdown(raw);
}

function mapChannel(row: Row, activeId: string | null): StationChannel {
  const id = String(row.id);
  const slot = Number(row.channel_slot || 1);
  const relayKey = String(row.relay_key || row.host_name || '').trim().toLowerCase();
  return {
    id,
    name: String(row.name || ''),
    host: String(row.host_name || ''),
    genre: String(row.genre || ''),
    description: String(row.description || ''),
    relayKey,
    channelSlot: slot,
    isLive: Boolean(row.is_live),
    selected: activeId === id,
    listeners: Number(row.listeners || 0),
    currentTrack: row.current_track ? String(row.current_track) : null,
    artworkUrl: row.artwork_url ? String(row.artwork_url) : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

async function listChannels(sql: Sql, uid: string): Promise<{ channels: StationChannel[]; activeChannelId: string | null; rows: Row[] }> {
  const rows = (await sql`
    select id, name, host_name, genre, description, relay_key, channel_slot, is_live, listeners, current_track, artwork_url, updated_at
    from stations where owner_id = ${uid} order by channel_slot asc, updated_at desc`) as Row[];
  const pRows = (await sql`select active_channel_id from profiles where id = ${uid}`) as Row[];
  let activeId = pRows[0]?.active_channel_id ? String(pRows[0].active_channel_id) : null;
  if (!activeId || !rows.some((row) => String(row.id) === activeId)) activeId = rows[0] ? String(rows[0].id) : null;
  return { channels: rows.map((row) => mapChannel(row, activeId)), activeChannelId: activeId, rows };
}

async function pickOwnedChannel(sql: Sql, uid: string, channelId?: unknown): Promise<Row | null> {
  const list = await listChannels(sql, uid);
  if (typeof channelId === 'string' && channelId.trim()) {
    return list.rows.find((row) => String(row.id) === channelId.trim()) ?? null;
  }
  return (
    list.rows.find((row) => String(row.id) === list.activeChannelId) ??
    list.rows[0] ??
    null
  );
}

async function uniqueRelayKey(sql: Sql, base: string): Promise<string> {
  let key = base;
  for (let i = 0; i < 20; i += 1) {
    const clash = (await sql`select 1 from stations where lower(relay_key) = lower(${key}) limit 1`) as Row[];
    if (!clash.length) return key;
    key = `${base}_${i + 2}`;
  }
  const suffix = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 6);
  return `${base}_${suffix}`;
}

let historySchemaReady = false;
/** Make sure the listening-history table exists once per worker isolate (db/migrations/20261223_listening_history.sql). */
async function ensureHistory(sql: Sql): Promise<boolean> {
  if (historySchemaReady) return true;
  try {
    await sql`create table if not exists station_plays (
      id uuid primary key default gen_random_uuid(),
      station_id uuid references stations(id) on delete set null,
      station_name text not null default '',
      host_name text not null default '',
      track_title text not null,
      listener_key text not null default 'anonymous',
      played_at timestamptz not null default now()
    )`;
    await sql`create index if not exists station_plays_played_at_idx on station_plays(played_at desc)`;
    await sql`create index if not exists station_plays_station_idx on station_plays(station_id, played_at desc)`;
    historySchemaReady = true;
    return true;
  } catch {
    return false;
  }
}

async function addPlay(sql: Sql, input: {
  stationId?: string | null;
  stationName?: string;
  hostName?: string;
  trackTitle?: string;
  listenerKey?: string;
}): Promise<boolean> {
  const track = String(input.trackTitle || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  if (!track) return false;
  let stationId = input.stationId && UUID_RE.test(input.stationId) ? input.stationId : null;
  let stationName = String(input.stationName || '').trim().slice(0, 120);
  let hostName = String(input.hostName || '').trim().slice(0, 80);
  if (stationId) {
    const rows = (await sql`select name, host_name from stations where id = ${stationId}::uuid`) as Row[];
    if (rows[0]) {
      stationName = String(rows[0].name || stationName);
      hostName = String(rows[0].host_name || hostName);
    } else {
      stationId = null;
    }
  } else if (stationName) {
    const rows = (await sql`select id, host_name from stations where lower(name) = lower(${stationName}) limit 1`) as Row[];
    if (rows[0]) {
      stationId = String(rows[0].id);
      hostName = hostName || String(rows[0].host_name || '');
    }
  }
  if (!stationName && !stationId) return false;
  const listenerKey = String(input.listenerKey || 'anonymous').replace(/[^a-zA-Z0-9_.:-]/g, '').slice(0, 60) || 'anonymous';
  const recent = stationId
    ? ((await sql`select 1 from station_plays where station_id = ${stationId}::uuid and lower(track_title) = lower(${track}) and played_at > now() - interval '45 seconds' limit 1`) as Row[])
    : ((await sql`select 1 from station_plays where lower(station_name) = lower(${stationName}) and lower(track_title) = lower(${track}) and played_at > now() - interval '45 seconds' limit 1`) as Row[]);
  if (recent.length) return false;
  await sql`insert into station_plays (station_id, station_name, host_name, track_title, listener_key)
    values (${stationId}::uuid, ${stationName || 'FREQ station'}, ${hostName}, ${track}, ${listenerKey})`;
  return true;
}

async function recentPlays(sql: Sql, stationId: string | null, limit: number) {
  const rows = stationId
    ? ((await sql`
        select p.id, p.station_id, p.station_name, p.host_name, p.track_title, p.played_at,
               s.genre, s.is_live, s.listeners, s.host_name as live_host
        from station_plays p left join stations s on s.id = p.station_id
        where p.station_id = ${stationId}::uuid
        order by p.played_at desc limit ${limit}`) as Row[])
    : ((await sql`
        select p.id, p.station_id, p.station_name, p.host_name, p.track_title, p.played_at,
               s.genre, s.is_live, s.listeners, s.host_name as live_host
        from station_plays p left join stations s on s.id = p.station_id
        order by p.played_at desc limit ${limit}`) as Row[]);
  return rows.map((row) => parsePlay({ ...row, host_name: row.live_host || row.host_name }));
}

async function computeCharts(sql: Sql, stationId: string | null, days: number) {
  const rows = stationId
    ? ((await sql`
        select track_title, station_name, count(*)::int as plays from station_plays
        where station_id = ${stationId}::uuid and track_title <> '' and played_at > now() - (${days}::int * interval '1 day')
        group by track_title, station_name order by plays desc limit 200`) as Row[])
    : ((await sql`
        select track_title, station_name, count(*)::int as plays from station_plays
        where track_title <> '' and played_at > now() - (${days}::int * interval '1 day')
        group by track_title, station_name order by plays desc limit 200`) as Row[]);
  const trackMap = new Map<string, { title: string; artist: string; fullTitle: string; plays: number; station: string }>();
  const artistMap = new Map<string, { artist: string; plays: number }>();
  for (const row of rows) {
    const full = String(row.track_title || '');
    const plays = Number(row.plays || 0);
    const parts = splitTrack(full);
    const key = full.toLowerCase();
    const current = trackMap.get(key);
    if (current) current.plays += plays;
    else trackMap.set(key, { ...parts, fullTitle: full, plays, station: String(row.station_name || '') });
    if (parts.artist) {
      const akey = parts.artist.toLowerCase();
      const ac = artistMap.get(akey);
      if (ac) ac.plays += plays;
      else artistMap.set(akey, { artist: parts.artist, plays });
    }
  }
  const topTracks = [...trackMap.values()]
    .sort((a, b) => b.plays - a.plays || a.fullTitle.localeCompare(b.fullTitle))
    .slice(0, 12)
    .map((item, index) => ({ rank: index + 1, ...item }));
  const topArtists = [...artistMap.values()]
    .sort((a, b) => b.plays - a.plays || a.artist.localeCompare(b.artist))
    .slice(0, 12)
    .map((item, index) => ({ rank: index + 1, ...item }));
  return { topTracks, topArtists, totalPlays: rows.reduce((sum, row) => sum + Number(row.plays || 0), 0) };
}

// ------------------------------------------------------------------ routes
async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const m = req.method;
  if (path === '/health') return json({ ok: true });
  if (!env.DATABASE_URL) throw new HttpError(500, 'Server is missing DATABASE_URL.');
  const sql = neon(env.DATABASE_URL);
  const schemaReady = await ensureChannelSchema(sql);
  const cohostReady = await ensureCohostSchema(sql);
  const teamReady = await ensureTeamSchema(sql);
  const hostingReady = await ensureHostingSchema(sql);
  const studioSessionReady = await ensureStudioSessionSchema(sql);

  // Hosting approval: request once, read own status, staff queue and review.
  if (hostingReady) {
    const hostingRes = await handleHostingRequest({
      req, env, sql, url, path, method: m,
      sessionUser: (request, environment) => sessionUser(sql, request, environment),
      json, readBody, HttpError,
    });
    if (hostingRes) return hostingRes;
  } else if (path === '/hosting' || path.startsWith('/hosting/') || path === '/staff/hosting-requests' || path.startsWith('/staff/hosting-requests/')) {
    throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
  }

  // Studio sessions: durable per-account DJ session library (FREQ 1.4.19).
  if (studioSessionReady) {
    const sessionRes = await handleStudioSessionRequest({
      req, env, sql, url, path, method: m,
      sessionUser: (request, environment) => sessionUser(sql, request, environment),
      json, readBody, HttpError,
    });
    if (sessionRes) return sessionRes;
  } else if (path === '/studio-sessions') {
    throw new HttpError(503, 'Session sync is starting. Try again in a moment.', 'studio_sessions_unavailable');
  }

  // Channel team: account invites, roles, deck positions and handover.
  if (teamReady) {
    const teamRes = await handleTeamRequest({
      req, env, sql, url, path, method: m,
      sessionUser: (request, environment) => sessionUser(sql, request, environment),
      json, readBody, HttpError,
    });
    if (teamRes) return teamRes;
  } else if (path === '/channel-team' || path.startsWith('/channel-team/')) {
    throw new HttpError(503, 'Channel team services are starting. Try again in a moment.', 'team_unavailable');
  }

  // FREQ 1.4.10: co-host invites/sessions, live command queue, station chat and action log.
  if (cohostReady) {
    const cohostRes = await handleCohostRequest({
      req, env, sql, url, path, method: m,
      sessionUser: (request, environment) => sessionUser(sql, request, environment),
      json, readBody, HttpError,
    });
    if (cohostRes) return cohostRes;
  } else if (path === '/station-chat' || path === '/station-driver' || path.startsWith('/station-song-requests') || path === '/station-cohosts' || path.startsWith('/station-cohosts/') || path === '/cohost/invite' || path.startsWith('/cohost/')) {
    throw new HttpError(503, 'Co-host services are starting. Try again in a moment.', 'cohost_unavailable');
  }

  if (path === '/auth/signup' && m === 'POST') {
    if (cohostReady) {
      const ip = req.headers.get('CF-Connecting-IP') || 'local';
      if (!(await rateLimit(sql, `signup:${ip}`, 10, 600))) {
        throw new HttpError(429, 'Too many sign-up attempts. Wait a few minutes and try again.', 'rate_limited');
      }
    }
    const b = await readBody<{ email?: string; password?: string; displayName?: string }>(req);
    const email = normalizeIdentity(b.email, 254);
    const password = typeof b.password === 'string' ? b.password : '';
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
    if (password.length < MIN_PASSWORD_LENGTH) throw new HttpError(400, `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password.length > MAX_PASSWORD_LENGTH) throw new HttpError(400, `Use ${MAX_PASSWORD_LENGTH} characters or fewer for your password.`);
    const base = (email.split('@')[0] || 'user').replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user';
    let handle = base;
    for (let i = 0; i < 8; i++) {
      const taken = (await sql`select 1 from profiles where handle = ${handle}`) as Row[];
      if (!taken.length) break;
      handle = `${base.slice(0, 18)}_${b64u(crypto.getRandomValues(new Uint8Array(3))).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4)}`;
    }
    const mount = `/live/${handle}.mp3`;
    const streamKey = `sk_${[...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    const hash = await hashPassword(password);
    const display = normalizeIdentity(b.displayName, 60, false).replace(/\s+/g, ' ') || handle;
    const id = crypto.randomUUID();
    try {
      await sql.transaction([
        sql`insert into users (id, email, password_hash) values (${id}, ${email}, ${hash})`,
        sql`insert into profiles (id, email, display_name, handle) values (${id}, ${email}, ${display}, ${handle})`,
        sql`insert into stream_settings (user_id, mount, bitrate_kbps, public_listen_url, stream_key, icecast_host, icecast_port)
            values (${id}, ${mount}, 192, ${'https://listen.freq.radio' + mount}, ${streamKey}, 'ingest.freq.radio', 8000)`,
        sql`insert into billing (user_id, plan_id, plan_label, status) values (${id}, 'free', 'Free Listener', 'active')`,
      ]);
    } catch (e) {
      if (String(e).includes('duplicate')) throw new HttpError(409, 'An account with that email already exists.');
      throw e;
    }
    return json({ token: await createSession(sql, env, id, email), user: await readAccount(sql, id, url.origin) });
  }

  if (path === '/auth/signin' && m === 'POST') {
    const b = await readBody<{ email?: string; password?: string }>(req);
    const email = normalizeIdentity(b.email, 254);
    const password = typeof b.password === 'string' ? b.password.slice(0, MAX_PASSWORD_LENGTH) : '';
    if (cohostReady) {
      const ip = req.headers.get('CF-Connecting-IP') || 'local';
      if (!(await rateLimit(sql, `signin:${ip}`, 30, 600))) {
        throw new HttpError(429, 'Too many sign-in attempts. Wait a few minutes and try again.', 'rate_limited');
      }
    }
    const rows = (await sql`select id, password_hash from users where email = ${email}`) as Row[];
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) {
      throw new HttpError(401, 'Wrong email or password.');
    }
    return json({ token: await createSession(sql, env, rows[0].id, email), user: await readAccount(sql, rows[0].id, url.origin) });
  }

  if (path === '/stations' && m === 'GET') {
    const singleId = (url.searchParams.get('station') || '').trim();
    if (singleId && !UUID_RE.test(singleId)) throw new HttpError(400, 'A valid station id is required.');
    let stations: Row[] = [];
    if (cohostReady) {
      const rows = singleId
        ? ((await sql`
            select s.id, s.owner_id, s.name, s.host_name, s.genre, s.description, s.is_live, s.listeners, s.current_track,
                   s.listen_url, s.show_title, s.show_description, s.artwork_url, s.relay_key, s.channel_slot,
                   s.live_breakdown, s.updated_at, cs.driver, cs.studio_online_at, cs.studio_window_closed
            from stations s left join station_cohost_state cs on cs.station_id = s.id
            where s.id = ${singleId}::uuid`) as Row[])
        : ((await sql`
            select s.id, s.owner_id, s.name, s.host_name, s.genre, s.description, s.is_live, s.listeners, s.current_track,
                   s.listen_url, s.show_title, s.show_description, s.artwork_url, s.relay_key, s.channel_slot,
                   s.live_breakdown, s.updated_at, cs.driver, cs.studio_online_at, cs.studio_window_closed
            from stations s left join station_cohost_state cs on cs.station_id = s.id
            where s.is_live and s.updated_at > now() - interval '60 seconds'
            order by s.listeners desc`) as Row[]);
      stations = rows.map((row) => ({
        id: row.id, owner_id: row.owner_id, name: row.name, host_name: row.host_name, genre: row.genre,
        description: row.description, is_live: row.is_live, listeners: row.listeners, current_track: row.current_track,
        listen_url: row.listen_url, show_title: row.show_title, show_description: row.show_description,
        artwork_url: row.artwork_url, relay_key: row.relay_key, channel_slot: row.channel_slot,
        live_breakdown: row.live_breakdown, updated_at: row.updated_at,
        ...publicDriverFields(row.driver, row.studio_online_at, row.studio_window_closed),
      }));
    } else {
      stations = singleId
        ? ((await sql`
            select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
                   show_title, show_description, artwork_url, relay_key, channel_slot, live_breakdown, updated_at
            from stations
            where id = ${singleId}::uuid`) as Row[])
        : ((await sql`
            select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
                   show_title, show_description, artwork_url, relay_key, channel_slot, live_breakdown, updated_at
            from stations
            where is_live and updated_at > now() - interval '60 seconds'
            order by listeners desc`) as Row[]);
    }
    if (singleId) {
      stations = stations.map((row) => {
        const updatedAt = new Date(row.updated_at).getTime();
        const fresh = Number.isFinite(updatedAt) && Date.now() - updatedAt <= 60_000;
        return { ...row, is_live: Boolean(row.is_live && fresh) };
      });
    }
    if (teamReady && stations.length) {
      // R3: one batched lookup for every live station, not several queries per row.
      const teamFields = await teamPublicFieldsForStations(
        sql,
        stations.map((row) => ({ id: String(row.id), name: String(row.name || '') })),
      );
      stations = stations.map((row) => ({
        ...row,
        ...(teamFields.get(String(row.id)) || {
          on_air_name: null,
          deck_a_holder_id: null,
          deck_a_holder_name: null,
          deck_b_holder_id: null,
          deck_b_holder_name: null,
          team_live: false,
        }),
      }));
    }
    stations = stations.map((row) => ({
      ...row,
      listen_url: publicStreamUrl(row.listen_url, url.origin, String(row.relay_key || row.host_name || '')) || null,
    }));
    return json({ stations });
  }

  // Recently played / listening history (real rows from station_plays).
  if (path === '/history' && m === 'GET') {
    const station = (url.searchParams.get('station') || '').trim();
    const limit = Math.min(60, Math.max(1, Math.floor(Number(url.searchParams.get('limit') || '30') || 30)));
    if (!(await ensureHistory(sql))) return json({ plays: [] });
    const plays = await recentPlays(sql, UUID_RE.test(station) ? station : null, limit);
    return json({ plays });
  }

  // Most played tracks and top artists over the last 1, 7, 30 or 90 days (default 30).
  if (path === '/charts' && m === 'GET') {
    const station = (url.searchParams.get('station') || '').trim();
    const days = Math.min(365, Math.max(1, Math.floor(Number(url.searchParams.get('days') || '30') || 30)));
    if (!(await ensureHistory(sql))) return json({ days, topTracks: [], topArtists: [], totalPlays: 0 });
    const charts = await computeCharts(sql, UUID_RE.test(station) ? station : null, days);
    return json({ days, ...charts });
  }

  // Station or DJ page stats: listeners, plays, recent plays,
  // live Studio breakdown, show rating and followers.
  if (path === '/station-stats' && m === 'GET') {
    const station = (url.searchParams.get('station') || '').trim();
    if (!UUID_RE.test(station)) {
      return json({ plays: 0, listeners: 0, uniqueListeners: 0, topTracks: [], topArtists: [], recent: [], station: null, rating: { average: 0, count: 0, myRating: null }, followers: 0, following: false });
    }
    let viewerId = '';
    if (req.headers.get('Authorization')) {
      try { viewerId = await sessionUser(sql, req, env); } catch { viewerId = ''; }
    }
    const stRows = schemaReady
      ? ((await sql`select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, artwork_url, relay_key, channel_slot, live_breakdown, updated_at from stations where id = ${station}::uuid`) as Row[])
      : ((await sql`select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, artwork_url, updated_at from stations where id = ${station}::uuid`) as Row[]);
    const hasHistory = await ensureHistory(sql);
    const totalRows = hasHistory ? ((await sql`select count(*)::int as plays, count(distinct listener_key)::int as uniques from station_plays where station_id = ${station}::uuid`) as Row[]) : [];
    const charts = hasHistory ? await computeCharts(sql, station, 3650) : { topTracks: [], topArtists: [], totalPlays: 0 };
    const recent = hasHistory ? await recentPlays(sql, station, 12) : [];
    const st = stRows[0];
    const breakdown = st ? breakdownOf(st.live_breakdown) : normalizeLiveBreakdown(null);
    const ratingRows = schemaReady ? ((await sql`select coalesce(avg(rating), 0)::float as average, count(*)::int as count from station_ratings where station_id = ${station}::uuid`) as Row[]) : [];
    const myRows = schemaReady && viewerId ? ((await sql`select rating from station_ratings where station_id = ${station}::uuid and user_id = ${viewerId}`) as Row[]) : [];
    const followRows = schemaReady ? ((await sql`select count(*)::int as count from station_follows where station_id = ${station}::uuid`) as Row[]) : [];
    const myFollow = schemaReady && viewerId ? ((await sql`select 1 from station_follows where station_id = ${station}::uuid and user_id = ${viewerId} limit 1`) as Row[]) : [];
    return json({
      plays: Number(totalRows[0]?.plays || 0),
      uniqueListeners: Number(totalRows[0]?.uniques || 0),
      listeners: st ? Number(st.listeners || 0) : 0,
      topTracks: charts.topTracks.slice(0, 8),
      topArtists: charts.topArtists.slice(0, 8),
      recent,
      followers: Number(followRows[0]?.count || 0),
      following: myFollow.length > 0,
      rating: {
        average: Math.round(Number(ratingRows[0]?.average || 0) * 10) / 10,
        count: Number(ratingRows[0]?.count || 0),
        myRating: myRows[0] ? Number(myRows[0].rating) : null,
      },
      station: st ? {
        id: String(st.id), name: String(st.name || ''), host: String(st.host_name || ''), hostName: String(st.host_name || ''),
        genre: String(st.genre || ''), description: String(st.description || ''), isLive: Boolean(st.is_live), listeners: Number(st.listeners || 0),
        currentTrack: st.current_track ? String(st.current_track) : null, artworkUrl: st.artwork_url ? String(st.artwork_url) : null,
        relayKey: String(st.relay_key || st.host_name || '').trim().toLowerCase(), channelSlot: Number(st.channel_slot || 1),
        liveBreakdown: breakdown, showStartedAt: breakdown.showStartedAt, peakListeners: breakdown.peakListeners,
        updatedAt: st.updated_at ? new Date(st.updated_at).toISOString() : null,
      } : null,
    });
  }

  // Listener song tracking is off. Old clients may still ping; never write a row.
  if (path === '/history' && m === 'POST') {
    return json({ ok: true, added: false, recording: false });
  }

  // Profile stats: the signed-in user, or any public handle with ?handle=name.
  if (path === '/profile-stats' && m === 'GET') {
    let profileId = '';
    if (req.headers.get('Authorization')) {
      try { profileId = await sessionUser(sql, req, env); } catch { profileId = ''; }
    }
    const wantedHandle = (url.searchParams.get('handle') || '').trim().replace(/^@+/, '').toLowerCase();
    if (!profileId && wantedHandle) {
      const p = (await sql`select id from profiles where handle = ${wantedHandle} limit 1`) as Row[];
      if (p[0]) profileId = String(p[0].id);
    }
    if (!profileId) return json({ profile: null, station: null, stats: { plays: 0, listeners: 0, uniqueListeners: 0, topTracks: [], topArtists: [], recent: [] } });
    const pRows = (await sql`select id, display_name, handle, has_station, station_name, created_at from profiles where id = ${profileId}`) as Row[];
    const profile = pRows[0];
    if (!profile) throw new HttpError(404, 'Profile not found');
    const stRows = (await sql`select s.id, s.name, s.host_name, s.genre, s.description, s.is_live, s.listeners, s.current_track, s.artwork_url, s.updated_at
      from stations s left join profiles p on p.id = s.owner_id
      where s.owner_id = ${profileId}
      order by (s.id = p.active_channel_id) desc nulls last, s.channel_slot asc, s.updated_at desc`) as Row[];
    const st = stRows[0];
    let charts = { topTracks: [] as unknown[], topArtists: [] as unknown[], totalPlays: 0 };
    let recent: unknown[] = [];
    let uniques = 0;
    if (st && (await ensureHistory(sql))) {
      charts = await computeCharts(sql, String(st.id), 3650);
      recent = await recentPlays(sql, String(st.id), 10);
      const totalRows = (await sql`select count(distinct listener_key)::int as uniques from station_plays where station_id = ${String(st.id)}::uuid`) as Row[];
      uniques = Number(totalRows[0]?.uniques || 0);
    }
    return json({
      profile: { id: String(profile.id), displayName: String(profile.display_name || ''), handle: String(profile.handle || ''), hasStation: Boolean(profile.has_station), stationName: profile.station_name ? String(profile.station_name) : null, createdAt: profile.created_at ? new Date(profile.created_at).toISOString() : null },
      station: st ? { id: String(st.id), name: String(st.name || ''), host: String(st.host_name || ''), genre: String(st.genre || ''), isLive: Boolean(st.is_live), listeners: Number(st.listeners || 0), currentTrack: st.current_track ? String(st.current_track) : null } : null,
      stats: { plays: charts.totalPlays, listeners: st ? Number(st.listeners || 0) : 0, uniqueListeners: uniques, topTracks: charts.topTracks.slice(0, 10), topArtists: charts.topArtists.slice(0, 10), recent },
    });
  }

  // Everything below needs a session (only the newest active session row is valid).
  const uid = await sessionUser(sql, req, env);

  // Relay access: only the account that owns this station handle may publish or set its visual.
  if (path === '/station-relay-access' && m === 'GET') {
    const station = normalizeIdentity(url.searchParams.get('station'), 80);
    if (!station) throw new HttpError(400, 'Missing station.');
    const rows = (await sql`select id from stations
      where owner_id = ${uid} and lower(coalesce(nullif(relay_key, ''), host_name)) = ${station} limit 1`) as Row[];
    if (!rows[0]) throw new HttpError(403, 'You do not own this station.', 'not_station_owner');
    return json({ allowed: true, stationId: String(rows[0].id) });
  }

  if (path === '/account' && m === 'GET') return json({ user: await readAccount(sql, uid, url.origin) });

  if (path === '/account' && m === 'PATCH') {
    const b = await readBody<{ profile?: Row; stream?: Row; billing?: Row }>(req);
    const patchError = validateAccountPatch(b);
    if (patchError) throw new HttpError(400, patchError);
    const p = b.profile;
    if (p) {
      if (p.hasStation === true) {
        if (!hostingReady) throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
        await requireHostingApproval(sql, uid, HttpError);
      }
      if (p.email !== undefined) {
        const email = normalizeIdentity(p.email, 254);
        const clash = (await sql`select id from users where email = ${email} and id <> ${uid}`) as Row[];
        if (clash.length) throw new HttpError(409, 'That email is already in use.');
        await sql`update users set email = ${email} where id = ${uid}`;
        await sql`update profiles set email = ${email} where id = ${uid}`;
      }
      let nextHandle: string | null = null;
      if (p.handle !== undefined && p.handle !== null) {
        nextHandle = normalizeIdentity(p.handle, 40).replace(/^@+/, '');
        const clash = (await sql`select id from profiles where handle = ${nextHandle} and id <> ${uid}`) as Row[];
        if (clash.length) throw new HttpError(409, 'That handle is already taken.');
      }
      const displayName =
        p.displayName === undefined || p.displayName === null ? null : normalizeIdentity(p.displayName, 60, false).replace(/\s+/g, ' ');
      const stationName = 'stationName' in p && p.stationName !== null && p.stationName !== undefined
        ? normalizeIdentity(p.stationName, 120, false)
        : null;
      await sql`update profiles set
        display_name = coalesce(${displayName}, display_name),
        handle = coalesce(${nextHandle}, handle),
        has_station = coalesce(${p.hasStation ?? null}::boolean, has_station),
        station_name = case when ${'stationName' in p} then ${stationName} else station_name end
        where id = ${uid}`;
    }
    const s = b.stream;
    if (s) {
      const mount = s.mount === undefined || s.mount === null ? null : String(s.mount);
      const bitrate = s.bitrateKbps === undefined || s.bitrateKbps === null ? null : Number(s.bitrateKbps);
      const publicListenUrl = s.publicListenUrl === undefined || s.publicListenUrl === null ? null : String(s.publicListenUrl);
      const streamKey = s.streamKey === undefined || s.streamKey === null ? null : String(s.streamKey);
      const icecastHost = s.icecastHost === undefined || s.icecastHost === null ? null : String(s.icecastHost);
      const icecastPort = s.icecastPort === undefined || s.icecastPort === null ? null : Number(s.icecastPort);
      await sql`update stream_settings set
        mount = coalesce(${mount}, mount),
        bitrate_kbps = coalesce(${bitrate}::int, bitrate_kbps),
        public_listen_url = coalesce(${publicListenUrl}, public_listen_url),
        stream_key = coalesce(${streamKey}, stream_key),
        icecast_host = coalesce(${icecastHost}, icecast_host),
        icecast_port = coalesce(${icecastPort}::int, icecast_port)
        where user_id = ${uid}`;
    }
    const bl = b.billing;
    if (bl) {
      const planId = bl.planId === undefined || bl.planId === null ? null : String(bl.planId);
      if (planId) {
        // The server owns the plan label and status. FREQ does not take card
        // payments yet, so a client cannot set a card number or a paid state.
        const label = PLAN_LABELS[planId] ?? planId;
        const status = planId === 'free' ? 'active' : 'trialing';
        await sql`update billing set
          plan_id = ${planId},
          plan_label = ${label},
          status = ${status},
          renews_at = null,
          payment_method_last4 = null
          where user_id = ${uid}`;
      }
    }
    return json({ user: await readAccount(sql, uid, url.origin) });
  }

  // Create, rename, select and remove channels (up to three per account).
  if (path === '/channels' || path.startsWith('/channels/')) {
    if (!schemaReady) throw new HttpError(503, 'Channel setup is not ready yet. Try again in a moment.');
    const pRows = (await sql`select handle, display_name, station_name, active_channel_id from profiles where id = ${uid}`) as Row[];
    const profile = pRows[0];
    if (!profile) throw new HttpError(404, 'Account not found');
    const handle = String(profile.handle || 'station').trim().toLowerCase();

    if (path === '/channels' && m === 'GET') {
      const list = await listChannels(sql, uid);
      return json({ channels: list.channels, activeChannelId: list.activeChannelId, maxChannels: MAX_CHANNELS });
    }

    // Only approved hosts may rename, select or remove a station.
    if (!(path === '/channels' && m === 'POST')) {
      if (!hostingReady) throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
      await requireHostingApproval(sql, uid, HttpError);
    }

    if (path === '/channels' && m === 'POST') {
      // Only approved hosts may create a station.
      if (!hostingReady) throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
      await requireHostingApproval(sql, uid, HttpError);
      const b = await readBody<{ name?: string; genre?: string; description?: string; host?: string }>(req);
      const list = await listChannels(sql, uid);
      if (list.rows.length >= MAX_CHANNELS) {
        throw new HttpError(409, `You can have up to ${MAX_CHANNELS} channels. Rename one, or delete a channel to make room.`);
      }
      const used = new Set(list.rows.map((row) => Number(row.channel_slot || 1)));
      let slot = 1;
      while (used.has(slot) && slot <= MAX_CHANNELS) slot += 1;
      if (slot > MAX_CHANNELS) throw new HttpError(409, `You can have up to ${MAX_CHANNELS} channels.`);
      const name = (b.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60) || `Channel ${slot}`;
      const relayKey = await uniqueRelayKey(sql, channelRelayKey(handle, slot));
      const made = (await sql`
        insert into stations (owner_id, name, host_name, genre, description, is_live, listeners, relay_key, channel_slot, updated_at)
        values (${uid}, ${name}, ${(b.host ?? '').trim().slice(0, 40) || handle}, ${(b.genre ?? '').trim().slice(0, 60)}, ${(b.description ?? '').trim().slice(0, 400)}, false, 0, ${relayKey}, ${slot}, now())
        returning id`) as Row[];
      const id = String(made[0].id);
      const currentActive = list.activeChannelId || (list.rows.length ? null : id);
      await sql`update profiles set has_station = true, station_name = ${name},
        active_channel_id = ${currentActive ?? id}::uuid where id = ${uid}`;
      const next = await listChannels(sql, uid);
      return json({ channel: next.channels.find((c) => c.id === id) ?? null, channels: next.channels, activeChannelId: next.activeChannelId, maxChannels: MAX_CHANNELS }, 201);
    }

    const parts = path.split('/').filter(Boolean);
    const id = parts[1] || '';
    if (!UUID_RE.test(id)) throw new HttpError(404, 'Channel not found');
    const owned = (await sql`select id, name, host_name, genre, description, relay_key, channel_slot, is_live, listeners, current_track, artwork_url, updated_at
      from stations where id = ${id}::uuid and owner_id = ${uid}`) as Row[];
    const row = owned[0];
    if (!row) throw new HttpError(404, 'Channel not found');
    const action = parts[2] || '';

    if (path === `/channels/${id}` && m === 'PATCH') {
      const b = await readBody<{ name?: string; genre?: string; description?: string; host?: string }>(req);
      const name = b.name !== undefined ? (String(b.name).trim().replace(/\s+/g, ' ').slice(0, 60) || String(row.name)) : String(row.name);
      const host = b.host !== undefined ? (String(b.host).trim().slice(0, 40) || String(row.host_name)) : String(row.host_name);
      const genre = b.genre !== undefined ? String(b.genre).trim().slice(0, 60) : String(row.genre);
      const description = b.description !== undefined ? String(b.description).trim().slice(0, 400) : String(row.description);
      await sql`update stations set name = ${name}, host_name = ${host}, genre = ${genre}, description = ${description} where id = ${id}::uuid and owner_id = ${uid}`;
      await sql`update profiles set station_name = ${name} where id = ${uid} and (active_channel_id = ${id}::uuid or active_channel_id is null)`;
      const next = await listChannels(sql, uid);
      return json({ channel: next.channels.find((c) => c.id === id) ?? null, channels: next.channels, activeChannelId: next.activeChannelId, maxChannels: MAX_CHANNELS });
    }

    if (action === 'select' && m === 'POST') {
      await sql`update profiles set active_channel_id = ${id}::uuid, has_station = true, station_name = ${String(row.name)} where id = ${uid}`;
      const next = await listChannels(sql, uid);
      return json({ channel: next.channels.find((c) => c.id === id) ?? null, channels: next.channels, activeChannelId: next.activeChannelId, maxChannels: MAX_CHANNELS });
    }

    if (path === `/channels/${id}` && m === 'DELETE') {
      if (row.is_live) throw new HttpError(409, 'Go off air before you delete a channel.');
      await sql`delete from stations where id = ${id}::uuid and owner_id = ${uid}`;
      const remaining = await listChannels(sql, uid);
      if (profile.active_channel_id && String(profile.active_channel_id) === id) {
        await sql`update profiles set active_channel_id = ${remaining.activeChannelId}::uuid where id = ${uid}`;
      }
      await sql`update profiles set has_station = ${remaining.channels.length > 0}, station_name = ${remaining.channels.find((c) => c.id === remaining.activeChannelId)?.name ?? null} where id = ${uid}`;
      const next = await listChannels(sql, uid);
      return json({ ok: true, channels: next.channels, activeChannelId: next.activeChannelId, maxChannels: MAX_CHANNELS });
    }

    throw new HttpError(404, 'Not found');
  }

  // Listener rates the show (1 to 5 stars). One rating per listener per channel.
  if (path === '/station-rating' && m === 'POST') {
    if (!schemaReady) throw new HttpError(503, 'Ratings are not ready yet. Try again in a moment.');
    const b = await readBody<{ stationId?: string; rating?: number }>(req);
    const stationId = String(b.stationId || '').trim();
    const rating = Math.round(Number(b.rating));
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A station is required.');
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) throw new HttpError(400, 'Pick a rating from 1 to 5 stars.');
    const exists = (await sql`select 1 from stations where id = ${stationId}::uuid limit 1`) as Row[];
    if (!exists.length) throw new HttpError(404, 'Station not found');
    await sql`
      insert into station_ratings (station_id, user_id, rating)
      values (${stationId}::uuid, ${uid}, ${rating})
      on conflict (station_id, user_id) do update set rating = excluded.rating, updated_at = now()`;
    const sum = (await sql`select coalesce(avg(rating), 0)::float as average, count(*)::int as count from station_ratings where station_id = ${stationId}::uuid`) as Row[];
    return json({
      rating: {
        average: Math.round(Number(sum[0]?.average || 0) * 10) / 10,
        count: Number(sum[0]?.count || 0),
        myRating: rating,
      },
    });
  }

  // Follow / unfollow a channel. Followers are counted from real accounts.
  if (path === '/station-follow' && m === 'POST') {
    if (!schemaReady) throw new HttpError(503, 'Follows are not ready yet. Try again in a moment.');
    const b = await readBody<{ stationId?: string; follow?: boolean }>(req);
    const stationId = String(b.stationId || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A station is required.');
    const exists = (await sql`select 1 from stations where id = ${stationId}::uuid limit 1`) as Row[];
    if (!exists.length) throw new HttpError(404, 'Station not found');
    const follow = b.follow !== false;
    if (follow) {
      await sql`insert into station_follows (station_id, user_id) values (${stationId}::uuid, ${uid}) on conflict (station_id, user_id) do nothing`;
    } else {
      await sql`delete from station_follows where station_id = ${stationId}::uuid and user_id = ${uid}`;
    }
    const count = (await sql`select count(*)::int as count from station_follows where station_id = ${stationId}::uuid`) as Row[];
    return json({ followers: Number(count[0]?.count || 0), following: follow });
  }

  if (path === '/stations' && m === 'POST') {
    if (!schemaReady) throw new HttpError(503, 'Channels are not ready yet. Try again in a moment.');
    // Only approved hosts may create or keep a station.
    if (!hostingReady) throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
    await requireHostingApproval(sql, uid, HttpError);
    const b = await readBody<Row>(req);
    const has = (k: string) => k in b;
    const pRows = (await sql`select handle, display_name, station_name, active_channel_id from profiles where id = ${uid}`) as Row[];
    const profile = pRows[0];
    if (!profile) throw new HttpError(404, 'Account not found');
    const handle = String(profile.handle || 'station').trim().toLowerCase();
    let target = await pickOwnedChannel(sql, uid, b.channelId);
    if (!target && typeof b.channelId === 'string' && UUID_RE.test(b.channelId)) {
      throw new HttpError(404, 'Channel not found');
    }
    if (!target) {
      // First publish from Studio or the old site flow: create channel 1 on the fly.
      const list = await listChannels(sql, uid);
      if (list.rows.length >= MAX_CHANNELS) {
        throw new HttpError(409, `You can have up to ${MAX_CHANNELS} channels. Pick one in Studio first.`);
      }
      const slot = 1;
      const relayKey = await uniqueRelayKey(sql, channelRelayKey(handle, slot));
      const name = String(b.name ?? '').trim().slice(0, 60) || String(profile.station_name || '').trim() || `${handle}'s channel`;
      const host = String(b.host ?? '').trim().slice(0, 40) || handle;
      const made = (await sql`
        insert into stations (owner_id, name, host_name, genre, description, is_live, listeners, relay_key, channel_slot, updated_at)
        values (${uid}, ${name}, ${host}, ${String(b.genre ?? '').trim().slice(0, 60)}, ${String(b.description ?? '').trim().slice(0, 400)}, false, 0, ${relayKey}, ${slot}, now())
        returning id`) as Row[];
      await sql`update profiles set active_channel_id = coalesce(active_channel_id, ${String(made[0].id)}::uuid), has_station = true, station_name = ${name} where id = ${uid}`;
      target = ((await sql`select id, name, host_name, genre, description, relay_key, channel_slot, is_live, listeners, current_track, listen_url, show_title, show_description, artwork_url from stations where id = ${String(made[0].id)}::uuid`) as Row[])[0];
    }
    const targetId = String(target.id);
    const name = has('name') ? String(b.name ?? '').trim().slice(0, 80) || String(target.name) : String(target.name);
    const host = has('host') ? String(b.host ?? '').trim().slice(0, 40) || String(target.host_name) : String(target.host_name);
    const genre = has('genre') ? String(b.genre ?? '').trim().slice(0, 80) : String(target.genre || '');
    const description = has('description') ? String(b.description ?? '').trim().slice(0, 600) : String(target.description || '');
    const isLive = has('isLive') ? Boolean(b.isLive) : Boolean(target.is_live);
    const listeners = isLive ? (has('listeners') ? Math.max(0, Math.floor(Number(b.listeners) || 0)) : Number(target.listeners) || 0) : 0;
    const currentTrack = has('currentTrack') ? (typeof b.currentTrack === 'string' && b.currentTrack.trim() ? b.currentTrack.trim().slice(0, 180) : null) : target.current_track;
    const listenUrl = has('listenUrl') ? (typeof b.listenUrl === 'string' && b.listenUrl.trim() ? b.listenUrl.trim() : null) : target.listen_url;
    const showTitle = has('showTitle') ? (b.showTitle ? String(b.showTitle).slice(0, 120) : null) : target.show_title;
    const showDescription = has('showDescription') ? (b.showDescription ? String(b.showDescription).slice(0, 600) : null) : target.show_description;
    const artworkUrl = has('artworkUrl') ? (b.artworkUrl ? String(b.artworkUrl) : null) : target.artwork_url;
    const breakdownJson = has('liveBreakdown') && b.liveBreakdown ? JSON.stringify(normalizeLiveBreakdown(b.liveBreakdown)) : null;
    await sql`
      update stations set
        name = ${name}, host_name = ${host}, genre = ${genre}, description = ${description},
        is_live = ${isLive}, listeners = ${listeners}, current_track = ${currentTrack}, listen_url = ${listenUrl},
        show_title = ${showTitle}, show_description = ${showDescription}, artwork_url = ${artworkUrl},
        live_breakdown = coalesce(${breakdownJson}::jsonb, live_breakdown),
        updated_at = now()
      where id = ${targetId}::uuid and owner_id = ${uid}`;
    if (isLive) {
      await sql`update stations set is_live = false, listeners = 0 where owner_id = ${uid} and id <> ${targetId}::uuid and is_live`;
    }
    await sql`update profiles set has_station = true, station_name = ${name} where id = ${uid}`;
    // Every new song Studio publishes is a real listening-history row (deduped).
    if (typeof b.currentTrack === 'string' && b.currentTrack.trim()) {
      try {
        if (await ensureHistory(sql)) {
          await addPlay(sql, {
            stationId: targetId,
            stationName: name,
            hostName: host,
            trackTitle: b.currentTrack,
            listenerKey: 'studio',
          });
        }
      } catch { /* a history hiccup must never block a station update */ }
    }
    const relayKey = String(target.relay_key || target.host_name || handle).trim().toLowerCase();
    return json({ ok: true, channelId: targetId, relayKey });
  }

  // Studio heartbeat while on air. Keeps the picked channel live in GET /stations.
  if (path === '/stations/heartbeat' && m === 'POST') {
    if (!hostingReady) throw new HttpError(503, 'Hosting approvals are starting. Try again in a moment.', 'hosting_unavailable');
    await requireHostingApproval(sql, uid, HttpError);
    const b = await readBody<{ channelId?: string }>(req).catch(() => ({} as { channelId?: string }));
    const target = schemaReady ? await pickOwnedChannel(sql, uid, b.channelId) : null;
    if (target) {
      await sql`update stations set updated_at = now(), is_live = true where id = ${String(target.id)}::uuid and owner_id = ${uid} and listen_url is not null`;
    } else {
      await sql`update stations set updated_at = now(), is_live = true where owner_id = ${uid} and listen_url is not null`;
    }
    return json({ ok: true });
  }

  if (path === '/staff') {
    const rank = await staffRank(sql, uid);
    const handle = url.searchParams.get('handle');
    if (m === 'GET' && handle !== null) {
      if (rank < RANK.manager) throw new HttpError(403, 'Insufficient staff rank to look up users');
      const h = handle.trim().replace(/^@+|@+$/g, '').toLowerCase();
      const rows = (await sql`select id from profiles where handle = ${h}`) as Row[];
      return json({ userId: rows[0]?.id ?? null });
    }
    if (m === 'GET') {
      if (rank < 1) throw new HttpError(403, 'Staff only');
      const rows = (await sql`
        select m.user_id, m.role, m.title, m.assigned_at, p.display_name, p.handle, p.email
        from staff_members m left join profiles p on p.id = m.user_id`) as Row[];
      return json({
        roster: rows.map((r) => ({
          userId: r.user_id, role: r.role, title: r.title ?? undefined, assignedAt: r.assigned_at,
          displayName: r.display_name ?? 'Unknown', handle: r.handle ?? 'unknown', email: r.email ?? '',
        })),
      });
    }
    if (m === 'POST') {
      const b = await readBody<{ userId?: string; role?: string; title?: string; notes?: string }>(req);
      const roleKey = typeof b.role === 'string' ? b.role : '';
      const target = roleKey && Object.hasOwn(RANK, roleKey) ? RANK[roleKey] : 0;
      const targetUserId = typeof b.userId === 'string' ? b.userId.trim() : '';
      if (!target || !UUID_RE.test(targetUserId)) throw new HttpError(400, 'userId and a valid role are required');
      if (rank === RANK.founder) {
        if (roleKey === 'founder') throw new HttpError(403, 'Assign founder in SQL only');
      } else {
        if (rank < RANK.manager) throw new HttpError(403, 'Insufficient staff rank to assign roles');
        if (target >= rank) throw new HttpError(403, 'Cannot assign a role equal to or above your own');
      }
      const exists = (await sql`select 1 from profiles where id = ${targetUserId}::uuid`) as Row[];
      if (!exists.length) throw new HttpError(404, 'Target user has no profile');
      const title = typeof b.title === 'string' ? b.title.slice(0, 80) : null;
      const notes = typeof b.notes === 'string' ? b.notes.slice(0, 500) : null;
      await sql`
        insert into staff_members (user_id, role, title, assigned_by, notes)
        values (${targetUserId}::uuid, ${roleKey}::staff_role, ${title}, ${uid}, ${notes})
        on conflict (user_id) do update set role = excluded.role,
          title = coalesce(excluded.title, staff_members.title), assigned_by = excluded.assigned_by,
          assigned_at = now(), notes = coalesce(excluded.notes, staff_members.notes)`;
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      const target = (url.searchParams.get('userId') || '').trim();
      if (!UUID_RE.test(target)) throw new HttpError(400, 'A valid userId is required');
      const rows = (await sql`select role from staff_members where user_id = ${target}::uuid`) as Row[];
      if (!rows[0]) return json({ ok: true });
      if (rank !== RANK.founder) {
        if (rank < RANK.manager) throw new HttpError(403, 'Insufficient staff rank to revoke roles');
        const targetRole = String(rows[0].role || '');
        const targetRank = targetRole && Object.hasOwn(RANK, targetRole) ? RANK[targetRole] : 0;
        if (targetRank >= rank) throw new HttpError(403, 'Cannot revoke a role equal to or above your own');
      }
      await sql`delete from staff_members where user_id = ${target}::uuid`;
      return json({ ok: true });
    }
  }

  throw new HttpError(404, 'Not found');
}

export const onRequest = async ({ request, env }: Ctx): Promise<Response> => {
  const cors = {
    'Access-Control-Allow-Origin': env.CORS_ORIGIN || '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  let res: Response;
  try {
    res = await handle(request, env);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    const message = e instanceof HttpError ? e.message : 'Server error';
    const code = e instanceof HttpError ? e.code : undefined;
    if (!(e instanceof HttpError)) console.error('api error', e instanceof Error ? e.message : 'unknown');
    res = json(code ? { error: message, code } : { error: message }, status);
  }
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
};
