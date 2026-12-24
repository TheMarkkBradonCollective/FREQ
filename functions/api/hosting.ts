/**
 * Hosting approval API: request once, read own status, staff queue and review.
 * Imported by functions/api/[[path]].ts. The table is created automatically
 * when missing, and existing station owners are kept approved.
 */
import {
  canRequestHosting,
  hostingStatusFromRequest,
  isAutoApprovedHost,
  normalizeHostingDecision,
  requestHostingStatus,
  reviewHostingRequestStatus,
  staffCanReviewHosting,
  type HostingStatus,
} from '../../shared/hosting.ts';

type Row = Record<string, any>;
type Sql = any;

export type HostingApiDeps = {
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
let hostingSchemaReady = false;

/** Make sure hosting_requests exists once per isolate. Safe to run on every boot. */
export async function ensureHostingSchema(sql: Sql): Promise<boolean> {
  if (hostingSchemaReady) return true;
  try {
    await sql`create table if not exists hosting_requests (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null unique references profiles(id) on delete cascade,
      status text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
      requested_at timestamptz not null default now(),
      reviewed_by uuid references profiles(id) on delete set null,
      reviewed_at timestamptz,
      note text
    )`;
    await sql`create index if not exists hosting_requests_status_idx on hosting_requests(status, requested_at)`;
    try {
      // Owner account (founder staff), owner email and every existing station
      // owner stay approved automatically.
      await sql`insert into hosting_requests (user_id, status, requested_at, reviewed_at, note)
        select p.id, 'approved', now(), now(), 'Automatic approval'
        from profiles p
        where lower(p.email) = 'markkisstickz96@gmail.com'
           or p.has_station = true
           or exists (select 1 from stations s where s.owner_id = p.id)
           or exists (select 1 from staff_members m where m.user_id = p.id and m.role = 'founder')
        on conflict (user_id) do update set
          status = 'approved',
          reviewed_at = coalesce(hosting_requests.reviewed_at, now()),
          note = coalesce(hosting_requests.note, 'Automatic approval')
        where hosting_requests.status <> 'approved'`;
    } catch {
      /* the runtime auto-approval check below still covers the owner */
    }
    hostingSchemaReady = true;
    return true;
  } catch (e) {
    console.error('hosting schema', e instanceof Error ? e.message : 'failed');
    return false;
  }
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function mapHostingRequest(row: Row) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    status: hostingStatusFromRequest(row),
    requestedAt: iso(row.requested_at),
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: iso(row.reviewed_at),
    note: row.note ? String(row.note) : null,
  };
}

function publicHostingState(status: HostingStatus, row: Row | null) {
  return {
    status,
    approved: status === 'approved',
    canRequest: canRequestHosting(status),
    label: status === 'pending' ? 'Waiting' : status === 'approved' ? 'Approved' : status === 'declined' ? 'Declined' : 'Not requested',
    request: row
      ? {
          status,
          requestedAt: iso(row.requested_at),
          reviewedAt: iso(row.reviewed_at),
        }
      : null,
  };
}

/** Read one account's hosting state, auto-approving the owner and existing station owners. */
export async function readHostingState(
  sql: Sql,
  uid: string,
  HttpError: new (status: number, msg: string, code?: string) => Error,
): Promise<{ status: HostingStatus; row: Row | null; approved: boolean }> {
  const rows = (await sql`select p.id, p.email, p.has_station, m.role as staff_role,
      exists (select 1 from stations s where s.owner_id = p.id) as owns_station
    from profiles p
    left join staff_members m on m.user_id = p.id
    where p.id = ${uid}::uuid limit 1`) as Row[];
  const profile = rows[0];
  if (!profile) throw new HttpError(404, 'Account not found');
  let requestRows = (await sql`select id, user_id, status, requested_at, reviewed_by, reviewed_at, note
    from hosting_requests where user_id = ${uid}::uuid limit 1`) as Row[];
  let row = requestRows[0] ?? null;
  const autoApproved = isAutoApprovedHost({
    email: profile.email,
    staffRole: profile.staff_role,
    hasStation: profile.has_station,
    hasOwnedStation: profile.owns_station,
  });
  if (autoApproved && (!row || String(row.status) !== 'approved')) {
    const saved = (await sql`insert into hosting_requests (user_id, status, requested_at, reviewed_at, note)
      values (${uid}::uuid, 'approved', now(), now(), 'Automatic approval')
      on conflict (user_id) do update set
        status = 'approved',
        reviewed_at = coalesce(hosting_requests.reviewed_at, now()),
        note = coalesce(hosting_requests.note, 'Automatic approval')
      returning id, user_id, status, requested_at, reviewed_by, reviewed_at, note`) as Row[];
    row = saved[0] ?? {
      id: 'auto',
      user_id: uid,
      status: 'approved',
      requested_at: new Date().toISOString(),
      reviewed_by: null,
      reviewed_at: new Date().toISOString(),
      note: 'Automatic approval',
    };
  }
  const status = autoApproved ? 'approved' : hostingStatusFromRequest(row);
  return { status, row, approved: status === 'approved' };
}

/** Guard for station/channel routes: only approved hosts may create or keep a station. */
export async function requireHostingApproval(
  sql: Sql,
  uid: string,
  HttpError: new (status: number, msg: string, code?: string) => Error,
): Promise<void> {
  const state = await readHostingState(sql, uid, HttpError);
  if (!state.approved) {
    throw new HttpError(403, 'Hosting needs staff approval. Ask once in Settings.', 'hosting_not_approved');
  }
}

