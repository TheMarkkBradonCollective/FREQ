import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeCohostMembership, canClaimInvite, createInvitePlan, inviteStatus } from './cohost.ts';
import {
  applyDeskCohostCommand,
  buildDeskCohostSnapshot,
  cohostRights,
  deskLibraryItems,
  type DeskCohostActions,
} from './deskCohost.ts';

const NOW = Date.parse('2026-12-23T18:00:00Z');
const HOUR = 60 * 60 * 1000;

function makeActions() {
  const calls: string[] = [];
  const actions: DeskCohostActions = {
    loadTrack: (deck, trackId) => { calls.push(`load:${deck}:${trackId}`); return { ok: true }; },
    play: (deck) => { calls.push(`play:${deck}`); return { ok: true }; },
    pause: (deck) => { calls.push(`pause:${deck}`); return { ok: true }; },
    cue: (deck) => { calls.push(`cue:${deck}`); return { ok: true }; },
    setTempo: (deck, percent) => { calls.push(`tempo:${deck}:${percent}`); return { ok: true }; },
    setFxOn: (deck, on) => { calls.push(`fx:${deck}:${on}`); return { ok: true }; },
    setFx: (type, beats, wet) => { calls.push(`fxset:${type}:${beats}:${wet}`); return { ok: true }; },
    setFader: (deck, value) => { calls.push(`fader:${deck}:${value}`); return { ok: true }; },
    setCrossfader: (value) => { calls.push(`cross:${value}`); return { ok: true }; },
    setAssign: (deck, value) => { calls.push(`assign:${deck}:${value}`); return { ok: true }; },
    relayStart: () => { calls.push('relay:start'); return { ok: true }; },
    relayStop: () => { calls.push('relay:stop'); return { ok: true }; },
  };
  return { actions, calls };
}

test('browser co-host invite: 24h default, single use, revocable before use, producer allowed', () => {
  const cohost = createInvitePlan({ role: 'cohost', now: NOW });
  assert.equal(cohost.ok, true);
  if (!cohost.ok) return;
  assert.equal(cohost.plan.role, 'cohost');
  assert.equal(cohost.plan.expiresHours, 24);
  assert.equal(cohost.plan.expiresAt, NOW + 24 * HOUR);
  assert.equal(cohost.plan.singleUse, true);
  assert.equal(cohost.plan.maxUses, 1);

  const producer = createInvitePlan({ role: 'producer', now: NOW });
  assert.equal(producer.ok, true);
  if (producer.ok) assert.equal(producer.plan.role, 'producer');

  // The invite is a single-use claim, scoped to the invited account when set.
  const invite = { role: 'cohost', expiresAt: NOW + HOUR, revokedAt: null, useCount: 0, maxUses: 1, targetUserId: 'guest-1' };
  assert.deepEqual(canClaimInvite(invite, { userId: 'guest-1' }, 'owner-1', NOW), { ok: true });
  assert.equal(canClaimInvite({ ...invite, useCount: 1 }, { userId: 'guest-1' }, 'owner-1', NOW).ok, false);
  assert.equal(canClaimInvite({ ...invite, expiresAt: NOW - 1 }, { userId: 'guest-1' }, 'owner-1', NOW).ok, false);
  assert.equal(canClaimInvite({ ...invite, revokedAt: NOW }, { userId: 'guest-1' }, 'owner-1', NOW).ok, false);
  // The owner cannot claim their own invite; another account is refused.
  assert.equal(canClaimInvite({ ...invite, targetUserId: null, target: '' }, { userId: 'owner-1' }, 'owner-1', NOW).ok, false);
  assert.equal(canClaimInvite(invite, { userId: 'other' }, 'owner-1', NOW).ok, false);

  // Revoking an unused invite stops it at once.
  assert.equal(inviteStatus(invite, NOW), 'active');
  assert.equal(inviteStatus({ ...invite, revokedAt: NOW + 1 }, NOW + 2), 'revoked');
});

test('browser co-host rights: Co-host controls the desk, Producer is read + chat only', () => {
  const host = cohostRights('cohost');
  assert.equal(host.label, 'Co-host');
  assert.equal(host.canControl, true);
  assert.equal(host.canGoLive, true);
  assert.equal(host.canChat, true);
  assert.equal(host.canModerate, true);

  const producer = cohostRights('producer');
  assert.equal(producer.label, 'Producer');
  assert.equal(producer.canControl, false);
  assert.equal(producer.canGoLive, false);
  assert.equal(producer.canChat, true);
  assert.equal(producer.canModerate, false);

  const owner = cohostRights('owner');
  assert.equal(owner.canControl, true);
  assert.equal(owner.canGoLive, true);

  // A revoked / expired membership is refused even when the token looks valid.
  const claims = { typ: 'cohost', sid: 'member-1', sub: 'guest-1', stationId: 'station-1', role: 'cohost', exp: Math.floor((NOW + HOUR) / 1000) };
  const member = { id: 'member-1', stationId: 'station-1', userId: 'guest-1', role: 'cohost', expiresAt: NOW + HOUR, revokedAt: null };
  assert.equal(authorizeCohostMembership(member, claims, NOW).ok, true);
  assert.equal(authorizeCohostMembership({ ...member, revokedAt: NOW - 1 }, claims, NOW).ok, false);
  assert.equal(authorizeCohostMembership({ ...member, expiresAt: NOW - 1 }, claims, NOW).ok, false);
  // Revoking removes the membership row: the very next request is refused.
  assert.equal(authorizeCohostMembership(null, claims, NOW).ok, false);
});

