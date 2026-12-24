import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEAM_ACTIONS,
  TEAM_ROLES,
  canRespondToInvite,
  canTeamRunCommand,
  canUseDeck,
  deckHolderLabel,
  deckLockError,
  describeHandover,
  normalizeUsername,
  onAirName,
  roleAbilities,
  teamCan,
  teamRoleLabel,
  validateDeckPositions,
  validateInviteUsername,
  type TeamAction,
} from './channelTeam.ts';
import { makeChannelVisit, visitHostName } from './channelHistory.ts';
import { handleTeamRequest, teamPublicFieldsForStation, type TeamApiDeps } from '../functions/api/team.ts';

const ownerId = '11111111-1111-4111-8111-111111111111';
const djId = '22222222-2222-4222-8222-222222222222';
const producerId = '33333333-3333-4333-8333-333333333333';
const moderatorId = '44444444-4444-4444-8444-444444444444';
const targetId = '55555555-5555-4555-8555-555555555555';
const stationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const sessionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

// ------------------------------------------------------------------ pure rules

test('role matrix: every team action is allowed for the right roles and denied for the rest', () => {
  const allTrue: Record<TeamAction, boolean> = Object.fromEntries(TEAM_ACTIONS.map((a) => [a, true])) as Record<TeamAction, boolean>;
  const expected: Record<string, Partial<Record<TeamAction, boolean>>> = {
    owner: allTrue,
    dj: { view: true, chat: true, load_deck: true, play_deck: true, desk_commands: true, go_live: true },
    producer: { view: true, chat: true },
    moderator: { view: true, chat: true, moderate_chat: true, drop_requests: true },
  };
  for (const role of TEAM_ROLES) {
    for (const action of TEAM_ACTIONS) {
      assert.equal(teamCan(role, action), expected[role][action] === true, `${role} ${action}`);
    }
  }
  assert.equal(teamCan('stranger', 'view'), false);
  assert.equal(teamCan(null, 'chat'), false);
  assert.equal(teamCan(undefined, 'view'), false);
  assert.deepEqual(TEAM_ROLES.map(teamRoleLabel), ['Owner', 'DJ', 'Producer', 'Moderator']);
});

test('producer gets desk commands only when the owner allows it, and only mixer/FX kinds', () => {
  assert.equal(teamCan('producer', 'desk_commands'), false);
  assert.equal(teamCan('producer', 'desk_commands', { commandsAllowed: true }), true);
  assert.equal(teamCan('moderator', 'desk_commands', { commandsAllowed: true }), false);
  assert.equal(teamCan('dj', 'desk_commands'), true);

  for (const kind of ['fx.set', 'mix.fader', 'mix.crossfader', 'mix.assign']) {
    assert.equal(canTeamRunCommand('producer', kind), false, kind);
    assert.equal(canTeamRunCommand('producer', kind, { commandsAllowed: true }), true, kind);
  }
  for (const kind of ['deck.load', 'deck.play', 'deck.pause', 'deck.cue', 'deck.tempo', 'deck.fx', 'relay.start', 'relay.stop']) {
    assert.equal(canTeamRunCommand('producer', kind, { commandsAllowed: true }), false, kind);
    assert.equal(canTeamRunCommand('dj', kind), true, kind);
    assert.equal(canTeamRunCommand('owner', kind), true, kind);
    assert.equal(canTeamRunCommand('moderator', kind), false, kind);
  }
  assert.equal(canTeamRunCommand('owner', 'not.a.command'), false);

  const producerAbilities = roleAbilities('producer', { commandsAllowed: false });
  assert.ok(producerAbilities.can.includes('Watch the live desk and team room'));
  assert.ok(producerAbilities.can.includes('Post in channel chat'));
  assert.ok(producerAbilities.cannot.includes('Use desk commands'));
  assert.ok(producerAbilities.cannot.includes('Run or stop the show in FREQ Studio'));
  const allowedAbilities = roleAbilities('producer', { commandsAllowed: true });
  assert.ok(allowedAbilities.can.includes('Use desk commands'));
  const moderatorAbilities = roleAbilities('moderator');
  assert.ok(moderatorAbilities.can.includes('Clear chat'));
  assert.ok(moderatorAbilities.can.includes('Drop song requests'));
  assert.ok(moderatorAbilities.cannot.includes('Load tracks on a deck'));
  const djAbilities = roleAbilities('dj');
  assert.ok(djAbilities.can.includes('Load tracks on their deck'));
  assert.ok(djAbilities.cannot.includes('Add or remove people'));
});

