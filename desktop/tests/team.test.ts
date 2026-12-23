import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TEAM_MESSAGE,
  canUseDeck,
  deckLockFor,
  holderNameOf,
  holderOptions,
  isOldApiStatus,
  onAirDisplay,
  onAirLabel,
  plainTeamError,
  teamCan,
  teamForStation,
  teamPermissions,
  teamPermissionsFor,
  teamRoleLabel,
  teamStatusMessage,
  type TeamInfo,
  type TeamMember,
} from '../src/team/teamLogic.ts';
import { describeHandover } from '../../shared/channelTeam.ts';

const ownerId = '11111111-1111-4111-8111-111111111111';
const djAId = '22222222-2222-4222-8222-222222222222';
const djBId = '55555555-5555-4555-8555-555555555555';
const producerId = '33333333-3333-4333-8333-333333333333';
const moderatorId = '44444444-4444-4444-8444-444444444444';

function member(partial: Partial<TeamMember> & { userId: string; displayName: string }): TeamMember {
  const role = partial.role ?? 'dj';
  return {
    userId: partial.userId,
    displayName: partial.displayName,
    handle: partial.handle ?? partial.displayName.toLowerCase().replace(/\s+/g, ''),
    role,
    roleLabel: teamRoleLabel(role),
    commandsAllowed: partial.commandsAllowed ?? false,
    isOwner: partial.isOwner ?? role === 'owner',
    joinedAt: null,
  };
}

function makeTeam(overrides: Partial<TeamInfo> = {}, me: Partial<TeamInfo['me']> = {}): TeamInfo {
  const role = me.role ?? 'owner';
  const team: TeamInfo = {
    ok: true,
    station: { id: 'station-1', name: 'TheFrequency', host: 'markk' },
    me: {
      userId: ownerId,
      displayName: 'Owner Markk',
      handle: 'markk',
      role,
      roleLabel: teamRoleLabel(role),
      commandsAllowed: me.commandsAllowed ?? role === 'owner',
      isOwner: me.isOwner ?? role === 'owner',
      abilities: { can: [], cannot: [] },
      ...me,
    },
    members: [
      member({ userId: ownerId, displayName: 'Owner Markk', role: 'owner', isOwner: true, commandsAllowed: true }),
      member({ userId: djAId, displayName: 'DJ A', role: 'dj' }),
      member({ userId: djBId, displayName: 'DJ B', role: 'dj' }),
      member({ userId: producerId, displayName: 'Producer P', role: 'producer' }),
      member({ userId: moderatorId, displayName: 'Mod M', role: 'moderator' }),
    ],
    invites: [],
    deckPositions: { A: null, B: null },
    live: false,
    session: null,
    onAirName: null,
    ...overrides,
  };
  return team;
}

// ------------------------------------------------------------------ deck lock check

test('Studio deck lock: a non-holder is locked and sees who holds the deck', () => {
  const team = makeTeam({
    deckPositions: {
      A: { userId: djAId, name: 'DJ A' },
      B: { userId: djBId, name: 'DJ B' },
    },
  });
  // DJ B does not hold Deck A.
  const djB = makeTeam({
    ...team,
    me: { ...team.me, userId: djBId, displayName: 'DJ B', role: 'dj', roleLabel: 'DJ', isOwner: false, commandsAllowed: false },
  });
  const lockA = deckLockFor({ team: djB }, 'A');
  assert.equal(lockA.locked, true);
  assert.equal(lockA.title, 'Deck A locked');
  assert.equal(lockA.holderName, 'DJ A');
  assert.equal(lockA.line, 'Locked to DJ A. Only the holder can load or play Deck A.');
  // DJ B holds Deck B, so that deck is free.
  const lockB = deckLockFor({ team: djB }, 'B');
  assert.equal(lockB.locked, false);
  assert.equal(lockB.line, '');
  assert.equal(lockB.holderName, 'DJ B');

  // The owner is also locked out of a deck assigned to a DJ.
  const ownerLock = deckLockFor({ team }, 'A');
  assert.equal(ownerLock.locked, true);
  assert.match(ownerLock.line, /^Locked to DJ A\./);
});

