import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GO_LIVE_OFFLINE_LINE,
  PRACTICE_LABEL,
  RECONNECTING_LINE,
  canRecordOffline,
  liveDropPlan,
  planReconnect,
  practiceMode,
  practiceRecordingName,
  recordingSaveChannel,
  recordingSavedLine,
  showStateFromStatus,
} from './offlinePractice.ts';

test('offline practice shows plain labels, hides counts and live badges, and locks Go Live', () => {
  const state = practiceMode({ online: false, broadcasting: false });
  assert.equal(state.practice, true);
  assert.equal(state.headerLabel, 'Practice, not live');
  assert.equal(state.headerLabel, PRACTICE_LABEL);
  assert.equal(state.showOnAir, false);
  assert.equal(state.showListenerCounts, false);
  assert.equal(state.showLiveBadges, false);
  assert.equal(state.goLiveLocked, true);
  assert.equal(state.goLiveLockLine, 'Connect to the internet to go on air');
  assert.equal(state.goLiveLockLine, GO_LIVE_OFFLINE_LINE);
  assert.equal(state.reconnectOffer, false);
  assert.match(state.statusLine, /Practice, not live/);
});

test('ON AIR only appears for a real broadcast, never for a cached/idle state', () => {
  const off = practiceMode({ online: true, broadcasting: false });
  assert.equal(off.showOnAir, false);
  assert.equal(off.headerLabel, 'Off air');
  assert.equal(off.showListenerCounts, false);
  assert.equal(off.goLiveLocked, false);
  assert.equal(off.goLiveLockLine, '');

  const live = practiceMode({ online: true, broadcasting: true });
  assert.equal(live.showOnAir, true);
  assert.equal(live.headerLabel, 'ON AIR');
  assert.equal(live.showListenerCounts, true);
  assert.equal(live.showLiveBadges, true);
  assert.equal(live.practice, false);

  const starting = practiceMode({ online: true, broadcasting: true, starting: true });
  assert.equal(starting.showOnAir, false, 'not ON AIR before audio is really flowing');
  assert.equal(starting.headerLabel, 'Going live…');
});

test('a dropped live connection says Reconnecting and keeps the show timer, not ON AIR', () => {
  const drop = liveDropPlan();
  assert.equal(drop.keepShowState, true);
  assert.equal(drop.keepLocalPlayback, true);
  assert.equal(drop.resumeWhenRelayBack, true);
  assert.match(drop.notice, /Reconnecting/);
  const state = practiceMode({ online: true, broadcasting: true, reconnecting: true });
  assert.equal(state.showOnAir, false);
  assert.equal(state.headerLabel, 'Reconnecting…');
  assert.equal(state.onAirLabel, 'Reconnecting…');
  assert.equal(state.headerTimer, true);
  assert.equal(state.showListenerCounts, false, 'no listener counts while the relay is down');
  assert.equal(state.practice, false, 'a live show drop is handled separately from offline practice');
  assert.equal(state.statusLine, RECONNECTING_LINE);
});

test('showStateFromStatus keeps the show active through a relay reconnect', () => {
  const live = showStateFromStatus({ state: 'live' }, true);
  assert.equal(live.showActive, true);
  assert.equal(live.live, true);
  assert.equal(live.reconnecting, false);
  const dropped = showStateFromStatus({ state: 'reconnecting' }, true);
  assert.equal(dropped.live, true);
  assert.equal(dropped.reconnecting, true);
  assert.equal(dropped.showActive, true);
  const offlineDrop = showStateFromStatus({ state: 'live' }, false);
  assert.equal(offlineDrop.reconnecting, true, 'navigator offline during a show is a reconnect, not practice mode');
  const idle = showStateFromStatus({ state: 'idle' }, true);
  assert.equal(idle.showActive, false);
  assert.equal(idle.live, false);
});

test('when internet returns, practice syncs quietly and offers Go Live instead of going live alone', () => {
  const plan = planReconnect({ online: true, wasOnline: false, broadcasting: false });
  assert.ok(plan);
  assert.equal(plan.quietlySync, true);
  assert.equal(plan.offerGoLive, true);
  assert.equal(plan.resumeStream, false);
  assert.equal(plan.keepLocalPlayback, true);
  assert.equal(planReconnect({ online: true, wasOnline: true, broadcasting: false }), null);
  assert.equal(planReconnect({ online: false, wasOnline: true, broadcasting: false }), null);
  const offer = practiceMode({ online: true, broadcasting: false, reconnected: true });
  assert.equal(offer.reconnectOffer, true);
});

test('when internet returns during a dropped live show, the same show resumes its stream', () => {
  const plan = planReconnect({ online: true, wasOnline: false, broadcasting: true, reconnecting: true });
  assert.ok(plan);
  assert.equal(plan.resumeStream, true);
  assert.equal(plan.keepShowState, true);
  assert.equal(plan.keepLocalPlayback, true);
  assert.equal(plan.offerGoLive, false, 'no new-show prompt during an active show');
  assert.match(plan.notice, /Reconnecting/);
  const restored = showStateFromStatus({ state: 'live', startedAt: 123 }, true);
  assert.equal(restored.showActive, true);
  assert.equal(restored.reconnecting, false);
});

test('practice recording is local and works with no internet', () => {
  assert.equal(canRecordOffline(), true);
  const name = practiceRecordingName(new Date(2026, 11, 24, 21, 5, 9).getTime());
  assert.equal(name, 'FREQ-practice-2026-12-24-21-05-09.webm');
  assert.equal(recordingSaveChannel({ online: false, desktopBridge: true }), 'local-file-dialog');
  assert.equal(recordingSaveChannel({ online: false, desktopBridge: false }), 'browser-download');
  assert.equal(recordingSavedLine({ channel: 'local-file-dialog', path: 'C:\\Music\\mix.webm' }), 'Practice mix saved to C:\\Music\\mix.webm');
  assert.equal(recordingSavedLine({ channel: 'browser-download' }), 'Practice mix saved to your Downloads folder.');
});