test('deck locking: only the holder can load or play that deck', () => {
  const holders = { deckAUserId: djId, deckBUserId: null };
  assert.equal(canUseDeck({ role: 'dj', userId: djId, deck: 'A', holders }), true);
  assert.equal(canUseDeck({ role: 'dj', userId: targetId, deck: 'A', holders }), false);
  assert.equal(canUseDeck({ role: 'dj', userId: targetId, deck: 'B', holders }), false);
  // Free deck: the owner can still use it as local host, DJ members cannot.
  assert.equal(canUseDeck({ role: 'owner', userId: ownerId, deck: 'B', holders }), true);
  assert.equal(canUseDeck({ role: 'owner', userId: ownerId, deck: 'A', holders }), false);
  assert.equal(canUseDeck({ role: 'dj', userId: djId, deck: 'B', holders }), false);
  // Producer and moderator never use a deck, even if assigned.
  assert.equal(canUseDeck({ role: 'producer', userId: producerId, deck: 'B', holders }), false);
  assert.equal(canUseDeck({ role: 'moderator', userId: moderatorId, deck: 'B', holders }), false);

  assert.equal(deckLockError({ role: 'dj', userId: djId, kind: 'deck.load', payload: { deck: 'A' }, holders }), null);
  assert.match(String(deckLockError({ role: 'dj', userId: targetId, kind: 'deck.play', payload: { deck: 'A' }, holders })), /Deck A/);
  assert.match(String(deckLockError({ role: 'owner', userId: ownerId, kind: 'deck.load', payload: { deck: 'A' }, holders })), /Deck A/);
  assert.equal(deckLockError({ role: 'producer', userId: producerId, kind: 'fx.set', payload: {}, holders }), null);
});

test('deck positions validate owner or DJ only and on-air names follow deck holders', () => {
  assert.deepEqual(
    validateDeckPositions({ ownerId, djUserIds: [djId], deckAUserId: djId, deckBUserId: djId }),
    { ok: true, deckAUserId: djId, deckBUserId: djId },
  );
  assert.deepEqual(
    validateDeckPositions({ ownerId, djUserIds: [djId], deckAUserId: ownerId, deckBUserId: djId }),
    { ok: true, deckAUserId: ownerId, deckBUserId: djId },
  );
  assert.equal(validateDeckPositions({ ownerId, djUserIds: [djId], deckAUserId: producerId }).ok, false);
  assert.equal(validateDeckPositions({ ownerId, djUserIds: [djId], deckBUserId: moderatorId }).ok, false);
  assert.deepEqual(validateDeckPositions({ ownerId, djUserIds: [], deckAUserId: '', deckBUserId: null }), { ok: true, deckAUserId: null, deckBUserId: null });

  assert.equal(onAirName({ stationName: 'TheFrequency', deckA: { userId: djId, name: 'DJ A' }, deckB: { userId: djId, name: 'DJ A' } }), 'DJ A');
  assert.equal(onAirName({ stationName: 'TheFrequency', deckA: { userId: djId, name: 'DJ A' }, deckB: { userId: targetId, name: 'DJ B' } }), 'DJ A & DJ B');
  assert.equal(onAirName({ stationName: 'TheFrequency', deckA: null, deckB: { userId: djId, name: 'DJ A' } }), 'DJ A');
  assert.equal(onAirName({ stationName: 'TheFrequency', deckA: null, deckB: null }), 'TheFrequency');
  assert.equal(onAirName({ stationName: 'TheFrequency', deckA: null, deckB: null, driverName: 'MarkkIsStickz' }), 'MarkkIsStickz');
  assert.equal(onAirName({ stationName: '', deckA: null, deckB: null }), 'FREQ channel');
  assert.equal(deckHolderLabel({ userId: djId, name: '  DJ   A ' }), 'DJ A');
  assert.equal(deckHolderLabel(null), '');
});

test('invites normalize usernames, respond only to the right account while pending, and handover text is plain', () => {
  assert.equal(normalizeUsername('  @DJ_Markk '), 'dj_markk');
  assert.deepEqual(validateInviteUsername('@markk'), { ok: true, username: 'markk' });
  assert.equal(validateInviteUsername('').ok, false);
  assert.equal(validateInviteUsername('x').ok, false);
  assert.equal(canRespondToInvite({ userId: targetId, status: 'pending' }, targetId), true);
  assert.equal(canRespondToInvite({ userId: targetId, status: 'pending' }, ownerId), false);
  assert.equal(canRespondToInvite({ userId: targetId, status: 'accepted' }, targetId), false);
  assert.equal(canRespondToInvite({ userId: targetId, status: 'declined' }, targetId), false);
  assert.equal(describeHandover('A', 'DJ B', 'DJ A'), 'Deck A handed over from DJ A to DJ B.');
  assert.equal(describeHandover('B', 'DJ B'), 'Deck B handed over to DJ B.');
});

// ------------------------------------------------------------------ fake SQL

type Row = Record<string, any>;

class FakeDb {
  station: Row;
  profiles: Row[];
  members: Row[];
  invites: Row[];
  sessions: Row[];
  history: Row[];
  chat: Row[];
  commands: Row[];
  actions: Row[];
  viewerUid: string;
  signedIn: boolean;
  sql: any;