test('Studio deck lock: holder can use their deck, owner can use an empty deck, DJ needs an assignment', () => {
  const locked = makeTeam({
    deckPositions: { A: { userId: djAId, name: 'DJ A' }, B: { userId: djAId, name: 'DJ A' } },
  });
  const djA = makeTeam({
    ...locked,
    me: { ...locked.me, userId: djAId, displayName: 'DJ A', role: 'dj', roleLabel: 'DJ', isOwner: false },
  });
  assert.equal(deckLockFor({ team: djA }, 'A').locked, false);
  assert.equal(deckLockFor({ team: djA }, 'B').locked, false);

  // Owner with one deck free (solo setup on A) can still use the unheld Deck B.
  const ownerMix = makeTeam({
    deckPositions: { A: { userId: djAId, name: 'DJ A' }, B: null },
  });
  assert.equal(deckLockFor({ team: ownerMix }, 'A').locked, true);
  assert.equal(deckLockFor({ team: ownerMix }, 'B').locked, false);
  assert.equal(deckLockFor({ team: ownerMix }, 'B').holderName, '');

  // A DJ member with no deck assigned is locked and told what to do.
  const djUnassigned = makeTeam({
    ...locked,
    deckPositions: { A: null, B: null },
    me: { ...locked.me, userId: djBId, displayName: 'DJ B', role: 'dj', roleLabel: 'DJ', isOwner: false },
  });
  const unassigned = deckLockFor({ team: djUnassigned }, 'A');
  assert.equal(unassigned.locked, true);
  assert.equal(unassigned.line, 'No one holds Deck A yet. Ask the owner to assign it to you.');

  // Shared rule stays the single source of truth.
  assert.equal(
    canUseDeck({ role: 'owner', userId: ownerId, deck: 'B', holders: { deckAUserId: djAId, deckBUserId: null } }),
    true,
  );
  assert.equal(
    canUseDeck({ role: 'owner', userId: ownerId, deck: 'A', holders: { deckAUserId: djAId, deckBUserId: null } }),
    false,
  );
});

test('Studio deck lock: producers and moderators never use a deck; C/D and missing team stay free', () => {
  const team = makeTeam({ deckPositions: { A: null, B: { userId: djAId, name: 'DJ A' } } });
  const producer = makeTeam({
    ...team,
    me: { ...team.me, userId: producerId, role: 'producer', roleLabel: 'Producer', isOwner: false, commandsAllowed: true },
  });
  // A held deck names the holder; an empty deck explains who is allowed to use it.
  const producerLock = deckLockFor({ team: producer }, 'B');
  assert.equal(producerLock.locked, true);
  assert.equal(producerLock.line, 'Locked to DJ A. Only the holder can load or play Deck B.');
  assert.equal(deckLockFor({ team: producer }, 'A').line, 'Only the owner or a DJ can load or play Deck A.');
  const moderator = makeTeam({
    ...team,
    me: { ...team.me, userId: moderatorId, role: 'moderator', roleLabel: 'Moderator', isOwner: false },
  });
  assert.equal(deckLockFor({ team: moderator }, 'A').line, 'Only the owner or a DJ can load or play Deck A.');
  assert.equal(deckLockFor({ team: moderator }, 'B').locked, true);

  // No team (signed out, local login, old API, or before load) never locks Studio decks.
  assert.equal(deckLockFor({ team: null }, 'A').locked, false);
  assert.equal(deckLockFor({ team: null }, 'B').locked, false);
  // Studio extra decks C and D are outside the channel team deck lock.
  assert.equal(deckLockFor({ team: producer }, 'C').locked, false);
  assert.equal(deckLockFor({ team: producer }, 'D').locked, false);
});

