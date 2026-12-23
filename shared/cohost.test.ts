import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendActionLog,
  authorizeCohostMembership,
  buildActionEntry,
  buildCohostClaims,
  canChangeHandle,
  canClaimInvite,
  canDeleteChannel,
  canInviteCohosts,
  canModerateChat,
  canPostChat,
  canReadConsole,
  canRemoveOwner,
  canRunCommand,
  canSeeBilling,
  canTransport,
  capabilitiesFor,
  createInvitePlan,
  describeAction,
  describeCommand,
  describeDriver,
  emptyCohostSnapshot,
  inviteStatus,
  inviteStatusLabel,
  normalizeCohostRole,
  normalizeCohostSnapshot,
  resolveDriver,
  roleLabel,
  validateCommand,
} from './cohost.ts';

const NOW = Date.parse('2026-12-23T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;

test('invite plan defaults to co-host role, 24 hours and single use', () => {
  const result = createInvitePlan({ role: 'cohost', now: NOW });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.plan.role, 'cohost');
  assert.equal(result.plan.expiresHours, 24);
  assert.equal(result.plan.expiresAt, NOW + 24 * HOUR);
  assert.equal(result.plan.singleUse, true);
  assert.equal(result.plan.maxUses, 1);
  assert.equal(result.plan.target, '');
});

test('invite plan supports producer, target and multi-use links', () => {
  const byHandle = createInvitePlan({ role: 'producer', target: '@Sam_DJ', singleUse: false, expiresHours: 2, now: NOW });
  assert.equal(byHandle.ok, true);
  if (byHandle.ok) {
    assert.equal(byHandle.plan.role, 'producer');
    assert.equal(byHandle.plan.target, '@sam_dj');
    assert.equal(byHandle.plan.maxUses, 25);
    assert.equal(byHandle.plan.expiresAt, NOW + 2 * HOUR);
  }
  const byEmail = createInvitePlan({ target: 'DJ@Example.com', now: NOW });
  assert.equal(byEmail.ok, true);
  if (byEmail.ok) assert.equal(byEmail.plan.target, 'dj@example.com');

  assert.equal(createInvitePlan({ role: 'owner', now: NOW }).ok, false);
  assert.equal(createInvitePlan({ role: 'admin', now: NOW }).ok, false);
  assert.equal(createInvitePlan({ role: 'cohost', target: 'not an email!', now: NOW }).ok, false);
});

test('invite status: active, expired, revoked and used', () => {
  const base = { role: 'cohost', expiresAt: NOW + HOUR, revokedAt: null, useCount: 0, maxUses: 1 };
  assert.equal(inviteStatus(base, NOW), 'active');
  assert.equal(inviteStatus(base, NOW + HOUR + 1), 'expired');
  assert.equal(inviteStatus({ ...base, revokedAt: NOW - 1 }, NOW), 'revoked');
  assert.equal(inviteStatus({ ...base, useCount: 1 }, NOW), 'used');
  assert.equal(inviteStatus({ ...base, maxUses: 3, useCount: 1 }, NOW), 'active');
  // Revoked wins over expiry; used is not reported after expiry.
  assert.equal(inviteStatus({ ...base, revokedAt: NOW - 5, expiresAt: NOW - 5 }, NOW), 'revoked');
  assert.equal(inviteStatus({ ...base, useCount: 1, expiresAt: NOW - 5 }, NOW), 'expired');
  assert.equal(inviteStatusLabel('active'), 'Active');
  assert.equal(inviteStatusLabel('revoked'), 'Revoked');
});