  constructor() {
    this.station = { id: stationId, owner_id: ownerId, name: 'TheFrequency', host_name: 'markk', is_live: false, listeners: 4, relay_key: 'thefrequency' };
    this.profiles = [
      { id: ownerId, email: 'owner@freq.test', display_name: 'Owner Markk', handle: 'markk' },
      { id: djId, email: 'dja@freq.test', display_name: 'DJ A', handle: 'dja' },
      { id: producerId, email: 'prod@freq.test', display_name: 'Producer P', handle: 'prod' },
      { id: moderatorId, email: 'mod@freq.test', display_name: 'Mod M', handle: 'mod' },
      { id: targetId, email: 'djb@freq.test', display_name: 'DJ B', handle: 'djb' },
    ];
    this.members = [];
    this.invites = [];
    this.sessions = [];
    this.history = [];
    this.chat = [];
    this.commands = [];
    this.actions = [];
    this.viewerUid = ownerId;
    this.signedIn = true;
    let counter = 0;
    const nextId = (prefix: string) => `${prefix.repeat(8).slice(0, 8)}-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
    const now = '2026-12-23T12:00:00.000Z';
    const profile = (id: string) => this.profiles.find((p) => p.id === id) || { id, display_name: 'User', handle: '' };
    const activeSession = () => this.sessions.find((s) => s.station_id === stationId && !s.ended_at) || null;
    const closedHistory = () => {
      for (const row of this.history) if (!row.ended_at) row.ended_at = now;
    };
    const recordHistory = (session: Row | null, at: string) => {
      closedHistory();
      const mk = (userId: string | null, name: string, role: string, deck: string) => {
        this.history.push({
          id: nextId('c'), station_id: stationId, session_id: session?.id || null, user_id: userId,
          display_name: name, role, deck, started_at: at, ended_at: null, created_at: at,
        });
      };
      const a = session?.deck_a_user_id ? profile(session.deck_a_user_id) : null;
      const b = session?.deck_b_user_id ? profile(session.deck_b_user_id) : null;
      if (a && b && a.id === b.id) mk(a.id, a.display_name, a.id === ownerId ? 'owner' : 'dj', 'A,B');
      else {
        if (a) mk(a.id, a.display_name, a.id === ownerId ? 'owner' : 'dj', 'A');
        if (b) mk(b.id, b.display_name, b.id === ownerId ? 'owner' : 'dj', 'B');
      }
      if (!a && !b) mk(null, this.station.name, 'channel', '');
    };
    const markLive = (uid: string, live: boolean) => {
      let session = activeSession();
      if (live) {
        if (!session) {
          session = { id: nextId('5'), station_id: stationId, live: false, started_by: null, started_at: null, ended_at: null, deck_a_user_id: null, deck_b_user_id: null, updated_by: uid, updated_at: now, created_at: now };
          this.sessions.push(session);
        }
        session.live = true;
        session.started_at = session.started_at || now;
        session.started_by = session.started_by || uid;
        session.updated_by = uid;
        return session;
      }
      closedHistory();
      if (session) { session.live = false; session.ended_at = now; session.updated_by = uid; }
      return session;
    };
    const mapHistory = () => this.history.slice().sort((x, y) => String(y.started_at).localeCompare(String(x.started_at)));

    this.sql = (strings: TemplateStringsArray, ...values: any[]) => {
      const text = strings.join('?').replace(/\s+/g, ' ').trim();

      if (/^select id, owner_id, name, host_name/.test(text)) return Promise.resolve([this.station]);
      if (/^select id, (email, )?display_name, handle(, email)? from profiles where id = \?$/.test(text)) return Promise.resolve([profile(String(values[0]))]);
      if (/^select id, display_name, handle from profiles where id = \?$/.test(text)) return Promise.resolve([profile(String(values[0]))]);
      if (/^select station_id, state, revision, driver, studio_online_at, studio_window_closed, updated_at from station_cohost_state/.test(text)) return Promise.resolve([]);
      if (/^select driver from station_cohost_state where station_id = \?::uuid limit 1/.test(text)) return Promise.resolve([{ driver: { name: 'MarkkIsStickz' } }]);
      if (/^select p\.display_name, p\.handle from stations s join profiles p on p\.id = s\.owner_id/.test(text)) return Promise.resolve([{ display_name: 'Owner Markk', handle: 'markk' }]);
      if (/^select id, display_name, handle, email from profiles where lower\(handle\) = \? or lower\(email\) = \?/.test(text)) {
        const q = String(values[0]).toLowerCase();
        const found = this.profiles.find((p) => String(p.handle).toLowerCase() === q || String(p.email).toLowerCase() === q);
        return Promise.resolve(found ? [found] : []);
      }
      if (/^select id from channel_team_members where station_id = \?::uuid and user_id = \?::uuid limit 1/.test(text)) {
        const found = this.members.find((m) => m.station_id === values[0] && m.user_id === values[1]);
        return Promise.resolve(found ? [{ id: found.id }] : []);
      }
      if (/^select \* from channel_team_invites where station_id = \?::uuid and user_id = \?::uuid and status = 'pending' limit 1/.test(text)) {
        return Promise.resolve(this.invites.filter((i) => i.station_id === values[0] && i.user_id === values[1] && i.status === 'pending').slice(0, 1));
      }
      if (/^insert into channel_team_invites /i.test(text)) {
        const row: Row = { id: nextId('1'), station_id: values[0], user_id: values[1], invited_by: values[2], role: values[3], commands_allowed: values[4], status: 'pending', created_at: now, responded_at: null };
        this.invites.push(row);
        return Promise.resolve([{ ...row }]);
      }
      if (/^update channel_team_invites set role = \?/.test(text)) {
        const row = this.invites.find((i) => i.id === values[3]);
        if (!row) return Promise.resolve([]);
        row.role = values[0]; row.commands_allowed = values[1]; row.invited_by = values[2]; row.created_at = now;
        return Promise.resolve([{ ...row }]);
      }
      if (/^insert into station_cohost_actions/.test(text)) {
        this.actions.push({ station_id: values[0], actor_user_id: values[1], actor_name: values[2], actor_role: values[3], action: values[4], detail: values[5] });
        return Promise.resolve([]);
      }
      if (/^select i\.\*, s\.name as station_name, p\.display_name as invited_by_name, target\.display_name as target_name/.test(text)) {
        const uid = values[0];
        const rows = this.invites.filter((i) => i.user_id === uid && i.status === 'pending').map((i) => {
          const target = profile(i.user_id);
          const inviter = profile(i.invited_by);
          return { ...i, station_name: this.station.name, invited_by_name: inviter.display_name, target_name: target.display_name, target_handle: target.handle };
        });
        return Promise.resolve(rows);
      }
      if (/^select i\.\*, s\.owner_id, s\.name as station_name from channel_team_invites i join stations s/.test(text)) {
        const row = this.invites.find((i) => i.id === values[0]);
        return Promise.resolve(row ? [{ ...row, owner_id: ownerId, station_name: this.station.name }] : []);
      }
      if (/^insert into channel_team_members \(station_id, user_id, role, commands_allowed, invited_by\)/.test(text)) {
        let row = this.members.find((m) => m.station_id === values[0] && m.user_id === values[1]);
        if (!row) {
          row = { id: nextId('2'), station_id: values[0], user_id: values[1], role: values[2], commands_allowed: values[3], invited_by: values[4], created_at: now, updated_at: now };
          this.members.push(row);
        } else {
          row.role = values[2]; row.commands_allowed = values[3]; row.invited_by = values[4];
        }
        return Promise.resolve([{ ...row }]);
      }
      if (/^update channel_team_invites set status = 'accepted'/.test(text) || /^update channel_team_invites set status = 'declined'/.test(text)) {
        const row = this.invites.find((i) => i.id === values[0]);
        if (row) { row.status = /accepted/.test(text) ? 'accepted' : 'declined'; row.responded_at = now; }
        return Promise.resolve([]);
      }
      if (/^select \* from channel_team_invites where id = \?::uuid limit 1/.test(text)) {
        const row = this.invites.find((i) => i.id === values[0]);
        return Promise.resolve(row ? [{ ...row }] : []);
      }
      if (/^select m\.id, m\.station_id, m\.user_id, m\.role, m\.commands_allowed, m\.created_at, p\.display_name, p\.handle from channel_team_members m join profiles p/.test(text)) {
        return Promise.resolve(this.members.filter((m) => m.station_id === values[0]).map((m) => ({ ...m, display_name: profile(m.user_id).display_name, handle: profile(m.user_id).handle })));
      }
      if (/^select \* from channel_team_members where station_id = \?::uuid and user_id = \?::uuid limit 1/.test(text)) {
        return Promise.resolve(this.members.filter((m) => m.station_id === values[0] && m.user_id === values[1]).map((m) => ({ ...m })));
      }
      if (/^update channel_team_members set commands_allowed = \?, updated_at = now\(\)/.test(text)) {
        const row = this.members.find((m) => m.station_id === values[1] && m.user_id === values[2]);
        if (!row) return Promise.resolve([]);
        row.commands_allowed = values[0];
        return Promise.resolve([{ ...row }]);
      }
      if (/^update channel_team_members set role = \?, commands_allowed = \?, updated_at = now\(\)/.test(text)) {
        const row = this.members.find((m) => m.station_id === values[2] && m.user_id === values[3]);
        if (!row) return Promise.resolve([]);
        row.role = values[0]; row.commands_allowed = values[1];
        return Promise.resolve([{ ...row }]);
      }
      if (/^delete from channel_team_members where station_id = \?::uuid and user_id = \?::uuid returning user_id/.test(text)) {
        const index = this.members.findIndex((m) => m.station_id === values[0] && m.user_id === values[1]);
        if (index < 0) return Promise.resolve([]);
        this.members.splice(index, 1);
        return Promise.resolve([{ user_id: values[1] }]);
      }
      if (/^select role, commands_allowed from channel_team_members where station_id = \?::uuid and user_id = \?::uuid limit 1/.test(text)) {
        return Promise.resolve(this.members.filter((m) => m.station_id === values[0] && m.user_id === values[1]).map((m) => ({ role: m.role, commands_allowed: m.commands_allowed })));
      }
      if (/^select id, station_id, live, started_by, started_at, ended_at, deck_a_user_id, deck_b_user_id/.test(text)) {
        const row = activeSession();
        return Promise.resolve(row ? [{ ...row }] : []);
      }
      if (/^insert into channel_live_sessions \(station_id, live, updated_by\)/.test(text)) {
        if (!activeSession()) {
          this.sessions.push({ id: nextId('5'), station_id: values[0], live: false, started_by: null, started_at: null, ended_at: null, deck_a_user_id: null, deck_b_user_id: null, updated_by: values[1], updated_at: now, created_at: now });
        }
        return Promise.resolve([]);
      }
      if (/^update channel_live_sessions set deck_a_user_id = \?, deck_b_user_id = \?/.test(text)) {
        const row = this.sessions.find((s) => s.id === values[3]);
        if (!row) return Promise.resolve([]);
        row.deck_a_user_id = values[0]; row.deck_b_user_id = values[1]; row.updated_by = values[2];
        return Promise.resolve([{ ...row }]);
      }
      if (/^update channel_live_sessions set live = true/.test(text)) {
        const row = markLive(values[0], true);
        return Promise.resolve(row ? [{ ...row }] : []);
      }
      if (/^update channel_live_sessions set live = false/.test(text)) {
        const row = markLive(values[0], false);
        return Promise.resolve(row ? [{ ...row }] : []);
      }
      if (/^update channel_live_sessions set deck_a_user_id = case when/.test(text)) {
        const row = this.sessions.find((s) => s.id === values[3]);
        if (!row) return Promise.resolve([]);
        if (row.deck_a_user_id === values[0]) row.deck_a_user_id = null;
        if (row.deck_b_user_id === values[1]) row.deck_b_user_id = null;
        row.updated_by = values[2];
        return Promise.resolve([{ ...row }]);
      }
      if (/^update channel_host_history set ended_at = now\(\)/.test(text)) {
        closedHistory();
        return Promise.resolve([]);
      }
      if (/^insert into channel_host_history/.test(text)) {
        this.history.push({
          id: nextId('c'), station_id: values[0], session_id: values[1], user_id: values[2], display_name: values[3],
          role: values[4], deck: values[5], started_at: values[6], ended_at: null, created_at: values[6],
        });
        return Promise.resolve([]);
      }
      if (/^insert into station_chat_messages/.test(text)) {
        this.chat.push({
          id: nextId('3'), station_id: values[0], user_id: values[1], author_key: values[2], author_name: values[3],
          body: values[4], kind: 'host', created_at: now, deleted_at: null, deleted_by: null, deleted_by_name: null,
        });
        return Promise.resolve([]);
      }
      if (/^select id, station_id, user_id, author_key, author_name, body, kind/.test(text)) {
        return Promise.resolve(this.chat.filter((m) => m.station_id === values[0]).slice().reverse());
      }
      if (/^update station_chat_messages set deleted_at = now\(\)/.test(text)) {
        // values: deleted_by uid, deleted_by_name, station_id
        const rows = this.chat.filter((m) => m.station_id === values[2] && !m.deleted_at);
        for (const row of rows) { row.deleted_at = now; row.deleted_by = values[0]; row.deleted_by_name = values[1]; }
        return Promise.resolve(rows.map((r) => ({ id: r.id })));
      }
      if (/^select i\.\*, p\.display_name as target_name, p\.handle as target_handle, inv\.display_name as invited_by_name/.test(text)) {
        return Promise.resolve(this.invites.filter((i) => i.station_id === values[0] && i.status === 'pending').map((i) => ({
          ...i, target_name: profile(i.user_id).display_name, target_handle: profile(i.user_id).handle, invited_by_name: profile(i.invited_by).display_name,
        })));
      }
      if (/^insert into station_cohost_commands/.test(text)) {
        const row = { seq: this.commands.length + 1, id: nextId('4'), station_id: values[0], actor_user_id: values[1], member_id: null, actor_name: values[2], actor_role: values[3], kind: values[4], payload: JSON.parse(String(values[5])), created_at: now };
        this.commands.push(row);
        return Promise.resolve([row]);
      }
      if (/^select id, station_id, session_id, user_id, display_name, role, deck, started_at, ended_at from channel_host_history/.test(text)) {
        return Promise.resolve(mapHistory());
      }
      if (/^select s\.owner_id, m\.role, m\.commands_allowed from stations s left join channel_team_members/.test(text)) {
        const member = this.members.find((m) => m.station_id === stationId && m.user_id === values[0]);
        return Promise.resolve([{ owner_id: ownerId, role: member?.role ?? null, commands_allowed: Boolean(member?.commands_allowed) }]);
      }
      throw new Error(`Unhandled SQL in team test: ${text}`);
    };
  }
}

class FakeHttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call(db: FakeDb, method: string, pathWithQuery: string, body?: unknown): Promise<{ status: number; data: Row }> {
  const url = new URL(`https://freq.test/api${pathWithQuery}`);
  const req = new Request(url.toString(), {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    const res = await handleTeamRequest({
      req,
      env: { JWT_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgres://test' },
      sql: db.sql,
      url,
      path: url.pathname.replace(/^\/api/, ''),
      method,
      sessionUser: async () => {
        if (!db.signedIn) throw new FakeHttpError(401, 'Sign in first.', 'sign_in_required');
        return db.viewerUid;
      },
      json: (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
      readBody: async <T>(request: Request) => (await request.json()) as T,
      HttpError: FakeHttpError as any,
    } as TeamApiDeps);
    if (!res) throw new Error('Route did not match');
    return { status: res.status, data: (await res.json()) as Row };
  } catch (error) {
    if (error instanceof FakeHttpError) return { status: error.status, data: { error: error.message, code: error.code } };
    throw error;
  }
}

// ------------------------------------------------------------------ API tests

test('API: owner invites by username, invite lands on the account, accept adds member, decline and repeat are handled', async () => {
  const db = new FakeDb();
  const invited = await call(db, 'POST', '/channel-team/invites', { stationId, username: '@djb', role: 'dj' });
  assert.equal(invited.status, 201);
  assert.equal(invited.data.invite.userId, targetId);
  assert.equal(invited.data.invite.roleLabel, 'DJ');
  assert.equal(db.invites.length, 1);

  // Invite lands on the target account, not the owner.
  const ownerList = await call(db, 'GET', '/channel-team/invites');
  assert.equal(ownerList.data.invites.length, 0);
  db.viewerUid = targetId;
  const inbox = await call(db, 'GET', '/channel-team/invites');
  assert.equal(inbox.status, 200);
  assert.equal(inbox.data.invites.length, 1);
  assert.equal(inbox.data.invites[0].stationName, 'TheFrequency');
  assert.equal(inbox.data.invites[0].invitedBy, 'Owner Markk');

  // Someone else cannot answer it.
  db.viewerUid = djId;
  const wrongAccount = await call(db, 'POST', '/channel-team/invites/accept', { inviteId: inbox.data.invites[0].id });
  assert.equal(wrongAccount.status, 403);

  db.viewerUid = targetId;
  const accepted = await call(db, 'POST', '/channel-team/invites/accept', { inviteId: inbox.data.invites[0].id });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.member.role, 'dj');
  assert.equal(db.members.length, 1);
  assert.equal(db.invites[0].status, 'accepted');
  const again = await call(db, 'POST', '/channel-team/invites/accept', { inviteId: inbox.data.invites[0].id });
  assert.equal(again.status, 409);

  // A declined invite does not add a member.
  db.viewerUid = ownerId;
  const second = await call(db, 'POST', '/channel-team/invites', { stationId, username: 'prod', role: 'producer', commandsAllowed: true });
  assert.equal(second.status, 201);
  db.viewerUid = producerId;
  const declined = await call(db, 'POST', '/channel-team/invites/decline', { inviteId: second.data.invite.id });
  assert.equal(declined.status, 200);
  assert.equal(db.invites.find((i) => i.id === second.data.invite.id)?.status, 'declined');
  assert.equal(db.members.some((m) => m.user_id === producerId), false);
  const acceptDeclined = await call(db, 'POST', '/channel-team/invites/accept', { inviteId: second.data.invite.id });
  assert.equal(acceptDeclined.status, 409);

  // Unknown username is refused, non-owners cannot invite.
  db.viewerUid = ownerId;
  const unknown = await call(db, 'POST', '/channel-team/invites', { stationId, username: 'nobody', role: 'dj' });
  assert.equal(unknown.status, 404);
  db.viewerUid = targetId;
  const notOwner = await call(db, 'POST', '/channel-team/invites', { stationId, username: 'prod', role: 'dj' });
  assert.equal(notOwner.status, 403);
  assert.equal(notOwner.data.code, 'owner_only');
});

test('API: only owner manages roles and decks, only moderators clear chat, and role commands are enforced', async () => {
  const db = new FakeDb();
  db.members = [
    { id: 'm1', station_id: stationId, user_id: djId, role: 'dj', commands_allowed: false, invited_by: ownerId, created_at: '2026-12-23T10:00:00.000Z' },
    { id: 'm2', station_id: stationId, user_id: producerId, role: 'producer', commands_allowed: false, invited_by: ownerId, created_at: '2026-12-23T10:01:00.000Z' },
    { id: 'm3', station_id: stationId, user_id: moderatorId, role: 'moderator', commands_allowed: false, invited_by: ownerId, created_at: '2026-12-23T10:02:00.000Z' },
  ];
  db.sessions = [{ id: sessionId, station_id: stationId, live: false, started_by: null, started_at: null, ended_at: null, deck_a_user_id: null, deck_b_user_id: null, updated_by: ownerId, updated_at: '2026-12-23T12:00:00.000Z', created_at: '2026-12-23T12:00:00.000Z' }];

  // A DJ cannot manage the team or decks.
  db.viewerUid = djId;
  const djInvite = await call(db, 'POST', '/channel-team/invites', { stationId, username: 'prod', role: 'moderator' });
  assert.equal(djInvite.status, 403);
  const djDecks = await call(db, 'POST', '/channel-team/decks', { stationId, deckAUserId: djId, deckBUserId: djId });
  assert.equal(djDecks.status, 403);
  const djHandover = await call(db, 'POST', '/channel-team/decks/handover', { stationId, deck: 'A', userId: ownerId });
  assert.equal(djHandover.status, 403);

  // Producer and moderator cannot use desk commands.
  db.viewerUid = producerId;
  const producerFx = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'fx.set', payload: { type: 'echo', beats: 1 } });
  assert.equal(producerFx.status, 403);
  assert.equal(producerFx.data.code, 'role_forbidden');
  db.members[1].commands_allowed = true;
  const producerFxAllowed = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'fx.set', payload: { type: 'echo', beats: 1 } });
  assert.equal(producerFxAllowed.status, 202);
  const producerDeck = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'deck.load', payload: { deck: 'A', trackId: 't1' } });
  assert.equal(producerDeck.status, 403);
  db.viewerUid = moderatorId;
  const modDesk = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'fx.set', payload: { beats: 1 } });
  assert.equal(modDesk.status, 403);

  // Chat clear: producer denied, moderator allowed.
  db.viewerUid = producerId;
  const producerClear = await call(db, 'POST', '/channel-team/chat/clear', { stationId });
  assert.equal(producerClear.status, 403);
  db.chat = [{ id: 'c1', station_id: stationId, user_id: null, author_key: 'guest', author_name: 'Listener', body: 'hello', kind: 'listener', created_at: '2026-12-23T12:00:00.000Z', deleted_at: null, deleted_by: null, deleted_by_name: null }];
  db.viewerUid = moderatorId;
  const modClear = await call(db, 'POST', '/channel-team/chat/clear', { stationId });
  assert.equal(modClear.status, 200);
  assert.equal(modClear.data.cleared, 1);
  assert.equal(db.chat[0].deleted_at != null, true);

  // Producer cannot go live; owner sets decks; owner changes roles.
  db.viewerUid = producerId;
  const producerLive = await call(db, 'POST', '/channel-team/live', { stationId, live: true });
  assert.equal(producerLive.status, 403);
  db.viewerUid = ownerId;
  const decks = await call(db, 'POST', '/channel-team/decks', { stationId, deckAUserId: djId, deckBUserId: djId });
  assert.equal(decks.status, 200);
  assert.equal(decks.data.deckPositions.A.userId, djId);
  const badDeck = await call(db, 'POST', '/channel-team/decks', { stationId, deckAUserId: moderatorId, deckBUserId: null });
  assert.equal(badDeck.status, 400);
  const role = await call(db, 'POST', '/channel-team/members/role', { stationId, userId: producerId, role: 'moderator' });
  assert.equal(role.status, 200);
  assert.equal(role.data.member.role, 'moderator');
  const removed = await call(db, 'POST', '/channel-team/members/remove', { stationId, userId: producerId });
  assert.equal(removed.status, 200);
  assert.equal(db.members.some((m) => m.user_id === producerId), false);
});