// ------------------------------------------------------------------ holder check

test('Studio holder picker: owner and DJs only, holders read back by name', () => {
  const team = makeTeam();
  const options = holderOptions(team);
  assert.deepEqual(options.map((item) => item.displayName), ['Owner Markk', 'DJ A', 'DJ B']);
  assert.equal(options.some((item) => item.role === 'producer'), false);
  assert.equal(options.some((item) => item.role === 'moderator'), false);
  assert.equal(holderOptions(null).length, 0);

  const withHolders = makeTeam({
    deckPositions: { A: { userId: djAId, name: 'DJ A' }, B: { userId: djAId, name: 'DJ A' } },
  });
  assert.equal(holderNameOf(withHolders, 'A'), 'DJ A');
  assert.equal(holderNameOf(withHolders, 'B'), 'DJ A');
  assert.equal(holderNameOf(makeTeam(), 'A'), '');
});

// ------------------------------------------------------------------ on-air label

test('Studio on-air label: DJ name, DJ A & DJ B, and channel fallback', () => {
  const solo = makeTeam({
    live: true,
    onAirName: 'DJ A',
    deckPositions: { A: { userId: djAId, name: 'DJ A' }, B: { userId: djAId, name: 'DJ A' } },
  });
  assert.equal(onAirLabel({ team: solo, channelName: 'TheFrequency', onAir: true }), 'DJ A');

  const b2b = makeTeam({
    live: true,
    onAirName: 'DJ A & DJ B',
    deckPositions: { A: { userId: djAId, name: 'DJ A' }, B: { userId: djBId, name: 'DJ B' } },
  });
  assert.equal(onAirLabel({ team: b2b, channelName: 'TheFrequency', onAir: true }), 'DJ A & DJ B');

  // No live session or no team: fall back to the channel name.
  assert.equal(onAirLabel({ team: null, channelName: 'TheFrequency', onAir: true }), 'TheFrequency');
  assert.equal(onAirLabel({ team: makeTeam({ onAirName: null }), channelName: 'TheFrequency', onAir: true }), 'TheFrequency');
  assert.equal(onAirLabel({ team: solo, channelName: 'TheFrequency', onAir: false }), 'TheFrequency');
  assert.equal(onAirLabel({ team: { onAirName: 'DJ A', station: { name: 'TheFrequency' } }, onAir: true }), 'DJ A');
  assert.equal(onAirLabel({ team: null, channelName: '', onAir: true }), 'FREQ channel');
  assert.equal(onAirDisplay({ onAirName: '  ', channelName: '  TheFrequency  ', onAir: true }), 'TheFrequency');

  // Only the selected channel's team is used.
  const state = { stationId: 'station-1', team: b2b };
  assert.equal(teamForStation(state, 'station-1'), b2b);
  assert.equal(teamForStation(state, 'station-2'), null);
  assert.equal(teamForStation(state, null), null);
  assert.equal(teamForStation({ stationId: 'station-1', team: null }, 'station-1'), null);
});

// ------------------------------------------------------------------ role permissions reuse

