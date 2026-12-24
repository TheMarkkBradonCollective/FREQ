import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  HOSTING_CHROMEBOOK_URL,
  HOSTING_COPY,
  HOSTING_WINDOWS_URL,
  canRequestHosting,
  canCreateStation,
  hostingStatusFromRequest,
  hostingStatusLabel,
  isAutoApprovedHost,
  requestHostingStatus,
  reviewHostingRequestStatus,
  staffCanReviewHosting,
  teamRoleGrantsHosting,
} from './hosting.ts';
import {
  handleHostingRequest,
  readHostingState,
  requireHostingApproval,
} from '../functions/api/hosting.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const markEmail = 'markkisstickz96@gmail.com';
const markId = '11111111-1111-4111-8111-111111111111';
const founderId = '22222222-2222-4222-8222-222222222222';
const ownerId = '33333333-3333-4333-8333-333333333333';
const listenerId = '44444444-4444-4444-8444-444444444444';
const secondListenerId = '55555555-5555-4555-8555-555555555555';
const adminId = '66666666-6666-4666-8666-666666666666';
const supportId = '77777777-7777-4777-8777-777777777777';
const djId = '88888888-8888-4888-8888-888888888888';

type Row = Record<string, any>;

class FakeHttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Account = {
  id: string;
  email: string;
  display_name: string;
  handle: string;
  has_station?: boolean;
  owns_station?: boolean;
  staffRole?: string;
};

type FakeState = {
  accounts: Record<string, Account>;
  staff: Record<string, string>;
  requests: Row[];
  viewer: string;
  teamRoles: Record<string, string>;
};

function baseState(overrides: Partial<FakeState> = {}): FakeState {
  return {
    accounts: {
      [markId]: { id: markId, email: markEmail, display_name: 'Owner', handle: 'owner' },
      [founderId]: { id: founderId, email: 'founder@freq.test', display_name: 'Founder', handle: 'founder' },
      [ownerId]: { id: ownerId, email: 'existing@freq.test', display_name: 'Existing Host', handle: 'existing', has_station: true, owns_station: true },
      [listenerId]: { id: listenerId, email: 'listener@freq.test', display_name: 'Listener', handle: 'listener' },
      [secondListenerId]: { id: secondListenerId, email: 'second@freq.test', display_name: 'Second Listener', handle: 'second' },
      [adminId]: { id: adminId, email: 'admin@freq.test', display_name: 'Admin', handle: 'admin' },
      [supportId]: { id: supportId, email: 'support@freq.test', display_name: 'Support', handle: 'support' },
      [djId]: { id: djId, email: 'dj@freq.test', display_name: 'Channel DJ', handle: 'dj' },
    },
    staff: { [adminId]: 'admin', [supportId]: 'support', [founderId]: 'founder' },
    requests: [],
    viewer: listenerId,
    teamRoles: {},
    ...overrides,
  };
}