test('API: deck locking blocks non-holders; handover posts in chat and history names the DJ on air', async () => {
  const db = new FakeDb();
  db.members = [
    { id: 'm1', station_id: stationId, user_id: djId, role: 'dj', commands_allowed: false, invited_by: ownerId, created_at: '2026-12-23T10:00:00.000Z' },
    { id: 'm2', station_id: stationId, user_id: targetId, role: 'dj', commands_allowed: false, invited_by: ownerId, created_at: '2026-12-23T10:01:00.000Z' },
  ];
  db.viewerUid = ownerId;
  const solo = await call(db, 'POST', '/channel-team/decks', { stationId, deckAUserId: djId, deckBUserId: djId });
  assert.equal(solo.status, 200);
  assert.equal(solo.data.onAirName, 'DJ A');

  // DJ A holds both decks: DJ B cannot load or play Deck A.
  db.viewerUid = targetId;
  const wrongLoad = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'deck.load', payload: { deck: 'A', trackId: 'track-1' } });
  assert.equal(wrongLoad.status, 403);
  assert.equal(wrongLoad.data.code, 'deck_locked');
  const wrongPlay = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'deck.play', payload: { deck: 'A' } });
  assert.equal(wrongPlay.status, 403);
  assert.equal(wrongPlay.data.code, 'deck_locked');
  assert.equal(db.commands.length, 0);

  // Handover: Deck B goes to DJ B; chat gets a plain line; on-air name updates.
  db.viewerUid = ownerId;
  const handover = await call(db, 'POST', '/channel-team/decks/handover', { stationId, deck: 'B', userId: targetId });
  assert.equal(handover.status, 200);
  assert.equal(handover.data.message, 'Deck B handed over from DJ A to DJ B.');
  assert.equal(handover.data.onAirName, 'DJ A & DJ B');
  assert.equal(db.chat.length, 1);
  assert.match(String(db.chat[0].body), /Deck B handed over from DJ A to DJ B/);

  // Now DJ B can load Deck B, and DJ A is still blocked on Deck B.
  db.viewerUid = targetId;
  const djBLoad = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'deck.load', payload: { deck: 'B', trackId: 'track-1' } });
  assert.equal(djBLoad.status, 202);
  assert.equal(db.commands.length, 1);
  db.viewerUid = djId;
  const djALoadB = await call(db, 'POST', '/channel-team/command', { stationId, kind: 'deck.load', payload: { deck: 'B', trackId: 'track-1' } });
  assert.equal(djALoadB.status, 403);
  assert.equal(djALoadB.data.code, 'deck_locked');

  // One host starts the show: DJ B goes live, session live and history records who holds decks.
  db.viewerUid = targetId;
  const goLive = await call(db, 'POST', '/channel-team/live', { stationId, live: true });
  assert.equal(goLive.status, 200);
  assert.equal(goLive.data.live, true);
  assert.equal(db.sessions[0].live, true);
  const openHistory = db.history.filter((h) => !h.ended_at);
  assert.deepEqual(openHistory.map((h) => `${h.display_name}:${h.deck}`).sort(), ['DJ A:A', 'DJ B:B']);

  const history = await call(db, 'GET', `/channel-team/history?stationId=${stationId}`);
  assert.equal(history.status, 200);
  assert.equal(history.data.history.length, 2);
  assert.ok(history.data.history.some((h: Row) => h.displayName === 'DJ A'));
  assert.ok(history.data.history.some((h: Row) => h.displayName === 'DJ B'));

  // Team room driver is the deck holder on air, never the signed-in viewer.
  db.viewerUid = targetId;
  const room = await call(db, 'GET', `/channel-team/state?stationId=${stationId}`);
  assert.equal(room.status, 200);
  assert.equal(room.data.driver.name, 'DJ A');
  assert.equal(room.data.onAirName, 'DJ A & DJ B');
  assert.notEqual(room.data.driver.name, 'DJ B');

  // Allowing producer commands returns the member's real display name, not a fallback.
  db.viewerUid = ownerId;
  const allowed = await call(db, 'POST', '/channel-team/members/commands', { stationId, userId: djId, commandsAllowed: true });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.data.member.displayName, 'DJ A');

  // Public station fields name the DJs on air; clearing decks falls back to the channel name.
  const publicFields = await teamPublicFieldsForStation(db.sql, stationId, 'TheFrequency');
  assert.equal(publicFields.on_air_name, 'DJ A & DJ B');
  assert.equal(publicFields.deck_a_holder_name, 'DJ A');
  assert.equal(publicFields.deck_b_holder_name, 'DJ B');
  db.viewerUid = ownerId;
  const cleared = await call(db, 'POST', '/channel-team/decks', { stationId, deckAUserId: null, deckBUserId: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.onAirName, 'Owner Markk');
  const fallback = await teamPublicFieldsForStation(db.sql, stationId, 'TheFrequency');
  assert.equal(fallback.on_air_name, 'MarkkIsStickz');

  // Stop the show marks history ended.
  const stop = await call(db, 'POST', '/channel-team/live', { stationId, live: false });
  assert.equal(stop.status, 200);
  assert.equal(db.sessions[0].live, false);
  assert.equal(db.history.every((h) => h.ended_at != null), true);
});