test('Studio role permissions reuse the shared team rules', () => {
  const owner = teamPermissions('owner');
  assert.equal(owner.isOwner, true);
  assert.equal(owner.canManageTeam, true);
  assert.equal(owner.canSetDecks, true);
  assert.equal(owner.canHandover, true);
  assert.equal(owner.canGoLive, true);
  assert.equal(owner.canDeskCommands, true);

  const dj = teamPermissions('dj');
  assert.equal(dj.isOwner, false);
  assert.equal(dj.canManageTeam, false);
  assert.equal(dj.canSetDecks, false);
  assert.equal(dj.canHandover, false);
  assert.equal(dj.canLoadDeck, true);
  assert.equal(dj.canPlayDeck, true);
  assert.equal(dj.canGoLive, true);
  assert.equal(dj.canDeskCommands, true);

  // Producer gets desk commands only when the owner ticks the box.
  const producerOff = teamPermissions('producer', false);
  assert.equal(producerOff.canDeskCommands, false);
  assert.equal(producerOff.canGoLive, false);
  assert.equal(producerOff.isOwner, false);
  const producerOn = teamPermissions('producer', true);
  assert.equal(producerOn.canDeskCommands, true);
  assert.equal(producerOn.canLoadDeck, false);
  assert.equal(producerOn.canGoLive, false);

  const moderator = teamPermissions('moderator', true);
  assert.equal(moderator.canModerateChat, true);
  assert.equal(moderator.canDeskCommands, false);
  assert.equal(moderator.canLoadDeck, false);
  assert.equal(moderator.canGoLive, false);

  // Unknown or missing roles get nothing.
  assert.equal(teamPermissions(null).canGoLive, false);
  assert.equal(teamCan('stranger', 'view'), false);
  assert.equal(teamPermissionsFor(makeTeam()).canManageTeam, true);
  const djTeam = makeTeam({}, { userId: djAId, displayName: 'DJ A', role: 'dj', isOwner: false, commandsAllowed: false });
  assert.equal(teamPermissionsFor(djTeam).isOwner, false);
  assert.equal(teamPermissionsFor(djTeam).canGoLive, true);
  const producerTeam = makeTeam({}, { userId: producerId, displayName: 'Producer P', role: 'producer', isOwner: false, commandsAllowed: true });
  assert.equal(teamPermissionsFor(producerTeam).canDeskCommands, true);
  assert.equal(teamPermissionsFor(producerTeam).canHandover, false);
});

// ------------------------------------------------------------------ plain messages + handover

test('Studio team fallbacks: old API, missing station and signed-out lines are short and plain', () => {
  assert.equal(plainTeamError(404), TEAM_MESSAGE.oldApi);
  assert.equal(plainTeamError(405), TEAM_MESSAGE.oldApi);
  assert.equal(plainTeamError(501), TEAM_MESSAGE.oldApi);
  assert.equal(plainTeamError(503, 'team_unavailable'), TEAM_MESSAGE.starting);
  assert.equal(plainTeamError(0), TEAM_MESSAGE.network);
  assert.equal(plainTeamError(401), TEAM_MESSAGE.signedOut);
  assert.equal(plainTeamError(403, 'owner_only', 'Only the channel owner can do that.'), 'Only the channel owner can do that.');
  assert.equal(plainTeamError(500, undefined, ''), TEAM_MESSAGE.failed);
  assert.equal(isOldApiStatus(404), true);
  assert.equal(isOldApiStatus(400), false);

  assert.equal(teamStatusMessage({ status: 'loading', message: '' }), TEAM_MESSAGE.loading);
  assert.equal(teamStatusMessage({ status: 'idle', message: '' }), TEAM_MESSAGE.loading);
  assert.equal(teamStatusMessage({ status: 'no-station', message: TEAM_MESSAGE.noStation }), TEAM_MESSAGE.noStation);
  assert.equal(teamStatusMessage({ status: 'signed-out', message: TEAM_MESSAGE.signedOut }), TEAM_MESSAGE.signedOut);
  assert.equal(teamStatusMessage({ status: 'unavailable', message: TEAM_MESSAGE.oldApi }), TEAM_MESSAGE.oldApi);
  assert.equal(teamStatusMessage({ status: 'ready', message: '' }), '');
  assert.match(TEAM_MESSAGE.noStation, /no channel/i);
  assert.match(TEAM_MESSAGE.oldApi, /Everything else keeps working/i);

  // Handover uses the shared plain line, so Studio shows the same words as the website.
  assert.equal(describeHandover('B', 'DJ B', 'DJ A'), 'Deck B handed over from DJ A to DJ B.');
  assert.equal(describeHandover('A', 'DJ A'), 'Deck A handed over to DJ A.');
});
