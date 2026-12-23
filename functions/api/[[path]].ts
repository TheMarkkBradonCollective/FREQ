/**
 * FREQ API — Cloudflare Pages Function (catch-all for /api/*), backed by Neon Postgres.
 * Secrets (set with `wrangler pages secret put`, never in the repo):
 *   DATABASE_URL  Neon connection string
 *   JWT_SECRET    32+ random chars, signs session tokens
 * Optional var: CORS_ORIGIN (default *).
 */
import { neon } from '@neondatabase/serverless';
import { SESSION_REVOKED_BY_NEW_LOGIN, sessionRejection } from '../../shared/activeSession';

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
  const [scheme, iter, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2' || !salt || !hash) return false;
  return timingEqual(await pbkdf2(password, unb64u(salt), Number(iter)), unb64u(hash));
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
  const [head, body, sig] = auth.startsWith('Bearer ') ? auth.slice(7).split('.') : [];
  if (!head || !body || !sig) throw new HttpError(401, 'Not signed in', 'not_signed_in');
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.JWT_SECRET), unb64u(sig), enc.encode(`${head}.${body}`));
  if (!ok) throw new HttpError(401, 'Invalid session', 'session_revoked');
  const claims = JSON.parse(new TextDecoder().decode(unb64u(body))) as { sub?: string; exp?: number; sid?: string };
  if (!claims.sub || !claims.exp || claims.exp < Date.now() / 1000) throw new HttpError(401, 'Session expired. Sign in again.', 'session_expired');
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
async function readAccount(sql: Sql, id: string) {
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
    stream: {
      mount: r.mount, bitrateKbps: r.bitrate_kbps, publicListenUrl: r.public_listen_url,
      streamKey: r.stream_key, icecastHost: r.icecast_host, icecastPort: r.icecast_port,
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
  return rows[0] ? RANK[rows[0].role] ?? 0 : 0;
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
async function readBody<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { return {} as T; }
}

// ------------------------------------------------------------------ routes
async function handle(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const m = req.method;
  if (path === '/health') return json({ ok: true });
  if (!env.DATABASE_URL) throw new HttpError(500, 'Server is missing DATABASE_URL.');
  const sql = neon(env.DATABASE_URL);

  if (path === '/auth/signup' && m === 'POST') {
    const b = await readBody<{ email?: string; password?: string; displayName?: string }>(req);
    const email = (b.email ?? '').trim().toLowerCase();
    const password = b.password ?? '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
    if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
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
    const display = (b.displayName ?? '').trim() || handle;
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
    return json({ token: await createSession(sql, env, id, email), user: await readAccount(sql, id) });
  }

  if (path === '/auth/signin' && m === 'POST') {
    const b = await readBody<{ email?: string; password?: string }>(req);
    const email = (b.email ?? '').trim().toLowerCase();
    const rows = (await sql`select id, password_hash from users where email = ${email}`) as Row[];
    if (!rows[0] || !(await verifyPassword(b.password ?? '', rows[0].password_hash))) {
      throw new HttpError(401, 'Wrong email or password.');
    }
    return json({ token: await createSession(sql, env, rows[0].id, email), user: await readAccount(sql, rows[0].id) });
  }

  if (path === '/stations' && m === 'GET') {
    const stations = await sql`
      select id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
             show_title, show_description, artwork_url, updated_at
      from stations
      where is_live and updated_at > now() - interval '60 seconds'
      order by listeners desc`;
    return json({ stations });
  }

  // Everything below needs a session (only the newest active session row is valid).
  const uid = await sessionUser(sql, req, env);

  if (path === '/account' && m === 'GET') return json({ user: await readAccount(sql, uid) });

  if (path === '/account' && m === 'PATCH') {
    const b = await readBody<{ profile?: Row; stream?: Row; billing?: Row }>(req);
    const p = b.profile;
    if (p) {
      if (p.email !== undefined) {
        const email = String(p.email).trim().toLowerCase();
        const clash = (await sql`select id from users where email = ${email} and id <> ${uid}`) as Row[];
        if (clash.length) throw new HttpError(409, 'That email is already in use.');
        await sql`update users set email = ${email} where id = ${uid}`;
        await sql`update profiles set email = ${email} where id = ${uid}`;
      }
      let nextHandle: string | null = null;
      if (p.handle !== undefined && p.handle !== null) {
        nextHandle = String(p.handle).trim().toLowerCase().replace(/^@+/, '');
        if (!/^[a-z0-9_]{3,20}$/.test(nextHandle)) {
          throw new HttpError(400, 'Handle must be 3 to 20 letters, numbers or underscores.');
        }
        const clash = (await sql`select id from profiles where handle = ${nextHandle} and id <> ${uid}`) as Row[];
        if (clash.length) throw new HttpError(409, 'That handle is already taken.');
      }
      await sql`update profiles set
        display_name = coalesce(${p.displayName ?? null}, display_name),
        handle = coalesce(${nextHandle}, handle),
        has_station = coalesce(${p.hasStation ?? null}::boolean, has_station),
        station_name = case when ${'stationName' in p} then ${p.stationName ?? null} else station_name end
        where id = ${uid}`;
    }
    const s = b.stream;
    if (s) {
      await sql`update stream_settings set
        mount = coalesce(${s.mount ?? null}, mount),
        bitrate_kbps = coalesce(${s.bitrateKbps ?? null}::int, bitrate_kbps),
        public_listen_url = coalesce(${s.publicListenUrl ?? null}, public_listen_url),
        stream_key = coalesce(${s.streamKey ?? null}, stream_key),
        icecast_host = coalesce(${s.icecastHost ?? null}, icecast_host),
        icecast_port = coalesce(${s.icecastPort ?? null}::int, icecast_port)
        where user_id = ${uid}`;
    }
    const bl = b.billing;
    if (bl) {
      if (bl.planId !== undefined && !(bl.planId in PLAN_LABELS)) throw new HttpError(400, 'Unknown plan');
      const label = bl.planLabel ?? (bl.planId !== undefined ? PLAN_LABELS[bl.planId] : null);
      await sql`update billing set
        plan_id = coalesce(${bl.planId ?? null}, plan_id),
        plan_label = coalesce(${label}, plan_label),
        status = coalesce(${bl.status ?? null}, status),
        renews_at = case when ${'renewsAt' in bl} then ${bl.renewsAt ?? null}::timestamptz else renews_at end,
        payment_method_last4 = case when ${'paymentMethodLast4' in bl} then ${bl.paymentMethodLast4 ?? null} else payment_method_last4 end
        where user_id = ${uid}`;
    }
    return json({ user: await readAccount(sql, uid) });
  }

  if (path === '/stations' && m === 'POST') {
    const b = await readBody<Row>(req);
    const has = (k: string) => k in b;
    await sql`
      insert into stations (owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url,
                            show_title, show_description, artwork_url, updated_at)
      values (${uid}, ${String(b.name ?? '').trim() || 'Station'}, ${String(b.host ?? '').trim()}, ${b.genre ?? ''},
              ${b.description ?? ''}, ${Boolean(b.isLive)}, ${Number(b.listeners) || 0}, ${b.currentTrack ?? null}, ${b.listenUrl ?? null},
              ${b.showTitle ?? null}, ${b.showDescription ?? null}, ${b.artworkUrl ?? null}, now())
      on conflict (owner_id) do update set
        name = excluded.name,
        host_name = excluded.host_name,
        genre = case when ${has('genre')} then excluded.genre else stations.genre end,
        description = case when ${has('description')} then excluded.description else stations.description end,
        is_live = excluded.is_live,
        listeners = case when ${has('listeners')} then excluded.listeners when not excluded.is_live then 0 else stations.listeners end,
        current_track = case when ${has('currentTrack')} then excluded.current_track else stations.current_track end,
        listen_url = case when ${has('listenUrl')} then excluded.listen_url else stations.listen_url end,
        show_title = case when ${has('showTitle')} then excluded.show_title else stations.show_title end,
        show_description = case when ${has('showDescription')} then excluded.show_description else stations.show_description end,
        artwork_url = case when ${has('artworkUrl')} then excluded.artwork_url else stations.artwork_url end,
        updated_at = now()`;
    return json({ ok: true });
  }

  // Studio heartbeat while on air. Keeps the station live in GET /stations.
  if (path === '/stations/heartbeat' && m === 'POST') {
    await sql`update stations set updated_at = now(), is_live = true where owner_id = ${uid} and listen_url is not null`;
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
      const target = RANK[b.role ?? ''];
      if (!target || !b.userId) throw new HttpError(400, 'userId and a valid role are required');
      if (rank === RANK.founder) {
        if (b.role === 'founder') throw new HttpError(403, 'Assign founder in SQL only');
      } else {
        if (rank < RANK.manager) throw new HttpError(403, 'Insufficient staff rank to assign roles');
        if (target >= rank) throw new HttpError(403, 'Cannot assign a role equal to or above your own');
      }
      const exists = (await sql`select 1 from profiles where id = ${b.userId}`) as Row[];
      if (!exists.length) throw new HttpError(404, 'Target user has no profile');
      await sql`
        insert into staff_members (user_id, role, title, assigned_by, notes)
        values (${b.userId}, ${b.role}::staff_role, ${b.title ?? null}, ${uid}, ${b.notes ?? null})
        on conflict (user_id) do update set role = excluded.role,
          title = coalesce(excluded.title, staff_members.title), assigned_by = excluded.assigned_by,
          assigned_at = now(), notes = coalesce(excluded.notes, staff_members.notes)`;
      return json({ ok: true });
    }
    if (m === 'DELETE') {
      const target = url.searchParams.get('userId') || '';
      const rows = (await sql`select role from staff_members where user_id = ${target}`) as Row[];
      if (!rows[0]) return json({ ok: true });
      if (rank !== RANK.founder) {
        if (rank < RANK.manager) throw new HttpError(403, 'Insufficient staff rank to revoke roles');
        if ((RANK[rows[0].role] ?? 0) >= rank) throw new HttpError(403, 'Cannot revoke a role equal to or above your own');
      }
      await sql`delete from staff_members where user_id = ${target}`;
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
