/**
 * Channel team API: account invites, roles, deck positions, handover and host history.
 * Imported by functions/api/[[path]].ts. Tables are created automatically when missing.
 */
import {
  normalizeCohostSnapshot,
  normalizeCohostRole,
  normalizeChatText,
  type DriverInfo,
} from '../../shared/cohost.ts';
import {
  buildActionEntry,
  mapChatRow,
  validateCommand,
  type StationChatMessage,
} from '../../shared/cohost.ts';
import {
  canRespondToInvite,
  canTeamRunCommand,
  deckLockError,
  describeHandover,
  normalizeInviteRole,
  normalizeTeamRole,
  normalizeUsername,
  onAirName,
  roleAbilities,
  teamCan,
  teamRoleLabel,
  validateDeckPositions,
  validateInviteUsername,
  type DeckHolders,
  type InviteRole,
  type InviteStatus,
  type TeamRole,
} from '../../shared/channelTeam.ts';
import type { CohostStateSnapshot } from '../../shared/cohost.ts';
import { publicStreamUrl } from '../../shared/publicLinks.ts';

type Row = Record<string, any>;
type Sql = any;

export type TeamApiDeps = {
  req: Request;
  env: { JWT_SECRET: string; DATABASE_URL?: string; CORS_ORIGIN?: string };
  sql: Sql;
  url: URL;
  path: string;
  method: string;
  sessionUser: (req: Request, env: any) => Promise<string>;
  json: (data: unknown, status?: number) => Response;
  readBody: <T>(req: Request) => Promise<T>;
  HttpError: new (status: number, msg: string, code?: string) => Error;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let teamSchemaReady = false;

/** Make sure channel team tables exist once per isolate. Safe if tables already exist. */
export async function ensureTeamSchema(sql: Sql): Promise<boolean> {
  if (teamSchemaReady) return true;
  try {
    await sql`create table if not exists channel_team_members (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid not null references profiles(id) on delete cascade,
      role text not null check (role in ('dj', 'producer', 'moderator')),
      commands_allowed boolean not null default false,
      invited_by uuid,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(),
      unique (station_id, user_id)
    )`;
    await sql`create index if not exists channel_team_members_station_idx on channel_team_members(station_id)`;
    await sql`create index if not exists channel_team_members_user_idx on channel_team_members(user_id)`;
    await sql`create table if not exists channel_team_invites (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      user_id uuid not null references profiles(id) on delete cascade,
      invited_by uuid not null references profiles(id) on delete cascade,
      role text not null check (role in ('dj', 'producer', 'moderator')),
      commands_allowed boolean not null default false,
      status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
      created_at timestamptz not null default now(),
      responded_at timestamptz
    )`;
    await sql`create index if not exists channel_team_invites_station_idx on channel_team_invites(station_id, status, created_at desc)`;
    await sql`create index if not exists channel_team_invites_user_idx on channel_team_invites(user_id, status, created_at desc)`;
    await sql`create unique index if not exists channel_team_invites_pending_idx on channel_team_invites(station_id, user_id) where status = 'pending'`;
    await sql`create table if not exists channel_live_sessions (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      live boolean not null default false,
      started_by uuid,
      started_at timestamptz,
      ended_at timestamptz,
      deck_a_user_id uuid,
      deck_b_user_id uuid,
      updated_by uuid,
      updated_at timestamptz not null default now(),
      created_at timestamptz not null default now()
    )`;
    await sql`create unique index if not exists channel_live_sessions_active_idx on channel_live_sessions(station_id) where ended_at is null`;
    await sql`create table if not exists channel_host_history (
      id uuid primary key default gen_random_uuid(),
      station_id uuid not null references stations(id) on delete cascade,
      session_id uuid references channel_live_sessions(id) on delete set null,
      user_id uuid,
      display_name text not null default '',
      role text not null default '',
      deck text not null default '',
      started_at timestamptz not null default now(),
      ended_at timestamptz,
      created_at timestamptz not null default now()
    )`;
    await sql`create index if not exists channel_host_history_station_idx on channel_host_history(station_id, started_at desc)`;
    teamSchemaReady = true;
    return true;
  } catch (e) {
    console.error('channel team schema', e instanceof Error ? e.message : 'failed');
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

async function readProfileRow(sql: Sql, uid: string): Promise<Row | null> {
  const rows = (await sql`select id, email, display_name, handle from profiles where id = ${uid}`) as Row[];
  return rows[0] ?? null;
}

async function readStationRow(sql: Sql, stationId: string): Promise<Row | null> {
  if (!UUID_RE.test(stationId)) return null;
  const rows = (await sql`
    select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
           artwork_url, relay_key, channel_slot, updated_at
    from stations where id = ${stationId}::uuid`) as Row[];
  return rows[0] ?? null;
}

async function readStateRow(sql: Sql, stationId: string): Promise<Row | null> {
  try {
    const rows = (await sql`select station_id, state, revision, driver, studio_online_at, studio_window_closed, updated_at
      from station_cohost_state where station_id = ${stationId}::uuid`) as Row[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

function studioOnline(row: Row | null): boolean {
  if (!row?.studio_online_at) return false;
  const at = Date.parse(String(row.studio_online_at));
  return Number.isFinite(at) && Date.now() - at < 8000;
}

async function listMessages(sql: Sql, stationId: string, limit = 80): Promise<StationChatMessage[]> {
  const rows = (await sql`select id, station_id, user_id, author_key, author_name, body, kind, created_at, deleted_at, deleted_by, deleted_by_name
    from station_chat_messages where station_id = ${stationId}::uuid order by created_at desc, id desc limit ${limit}`) as Row[];
  return rows.reverse().map((row) => mapChatRow(row));
}

async function logTeamAction(
  sql: Sql,
  input: {
    stationId: string;
    actorUserId?: string | null;
    actorName?: string | null;
    actorRole?: string | null;
    action: string;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  const entry = buildActionEntry(input);
  try {
    await sql`insert into station_cohost_actions (station_id, actor_user_id, actor_name, actor_role, action, detail)
      values (${entry.stationId}::uuid, ${entry.actorUserId}, ${entry.actorName}, ${entry.actorRole}, ${entry.action}, ${JSON.stringify(entry.detail)}::jsonb)`;
  } catch {
    /* the action log is optional */
  }
}

async function addChatNotice(sql: Sql, stationId: string, userId: string, authorName: string, text: string): Promise<void> {
  const body = normalizeChatText(text, 300);
  if (!body) return;
  try {
    await sql`insert into station_chat_messages (station_id, user_id, author_key, author_name, body, kind)
      values (${stationId}::uuid, ${userId}::uuid, ${`user:${userId}`}, ${authorName}, ${body}, 'host')`;
  } catch {
    /* chat notice is optional */
  }
}

function mapInvite(row: Row) {
  const role = normalizeInviteRole(row.role) ?? 'producer';
  return {
    id: String(row.id),
    stationId: String(row.station_id),
    userId: String(row.user_id),
    username: row.target_handle ? String(row.target_handle) : String(row.handle || ''),
    displayName: String(row.target_name || row.display_name || 'FREQ user'),
    handle: String(row.target_handle ?? row.handle ?? ''),
    role,
    roleLabel: teamRoleLabel(role),
    commandsAllowed: Boolean(row.commands_allowed),
    status: (row.status === 'accepted' || row.status === 'declined' ? row.status : 'pending') as InviteStatus,
    invitedBy: String(row.invited_by_name || 'the station owner'),
    stationName: row.station_name ? String(row.station_name) : undefined,
    createdAt: iso(row.created_at),
    respondedAt: iso(row.responded_at),
  };
}

function mapMember(row: Row) {
  const role = normalizeTeamRole(row.role) ?? 'producer';
  return {
    userId: String(row.user_id),
    displayName: String(row.display_name || row.handle || 'Someone'),
    handle: String(row.handle || ''),
    role,
    roleLabel: teamRoleLabel(role),
    commandsAllowed: Boolean(row.commands_allowed),
    isOwner: false,
    joinedAt: iso(row.created_at),
  };
}

function mapOwnerMember(row: Row) {
  return {
    userId: String(row.id),
    displayName: String(row.display_name || row.handle || 'Someone'),
    handle: String(row.handle || ''),
    role: 'owner' as TeamRole,
    roleLabel: teamRoleLabel('owner'),
    commandsAllowed: true,
    isOwner: true,
    joinedAt: null,
  };
}

async function readActiveSession(sql: Sql, stationId: string): Promise<Row | null> {
  try {
    const rows = (await sql`select id, station_id, live, started_by, started_at, ended_at, deck_a_user_id, deck_b_user_id,
        updated_by, updated_at, created_at
      from channel_live_sessions where station_id = ${stationId}::uuid and ended_at is null
      order by created_at desc limit 1`) as Row[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

async function ensureActiveSession(sql: Sql, stationId: string, uid: string): Promise<Row> {
  const existing = await readActiveSession(sql, stationId);
  if (existing) return existing;
  await sql`insert into channel_live_sessions (station_id, live, updated_by)
    values (${stationId}::uuid, false, ${uid}::uuid)
    on conflict do nothing`;
  const next = await readActiveSession(sql, stationId);
  if (next) return next;
  throw new Error('Could not open a live session for this channel.');
}

async function holderProfile(sql: Sql, userId: string | null | undefined): Promise<{ userId: string; name: string } | null> {
  const id = String(userId ?? '').trim();
  if (!id || !UUID_RE.test(id)) return null;
  const rows = (await sql`select id, display_name, handle from profiles where id = ${id}`) as Row[];
  const row = rows[0];
  if (!row) return null;
  return { userId: String(row.id), name: String(row.display_name || row.handle || 'Someone') };
}

async function deckHolderViews(sql: Sql, session: Row | null): Promise<{ A: { userId: string; name: string } | null; B: { userId: string; name: string } | null }> {
  const a = session?.deck_a_user_id ? await holderProfile(sql, String(session.deck_a_user_id)) : null;
  const b = session?.deck_b_user_id ? await holderProfile(sql, String(session.deck_b_user_id)) : null;
  return { A: a, B: b };
}

async function readMembers(sql: Sql, station: Row): Promise<Row[]> {
  const rows = (await sql`select m.id, m.station_id, m.user_id, m.role, m.commands_allowed, m.created_at,
      p.display_name, p.handle
    from channel_team_members m join profiles p on p.id = m.user_id
    where m.station_id = ${String(station.id)}::uuid
    order by m.created_at asc`) as Row[];
  return rows;
}

async function readMembership(sql: Sql, station: Row, uid: string): Promise<{ role: TeamRole; commandsAllowed: boolean; displayName: string; handle: string } | null> {
  const profile = (await readProfileRow(sql, uid)) ?? { display_name: '', handle: '' };
  if (String(station.owner_id) === uid) {
    return {
      role: 'owner',
      commandsAllowed: true,
      displayName: String(profile.display_name || profile.handle || 'Someone'),
      handle: String(profile.handle || ''),
    };
  }
  const rows = (await sql`select role, commands_allowed from channel_team_members
    where station_id = ${String(station.id)}::uuid and user_id = ${uid}::uuid limit 1`) as Row[];
  const row = rows[0];
  if (!row) return null;
  const role = normalizeTeamRole(row.role);
  if (!role) return null;
  return {
    role,
    commandsAllowed: Boolean(row.commands_allowed),
    displayName: String(profile.display_name || profile.handle || 'Someone'),
    handle: String(profile.handle || ''),
  };
}

async function requireTeamAccess(deps: TeamApiDeps, stationIdRaw: unknown): Promise<{
  uid: string;
  profile: Row;
  station: Row;
  membership: { role: TeamRole; commandsAllowed: boolean; displayName: string; handle: string };
}> {
  const { req, env, sql, HttpError } = deps;
  const stationId = String(stationIdRaw ?? '').trim();
  if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
  const uid = await deps.sessionUser(req, env);
  const station = await readStationRow(sql, stationId);
  if (!station) throw new HttpError(404, 'Channel not found.');
  const membership = await readMembership(sql, station, uid);
  if (!membership) throw new HttpError(403, 'You are not on this channel team.', 'not_team_member');
  const profile = (await readProfileRow(sql, uid)) ?? { id: uid, display_name: membership.displayName, handle: membership.handle };
  return { uid, profile, station, membership };
}

async function requireTeamOwner(deps: TeamApiDeps, stationIdRaw: unknown): Promise<{ uid: string; profile: Row; station: Row }> {
  const { req, env, sql, HttpError } = deps;
  const stationId = String(stationIdRaw ?? '').trim();
  if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
  const uid = await deps.sessionUser(req, env);
  const station = await readStationRow(sql, stationId);
  if (!station) throw new HttpError(404, 'Channel not found.');
  if (String(station.owner_id) !== uid) throw new HttpError(403, 'Only the channel owner can manage the team and decks.', 'owner_only');
  const profile = (await readProfileRow(sql, uid)) ?? { id: uid, display_name: '', handle: '' };
  return { uid, profile, station };
}

async function closeOpenHostHistory(sql: Sql, stationId: string): Promise<void> {
  try {
    await sql`update channel_host_history set ended_at = now()
      where station_id = ${stationId}::uuid and ended_at is null`;
  } catch { /* optional */ }
}

async function recordCurrentHostHistory(sql: Sql, station: Row, session: Row | null, startedAt = new Date()): Promise<void> {
  await closeOpenHostHistory(sql, String(station.id));
  const holders = await deckHolderViews(sql, session);
  const rows: Array<{ userId: string | null; name: string; role: string; deck: string }> = [];
  const a = holders.A;
  const b = holders.B;
  if (a && b && a.userId === b.userId) {
    rows.push({ userId: a.userId, name: a.name, role: a.userId === String(station.owner_id) ? 'owner' : 'dj', deck: 'A,B' });
  } else {
    if (a) rows.push({ userId: a.userId, name: a.name, role: a.userId === String(station.owner_id) ? 'owner' : 'dj', deck: 'A' });
    if (b) rows.push({ userId: b.userId, name: b.name, role: b.userId === String(station.owner_id) ? 'owner' : 'dj', deck: 'B' });
  }
  if (rows.length === 0) {
    rows.push({ userId: null, name: String(station.name || 'FREQ channel'), role: 'channel', deck: '' });
  }
  const at = startedAt.toISOString();
  for (const row of rows) {
    try {
      await sql`insert into channel_host_history (station_id, session_id, user_id, display_name, role, deck, started_at)
        values (${String(station.id)}::uuid, ${session?.id ? String(session.id) : null}, ${row.userId}, ${row.name}, ${row.role}, ${row.deck}, ${at}::timestamptz)`;
    } catch { /* history must not block the show */ }
  }
}

async function markTeamLive(sql: Sql, station: Row, session: Row | null, actorUid: string, live: boolean): Promise<Row | null> {
  if (live) {
    const active = session ?? (await ensureActiveSession(sql, String(station.id), actorUid));
    const rows = (await sql`update channel_live_sessions
      set live = true, started_at = coalesce(started_at, now()), started_by = coalesce(started_by, ${actorUid}::uuid),
          updated_by = ${actorUid}::uuid, updated_at = now()
      where id = ${String(active.id)}::uuid
      returning *`) as Row[];
    const next = rows[0] ?? active;
    await recordCurrentHostHistory(sql, station, next, new Date());
    return next;
  }
  await closeOpenHostHistory(sql, String(station.id));
  if (session?.id) {
    const rows = (await sql`update channel_live_sessions
      set live = false, ended_at = now(), updated_by = ${actorUid}::uuid, updated_at = now()
      where id = ${String(session.id)}::uuid
      returning *`) as Row[];
    return rows[0] ?? session;
  }
  return null;
}

/** Public on-air and deck-holder fields for GET /stations and the station page. */
export async function teamPublicFieldsForStation(
  sql: Sql,
  stationId: string,
  stationName: string,
): Promise<{
  on_air_name: string | null;
  deck_a_holder_id: string | null;
  deck_a_holder_name: string | null;
  deck_b_holder_id: string | null;
  deck_b_holder_name: string | null;
  team_live: boolean;
}> {
  const empty = {
    on_air_name: null as string | null,
    deck_a_holder_id: null as string | null,
    deck_a_holder_name: null as string | null,
    deck_b_holder_id: null as string | null,
    deck_b_holder_name: null as string | null,
    team_live: false,
  };
  try {
    const session = await readActiveSession(sql, stationId);
    if (!session) return empty;
    const holders = await deckHolderViews(sql, session);
    let driverName = '';
    if (!holders.A && !holders.B) {
      try {
        const driverRows = (await sql`select driver from station_cohost_state where station_id = ${stationId}::uuid limit 1`) as Row[];
        const driver = parseJsonb<{ name?: string } | null>(driverRows[0]?.driver, null);
        driverName = String(driver?.name || '').trim();
      } catch { /* driver is optional */ }
      if (!driverName) {
        try {
          const ownerRows = (await sql`select p.display_name, p.handle from stations s join profiles p on p.id = s.owner_id where s.id = ${stationId}::uuid limit 1`) as Row[];
          driverName = String(ownerRows[0]?.display_name || ownerRows[0]?.handle || '').trim();
        } catch { /* owner name is optional */ }
      }
    }
    return {
      on_air_name: onAirName({ stationName, deckA: holders.A, deckB: holders.B, driverName }),
      deck_a_holder_id: holders.A?.userId ?? null,
      deck_a_holder_name: holders.A?.name ?? null,
      deck_b_holder_id: holders.B?.userId ?? null,
      deck_b_holder_name: holders.B?.name ?? null,
      team_live: Boolean(session.live),
    };
  } catch {
    return empty;
  }
}

/** R3: batched version for GET /stations. Four queries for the whole live
 *  catalog instead of several queries per station. */
export interface TeamPublicFields {
  on_air_name: string | null;
  deck_a_holder_id: string | null;
  deck_a_holder_name: string | null;
  deck_b_holder_id: string | null;
  deck_b_holder_name: string | null;
  team_live: boolean;
}

export async function teamPublicFieldsForStations(
  sql: Sql,
  stations: Array<{ id: string; name: string }>,
): Promise<Map<string, TeamPublicFields>> {
  const empty = (): TeamPublicFields => ({
    on_air_name: null,
    deck_a_holder_id: null,
    deck_a_holder_name: null,
    deck_b_holder_id: null,
    deck_b_holder_name: null,
    team_live: false,
  });
  const result = new Map<string, TeamPublicFields>();
  const ids = stations.map((st) => String(st.id)).filter((id) => UUID_RE.test(id));
  if (!ids.length) return result;
  try {
    const idJson = JSON.stringify(ids);
    const sessionRows = (await sql`
      select distinct on (station_id) station_id, id, live, deck_a_user_id, deck_b_user_id, created_at
      from channel_live_sessions
      where ended_at is null
        and station_id in (select value::uuid from jsonb_array_elements_text(${idJson}::jsonb))
      order by station_id, created_at desc`) as Row[];
    const sessions = new Map<string, Row>();
    const holderIds = new Set<string>();
    for (const row of sessionRows) {
      const sid = String(row.station_id);
      if (!sessions.has(sid)) sessions.set(sid, row);
      for (const key of ['deck_a_user_id', 'deck_b_user_id']) {
        const value = String(row[key] || '');
        if (UUID_RE.test(value)) holderIds.add(value);
      }
    }
    const profiles = new Map<string, string>();
    if (holderIds.size) {
      const profileJson = JSON.stringify([...holderIds]);
      const profileRows = (await sql`
        select id, display_name, handle from profiles
        where id in (select value::uuid from jsonb_array_elements_text(${profileJson}::jsonb))`) as Row[];
      for (const row of profileRows) {
        profiles.set(String(row.id), String(row.display_name || row.handle || 'Someone'));
      }
    }
    const ownerRows = (await sql`
      select s.id as station_id, p.display_name, p.handle
      from stations s join profiles p on p.id = s.owner_id
      where s.id in (select value::uuid from jsonb_array_elements_text(${idJson}::jsonb))`) as Row[];
    const ownerNames = new Map<string, string>();
    for (const row of ownerRows) {
      ownerNames.set(String(row.station_id), String(row.display_name || row.handle || '').trim());
    }
    const driverRows = (await sql`
      select station_id, driver from station_cohost_state
      where station_id in (select value::uuid from jsonb_array_elements_text(${idJson}::jsonb))`) as Row[];
    const driverNames = new Map<string, string>();
    for (const row of driverRows) {
      const driver = parseJsonb<{ name?: string } | null>(row.driver, null);
      driverNames.set(String(row.station_id), String(driver?.name || '').trim());
    }
    for (const st of stations) {
      const sid = String(st.id);
      const session = sessions.get(sid);
      if (!session) {
        result.set(sid, empty());
        continue;
      }
      const toHolder = (value: unknown) => {
        const id = String(value || '');
        if (!UUID_RE.test(id) || !profiles.has(id)) return null;
        return { userId: id, name: profiles.get(id) || 'Someone' };
      };
      const A = toHolder(session.deck_a_user_id);
      const B = toHolder(session.deck_b_user_id);
      const driverName = !A && !B ? (driverNames.get(sid) || ownerNames.get(sid) || '') : '';
      result.set(sid, {
        on_air_name: onAirName({ stationName: st.name, deckA: A, deckB: B, driverName }),
        deck_a_holder_id: A?.userId ?? null,
        deck_a_holder_name: A?.name ?? null,
        deck_b_holder_id: B?.userId ?? null,
        deck_b_holder_name: B?.name ?? null,
        team_live: Boolean(session.live),
      });
    }
    return result;
  } catch {
    return result;
  }
}

/** Team role for a signed-in user on a channel (used by song request moderation). */
export async function teamPermissionFor(
  sql: Sql,
  stationId: string,
  userId: string,
): Promise<{ role: TeamRole; commandsAllowed: boolean } | null> {
  try {
    const rows = (await sql`select s.owner_id, m.role, m.commands_allowed
      from stations s left join channel_team_members m on m.station_id = s.id and m.user_id = ${userId}::uuid
      where s.id = ${stationId}::uuid limit 1`) as Row[];
    const row = rows[0];
    if (!row) return null;
    if (String(row.owner_id) === userId) return { role: 'owner', commandsAllowed: true };
    const role = normalizeTeamRole(row.role);
    if (!role) return null;
    return { role, commandsAllowed: Boolean(row.commands_allowed) };
  } catch {
    return null;
  }
}

/** Deck lock error for a team member command. Old co-host tokens without a team role skip this. */
export async function teamDeckLockError(
  sql: Sql,
  stationId: string,
  userId: string,
  kind: string,
  payload: Record<string, unknown>,
): Promise<string | null> {
  try {
    const permission = await teamPermissionFor(sql, stationId, userId);
    if (!permission) return null;
    if (permission.role !== 'owner' && permission.role !== 'dj') return null;
    const session = await readActiveSession(sql, stationId);
    if (!session) return null;
    return deckLockError({
      role: permission.role,
      userId,
      kind,
      payload,
      holders: {
        deckAUserId: session.deck_a_user_id ? String(session.deck_a_user_id) : null,
        deckBUserId: session.deck_b_user_id ? String(session.deck_b_user_id) : null,
      },
    });
  } catch {
    return null;
  }
}

/** Mark go-live/off-air from the browser desk controller (owner or DJ). */
export async function teamLiveNotice(
  sql: Sql,
  stationId: string,
  userId: string,
  live: boolean,
): Promise<void> {
  try {
    const permission = await teamPermissionFor(sql, stationId, userId);
    if (!permission || !teamCan(permission.role, live ? 'go_live' : 'go_live', { commandsAllowed: permission.commandsAllowed })) return;
    const station = await readStationRow(sql, stationId);
    if (!station) return;
    const session = await readActiveSession(sql, stationId);
    await markTeamLive(sql, station, session, userId, live);
  } catch { /* live naming is best effort; the relay keeps working */ }
}

async function updateOpenHistoryForSession(sql: Sql, station: Row, session: Row): Promise<void> {
  if (session.live) await recordCurrentHostHistory(sql, station, session, new Date());
}

// ------------------------------------------------------------------ route handler

export async function handleTeamRequest(deps: TeamApiDeps): Promise<Response | null> {
  const { req, env, sql, url, path, method: m, sessionUser, json, readBody, HttpError } = deps;
  if (!(path === '/channel-team' || path.startsWith('/channel-team/'))) return null;

  // ---------------------------------------------------------------- my pending invites
  if (path === '/channel-team/invites' && m === 'GET') {
    const uid = await sessionUser(req, env);
    const rows = (await sql`select i.*, s.name as station_name, p.display_name as invited_by_name,
        target.display_name as target_name, target.handle as target_handle
      from channel_team_invites i
      join stations s on s.id = i.station_id
      left join profiles p on p.id = i.invited_by
      join profiles target on target.id = i.user_id
      where i.user_id = ${uid}::uuid and i.status = 'pending'
      order by i.created_at desc`) as Row[];
    return json({ ok: true, invites: rows.map(mapInvite) });
  }

  // ---------------------------------------------------------------- my accepted memberships
  if (path === '/channel-team/memberships' && m === 'GET') {
    const uid = await sessionUser(req, env);
    const rows = (await sql`select m.station_id, m.role, m.commands_allowed, m.created_at, s.name as station_name, s.host_name
      from channel_team_members m join stations s on s.id = m.station_id
      where m.user_id = ${uid}::uuid order by m.created_at desc`) as Row[];
    return json({
      ok: true,
      teams: rows.map((row) => ({
        stationId: String(row.station_id),
        stationName: String(row.station_name || 'FREQ channel'),
        host: String(row.host_name || ''),
        role: normalizeTeamRole(row.role) ?? 'producer',
        roleLabel: teamRoleLabel(row.role),
        commandsAllowed: Boolean(row.commands_allowed),
        joinedAt: iso(row.created_at),
      })),
    });
  }

  // ---------------------------------------------------------------- accept an invite
  if (path === '/channel-team/invites/accept' && m === 'POST') {
    const uid = await sessionUser(req, env);
    const body = await readBody<{ inviteId?: string }>(req);
    const inviteId = String(body.inviteId || '').trim();
    if (!UUID_RE.test(inviteId)) throw new HttpError(400, 'A valid inviteId is required.');
    const rows = (await sql`select i.*, s.owner_id, s.name as station_name from channel_team_invites i
      join stations s on s.id = i.station_id where i.id = ${inviteId}::uuid limit 1`) as Row[];
    const invite = rows[0];
    if (!invite) throw new HttpError(404, 'Invite not found.');
    if (!canRespondToInvite({ userId: String(invite.user_id), status: String(invite.status) }, uid)) {
      throw new HttpError(invite.user_id === uid ? 409 : 403, invite.user_id === uid ? 'This invite is no longer pending.' : 'This invite is for another account.', 'invite_not_pending');
    }
    const role = normalizeInviteRole(invite.role);
    if (!role) throw new HttpError(400, 'This invite has an invalid role.', 'invalid_role');
    if (String(invite.owner_id) === uid) throw new HttpError(400, 'You already own this channel.');
    const stationId = String(invite.station_id);
    const profile = (await readProfileRow(sql, uid)) ?? { display_name: '', handle: '' };
    const memberRows = (await sql`insert into channel_team_members (station_id, user_id, role, commands_allowed, invited_by)
      values (${stationId}::uuid, ${uid}::uuid, ${role}, ${Boolean(invite.commands_allowed)}, ${String(invite.invited_by)}::uuid)
      on conflict (station_id, user_id) do update set
        role = excluded.role, commands_allowed = excluded.commands_allowed, invited_by = excluded.invited_by, updated_at = now()
      returning *`) as Row[];
    await sql`update channel_team_invites set status = 'accepted', responded_at = now() where id = ${inviteId}::uuid`;
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: role,
      action: 'team.invite.accept',
      detail: { inviteId, role },
    });
    return json({
      ok: true,
      member: {
        userId: uid,
        displayName: String(profile.display_name || profile.handle || 'Someone'),
        handle: String(profile.handle || ''),
        role,
        roleLabel: teamRoleLabel(role),
        commandsAllowed: Boolean(invite.commands_allowed),
        isOwner: false,
        joinedAt: iso(memberRows[0]?.created_at) || new Date().toISOString(),
      },
      station: { id: stationId, name: String(invite.station_name || 'FREQ channel') },
    });
  }

  // ---------------------------------------------------------------- decline an invite
  if (path === '/channel-team/invites/decline' && m === 'POST') {
    const uid = await sessionUser(req, env);
    const body = await readBody<{ inviteId?: string }>(req);
    const inviteId = String(body.inviteId || '').trim();
    if (!UUID_RE.test(inviteId)) throw new HttpError(400, 'A valid inviteId is required.');
    const rows = (await sql`select * from channel_team_invites where id = ${inviteId}::uuid limit 1`) as Row[];
    const invite = rows[0];
    if (!invite) throw new HttpError(404, 'Invite not found.');
    if (!canRespondToInvite({ userId: String(invite.user_id), status: String(invite.status) }, uid)) {
      throw new HttpError(invite.user_id === uid ? 409 : 403, invite.user_id === uid ? 'This invite is no longer pending.' : 'This invite is for another account.', 'invite_not_pending');
    }
    await sql`update channel_team_invites set status = 'declined', responded_at = now() where id = ${inviteId}::uuid`;
    return json({ ok: true, declined: true });
  }

  // ---------------------------------------------------------------- short host history (public)
  if (path === '/channel-team/history' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    if (!UUID_RE.test(stationId)) throw new HttpError(400, 'A valid stationId is required.');
    const rows = (await sql`select id, station_id, session_id, user_id, display_name, role, deck, started_at, ended_at
      from channel_host_history where station_id = ${stationId}::uuid
      order by started_at desc, created_at desc limit 20`) as Row[];
    return json({
      ok: true,
      history: rows.map((row) => ({
        id: String(row.id),
        stationId: String(row.station_id),
        sessionId: row.session_id ? String(row.session_id) : null,
        userId: row.user_id ? String(row.user_id) : null,
        displayName: String(row.display_name || 'FREQ channel'),
        role: normalizeTeamRole(row.role) ?? String(row.role || 'channel'),
        deck: String(row.deck || ''),
        startedAt: iso(row.started_at),
        endedAt: iso(row.ended_at),
      })),
    });
  }

  // ---------------------------------------------------------------- owner: invite by username
  if (path === '/channel-team/invites' && m === 'POST') {
    const body = await readBody<{ stationId?: string; username?: string; role?: string; commandsAllowed?: boolean }>(req);
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const usernameCheck = validateInviteUsername(body.username);
    if (!usernameCheck.ok) throw new HttpError(400, usernameCheck.error, 'bad_username');
    const role = normalizeInviteRole(body.role);
    if (!role) throw new HttpError(400, 'Pick DJ, Producer or Moderator.', 'bad_role');
    const username = usernameCheck.username;
    const targetRows = (await sql`select id, display_name, handle, email from profiles
      where lower(handle) = ${username} or lower(email) = ${username} limit 1`) as Row[];
    const target = targetRows[0];
    if (!target) throw new HttpError(404, 'No FREQ account uses that username.', 'user_not_found');
    if (String(target.id) === String(station.owner_id)) throw new HttpError(400, 'You already own this channel.');
    const existingMember = (await sql`select id from channel_team_members
      where station_id = ${stationId}::uuid and user_id = ${String(target.id)}::uuid limit 1`) as Row[];
    if (existingMember.length) throw new HttpError(409, 'That person is already on this channel.', 'already_member');
    const commandsAllowed = Boolean(body.commandsAllowed);
    const pending = (await sql`select * from channel_team_invites
      where station_id = ${stationId}::uuid and user_id = ${String(target.id)}::uuid and status = 'pending' limit 1`) as Row[];
    let inviteRow: Row;
    if (pending[0]) {
      const updated = (await sql`update channel_team_invites
        set role = ${role}, commands_allowed = ${commandsAllowed}, invited_by = ${uid}::uuid, created_at = now()
        where id = ${String(pending[0].id)}::uuid returning *`) as Row[];
      inviteRow = { ...updated[0], target_name: target.display_name, target_handle: target.handle, invited_by_name: profile.display_name || profile.handle || 'Someone' };
    } else {
      const made = (await sql`insert into channel_team_invites (station_id, user_id, invited_by, role, commands_allowed, status)
        values (${stationId}::uuid, ${String(target.id)}::uuid, ${uid}::uuid, ${role}, ${commandsAllowed}, 'pending')
        returning *`) as Row[];
      inviteRow = { ...made[0], target_name: target.display_name, target_handle: target.handle, invited_by_name: profile.display_name || profile.handle || 'Someone' };
    }
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.invite',
      detail: { username, role, commandsAllowed },
    });
    return json({ ok: true, invite: mapInvite(inviteRow) }, pending[0] ? 200 : 201);
  }

  // ---------------------------------------------------------------- owner: cancel a pending invite
  if (path === '/channel-team/invites/cancel' && m === 'POST') {
    const body = await readBody<{ stationId?: string; inviteId?: string }>(req);
    const { station } = await requireTeamOwner(deps, body.stationId);
    const inviteId = String(body.inviteId || '').trim();
    if (!UUID_RE.test(inviteId)) throw new HttpError(400, 'A valid inviteId is required.');
    const rows = (await sql`delete from channel_team_invites
      where id = ${inviteId}::uuid and station_id = ${String(station.id)}::uuid and status = 'pending' returning id`) as Row[];
    if (!rows.length) throw new HttpError(404, 'Pending invite not found.');
    return json({ ok: true, cancelled: true });
  }

  // ---------------------------------------------------------------- team info for a member or owner
  if (path === '/channel-team' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    const { uid, profile, station, membership } = await requireTeamAccess(deps, stationId);
    const sid = String(station.id);
    const [memberRows, pendingRows, activeSession] = await Promise.all([
      readMembers(sql, station),
      membership.role === 'owner'
        ? ((await sql`select i.*, p.display_name as target_name, p.handle as target_handle, inv.display_name as invited_by_name
            from channel_team_invites i
            join profiles p on p.id = i.user_id
            left join profiles inv on inv.id = i.invited_by
            where i.station_id = ${sid}::uuid and i.status = 'pending'
            order by i.created_at desc`) as Promise<Row[]>)
        : Promise.resolve([] as Row[]),
      readActiveSession(sql, sid),
    ]);
    const ownerProfile = (await readProfileRow(sql, String(station.owner_id))) ?? { id: String(station.owner_id), display_name: '', handle: '' };
    const holders = await deckHolderViews(sql, activeSession);
    const members = [
      mapOwnerMember({ ...ownerProfile, id: String(station.owner_id) }),
      ...memberRows.map(mapMember),
    ];
    return json({
      ok: true,
      station: { id: sid, name: String(station.name || 'FREQ channel'), host: String(station.host_name || '') },
      me: {
        userId: uid,
        displayName: membership.displayName,
        handle: membership.handle,
        role: membership.role,
        roleLabel: teamRoleLabel(membership.role),
        commandsAllowed: membership.commandsAllowed,
        isOwner: membership.role === 'owner',
        abilities: roleAbilities(membership.role, { commandsAllowed: membership.commandsAllowed }),
      },
      members,
      invites: pendingRows.map(mapInvite),
      deckPositions: { A: holders.A, B: holders.B },
      live: Boolean(activeSession?.live),
      session: activeSession ? { id: String(activeSession.id), live: Boolean(activeSession.live), startedAt: iso(activeSession.started_at) } : null,
      onAirName: activeSession ? onAirName({ stationName: String(station.name || ''), deckA: holders.A, deckB: holders.B, driverName: String(ownerProfile.display_name || ownerProfile.handle || '') }) : null,
    });
  }

  // ---------------------------------------------------------------- owner: change a member role
  const setRole = async (body: { stationId?: string; userId?: string; role?: string; commandsAllowed?: boolean }) => {
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const userId = String(body.userId || '').trim();
    if (!UUID_RE.test(userId)) throw new HttpError(400, 'A valid userId is required.');
    const role = normalizeInviteRole(body.role);
    if (!role) throw new HttpError(400, 'Pick DJ, Producer or Moderator.', 'bad_role');
    const existing = (await sql`select * from channel_team_members
      where station_id = ${stationId}::uuid and user_id = ${userId}::uuid limit 1`) as Row[];
    if (!existing[0]) throw new HttpError(404, 'That person is not on this channel team.', 'member_not_found');
    const commandsAllowed = typeof body.commandsAllowed === 'boolean' ? body.commandsAllowed : Boolean(existing[0].commands_allowed);
    const rows = (await sql`update channel_team_members
      set role = ${role}, commands_allowed = ${commandsAllowed}, updated_at = now()
      where station_id = ${stationId}::uuid and user_id = ${userId}::uuid
      returning *`) as Row[];
    // If they are no longer a DJ, clear their deck positions.
    const activeSession = await readActiveSession(sql, stationId);
    if (activeSession && role !== 'dj') {
      const clearedA = activeSession.deck_a_user_id && String(activeSession.deck_a_user_id) === userId;
      const clearedB = activeSession.deck_b_user_id && String(activeSession.deck_b_user_id) === userId;
      if (clearedA || clearedB) {
        const updated = (await sql`update channel_live_sessions
          set deck_a_user_id = case when deck_a_user_id = ${userId}::uuid then null else deck_a_user_id end,
              deck_b_user_id = case when deck_b_user_id = ${userId}::uuid then null else deck_b_user_id end,
              updated_by = ${uid}::uuid, updated_at = now()
          where id = ${String(activeSession.id)}::uuid returning *`) as Row[];
        await updateOpenHistoryForSession(sql, station, updated[0] ?? activeSession);
      }
    }
    const profileRow = (await readProfileRow(sql, userId)) ?? { display_name: '', handle: '' };
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.member.role',
      detail: { userId, role, commandsAllowed },
    });
    return { ok: true, member: mapMember({ ...rows[0], display_name: profileRow.display_name, handle: profileRow.handle }) };
  };
  if (path === '/channel-team/members/role' && m === 'POST') {
    const body = await readBody<{ stationId?: string; userId?: string; role?: string; commandsAllowed?: boolean }>(req);
    return json(await setRole(body));
  }

  // ---------------------------------------------------------------- owner: allow or stop producer desk commands
  if (path === '/channel-team/members/commands' && m === 'POST') {
    const body = await readBody<{ stationId?: string; userId?: string; commandsAllowed?: boolean }>(req);
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const userId = String(body.userId || '').trim();
    if (!UUID_RE.test(userId)) throw new HttpError(400, 'A valid userId is required.');
    const existing = (await sql`select * from channel_team_members
      where station_id = ${stationId}::uuid and user_id = ${userId}::uuid limit 1`) as Row[];
    if (!existing[0]) throw new HttpError(404, 'That person is not on this channel team.', 'member_not_found');
    const commandsAllowed = Boolean(body.commandsAllowed);
    const rows = (await sql`update channel_team_members set commands_allowed = ${commandsAllowed}, updated_at = now()
      where station_id = ${stationId}::uuid and user_id = ${userId}::uuid returning *`) as Row[];
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.member.commands',
      detail: { userId, commandsAllowed },
    });
    const profileRow = (await readProfileRow(sql, userId)) ?? { display_name: '', handle: '' };
    return json({ ok: true, member: mapMember({ ...rows[0], display_name: profileRow.display_name, handle: profileRow.handle }) });
  }

  // ---------------------------------------------------------------- owner: remove a member
  if (path === '/channel-team/members/remove' && m === 'POST') {
    const body = await readBody<{ stationId?: string; userId?: string }>(req);
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const userId = String(body.userId || '').trim();
    if (!UUID_RE.test(userId)) throw new HttpError(400, 'A valid userId is required.');
    if (userId === String(station.owner_id)) throw new HttpError(400, 'The channel owner cannot be removed.');
    const rows = (await sql`delete from channel_team_members
      where station_id = ${stationId}::uuid and user_id = ${userId}::uuid returning user_id`) as Row[];
    if (!rows.length) throw new HttpError(404, 'That person is not on this channel team.', 'member_not_found');
    const activeSession = await readActiveSession(sql, stationId);
    if (activeSession) {
      const clearedA = activeSession.deck_a_user_id && String(activeSession.deck_a_user_id) === userId;
      const clearedB = activeSession.deck_b_user_id && String(activeSession.deck_b_user_id) === userId;
      if (clearedA || clearedB) {
        const updated = (await sql`update channel_live_sessions
          set deck_a_user_id = case when deck_a_user_id = ${userId}::uuid then null else deck_a_user_id end,
              deck_b_user_id = case when deck_b_user_id = ${userId}::uuid then null else deck_b_user_id end,
              updated_by = ${uid}::uuid, updated_at = now()
          where id = ${String(activeSession.id)}::uuid returning *`) as Row[];
        await updateOpenHistoryForSession(sql, station, updated[0] ?? activeSession);
      }
    }
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.member.remove',
      detail: { userId },
    });
    return json({ ok: true, removed: true });
  }

  // ---------------------------------------------------------------- owner: set deck positions
  if (path === '/channel-team/decks' && m === 'POST') {
    const body = await readBody<{ stationId?: string; deckAUserId?: string | null; deckBUserId?: string | null }>(req);
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const memberRows = await readMembers(sql, station);
    const djUserIds = memberRows.filter((row) => normalizeInviteRole(row.role) === 'dj').map((row) => String(row.user_id));
    const check = validateDeckPositions({
      ownerId: String(station.owner_id),
      djUserIds,
      deckAUserId: body.deckAUserId,
      deckBUserId: body.deckBUserId,
    });
    if (!check.ok) throw new HttpError(400, check.error, check.code);
    const session = await ensureActiveSession(sql, stationId, uid);
    const rows = (await sql`update channel_live_sessions
      set deck_a_user_id = ${check.deckAUserId}, deck_b_user_id = ${check.deckBUserId},
          updated_by = ${uid}::uuid, updated_at = now()
      where id = ${String(session.id)}::uuid returning *`) as Row[];
    const nextSession = rows[0] ?? session;
    if (nextSession.live) await updateOpenHistoryForSession(sql, station, nextSession);
    const holders = await deckHolderViews(sql, nextSession);
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.decks',
      detail: { deckAUserId: check.deckAUserId, deckBUserId: check.deckBUserId },
    });
    return json({
      ok: true,
      deckPositions: { A: holders.A, B: holders.B },
      onAirName: onAirName({ stationName: String(station.name || ''), deckA: holders.A, deckB: holders.B, driverName: String(profile.display_name || profile.handle || '') }),
    });
  }

  // ---------------------------------------------------------------- owner: hand a deck over during a show
  if (path === '/channel-team/decks/handover' && m === 'POST') {
    const body = await readBody<{ stationId?: string; deck?: string; userId?: string | null }>(req);
    const { uid, profile, station } = await requireTeamOwner(deps, body.stationId);
    const stationId = String(station.id);
    const deck = String(body.deck || '').trim().toUpperCase();
    if (deck !== 'A' && deck !== 'B') throw new HttpError(400, 'Pick Deck A or Deck B.');
    const userId = body.userId ? String(body.userId).trim() : null;
    const memberRows = await readMembers(sql, station);
    const djUserIds = memberRows.filter((row) => normalizeInviteRole(row.role) === 'dj').map((row) => String(row.user_id));
    const session = await ensureActiveSession(sql, stationId, uid);
    const nextA = deck === 'A' ? userId : (session.deck_a_user_id ? String(session.deck_a_user_id) : null);
    const nextB = deck === 'B' ? userId : (session.deck_b_user_id ? String(session.deck_b_user_id) : null);
    const check = validateDeckPositions({ ownerId: String(station.owner_id), djUserIds, deckAUserId: nextA, deckBUserId: nextB });
    if (!check.ok) throw new HttpError(400, check.error, check.code);
    const previousId = deck === 'A' ? (session.deck_a_user_id ? String(session.deck_a_user_id) : null) : (session.deck_b_user_id ? String(session.deck_b_user_id) : null);
    const previous = previousId ? await holderProfile(sql, previousId) : null;
    const next = userId ? await holderProfile(sql, userId) : null;
    const updated = (await sql`update channel_live_sessions
      set deck_a_user_id = ${check.deckAUserId}, deck_b_user_id = ${check.deckBUserId},
          updated_by = ${uid}::uuid, updated_at = now()
      where id = ${String(session.id)}::uuid returning *`) as Row[];
    const nextSession = updated[0] ?? session;
    const message = next ? describeHandover(deck, next.name, previous?.name) : `Deck ${deck} is now empty.`;
    if (nextSession.live) await updateOpenHistoryForSession(sql, station, nextSession);
    if (previousId !== userId) {
      await addChatNotice(sql, stationId, uid, String(profile.display_name || profile.handle || 'Someone'), message);
    }
    const holders = await deckHolderViews(sql, nextSession);
    await logTeamAction(sql, {
      stationId,
      actorUserId: uid,
      actorName: String(profile.display_name || profile.handle || 'Someone'),
      actorRole: 'owner',
      action: 'team.deck.handover',
      detail: { deck, fromUserId: previousId, toUserId: userId, message },
    });
    return json({
      ok: true,
      message,
      deckPositions: { A: holders.A, B: holders.B },
      onAirName: onAirName({ stationName: String(station.name || ''), deckA: holders.A, deckB: holders.B, driverName: String(profile.display_name || profile.handle || '') }),
    });
  }

  // ---------------------------------------------------------------- browser desk: mark live / off air
  if (path === '/channel-team/live' && m === 'POST') {
    const body = await readBody<{ stationId?: string; live?: boolean }>(req);
    const { station, membership } = await requireTeamAccess(deps, body.stationId);
    const uid = await sessionUser(req, env);
    if (!teamCan(membership.role, 'go_live', { commandsAllowed: membership.commandsAllowed })) {
      throw new HttpError(403, 'Only the owner or a DJ can go live or stop the show.', 'role_forbidden');
    }
    const live = body.live !== false;
    const stage = await markTeamLive(sql, station, await readActiveSession(sql, String(station.id)), uid, live);
    await logTeamAction(sql, {
      stationId: String(station.id),
      actorUserId: uid,
      actorName: membership.displayName,
      actorRole: membership.role,
      action: live ? 'relay.start' : 'relay.stop',
      detail: {},
    });
    return json({ ok: true, live, session: stage ? { id: String(stage.id), live: Boolean(stage.live) } : null });
  }

  // ---------------------------------------------------------------- team room state
  if (path === '/channel-team/state' && m === 'GET') {
    const stationId = (url.searchParams.get('stationId') || '').trim();
    const { uid, station, membership } = await requireTeamAccess(deps, stationId);
    const sid = String(station.id);
    const [stateRow, messages, activeSession] = await Promise.all([
      readStateRow(sql, sid),
      listMessages(sql, sid, 80),
      readActiveSession(sql, sid),
    ]);
    const snapshot: CohostStateSnapshot = normalizeCohostSnapshot(parseJsonb<Record<string, unknown>>(stateRow?.state, {}));
    const holders = await deckHolderViews(sql, activeSession);
    const ownerProfile = (await readProfileRow(sql, String(station.owner_id))) ?? { display_name: '', handle: '' };
    const onAirHolder = holders.A ?? holders.B;
    const driver: DriverInfo = activeSession
      ? {
          role: onAirHolder && onAirHolder.userId === String(station.owner_id) ? 'owner' : 'cohost',
          name: onAirHolder?.name || String(ownerProfile.display_name || ownerProfile.handle || 'Someone'),
          at: Date.now(),
        }
      : { role: 'owner', name: String(ownerProfile.display_name || ownerProfile.handle || 'Someone'), at: Date.now() };
    return json({
      ok: true,
      station: {
        id: sid,
        name: String(station.name || 'FREQ channel'),
        host: String(station.host_name || ''),
        relayKey: String(station.relay_key || station.host_name || '').trim().toLowerCase(),
        isLive: Boolean(station.is_live),
        listeners: Number(station.listeners || 0),
        listenUrl: publicStreamUrl(station.listen_url, url.origin, String(station.relay_key || station.host_name || '')) || null,
        artworkUrl: station.artwork_url ? String(station.artwork_url) : null,
        currentTrack: station.current_track ? String(station.current_track) : null,
      },
      member: {
        userId: uid,
        displayName: membership.displayName,
        handle: membership.handle,
        role: membership.role,
        roleLabel: teamRoleLabel(membership.role),
        commandsAllowed: membership.commandsAllowed,
        abilities: roleAbilities(membership.role, { commandsAllowed: membership.commandsAllowed }),
      },
      snapshot,
      revision: Number(stateRow?.revision || 0),
      updatedAt: iso(stateRow?.updated_at),
      driver,
      onAirName: activeSession ? onAirName({ stationName: String(station.name || ''), deckA: holders.A, deckB: holders.B, driverName: driver.name }) : null,
      deckPositions: { A: holders.A, B: holders.B },
      live: Boolean(activeSession?.live),
      studioOnline: studioOnline(stateRow ?? null),
      studioWindowClosed: Boolean(stateRow?.studio_window_closed),
      messages,
      serverNow: Date.now(),
    });
  }

  // ---------------------------------------------------------------- team member desk command
  if (path === '/channel-team/command' && m === 'POST') {
    const body = await readBody<{ stationId?: string; kind?: string; payload?: Record<string, unknown> }>(req);
    const { station, membership } = await requireTeamAccess(deps, body.stationId);
    const uid = await sessionUser(req, env);
    const sid = String(station.id);
    const kindRaw = String(body.kind || '').trim();
    if (!teamCan(membership.role, 'desk_commands', { commandsAllowed: membership.commandsAllowed })) {
      throw new HttpError(403, `${teamRoleLabel(membership.role)} cannot control the desk.`, 'role_forbidden');
    }
    if (!canTeamRunCommand(membership.role, kindRaw, { commandsAllowed: membership.commandsAllowed })) {
      throw new HttpError(403, `${teamRoleLabel(membership.role)} cannot use that desk command.`, 'role_forbidden');
    }
    const check = validateCommand(kindRaw, body.payload);
    if (!check.ok) throw new HttpError(400, check.error, 'bad_command');
    const session = await readActiveSession(sql, sid);
    const lock = deckLockError({
      role: membership.role,
      userId: uid,
      kind: check.kind,
      payload: check.payload,
      holders: {
        deckAUserId: session?.deck_a_user_id ? String(session.deck_a_user_id) : null,
        deckBUserId: session?.deck_b_user_id ? String(session.deck_b_user_id) : null,
      },
    });
    if (lock) throw new HttpError(403, lock, 'deck_locked');
    const actorRole = membership.role === 'owner' ? 'owner' : membership.role === 'producer' ? 'producer' : 'cohost';
    const rows = (await sql`insert into station_cohost_commands
      (station_id, actor_user_id, actor_name, actor_role, kind, payload)
      values (${sid}::uuid, ${uid}::uuid, ${membership.displayName}, ${actorRole}, ${check.kind}, ${JSON.stringify(check.payload)}::jsonb)
      returning seq, id, station_id, actor_user_id, member_id, actor_name, actor_role, kind, payload, created_at`) as Row[];
    const row = rows[0];
    await logTeamAction(sql, {
      stationId: sid,
      actorUserId: uid,
      actorName: membership.displayName,
      actorRole: membership.role,
      action: 'command',
      detail: { kind: check.kind, payload: check.payload, commandId: String(row?.id || '') },
    });
    if (check.kind === 'relay.start') await markTeamLive(sql, station, session, uid, true);
    if (check.kind === 'relay.stop') await markTeamLive(sql, station, session, uid, false);
    return json({
      ok: true,
      queued: true,
      command: {
        seq: Number(row?.seq || 0),
        id: String(row?.id || ''),
        stationId: sid,
        kind: check.kind,
        payload: check.payload,
        actorName: membership.displayName,
        actorRole: membership.role,
        createdAt: iso(row?.created_at),
      },
    }, 202);
  }

  // ---------------------------------------------------------------- moderator: clear chat
  if (path === '/channel-team/chat/clear' && m === 'POST') {
    const body = await readBody<{ stationId?: string }>(req);
    const { uid, station, membership } = await requireTeamAccess(deps, body.stationId);
    if (!teamCan(membership.role, 'moderate_chat', { commandsAllowed: membership.commandsAllowed })) {
      throw new HttpError(403, 'Only the owner or a moderator can clear chat.', 'role_forbidden');
    }
    const sid = String(station.id);
    const rows = (await sql`update station_chat_messages
      set deleted_at = now(), deleted_by = ${uid}::uuid, deleted_by_name = ${membership.displayName}
      where station_id = ${sid}::uuid and deleted_at is null returning id`) as Row[];
    await logTeamAction(sql, {
      stationId: sid,
      actorUserId: uid,
      actorName: membership.displayName,
      actorRole: membership.role,
      action: 'chat.clear',
      detail: { cleared: rows.length },
    });
    return json({ ok: true, cleared: rows.length });
  }

  if (path.startsWith('/channel-team')) throw new HttpError(404, 'Not found');
  return null;
}
