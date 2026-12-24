import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSongRequestChatLine,
  hostMusicList,
  isSongRequestsEnabled,
  resolveSongRequestStatus,
  validateSongRequest,
} from './songRequests.ts';
import { handleCohostRequest } from '../functions/api/cohost.ts';

const stationId = '11111111-1111-4111-8111-111111111111';
const ownerId = '22222222-2222-4222-8222-222222222222';
const listenerId = '33333333-3333-4333-8333-333333333333';
const moderatorId = '55555555-5555-4555-8555-555555555555';
const requestId = '44444444-4444-4444-8444-444444444444';

const snapshot = {
  library: [
    { id: 'track-1', title: 'Midnight City', artist: 'M83', bpm: 120, key: '', durationSec: 244 },
    { id: 'track-2', title: 'Party Mix', artist: '', bpm: null, key: '', durationSec: 180 },
  ],
};

test('host music list is empty when requests are off and lists tracks when on', () => {
  assert.equal(isSongRequestsEnabled(undefined), false);
  assert.equal(isSongRequestsEnabled(false), false);
  assert.equal(isSongRequestsEnabled(true), true);

  assert.deepEqual(hostMusicList(snapshot, false), []);
  assert.deepEqual(hostMusicList(snapshot, true), [
    { id: 'track-1', title: 'Midnight City', artist: 'M83', durationSec: 244 },
    { id: 'track-2', title: 'Party Mix', artist: '', durationSec: 180 },
  ]);

  const off = validateSongRequest({ signedIn: true, enabled: false, library: hostMusicList(snapshot, false), trackId: 'track-1' });
  assert.equal(off.ok, false);
  assert.equal(off.ok === false ? off.code : '', 'requests_off');
});

test('song request post validates sign in, switch and chosen track, then builds one plain chat line', () => {
  const tracks = hostMusicList(snapshot, true);
  const good = validateSongRequest({ signedIn: true, enabled: true, library: tracks, trackId: 'track-1' });
  assert.deepEqual(good, { ok: true, track: { id: 'track-1', title: 'Midnight City', artist: 'M83', durationSec: 244 } });

  const signedOut = validateSongRequest({ signedIn: false, enabled: true, library: tracks, trackId: 'track-1' });
  assert.equal(signedOut.ok, false);
  assert.equal(signedOut.ok === false ? signedOut.code : '', 'sign_in_required');

  const unknown = validateSongRequest({ signedIn: true, enabled: true, library: tracks, trackId: 'nope' });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.ok === false ? unknown.code : '', 'unknown_track');

  assert.equal(buildSongRequestChatLine('Listener', { title: 'Midnight City', artist: 'M83' }), 'Song request from Listener: Midnight City — M83');
  assert.equal(buildSongRequestChatLine('', { title: 'Party Mix' }), 'Song request from Listener: Party Mix');
});

test('accept and dismiss map to host resolutions and reject other actions', () => {
  assert.deepEqual(resolveSongRequestStatus('accept'), { ok: true, status: 'accepted' });
  assert.deepEqual(resolveSongRequestStatus('dismiss'), { ok: true, status: 'dismissed' });
  const bad = resolveSongRequestStatus('delete');
  assert.equal(bad.ok, false);
  assert.equal(bad.ok === false ? bad.code : '', 'bad_action');
});

type Row = Record<string, any>;
type FakeState = {
  station: Row;
  stateRow: Row | null;
  viewerUid: string;
  signedIn: boolean;
  requests: Row[];
  chatLines: string[];
  rateCount: number;
  queries: string[];
  newRequestId: string;
  teamModeratorId: string | null;
  invite: Row | null;
};

class FakeHttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function profileFor(uid: string): Row {
  if (uid === ownerId) return { id: ownerId, email: 'owner@freq.test', display_name: 'DJ Markk', handle: 'markk' };
  if (uid === moderatorId) return { id: moderatorId, email: 'mod@freq.test', display_name: 'Mod M', handle: 'mod' };
  return { id: listenerId, email: 'listener@freq.test', display_name: 'Listener', handle: 'listener' };
}

function baseState(overrides: Partial<FakeState> = {}): FakeState {
  return {
    station: {
      id: stationId,
      owner_id: ownerId,
      name: 'TheFrequency',
      host_name: 'markk',
      song_requests_enabled: false,
    },
    stateRow: { station_id: stationId, state: snapshot, revision: 1 },
    viewerUid: listenerId,
    signedIn: true,
    requests: [],
    chatLines: [],
    rateCount: 0,
    queries: [],
    newRequestId: requestId,
    teamModeratorId: null,
    invite: null,
    ...overrides,
  };
}