function makeSql(state: FakeState) {
  let seq = 0;
  const nextId = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
  const now = '2026-12-24T12:00:00.000Z';
  const accountFor = (uid: string) => state.accounts[uid];
  const profileRow = (uid: string) => {
    const account = accountFor(uid);
    if (!account) return null;
    return {
      ...account,
      has_station: Boolean(account.has_station),
      staff_role: state.staff[uid] ?? account.staffRole ?? null,
      owns_station: Boolean(account.owns_station),
    };
  };
  const sql = (strings: TemplateStringsArray, ...values: any[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    if (text.startsWith('select p.id, p.email, p.has_station')) {
      const row = profileRow(String(values[0]));
      return Promise.resolve(row ? [row] : []);
    }
    if (/^select role from staff_members/.test(text)) {
      const role = state.staff[String(values[0])];
      return Promise.resolve(role ? [{ role }] : []);
    }
    if (/^select id, user_id, status, requested_at, reviewed_by, reviewed_at, note from hosting_requests where user_id = \?::uuid/.test(text)) {
      const found = state.requests.find((row) => row.user_id === String(values[0]));
      return Promise.resolve(found ? [{ ...found }] : []);
    }
    if (/^select id, user_id, status, requested_at, reviewed_by, reviewed_at, note from hosting_requests where id = \?::uuid/.test(text)) {
      const found = state.requests.find((row) => row.id === String(values[0]));
      return Promise.resolve(found ? [{ ...found }] : []);
    }
    if (text.startsWith("insert into hosting_requests (user_id, status, requested_at) values (?::uuid, 'pending', now())")) {
      const uid = String(values[0]);
      if (state.requests.some((row) => row.user_id === uid)) return Promise.resolve([]);
      const row = { id: nextId(), user_id: uid, status: 'pending', requested_at: now, reviewed_by: null, reviewed_at: null, note: null };
      state.requests.push(row);
      return Promise.resolve([{ ...row }]);
    }
    if (text.startsWith("insert into hosting_requests (user_id, status, requested_at, reviewed_at, note) values (?::uuid, 'approved', now(), now(), 'Automatic approval')")) {
      const uid = String(values[0]);
      const existing = state.requests.find((row) => row.user_id === uid);
      if (existing) {
        existing.status = 'approved';
        existing.reviewed_at = existing.reviewed_at ?? now;
        existing.note = existing.note ?? 'Automatic approval';
        return Promise.resolve([{ ...existing }]);
      }
      const row = { id: nextId(), user_id: uid, status: 'approved', requested_at: now, reviewed_by: null, reviewed_at: now, note: 'Automatic approval' };
      state.requests.push(row);
      return Promise.resolve([{ ...row }]);
    }
    if (text.startsWith('select r.id, r.user_id, r.status, r.requested_at, r.reviewed_by, r.reviewed_at, r.note, p.display_name, p.handle, p.email from hosting_requests r join profiles p on p.id = r.user_id')) {
      const rows: Row[] = state.requests
        .map((row): Row => {
          const account = accountFor(String(row.user_id));
          return {
            ...row,
            display_name: account?.display_name ?? '',
            handle: account?.handle ?? '',
            email: account?.email ?? '',
          };
        })
        .sort((a: Row, b: Row) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) || String(a.requested_at).localeCompare(String(b.requested_at)));
      return Promise.resolve(rows);
    }
    if (text.startsWith('update hosting_requests set status = ?')) {
      const [decision, reviewer, note, requestId] = values;
      const found = state.requests.find((row) => row.id === String(requestId) && row.status === 'pending');
      if (!found) return Promise.resolve([]);
      found.status = String(decision);
      found.reviewed_by = String(reviewer);
      found.reviewed_at = now;
      found.note = note ?? found.note;
      return Promise.resolve([{ ...found }]);
    }
    throw new Error(`Unexpected SQL in fake: ${text}`);
  };
  return sql;
}

async function callHosting(
  state: FakeState,
  path: string,
  method: 'GET' | 'POST',
  viewer: string,
  body: Row = {},
): Promise<{ status: number; body: Row }> {
  const sql = makeSql(state);
  let status = 200;
  let payload: Row = {};
  const res = await handleHostingRequest({
    req: { method } as Request,
    env: { JWT_SECRET: 'test-secret' },
    sql,
    url: new URL(`http://freq.test/api${path}`),
    path,
    method,
    sessionUser: async () => {
      if (!viewer) throw new FakeHttpError(401, 'Sign in first.');
      return viewer;
    },
    json: (data: unknown, code = 200) => {
      status = code;
      payload = data as Row;
      return { status, body: payload } as unknown as Response;
    },
    readBody: async <T>() => body as T,
    HttpError: FakeHttpError,
  });
  if (res) return { status: (res as unknown as { status: number }).status, body: (res as unknown as { body: Row }).body };
  return { status, body: payload };
}

test('hosting copy is exact and download links point to the Windows exe and Chromebook desk page', () => {
  assert.equal(HOSTING_COPY.explain, 'Hosting runs in the FREQ Studio apps on a laptop. Ask once and our staff will review it.');
  assert.equal(HOSTING_COPY.requestButton, 'Request to host');
  assert.equal(HOSTING_COPY.sentButton, 'Request sent. We will review it.');
  assert.equal(HOSTING_COPY.windowsButton, 'Download FREQ Studio for Windows');
  assert.equal(HOSTING_COPY.chromebookButton, 'Get FREQ Studio for Chromebook');
  assert.equal(HOSTING_COPY.appLine, 'Go on air from the app, never from here.');
  assert.match(HOSTING_WINDOWS_URL, /releases\/download\/v\d+\.\d+\.\d+\/FREQ-Studio-.*-Setup\.exe$/);
  assert.equal(HOSTING_CHROMEBOOK_URL, './desk');
});

test('owner account, markkisstickz96@gmail.com and existing station owners are auto-approved', () => {
  assert.equal(isAutoApprovedHost({ email: markEmail }), true);
  assert.equal(isAutoApprovedHost({ email: '  MARKKISSTICKZ96@GMAIL.COM ' }), true);
  assert.equal(isAutoApprovedHost({ email: 'someone@freq.test', staffRole: 'founder' }), true);
  assert.equal(isAutoApprovedHost({ email: 'existing@freq.test', hasStation: true }), true);
  assert.equal(isAutoApprovedHost({ email: 'existing@freq.test', hasOwnedStation: true }), true);
  assert.equal(isAutoApprovedHost({ email: 'listener@freq.test' }), false);
  assert.equal(isAutoApprovedHost({ email: 'support@freq.test', staffRole: 'support' }), false);
});