async function staffRoleFor(sql: Sql, uid: string): Promise<string> {
  const rows = (await sql`select role from staff_members where user_id = ${uid}::uuid limit 1`) as Row[];
  return rows[0] ? String(rows[0].role || '') : '';
}

/** All hosting routes. Returns null when the path is not a hosting route. */
export async function handleHostingRequest(deps: HostingApiDeps): Promise<Response | null> {
  const { req, env, sql, url, path, method: m, sessionUser, json, readBody, HttpError } = deps;
  const ownStatus = path === '/hosting' || path === '/hosting/status';
  const ownRequest = path === '/hosting/request';
  const staffQueue = path === '/hosting/requests' || path === '/staff/hosting-requests';
  const staffReview = path === '/hosting/requests/review' || path === '/staff/hosting-requests/review';
  if (!ownStatus && !ownRequest && !staffQueue && !staffReview) return null;

  if (ownStatus && m === 'GET') {
    const uid = await sessionUser(req, env);
    const state = await readHostingState(sql, uid, HttpError);
    return json({ ok: true, ...publicHostingState(state.status, state.row) });
  }

  if (ownRequest && m === 'POST') {
    const uid = await sessionUser(req, env);
    const state = await readHostingState(sql, uid, HttpError);
    const next = requestHostingStatus(state.status);
    if ('error' in next) throw new HttpError(409, next.error, next.code);
    const made = (await sql`insert into hosting_requests (user_id, status, requested_at)
      values (${uid}::uuid, 'pending', now())
      on conflict (user_id) do nothing
      returning id, user_id, status, requested_at, reviewed_by, reviewed_at, note`) as Row[];
    const row = made[0];
    if (!row) throw new HttpError(409, 'You already asked to host. We will review it.', 'already_requested');
    return json({ ok: true, ...publicHostingState('pending', row) }, 201);
  }

  if (staffQueue && m === 'GET') {
    const uid = await sessionUser(req, env);
    const role = await staffRoleFor(sql, uid);
    if (!staffCanReviewHosting(role)) {
      throw new HttpError(403, 'Only staff with hosting approval rights can see hosting requests.', 'staff_forbidden');
    }
    const rows = (await sql`select r.id, r.user_id, r.status, r.requested_at, r.reviewed_by, r.reviewed_at, r.note,
        p.display_name, p.handle, p.email
      from hosting_requests r
      join profiles p on p.id = r.user_id
      order by case when r.status = 'pending' then 0 else 1 end, r.requested_at asc`) as Row[];
    const requests = rows.map((row) => ({
      ...mapHostingRequest(row),
      displayName: String(row.display_name || row.handle || 'FREQ user'),
      handle: String(row.handle || ''),
      email: String(row.email || ''),
    }));
    return json({
      ok: true,
      requests,
      queue: requests.filter((entry) => entry.status === 'pending'),
    });
  }

  if (staffReview && m === 'POST') {
    const uid = await sessionUser(req, env);
    const role = await staffRoleFor(sql, uid);
    if (!staffCanReviewHosting(role)) {
      throw new HttpError(403, 'Only staff with hosting approval rights can review hosting requests.', 'staff_forbidden');
    }
    const body = await readBody<{ requestId?: string; userId?: string; decision?: string; status?: string; action?: string; note?: string }>(req);
    const requestId = String(body.requestId || '').trim();
    const userId = String(body.userId || '').trim();
    if (requestId && !UUID_RE.test(requestId)) throw new HttpError(400, 'A valid requestId is required.');
    if (userId && !UUID_RE.test(userId)) throw new HttpError(400, 'A valid userId is required.');
    if (!requestId && !userId) throw new HttpError(400, 'Pick a hosting request to review.');
    const found = requestId
      ? ((await sql`select id, user_id, status, requested_at, reviewed_by, reviewed_at, note
          from hosting_requests where id = ${requestId}::uuid limit 1`) as Row[])
      : ((await sql`select id, user_id, status, requested_at, reviewed_by, reviewed_at, note
          from hosting_requests where user_id = ${userId}::uuid limit 1`) as Row[]);
    const request = found[0];
    if (!request) throw new HttpError(404, 'Hosting request not found.');
    const decisionRaw = body.decision ?? body.status ?? body.action;
    const check = reviewHostingRequestStatus(request.status, decisionRaw);
    if ('error' in check) {
      throw new HttpError(check.code === 'bad_decision' ? 400 : 409, check.error, check.code);
    }
    const decision = normalizeHostingDecision(decisionRaw)!;
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null;
    const updated = (await sql`update hosting_requests
      set status = ${decision}, reviewed_by = ${uid}::uuid, reviewed_at = now(), note = coalesce(${note}, note)
      where id = ${String(request.id)}::uuid and status = 'pending'
      returning id, user_id, status, requested_at, reviewed_by, reviewed_at, note`) as Row[];
    if (!updated[0]) throw new HttpError(409, 'This hosting request has already been reviewed.', 'not_pending');
    return json({ ok: true, request: mapHostingRequest(updated[0]) });
  }

  throw new HttpError(404, 'Not found');
}