test('browser co-host command path applies deck, tempo, mix, FX and relay controls', async () => {
  const { actions, calls } = makeActions();
  const commands: Array<{ kind: string; payload?: Record<string, unknown> }> = [
    { kind: 'deck.load', payload: { deck: 'a', trackId: 'lib-1' } },
    { kind: 'deck.play', payload: { deck: 'A' } },
    { kind: 'deck.pause', payload: { deck: 'A' } },
    { kind: 'deck.cue', payload: { deck: 'B' } },
    { kind: 'deck.tempo', payload: { deck: 'B', percent: 4.25 } },
    { kind: 'deck.fx', payload: { deck: 'A', on: true } },
    { kind: 'fx.set', payload: { type: 'reverb', beats: 2, wet: 0.6 } },
    { kind: 'mix.fader', payload: { deck: 'B', value: 0.75 } },
    { kind: 'mix.crossfader', payload: { value: 0.3 } },
    { kind: 'mix.assign', payload: { deck: 'A', value: 'THRU' } },
    { kind: 'relay.start', payload: {} },
    { kind: 'relay.stop', payload: {} },
  ];
  for (const command of commands) {
    const result = await applyDeskCohostCommand('cohost', command, actions);
    assert.equal(result.ok, true, `${command.kind} applied`);
  }
  assert.deepEqual(calls, [
    'load:A:lib-1',
    'play:A',
    'pause:A',
    'cue:B',
    'tempo:B:4.25',
    'fx:A:true',
    'fxset:reverb:2:0.6',
    'fader:B:0.75',
    'cross:0.3',
    'assign:A:THRU',
    'relay:start',
    'relay:stop',
  ]);
});

test('Producer commands are refused and invalid commands never touch the desk', async () => {
  const { actions, calls } = makeActions();
  const refused = await applyDeskCohostCommand('producer', { kind: 'deck.play', payload: { deck: 'A' } }, actions);
  assert.equal(refused.ok, false);
  assert.match(refused.error || '', /cannot control/);
  assert.equal((await applyDeskCohostCommand('producer', { kind: 'relay.start' }, actions)).ok, false);
  assert.equal((await applyDeskCohostCommand('producer', { kind: 'deck.load', payload: { deck: 'A', trackId: 'x' } }, actions)).ok, false);

  assert.equal((await applyDeskCohostCommand('cohost', { kind: 'deck.tempo', payload: { deck: 'A', percent: 25 } }, actions)).ok, false);
  assert.equal((await applyDeskCohostCommand('cohost', { kind: 'deck.load', payload: { deck: 'C', trackId: 'x' } }, actions)).ok, false);
  assert.equal((await applyDeskCohostCommand('cohost', { kind: 'unknown.kind' }, actions)).ok, false);
  assert.deepEqual(calls, [], 'no desk action ran');
});

test('Desk snapshot carries decks, library, live state and controller to the console', () => {
  const library = deskLibraryItems([
    { id: 't1', title: 'Track One', artist: 'Artist', bpm: 124, key: '8A', keyName: 'Am', duration: 200 },
    { id: 't2', title: 'Unanalysed', artist: '', bpm: null, key: '', keyName: '', duration: 0 },
  ]);
  assert.equal(library.length, 2);
  assert.equal(library[0].key, '8A Am');
  assert.equal(library[1].bpm, null);
  assert.equal(library[1].durationSec, null);

  const snapshot = buildDeskCohostSnapshot({
    live: true,
    streamState: 'live',
    showTitle: 'Late Shift',
    currentTrack: 'Track One — Artist',
    decks: {
      A: { id: 'A', trackId: 't1', title: 'Track One', artist: 'Artist', positionSec: 12, durationSec: 200, playing: true, bpm: 124, key: '8A Am', fxOn: false, hasTrack: true },
      B: { id: 'B', trackId: null, title: '', artist: '', positionSec: 0, durationSec: 0, playing: false, bpm: 0, key: '', fxOn: false, hasTrack: false },
    },
    fader: { A: 0.8, B: 1 },
    crossfader: 0.4,
    assign: { A: 'A', B: 'B' },
    fx: { type: 'echo', beats: 1, wet: 0.45 },
    controller: { name: 'Pioneer DDJ-RB', connected: true },
    library,
    ownerActiveAt: NOW,
  });
  assert.equal(snapshot.live, true);
  assert.equal(snapshot.streamState, 'live');
  assert.equal(snapshot.showTitle, 'Late Shift');
  assert.equal(snapshot.currentTrack, 'Track One — Artist');
  assert.equal(snapshot.decks.A.title, 'Track One');
  assert.equal(snapshot.decks.A.playing, true);
  assert.equal(snapshot.decks.A.hasTrack, true);
  assert.equal(snapshot.decks.B.hasTrack, false);
  assert.equal(snapshot.fader.A, 0.8);
  assert.equal(snapshot.crossfader, 0.4);
  assert.equal(snapshot.controller.name, 'Pioneer DDJ-RB');
  assert.equal(snapshot.library.length, 2);
  assert.equal(snapshot.ownerActiveAt, NOW);
});