test('invite claim: signed-in target can claim; expired, revoked, used and wrong target are refused', () => {
  const invite = { role: 'cohost', expiresAt: NOW + HOUR, revokedAt: null, useCount: 0, maxUses: 1, targetUserId: 'user-2' };
  const claimer = { userId: 'user-2' };
  assert.deepEqual(canClaimInvite(invite, claimer, 'owner-1', NOW), { ok: true });

  const expired = canClaimInvite(invite, claimer, 'owner-1', NOW + HOUR + 1);
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, 'expired');

  const revoked = canClaimInvite({ ...invite, revokedAt: NOW }, claimer, 'owner-1', NOW + 1);
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.code, 'revoked');

  const used = canClaimInvite({ ...invite, useCount: 1 }, claimer, 'owner-1', NOW);
  assert.equal(used.ok, false);
  if (!used.ok) assert.equal(used.code, 'used');

  const wrong = canClaimInvite(invite, { userId: 'user-3' }, 'owner-1', NOW);
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.code, 'target_mismatch');

  const owner = canClaimInvite({ ...invite, targetUserId: null, target: '' }, { userId: 'owner-1' }, 'owner-1', NOW);
  assert.equal(owner.ok, false);
  if (!owner.ok) assert.equal(owner.code, 'owner_cannot_claim');

  // Unresolved handle/email target is checked at claim time.
  const byHandle = { ...invite, targetUserId: null, target: '@sam' };
  assert.deepEqual(canClaimInvite(byHandle, { userId: 'u-9', handle: 'Sam' }, 'owner-1', NOW), { ok: true });
  const wrongHandle = canClaimInvite(byHandle, { userId: 'u-9', handle: 'alex' }, 'owner-1', NOW);
  assert.equal(wrongHandle.ok, false);
  if (!wrongHandle.ok) assert.equal(wrongHandle.code, 'target_mismatch');

  const byEmail = { ...invite, targetUserId: null, target: 'sam@example.com' };
  assert.deepEqual(canClaimInvite(byEmail, { userId: 'u-9', email: 'SAM@example.com' }, 'owner-1', NOW), { ok: true });
  assert.equal(canClaimInvite(byEmail, { userId: 'u-9', email: 'other@example.com' }, 'owner-1', NOW).ok, false);
});

test('role permissions: owner has everything, co-host has control, Producer is read + chat only', () => {
  assert.equal(roleLabel('owner'), 'Owner');
  assert.equal(roleLabel('cohost'), 'Co-host');
  assert.equal(roleLabel('producer'), 'Producer');
  assert.equal(normalizeCohostRole('PRODUCER'), 'producer');
  assert.equal(normalizeCohostRole('admin'), null);

  // Owner-only abilities.
  for (const cap of ['manage', 'invite', 'deleteChannel', 'changeHandle', 'billing', 'removeOwner'] as const) {
    assert.equal(capabilitiesFor('owner').includes(cap), true, `owner ${cap}`);
    assert.equal(capabilitiesFor('cohost').includes(cap), false, `cohost must not have ${cap}`);
    assert.equal(capabilitiesFor('producer').includes(cap), false, `producer must not have ${cap}`);
  }
  assert.equal(canInviteCohosts('owner'), true);
  assert.equal(canInviteCohosts('cohost'), false);
  assert.equal(canDeleteChannel('cohost'), false);
  assert.equal(canChangeHandle('cohost'), false);
  assert.equal(canSeeBilling('cohost'), false);
  assert.equal(canRemoveOwner('cohost'), false);
  assert.equal(canChangeHandle('producer'), false);

  // Co-host can control the desk, relay and chat moderation.
  assert.equal(canReadConsole('cohost'), true);
  assert.equal(canTransport('cohost'), true);
  assert.equal(canRunCommand('cohost', 'deck.play'), true);
  assert.equal(canRunCommand('cohost', 'deck.load'), true);
  assert.equal(canRunCommand('cohost', 'deck.fx'), true);
  assert.equal(canRunCommand('cohost', 'mix.crossfader'), true);
  assert.equal(canRunCommand('cohost', 'relay.start'), true);
  assert.equal(canRunCommand('cohost', 'relay.stop'), true);
  assert.equal(canModerateChat('cohost'), true);
  assert.equal(canPostChat('cohost'), true);

  // Producer: read + chat only.
  assert.equal(canReadConsole('producer'), true);
  assert.equal(canPostChat('producer'), true);
  assert.equal(canTransport('producer'), false);
  assert.equal(canModerateChat('producer'), false);
  for (const kind of ['deck.load', 'deck.play', 'deck.pause', 'deck.cue', 'deck.fx', 'fx.set', 'mix.fader', 'mix.crossfader', 'mix.assign', 'relay.start', 'relay.stop']) {
    assert.equal(canRunCommand('producer', kind), false, `Producer must be refused ${kind}`);
    assert.equal(canRunCommand('owner', kind), true);
  }
  assert.equal(canRunCommand('', 'deck.play'), false);
  assert.equal(canRunCommand('cohost', 'billing.change'), false);
});

