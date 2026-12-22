import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SESSION_ENDED_MESSAGE,
  SESSION_REVOKED_BY_NEW_LOGIN,
  newestActiveSessionId,
  sessionRejection,
  type SessionRecord,
} from './activeSession.ts';

const DAY = 86_400_000;

/** In-memory model of the Worker session table and the account/station data it protects. */
class FakeBackend {
  sessions: SessionRecord[] = [];
  tokens = new Map<string, string>(); // token -> session id
  stations = new Map<string, { name: string; host: string; isLive: boolean }>();
  players = new Map<string, { displayName: string; stationName: string }>();
  private seq = 0;

  issue(userId: string, now: number): string {
    for (const session of this.sessions) {
      if (session.userId === userId && session.revokedAt === null) {
        session.revokedAt = now;
        session.revokedReason = SESSION_REVOKED_BY_NEW_LOGIN;
      }
    }
    this.seq += 1;
    const id = `session-${String(this.seq).padStart(4, '0')}`;
    this.sessions.push({ id, userId, createdAt: now, expiresAt: now + 30 * DAY, revokedAt: null, revokedReason: null });
    const token = `token-${this.seq}`;
    this.tokens.set(token, id);
    return token;
  }

  private authorize(token: string, now: number): SessionRecord {
    const sid = this.tokens.get(token) ?? null;
    const session = sid ? this.sessions.find((item) => item.id === sid) ?? null : null;
    const active = this.sessions.filter((item) => item.userId === session?.userId);
    const rejection = sessionRejection(session, newestActiveSessionId(active), now);
    if (rejection) {
      const error = new Error(rejection.message) as Error & { status: number; code: string };
      error.status = 401;
      error.code = rejection.code;
      throw error;
    }
    return session!;
  }

  check(token: string, now: number): { ok: true; userId: string } | { ok: false; status: number; code: string; message: string } {
    try {
      return { ok: true, userId: this.authorize(token, now).userId };
    } catch (error) {
      const e = error as Error & { status: number; code: string };
      return { ok: false, status: e.status, code: e.code, message: e.message };
    }
  }

  writeStation(token: string, input: { name: string; host: string; isLive: boolean }, now: number) {
    const session = this.authorize(token, now);
    this.stations.set(session.userId, input);
  }

  writePlayer(token: string, input: { displayName: string; stationName: string }, now: number) {
    const session = this.authorize(token, now);
    this.players.set(session.userId, input);
  }
}

test('one session is valid', () => {
  const backend = new FakeBackend();
  const token = backend.issue('ada', 1_000);
  assert.deepEqual(backend.check(token, 1_001), { ok: true, userId: 'ada' });
});

test('second login kicks the first session', () => {
  const backend = new FakeBackend();
  const first = backend.issue('ada', 1_000);
  const second = backend.issue('ada', 2_000);
  assert.equal(backend.check(first, 2_001).ok, false);
  assert.deepEqual(backend.check(second, 2_001), { ok: true, userId: 'ada' });
  const active = backend.sessions.filter((item) => item.userId === 'ada' && item.revokedAt === null);
  assert.equal(active.length, 1);
  assert.equal(active[0].id, backend.tokens.get(second));
});

test('old token is rejected with a clear reason', () => {
  const backend = new FakeBackend();
  const first = backend.issue('ada', 1_000);
  backend.issue('ada', 2_000);
  const result = backend.check(first, 2_001);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 401);
    assert.equal(result.code, 'session_replaced');
    assert.equal(result.message, SESSION_ENDED_MESSAGE);
  }
});

test('expired token is rejected with a clear reason', () => {
  const backend = new FakeBackend();
  const token = backend.issue('ada', 1_000);
  const result = backend.check(token, 1_000 + 31 * DAY);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 401);
    assert.equal(result.code, 'session_expired');
    assert.match(result.message, /expired/i);
  }
});

test('old token cannot write station or player data', () => {
  const backend = new FakeBackend();
  const first = backend.issue('ada', 1_000);
  const second = backend.issue('ada', 2_000);
  backend.writeStation(second, { name: 'Night Drive', host: 'ada', isLive: true }, 2_001);
  backend.writePlayer(second, { displayName: 'Ada', stationName: 'Night Drive' }, 2_001);

  assert.throws(() => backend.writeStation(first, { name: 'Stale', host: 'old', isLive: true }, 2_002), /signed in on another device/i);
  assert.throws(() => backend.writePlayer(first, { displayName: 'Stale', stationName: 'Old' }, 2_002), /signed in on another device/i);
  assert.deepEqual(backend.stations.get('ada'), { name: 'Night Drive', host: 'ada', isLive: true });
  assert.deepEqual(backend.players.get('ada'), { displayName: 'Ada', stationName: 'Night Drive' });
});

test('station and player data stay intact after session switches', () => {
  const backend = new FakeBackend();
  const first = backend.issue('ada', 1_000);
  backend.writeStation(first, { name: 'Night Drive', host: 'ada', isLive: false }, 1_001);
  backend.writePlayer(first, { displayName: 'Ada', stationName: 'Night Drive' }, 1_001);

  const second = backend.issue('ada', 2_000);
  assert.deepEqual(backend.stations.get('ada'), { name: 'Night Drive', host: 'ada', isLive: false });
  assert.deepEqual(backend.players.get('ada'), { displayName: 'Ada', stationName: 'Night Drive' });

  backend.writeStation(second, { name: 'Night Drive', host: 'ada', isLive: true }, 2_001);
  const third = backend.issue('ada', 3_000);
  assert.deepEqual(backend.stations.get('ada'), { name: 'Night Drive', host: 'ada', isLive: true });
  assert.deepEqual(backend.players.get('ada'), { displayName: 'Ada', stationName: 'Night Drive' });
  assert.equal(backend.check(second, 3_001).ok, false);
  assert.equal(backend.check(third, 3_001).ok, true);
});

test('other accounts keep their own active session', () => {
  const backend = new FakeBackend();
  const ada = backend.issue('ada', 1_000);
  const bea = backend.issue('bea', 1_000);
  backend.issue('ada', 2_000);
  assert.equal(backend.check(ada, 2_001).ok, false);
  assert.deepEqual(backend.check(bea, 2_001), { ok: true, userId: 'bea' });
});