test('hosting status labels and request/review transitions are plain and one-way', () => {
  assert.equal(hostingStatusFromRequest(null), 'not_requested');
  assert.equal(hostingStatusFromRequest({ status: 'pending' }), 'pending');
  assert.equal(hostingStatusLabel('not_requested'), 'Not requested');
  assert.equal(hostingStatusLabel('pending'), 'Waiting');
  assert.equal(hostingStatusLabel('approved'), 'Approved');
  assert.equal(hostingStatusLabel('declined'), 'Declined');

  assert.equal(canRequestHosting('not_requested'), true);
  assert.equal(canRequestHosting('pending'), false);
  assert.equal(canRequestHosting('approved'), false);
  assert.equal(canRequestHosting('declined'), false);
  assert.deepEqual(requestHostingStatus('not_requested'), { ok: true, status: 'pending' });
  assert.equal(requestHostingStatus('pending').ok, false);
  assert.equal(requestHostingStatus('declined').ok, false);
  assert.equal(requestHostingStatus('approved').ok, false);

  assert.deepEqual(reviewHostingRequestStatus('pending', 'approved'), { ok: true, status: 'approved' });
  assert.deepEqual(reviewHostingRequestStatus('pending', 'decline'), { ok: true, status: 'declined' });
  assert.equal(reviewHostingRequestStatus('pending', 'maybe').ok, false);
  assert.equal(reviewHostingRequestStatus('approved', 'declined').ok, false);
  assert.equal(reviewHostingRequestStatus('declined', 'approved').ok, false);
  assert.equal(canCreateStation(true), true);
  assert.equal(canCreateStation(false), false);
});

test('staff queue permission allows admins and above, not support, moderators or listeners', () => {
  assert.equal(staffCanReviewHosting('founder'), true);
  assert.equal(staffCanReviewHosting('director'), true);
  assert.equal(staffCanReviewHosting('manager'), true);
  assert.equal(staffCanReviewHosting('admin'), true);
  assert.equal(staffCanReviewHosting('moderator'), false);
  assert.equal(staffCanReviewHosting('support'), false);
  assert.equal(staffCanReviewHosting(null), false);
  assert.equal(staffCanReviewHosting('listener'), false);
});

test('team roles never grant hosting or a station', () => {
  for (const role of ['owner', 'dj', 'producer', 'moderator', 'cohost', null, undefined]) {
    assert.equal(teamRoleGrantsHosting(role), false);
  }
  const team = read('functions/api/team.ts');
  assert.equal(team.includes('hosting_requests'), false);
  assert.equal(/insert into stations/i.test(team), false);
  assert.equal(/set\s+has_station\s*=\s*true/i.test(team), false);
});

test('request once: a listener asks once, staff queue is permission-gated, decline closes it', async () => {
  const state = baseState();

  const before = await callHosting(state, '/hosting', 'GET', listenerId);
  assert.equal(before.status, 200);
  assert.equal(before.body.status, 'not_requested');
  assert.equal(before.body.canRequest, true);

  const asked = await callHosting(state, '/hosting/request', 'POST', listenerId);
  assert.equal(asked.status, 201);
  assert.equal(asked.body.status, 'pending');
  assert.equal(state.requests.length, 1);

  const again = callHosting(state, '/hosting/request', 'POST', listenerId);
  await assert.rejects(again, (e: FakeHttpError) => e.status === 409 && e.code === 'already_requested');
  assert.equal(state.requests.length, 1);

  const waiting = await callHosting(state, '/hosting/status', 'GET', listenerId);
  assert.equal(waiting.body.status, 'pending');
  assert.equal(waiting.body.canRequest, false);

  const supportQueue = callHosting(state, '/staff/hosting-requests', 'GET', supportId);
  await assert.rejects(supportQueue, (e: FakeHttpError) => e.status === 403 && e.code === 'staff_forbidden');
  const supportReview = callHosting(state, '/staff/hosting-requests/review', 'POST', supportId, {
    requestId: state.requests[0].id,
    decision: 'approved',
  });
  await assert.rejects(supportReview, (e: FakeHttpError) => e.status === 403 && e.code === 'staff_forbidden');
  assert.equal(state.requests[0].status, 'pending');

  const queue = await callHosting(state, '/staff/hosting-requests', 'GET', adminId);
  assert.equal(queue.status, 200);
  assert.equal(queue.body.requests.length, 1);
  assert.equal(queue.body.queue.length, 1);
  assert.equal(queue.body.requests[0].displayName, 'Listener');
  assert.equal(queue.body.requests[0].email, 'listener@freq.test');
  assert.equal(queue.body.requests[0].status, 'pending');
  assert.ok(queue.body.requests[0].requestedAt);

  const declined = await callHosting(state, '/hosting/requests/review', 'POST', adminId, {
    requestId: state.requests[0].id,
    decision: 'declined',
  });
  assert.equal(declined.status, 200);
  assert.equal(declined.body.request.status, 'declined');

  const afterDecline = await callHosting(state, '/hosting', 'GET', listenerId);
  assert.equal(afterDecline.body.status, 'declined');
  assert.equal(afterDecline.body.canRequest, false);
  const askAgain = callHosting(state, '/hosting/request', 'POST', listenerId);
  await assert.rejects(askAgain, (e: FakeHttpError) => e.status === 409 && e.code === 'already_requested');
  assert.equal(state.requests.length, 1);
});