test('command validation normalizes payloads and rejects bad input', () => {
  assert.deepEqual(validateCommand('deck.play', { deck: 'a' }), { ok: true, kind: 'deck.play', payload: { deck: 'A' } });
  assert.equal(validateCommand('deck.play', { deck: 'C' }).ok, false);
  assert.equal(validateCommand('deck.pause', { deck: 'B' }).ok, true);
  assert.equal(validateCommand('deck.cue', { deck: 'A' }).ok, true);
  assert.equal(validateCommand('deck.load', { deck: 'B', trackId: ' track-1 ' }).ok, true);
  assert.equal(validateCommand('deck.load', { deck: 'B', trackId: '' }).ok, false);
  const fader = validateCommand('mix.fader', { deck: 'A', value: 1.7 });
  assert.equal(fader.ok, true);
  if (fader.ok) assert.equal(fader.payload.value, 1);
  assert.equal(validateCommand('mix.fader', { deck: 'Q', value: 0.5 }).ok, false);
  assert.equal(validateCommand('mix.crossfader', { value: -3 }).ok, true);
  assert.equal(validateCommand('fx.set', { type: 'reverb', wet: 0.8, beats: 2 }).ok, true);
  assert.equal(validateCommand('fx.set', { type: 'bitcrush' }).ok, false);
  assert.equal(validateCommand('fx.set', {}).ok, false);
  assert.equal(validateCommand('deck.fx', { deck: 'A', on: true }).ok, true);
  assert.equal(validateCommand('deck.fx', { deck: 'A', on: 'yes' }).ok, false);
  assert.equal(validateCommand('relay.start', {}).ok, true);
  assert.equal(validateCommand('delete.channel', {}).ok, false);
  assert.match(describeCommand('deck.play', { deck: 'A' }), /Played Deck A/);
  assert.match(describeCommand('relay.stop', {}), /Stopped the live relay/);
});

test('co-host token is scoped, expires with the invite and dies immediately on revoke', () => {
  const expiresAt = NOW + 24 * HOUR;
  const membership = {
    id: 'member-1',
    stationId: 'station-1',
    userId: 'user-2',
    role: 'cohost',
    expiresAt,
    revokedAt: null as number | null,
  };
  const claims = buildCohostClaims({
    membershipId: 'member-1',
    stationId: 'station-1',
    userId: 'user-2',
    role: 'cohost',
    expiresAt,
    now: NOW,
  });
  assert.equal(claims.typ, 'cohost');
  assert.equal(claims.sid, 'member-1');
  assert.deepEqual(authorizeCohostMembership(membership, claims, NOW), { ok: true, role: 'cohost' });

  // Revoked a moment ago: refused immediately, even before the token expiry.
  const revoked = authorizeCohostMembership({ ...membership, revokedAt: NOW }, claims, NOW + 1);
  assert.equal(revoked.ok, false);
  if (!revoked.ok) assert.equal(revoked.code, 'revoked');

  // Missing membership row (hard revoked) is refused too.
  const gone = authorizeCohostMembership(null, claims, NOW);
  assert.equal(gone.ok, false);
  if (!gone.ok) assert.equal(gone.code, 'revoked');

  // Invite expiry kills the token.
  const expired = authorizeCohostMembership(membership, claims, expiresAt + 1);
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, 'expired');

  // An account session token (wrong type / sid) cannot be used as a co-host token.
  const ownerSession = { sub: 'owner-1', sid: 'session-1', exp: Math.floor((NOW + 30 * 24 * HOUR) / 1000) };
  const wrongType = authorizeCohostMembership(membership, ownerSession, NOW);
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) assert.equal(wrongType.code, 'invalid_token');

  // A co-host token cannot claim owner-only permissions.
  assert.equal(canInviteCohosts('cohost'), false);
  assert.equal(canDeleteChannel('cohost'), false);
});

