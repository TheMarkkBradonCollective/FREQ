import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ensureStudioSessionSchema,
  handleStudioSessionRequest,
} from '../../functions/api/studioSessions.ts';

class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, msg: string, code?: string) {
    super(msg);
    this.status = status;
    this.code = code;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

type Row = { user_id?: string; library?: unknown; updated_at?: string };

function makeSql(rows: Row[]) {
  const queries: { text: string[]; values: unknown[] }[] = [];
  const sql = (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    queries.push({ text: [text], values });
    if (/select library, updated_at from studio_sessions/i.test(text)) {
      const uid = values[0];
      const row = rows.find((item) => item.user_id === uid);
      return Promise.resolve(row ? [{ library: row.library, updated_at: row.updated_at }] : []);
    }
    if (/insert into studio_sessions/i.test(text)) {
      const uid = values[0];
      const library = JSON.parse(String(values[1]));
      const row = rows.find((item) => item.user_id === uid);
      const updated_at = '2026-12-24T12:00:00.000Z';
      if (row) { row.library = library; row.updated_at = updated_at; }
      else rows.push({ user_id: String(uid), library, updated_at });
      return Promise.resolve([{ library, updated_at }]);
    }
    return Promise.resolve([]);
  };
  return { sql, queries };
}

async function request(input: {
  method: string;
  library?: unknown;
  uid?: string;
  rows: Row[];
}) {
  const { sql, queries } = makeSql(input.rows);
  const req = new Request('https://freq.example/api/studio-sessions', {
    method: input.method,
    headers: { Authorization: 'Bearer test' },
    ...(input.method === 'POST' ? { body: JSON.stringify({ library: input.library }), headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' } } : {}),
  });
  const response = await handleStudioSessionRequest({
    req,
    env: { JWT_SECRET: 'x'.repeat(32) },
    sql,
    url: new URL(req.url),
    path: '/studio-sessions',
    method: input.method,
    sessionUser: async () => input.uid || 'user-1',
    json,
    readBody: async <T>(r: Request) => (await r.json()) as T,
    HttpError,
  });
  return { response, queries };
}

test('studio session API stores and returns only the signed-in account library', async () => {
  const rows: Row[] = [{ user_id: 'other-user', library: { sessions: [{ id: 'other' }] }, updated_at: '2026-12-01T00:00:00.000Z' }];
  const empty = await request({ method: 'GET', rows, uid: 'user-1' });
  assert.ok(empty.response);
  assert.equal(empty.response.status, 200);
  assert.equal((await empty.response.json() as { library: unknown }).library, null);
  assert.equal(empty.queries[0].values[0], 'user-1', 'reads the signed-in user row');

  const library = {
    activeId: 'practice',
    sessions: [{ id: 'practice', name: 'My practice session', updatedAt: 1000, items: { mixer: { value: { cross: 0.4 }, updatedAt: 1000 } } }],
  };
  const saved = await request({ method: 'POST', library, rows, uid: 'user-1' });
  assert.ok(saved.response);
  assert.equal(saved.response.status, 200);
  assert.equal(rows.find((row) => row.user_id === 'other-user')?.library && (rows.find((row) => row.user_id === 'other-user')?.library as { sessions: { id: string }[] }).sessions[0].id, 'other');

  const loaded = await request({ method: 'GET', rows, uid: 'user-1' });
  const body = await loaded.response!.json() as { library: { sessions: { id: string }[] } };
  assert.equal(body.library.sessions[0].id, 'practice');
  assert.equal(rows.length, 2, 'separate row per account');
});

test('studio session API rejects an invalid payload and non-session paths', async () => {
  const rows: Row[] = [];
  await assert.rejects(
    () => request({ method: 'POST', library: { sessions: 'nope' }, rows }),
    (error: unknown) => error instanceof HttpError && error.status === 400,
  );
  const { sql } = makeSql(rows);
  const other = await handleStudioSessionRequest({
    req: new Request('https://freq.example/api/other'),
    env: { JWT_SECRET: 'x'.repeat(32) },
    sql,
    url: new URL('https://freq.example/api/other'),
    path: '/other',
    method: 'GET',
    sessionUser: async () => 'user-1',
    json,
    readBody: async <T>(r: Request) => (await r.json()) as T,
    HttpError,
  });
  assert.equal(other, null);
});

test('studio session schema creation is safe and idempotent', async () => {
  let created = 0;
  const sql = () => { created += 1; return Promise.resolve([]); };
  assert.equal(await ensureStudioSessionSchema(sql), true);
  assert.equal(created, 1);
  assert.equal(await ensureStudioSessionSchema(sql), true, 'cached after first success');
});