function makeSql(state: FakeState) {
  return (strings: TemplateStringsArray, ...values: any[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    state.queries.push(text);
    if (/^select .* from stations where id = \?::uuid/.test(text)) return Promise.resolve([state.station]);
    if (/^select id, email, display_name, handle from profiles where id = \?/.test(text)) return Promise.resolve([profileFor(String(values[0]))]);
    if (/from station_cohost_state/.test(text)) return Promise.resolve(state.stateRow ? [state.stateRow] : []);
    if (/insert into station_rate_limits/.test(text)) {
      state.rateCount += 1;
      return Promise.resolve([{ count: state.rateCount }]);
    }
    if (/from station_chat_blocks/.test(text)) return Promise.resolve([]);
    if (/^select 1 from station_song_requests/.test(text)) {
      const found = state.requests.find(
        (row) => row.station_id === values[0] && row.user_id === values[1] && row.track_id === values[2] && row.status === 'pending',
      );
      return Promise.resolve(found ? [{ exists: 1 }] : []);
    }
    if (/^insert into station_song_requests/.test(text)) {
      const row: Row = {
        id: state.newRequestId,
        station_id: values[0],
        user_id: values[1],
        requester_name: values[2],
        track_id: values[3],
        track_title: values[4],
        track_artist: values[5],
        status: 'pending',
        created_at: new Date('2026-12-23T12:00:00.000Z'),
        resolved_at: null,
      };
      state.requests.push(row);
      return Promise.resolve([row]);
    }
    if (/^insert into station_chat_messages/.test(text)) {
      state.chatLines.push(String(values[4]));
      return Promise.resolve([]);
    }
    if (/from station_cohost_invites i join stations s/.test(text)) {
      return Promise.resolve(state.invite ? [state.invite] : []);
    }
    if (/^select s\.owner_id, m\.role, m\.commands_allowed from stations s left join channel_team_members/.test(text)) {
      const role = state.teamModeratorId && values[0] === state.teamModeratorId ? 'moderator' : null;
      return Promise.resolve([{ owner_id: ownerId, role, commands_allowed: false }]);
    }
    if (/^select \* from station_song_requests/.test(text)) {
      return Promise.resolve(state.requests.filter((row) => row.station_id === values[0]).slice().sort((a, b) => b.created_at - a.created_at));
    }
    if (/^update station_song_requests/.test(text)) {
      const [status, resolvedBy, id, sid] = values;
      const row = state.requests.find((item) => item.id === id && item.station_id === sid);
      if (!row) return Promise.resolve([]);
      row.status = status;
      row.resolved_by = resolvedBy;
      row.resolved_at = new Date('2026-12-23T12:05:00.000Z');
      return Promise.resolve([row]);
    }
    if (/^update stations set song_requests_enabled = \? where id = \?::uuid/.test(text)) {
      if (values[1] === state.station.id) state.station.song_requests_enabled = values[0];
      return Promise.resolve([]);
    }
    throw new Error(`Unhandled SQL in test: ${text}`);
  };
}

async function call(
  state: FakeState,
  method: string,
  pathWithQuery: string,
  body?: unknown,
): Promise<{ status: number; data: Row }> {
  const url = new URL(`https://freq.test/api${pathWithQuery}`);
  const req = new Request(url.toString(), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    const res = await handleCohostRequest({
      req,
      env: { JWT_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgres://test' },
      sql: makeSql(state),
      url,
      path: url.pathname.replace(/^\/api/, ''),
      method,
      sessionUser: async () => {
        if (!state.signedIn) throw new FakeHttpError(401, 'Sign in first.', 'sign_in_required');
        return state.viewerUid;
      },
      json: (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
      readBody: async <T>(request: Request) => (await request.json()) as T,
      HttpError: FakeHttpError as any,
    });
    if (!res) throw new Error('Route did not match');
    return { status: res.status, data: (await res.json()) as Row };
  } catch (error) {
    if (error instanceof FakeHttpError) {
      return { status: error.status, data: { error: error.message, code: error.code } };
    }
    throw error;
  }
}

test('API: requests off by default, owner turns them on, host music list shows only when on', async () => {
  const state = baseState();
  const off = await call(state, 'GET', `/station-song-requests?stationId=${stationId}`);
  assert.equal(off.status, 200);
  assert.deepEqual(off.data, { ok: true, enabled: false, tracks: [] });

  // Listener cannot flip the switch.
  const denied = await call(state, 'POST', '/station-song-requests/setting', { stationId, enabled: true });
  assert.equal(denied.status, 403);
  assert.equal(denied.data.code, 'owner_only');
  assert.equal(state.station.song_requests_enabled, false);

  state.viewerUid = ownerId;
  const on = await call(state, 'POST', '/station-song-requests/setting', { stationId, enabled: true });
  assert.equal(on.status, 200);
  assert.deepEqual(on.data, { ok: true, enabled: true });
  assert.equal(state.station.song_requests_enabled, true);

  const list = await call(state, 'GET', `/station-song-requests?stationId=${stationId}`);
  assert.equal(list.status, 200);
  assert.equal(list.data.enabled, true);
  assert.deepEqual(list.data.tracks, hostMusicList(snapshot, true));
});

test('API: listener posts a request, it lands in chat, and off/unknown/rate-limited posts are refused', async () => {
  const state = baseState();
  const disabled = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-1' });
  assert.equal(disabled.status, 403);
  assert.equal(disabled.data.code, 'requests_off');

  state.station.song_requests_enabled = true;
  const unknown = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'not-in-list' });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.data.code, 'unknown_track');

  const posted = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-1' });
  assert.equal(posted.status, 201);
  assert.equal(posted.data.ok, true);
  assert.equal(posted.data.request.id, requestId);
  assert.equal(posted.data.request.requesterName, 'Listener');
  assert.equal(posted.data.request.trackTitle, 'Midnight City');
  assert.equal(posted.data.request.status, 'pending');
  assert.deepEqual(state.chatLines, ['Song request from Listener: Midnight City — M83']);

  const duplicate = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-1' });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.code, 'duplicate_request');

  state.rateCount = 5;
  const limited = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-2' });
  assert.equal(limited.status, 429);
  assert.equal(limited.data.code, 'rate_limited');
  assert.equal(state.chatLines.length, 1);
});