test('staff approve grants hosting once and a reviewed request cannot change again', async () => {
  const state = baseState();
  await callHosting(state, '/hosting/request', 'POST', secondListenerId);
  const requestId = state.requests[0].id;

  const badDecision = callHosting(state, '/hosting/requests/review', 'POST', adminId, { requestId, decision: 'maybe' });
  await assert.rejects(badDecision, (e: FakeHttpError) => e.status === 400 && e.code === 'bad_decision');

  const approved = await callHosting(state, '/hosting/requests/review', 'POST', adminId, { requestId, decision: 'approve' });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.request.status, 'approved');

  const status = await callHosting(state, '/hosting', 'GET', secondListenerId);
  assert.equal(status.body.status, 'approved');
  assert.equal(status.body.approved, true);
  assert.equal(status.body.canRequest, false);

  const twice = callHosting(state, '/hosting/requests/review', 'POST', adminId, { requestId, decision: 'declined' });
  await assert.rejects(twice, (e: FakeHttpError) => e.status === 409 && e.code === 'not_pending');
  assert.equal(state.requests[0].status, 'approved');

  const askAgain = callHosting(state, '/hosting/request', 'POST', secondListenerId);
  await assert.rejects(askAgain, (e: FakeHttpError) => e.status === 409 && e.code === 'already_approved');
});

test('auto-approved accounts see approved without asking; ordinary listeners and channel DJs do not', async () => {
  const state = baseState();
  for (const uid of [markId, founderId, ownerId]) {
    const res = await callHosting(state, '/hosting', 'GET', uid);
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'approved');
    assert.equal(res.body.approved, true);
  }
  assert.equal(state.requests.filter((row) => row.status === 'approved').length >= 3, true);

  state.viewer = listenerId;
  const normal = await callHosting(state, '/hosting', 'GET', listenerId);
  assert.equal(normal.body.status, 'not_requested');

  // A DJ on someone else's channel is still just a listener for hosting.
  const channelDj = state.accounts[djId];
  channelDj.has_station = false;
  channelDj.owns_station = false;
  state.teamRoles[djId] = 'dj';
  const dj = await callHosting(state, '/hosting', 'GET', djId);
  assert.equal(dj.body.status, 'not_requested');
  assert.equal(dj.body.approved, false);
  assert.equal(teamRoleGrantsHosting(state.teamRoles[djId]), false);
});