test('action log records who, what and when, newest first, capped', () => {
  const entry = buildActionEntry({
    id: 7,
    stationId: 'station-1',
    actorUserId: 'user-2',
    actorName: 'Sam',
    actorRole: 'cohost',
    action: 'command',
    detail: { kind: 'deck.play', payload: { deck: 'A' } },
    createdAt: NOW,
  });
  assert.equal(entry.actorName, 'Sam');
  assert.equal(entry.actorRole, 'cohost');
  assert.equal(entry.action, 'command');
  assert.equal(entry.createdAt, new Date(NOW).toISOString());
  assert.equal(describeAction(entry.action, entry.detail), 'Played Deck A');

  const inviteEntry = buildActionEntry({
    stationId: 'station-1',
    actorName: 'Markk',
    actorRole: 'owner',
    action: 'invite.create',
    detail: { role: 'producer', target: '@sam' },
    createdAt: NOW + 1000,
  });
  assert.equal(describeAction(inviteEntry.action, inviteEntry.detail), 'Created a Producer invite for @sam');
  assert.match(describeAction('member.revoke', { targetName: 'Sam', targetRole: 'cohost' }), /Removed Sam \(Co-host\)/);
  assert.match(describeAction('chat.delete', { authorName: 'Alex' }), /Removed a chat message from Alex/);

  let log = [] as ReturnType<typeof buildActionEntry>[];
  for (let i = 0; i < 5; i += 1) {
    log = appendActionLog(log, buildActionEntry({ stationId: 's', actorName: 'A', actorRole: 'cohost', action: 'command', detail: { kind: 'deck.pause', payload: { deck: 'B' } }, createdAt: NOW + i * 1000 }), 3);
  }
  assert.equal(log.length, 3);
  assert.equal(log[0].createdAt, new Date(NOW + 4000).toISOString());
  assert.equal(describeDriver({ role: 'cohost', name: 'Sam', at: NOW }), 'Co-host Sam');
  assert.equal(describeDriver({ role: 'owner', name: 'Markk', at: NOW }), 'Owner (Markk)');
});

test('driver switches between owner and co-host by latest action time', () => {
  const command = { actorRole: 'cohost', actorName: 'Sam', memberId: 'member-1', createdAt: NOW + 5000 };
  const fromCohost = resolveDriver({ ownerName: 'Markk', ownerActiveAt: NOW, latestCommand: command });
  assert.equal(fromCohost.role, 'cohost');
  assert.equal(fromCohost.name, 'Sam');
  const fromOwner = resolveDriver({ ownerName: 'Markk', ownerActiveAt: NOW + 6000, latestCommand: command });
  assert.equal(fromOwner.role, 'owner');
  assert.equal(fromOwner.name, 'Markk');
  const idle = resolveDriver({ ownerName: 'Markk', ownerActiveAt: 0, latestCommand: null });
  assert.equal(idle.role, 'owner');
});

test('state snapshot normalization keeps deck A/B state and clamps bad values', () => {
  assert.deepEqual(normalizeCohostSnapshot(null), emptyCohostSnapshot());
  const snapshot = normalizeCohostSnapshot({
    live: true,
    streamState: 'live',
    showTitle: 'Friday show',
    crossfader: 2,
    fader: { A: 0.4, B: -1 },
    fx: { type: 'hallucination', beats: 999, wet: 3 },
    decks: {
      A: { trackId: 't1', title: 'Track One', artist: 'Artist', positionSec: 42.5, durationSec: 200, playing: true, bpm: 128, key: '8A', fxOn: true },
      B: { title: 'Track Two', bpm: 999, playing: 'yes' },
    },
    controller: { name: 'DDJ-FLX4', connected: true },
    library: [{ id: 't1', title: 'Track One', artist: 'Artist', bpm: 128, key: '8A', durationSec: 200 }, { id: 't1', title: 'dupe' }, { foo: 'bar' }],
    ownerActiveAt: 123,
  });
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.decks.A.title, 'Track One');
  assert.equal(snapshot.decks.A.playing, true);
  assert.equal(snapshot.decks.A.key, '8A');
  assert.equal(snapshot.decks.B.playing, false);
  assert.equal(snapshot.decks.B.bpm, 400);
  assert.equal(snapshot.crossfader, 1);
  assert.equal(snapshot.fader.A, 0.4);
  assert.equal(snapshot.fader.B, 0);
  assert.equal(snapshot.fx.type, 'echo');
  assert.equal(snapshot.fx.beats, 16);
  assert.equal(snapshot.fx.wet, 1);
  assert.equal(snapshot.controller.name, 'DDJ-FLX4');
  assert.equal(snapshot.library.length, 1);
  assert.equal(snapshot.ownerActiveAt, 123);
});