test('API: host sees requester and track, accepts or dismisses, and only the owner can decide', async () => {
  const state = baseState();
  state.station.song_requests_enabled = true;
  const posted = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-1' });
  assert.equal(posted.status, 201);

  // Listener cannot list or resolve host requests.
  const listDenied = await call(state, 'GET', `/station-song-requests/host?stationId=${stationId}`);
  assert.equal(listDenied.status, 403);
  const resolveDenied = await call(state, 'POST', '/station-song-requests/resolve', { stationId, requestId, action: 'accept' });
  assert.equal(resolveDenied.status, 403);
  assert.equal(resolveDenied.data.code, 'owner_only');

  state.viewerUid = ownerId;
  const hostList = await call(state, 'GET', `/station-song-requests/host?stationId=${stationId}`);
  assert.equal(hostList.status, 200);
  assert.equal(hostList.data.enabled, true);
  assert.equal(hostList.data.requests.length, 1);
  assert.equal(hostList.data.requests[0].requesterName, 'Listener');
  assert.equal(hostList.data.requests[0].trackTitle, 'Midnight City');
  assert.equal(hostList.data.requests[0].trackArtist, 'M83');

  const badAction = await call(state, 'POST', '/station-song-requests/resolve', { stationId, requestId, action: 'play' });
  assert.equal(badAction.status, 400);
  assert.equal(badAction.data.code, 'bad_action');

  const accepted = await call(state, 'POST', '/station-song-requests/resolve', { stationId, requestId, action: 'accept' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.request.status, 'accepted');

  const dismissed = await call(state, 'POST', '/station-song-requests/resolve', { stationId, requestId, action: 'dismiss' });
  assert.equal(dismissed.status, 200);
  assert.equal(dismissed.data.request.status, 'dismissed');

  state.viewerUid = listenerId;
  state.signedIn = false;
  const signedOut = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-2' });
  assert.equal(signedOut.status, 401);
});

test('API: a moderator who resolves a song request is recorded as resolved_by, not the owner', async () => {
  const state = baseState({ teamModeratorId: moderatorId });
  state.station.song_requests_enabled = true;
  const posted = await call(state, 'POST', '/station-song-requests', { stationId, trackId: 'track-1' });
  assert.equal(posted.status, 201);
  state.viewerUid = moderatorId;
  const hostList = await call(state, 'GET', `/station-song-requests/host?stationId=${stationId}`);
  assert.equal(hostList.status, 200);
  const resolved = await call(state, 'POST', '/station-song-requests/resolve', { stationId, requestId, action: 'accept' });
  assert.equal(resolved.status, 200);
  assert.equal(state.requests[0].resolved_by, moderatorId);
  assert.equal(resolved.data.request.status, 'accepted');
});

test('API: public invite preview never exposes the target email or handle', async () => {
  const state = baseState({
    invite: {
      id: 'invite-1',
      station_id: stationId,
      station_name: 'TheFrequency',
      station_artwork: null,
      token_hash: 'hash',
      role: 'cohost',
      target: 'private@example.com',
      max_uses: 1,
      use_count: 0,
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      revoked_at: null,
    },
  });
  const res = await call(state, 'GET', '/cohost/invite?token=secret-token');
  assert.equal(res.status, 200);
  assert.equal(res.data.valid, true);
  assert.equal('target' in res.data, false);
  assert.equal(JSON.stringify(res.data).includes('private@example.com'), false);
  assert.equal(res.data.stationName, 'TheFrequency');
});