test('API: a stored private or bare IP stream URL never appears in the station payload or history', async () => {
  const db = new FakeDb();
  db.viewerUid = ownerId;
  const privateUrls = [
    'http://192.168.1.10:8787/live.mp3',
    'http://10.0.0.8:8787/live.mp3',
    'http://172.16.4.9:8787/live.mp3',
    'http://localhost:8787/live.mp3',
    'http://8.8.8.8:8787/live.mp3',
  ];
  for (const bad of privateUrls) {
    db.station.listen_url = bad;
    const state = await call(db, 'GET', `/channel-team/state?stationId=${stationId}`);
    assert.equal(state.status, 200);
    assert.equal(state.data.station.listenUrl, 'https://freq.test/api/relay/stream?station=thefrequency');
    const body = JSON.stringify(state.data);
    assert.equal(body.includes('192.168.1.10'), false, bad);
    assert.equal(body.includes('10.0.0.8'), false, bad);
    assert.equal(body.includes('172.16.4.9'), false, bad);
    assert.equal(body.includes('localhost'), false, bad);
    assert.equal(body.includes('8.8.8.8'), false, bad);
  }
  const history = await call(db, 'GET', `/channel-team/history?stationId=${stationId}`);
  assert.equal(history.status, 200);
  assert.equal(JSON.stringify(history.data).includes('192.168.1.10'), false);
  assert.equal(JSON.stringify(history.data).includes('8.8.8.8'), false);
});

test('listener history uses the on-air DJ name, and shows channel plus time when no one holds a deck', () => {
  assert.equal(visitHostName({ name: 'TheFrequency', onAirName: 'DJ A & DJ B', host: 'markk' }), 'DJ A & DJ B');
  assert.equal(visitHostName({ name: 'TheFrequency', onAirName: 'TheFrequency', host: 'markk' }), '');
  assert.equal(visitHostName({ name: 'TheFrequency', driverName: 'Owner Markk', host: 'markk' }), 'Owner Markk');
  assert.equal(visitHostName({ name: 'TheFrequency', host: 'markk' }), '@markk');
  const visit = makeChannelVisit({ id: stationId, name: 'TheFrequency', onAirName: 'DJ A & DJ B' }, 1000);
  assert.deepEqual(visit, { stationId, stationName: 'TheFrequency', hostName: 'DJ A & DJ B', at: 1000 });
  const fallback = makeChannelVisit({ id: stationId, name: 'TheFrequency', onAirName: 'TheFrequency' }, 1000);
  assert.deepEqual(fallback, { stationId, stationName: 'TheFrequency', hostName: '', at: 1000 });
});