test('only approved accounts may create or keep a station on the server', async () => {
  const state = baseState();
  const sql = makeSql(state);
  const unapproved = requireHostingApproval(sql, listenerId, FakeHttpError);
  await assert.rejects(unapproved, (e: FakeHttpError) => e.status === 403 && e.code === 'hosting_not_approved');

  await assert.doesNotReject(requireHostingApproval(sql, ownerId, FakeHttpError));
  await assert.doesNotReject(requireHostingApproval(sql, markId, FakeHttpError));

  const approvedState = await readHostingState(sql, listenerId, FakeHttpError);
  assert.equal(approvedState.approved, false);

  const api = read('functions/api/[[path]].ts');
  assert.match(api, /Only approved hosts may rename, select or remove a station[\s\S]{0,260}requireHostingApproval\(sql, uid, HttpError\)/);
  assert.match(api, /path === '\/channels' && m === 'POST'[\s\S]{0,300}requireHostingApproval/);
  assert.match(api, /path === '\/stations' && m === 'POST'[\s\S]{0,450}requireHostingApproval\(sql, uid, HttpError\)/);
  assert.match(api, /path === '\/stations\/heartbeat' && m === 'POST'[\s\S]{0,300}requireHostingApproval\(sql, uid, HttpError\)/);
  assert.match(api, /p\.hasStation === true[\s\S]{0,240}requireHostingApproval\(sql, uid, HttpError\)/);
  assert.match(api, /handleHostingRequest\(/);
  assert.match(api, /ensureHostingSchema\(sql\)/);
});

test('settings shows the Hosting section and the staff console has a permission-gated Approve / Decline queue', () => {
  const panel = read('components/HostingPanel.tsx');
  for (const copy of [
    'Hosting runs in the FREQ Studio apps on a laptop. Ask once and our staff will review it.',
    'Request to host',
    'Request sent. We will review it.',
    'Download FREQ Studio for Windows',
    'Get FREQ Studio for Chromebook',
    'Go on air from the app, never from here.',
  ]) {
    assert.equal(panel.includes(copy), true, `HostingPanel should include: ${copy}`);
  }
  assert.match(panel, /disabled=\{requesting \|\| shown === 'pending'\}/);
  assert.match(panel, /HOSTING_WINDOWS_URL/);
  assert.match(panel, /HOSTING_CHROMEBOOK_URL/);
  assert.match(panel, /Download FREQ Studio for Windows/);
  assert.match(panel, /Get FREQ Studio for Chromebook/);

  const settings = read('components/AccountSettingsView.tsx');
  assert.match(settings, /<HostingPanel \/>/);
  assert.match(settings, />Settings</);

  const profile = read('components/ProfileView.tsx');
  assert.match(profile, /label="Settings"/);
  assert.match(profile, /onNavigate\(AppView\.ACCOUNT\)/);

  const staff = read('components/StaffConsoleView.tsx');
  assert.match(staff, /hasPermission\('hosting\.review'\)/);
  assert.match(staff, /hostingRequests\.map/);
  assert.match(staff, />\s*Approve\s*</);
  assert.match(staff, />\s*Decline\s*</);
  assert.match(staff, /entry\.displayName/);
  assert.match(staff, /entry\.email/);
  assert.match(staff, /entry\.requestedAt/);
});

test('no go-on-air, creator studio or broadcaster control is left in the listener web app', () => {
  const componentsDir = new URL('../components/', import.meta.url);
  const deskOnly = new Set(['DeskPage.tsx', 'DeskLivePanel.tsx', 'OfflineScreen.tsx']);
  const forbiddenButton = />\s*(Go Live|Go live|Go on air|Go Off Air|Go off air|Start show|End show|Creator Studio|Creator studio|Creator dashboard|Broadcaster dashboard)\s*</i;
  const forbiddenRoute = /AppView\.(STUDIO|DASHBOARD|SCHEDULE|ANALYTICS|HOST_APPS)/;
  const files = readdirSync(componentsDir).filter((name) => name.endsWith('.tsx') && !deskOnly.has(name));
  assert.ok(files.length > 10);
  for (const name of files) {
    const source = read(`components/${name}`);
    assert.doesNotMatch(source, forbiddenButton, `${name} has a go-on-air/creator/broadcaster button`);
    assert.doesNotMatch(source, forbiddenRoute, `${name} links to a studio/creator/broadcaster route`);
  }
  const app = read('App.tsx');
  assert.doesNotMatch(app, forbiddenButton);
  assert.doesNotMatch(app, forbiddenRoute);
  const html = read('index.html');
  assert.doesNotMatch(html, forbiddenButton);
  // The co-host console still shows decks, mix and chat, but no live transport buttons.
  const cohost = read('components/CohostConsole.tsx');
  assert.doesNotMatch(cohost, forbiddenButton);
  assert.equal(/relay\.start|relay\.stop/.test(cohost), false);
  assert.match(cohost, /never from this website/);
  // Old host/creator browser components are gone.
  for (const removed of [
    'BroadcasterStudio.tsx',
    'DesktopBroadcastControls.tsx',
    'CreatorDashboard.tsx',
    'CreateStationWizard.tsx',
    'HostAppsGate.tsx',
    'ShowScheduler.tsx',
    'MusicManager.tsx',
    'MonetizationHub.tsx',
    'AnalyticsDashboard.tsx',
    'SettingsView.tsx',
    'StreamSettingsPanel.tsx',
  ]) {
    assert.equal(files.includes(removed), false, `${removed} should be removed`);
  }
});
