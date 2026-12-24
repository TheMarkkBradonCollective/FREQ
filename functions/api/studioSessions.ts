/**
 * Studio session sync API (FREQ 1.4.19).
 *
 * One durable JSON library per signed-in account. The desktop app merges per
 * item on the client (newest edit wins, never drops newer local work) and this
 * endpoint only stores and returns the merged copy. Table is created
 * automatically when missing, like the channel-team and co-host tables.
 */
type Row = Record<string, any>;
type Sql = any;

export type StudioSessionApiDeps = {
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

const MAX_LIBRARY_BYTES = 3 * 1024 * 1024;
let schemaReady = false;

export async function ensureStudioSessionSchema(sql: Sql): Promise<boolean> {
  if (schemaReady) return true;
  try {
    await sql`create table if not exists studio_sessions (
      user_id uuid primary key references profiles(id) on delete cascade,
      library jsonb not null default '{}'::jsonb,
      updated_at timestamptz not null default now()
    )`;
    schemaReady = true;
    return true;
  } catch (e) {
    console.error('studio sessions schema', e instanceof Error ? e.message : 'failed');
    return false;
  }
}

function validLibrary(raw: unknown): raw is Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const body = raw as { sessions?: unknown };
  if (!Array.isArray(body.sessions)) return false;
  if (body.sessions.length > 100) return false;
  try {
    return JSON.stringify(raw).length <= MAX_LIBRARY_BYTES;
  } catch {
    return false;
  }
}

export async function handleStudioSessionRequest(deps: StudioSessionApiDeps): Promise<Response | null> {
  const { req, env, sql, url, path, method, sessionUser, json, readBody, HttpError } = deps;
  if (path !== '/studio-sessions') return null;
  if (method !== 'GET' && method !== 'POST' && method !== 'PUT') {
    throw new HttpError(405, 'Method not allowed');
  }
  const uid = await sessionUser(req, env);
  if (method === 'GET') {
    const rows = (await sql`
      select library, updated_at from studio_sessions where user_id = ${uid}::uuid
    `) as Row[];
    const row = rows[0];
    return json({
      library: row?.library ?? null,
      updatedAt: row?.updated_at ?? null,
    });
  }
  const body = await readBody<{ library?: unknown }>(req);
  if (!validLibrary(body?.library)) throw new HttpError(400, 'A valid session library is required.');
  const library = body.library;
  const rows = (await sql`
    insert into studio_sessions (user_id, library, updated_at)
    values (${uid}::uuid, ${JSON.stringify(library)}::jsonb, now())
    on conflict (user_id) do update set library = excluded.library, updated_at = now()
    returning library, updated_at
  `) as Row[];
  return json({
    ok: true,
    library: rows[0]?.library ?? library,
    updatedAt: rows[0]?.updated_at ?? null,
  });
}
