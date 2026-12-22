import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createUpdateState,
  installDecision,
  lastCheckLabel,
  reduceUpdate,
  releaseTagUrl,
  UPDATE_FAILURE_NOTICE,
  UPDATE_READY_ON_AIR,
  updateNotice,
} from '../../shared/updateState.ts';

test('check found -> downloading -> ready shows the update notice with the new version', () => {
  let state = createUpdateState('1.3.9');
  assert.equal(updateNotice(state), null);

  state = reduceUpdate(state, { type: 'check-start' });
  assert.equal(state.phase, 'checking');
  assert.equal(lastCheckLabel(state), 'Checking for updates…');

  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  assert.equal(state.phase, 'downloading');
  assert.equal(state.version, '1.4.0');
  assert.equal(state.lastCheckAt, 1000);
  assert.equal(updateNotice(state), null);

  state = reduceUpdate(state, { type: 'progress', percent: 42.6 });
  assert.equal(state.percent, 43);
  assert.equal(lastCheckLabel(state), 'Downloading version 1.4.0… 43%');

  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 2000 });
  assert.equal(state.phase, 'ready');
  assert.equal(state.percent, 100);
  assert.equal(state.lastSeenVersion, '1.4.0');
  const notice = updateNotice(state);
  assert.ok(notice);
  assert.equal(notice.version, '1.4.0');
  assert.equal(notice.title, 'Update ready');
  assert.match(notice.detail, /1\.4\.0/);
  assert.equal(notice.canRestart, true);
  assert.deepEqual(installDecision(state), { allowed: true });
  assert.equal(lastCheckLabel(state), 'Version 1.4.0 is ready. Restart to update.');
  assert.equal(releaseTagUrl(state.version), 'https://github.com/TheMarkkBradonCollective/FREQ/releases/tag/v1.4.0');
});

test('already latest is handled quietly', () => {
  let state = createUpdateState('1.4.0');
  state = reduceUpdate(state, { type: 'check-start' });
  state = reduceUpdate(state, { type: 'latest', now: 5000 });
  assert.equal(state.phase, 'latest');
  assert.equal(state.error, null);
  assert.equal(state.failureNotice, null);
  assert.equal(updateNotice(state), null);
  assert.equal(lastCheckLabel(state), 'You are on the latest version.');
  assert.equal(state.lastCheckAt, 5000);
});

test('install is held while a broadcast is on air and allowed after going off air', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  state = reduceUpdate(state, { type: 'progress', percent: 100 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 2000 });
  state = reduceUpdate(state, { type: 'set-on-air', onAir: true });

  assert.equal(state.phase, 'ready');
  const blocked = installDecision(state);
  assert.equal(blocked.allowed, false);
  if (!blocked.allowed) {
    assert.equal(blocked.blockedByShow, true);
    assert.equal(blocked.reason, UPDATE_READY_ON_AIR);
  }
  const notice = updateNotice(state);
  assert.ok(notice);
  assert.equal(notice.detail, UPDATE_READY_ON_AIR);
  assert.equal(notice.canRestart, false);

  // Going off air makes the button live again, without a restart.
  state = reduceUpdate(state, { type: 'set-on-air', onAir: false });
  assert.deepEqual(installDecision(state), { allowed: true });
  const afterShow = updateNotice(state);
  assert.ok(afterShow);
  assert.equal(afterShow.canRestart, true);
  assert.match(afterShow.detail, /Restart to use it/);
});

test('Later hides the notice and keeps the update ready for the next restart', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 2000 });
  state = reduceUpdate(state, { type: 'dismiss' });
  assert.equal(state.phase, 'ready');
  assert.equal(state.dismissedVersion, '1.4.0');
  assert.equal(updateNotice(state), null);
  assert.deepEqual(installDecision(state), { allowed: true });
});

test('a failed check shows a small notice once per session', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'check-start' });
  state = reduceUpdate(state, { type: 'error', message: 'No network connection to GitHub Releases.', now: 1000 });
  assert.equal(state.phase, 'error');
  assert.equal(state.failureNotice, UPDATE_FAILURE_NOTICE);
  assert.equal(state.failureNotified, true);
  assert.equal(state.error, 'No network connection to GitHub Releases.');
  assert.equal(lastCheckLabel(state), 'Last check failed: No network connection to GitHub Releases.');

  state = reduceUpdate(state, { type: 'dismiss-failure' });
  assert.equal(state.failureNotice, null);

  // Second and third failures stay quiet.
  state = reduceUpdate(state, { type: 'check-start' });
  state = reduceUpdate(state, { type: 'error', message: 'Still offline.', now: 2000 });
  assert.equal(state.failureNotice, null);
  assert.equal(state.failureNotified, true);
  state = reduceUpdate(state, { type: 'check-start' });
  state = reduceUpdate(state, { type: 'error', message: 'Still offline.', now: 3000 });
  assert.equal(state.failureNotice, null);
});

test('repeated failures before dismiss do not raise a new notice', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'error', message: 'Offline.', now: 1000 });
  const first = state.failureNotice;
  state = reduceUpdate(state, { type: 'error', message: 'Offline again.', now: 2000 });
  assert.equal(state.failureNotice, first);
  assert.equal(state.failureNotified, true);
});

test('the last version seen is remembered so a notice does not return after a failed download', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 2000 });
  assert.ok(updateNotice(state));
  assert.equal(state.lastSeenVersion, '1.4.0');

  // Download breaks later.
  state = reduceUpdate(state, { type: 'error', message: 'Update file could not be verified.', now: 3000 });
  assert.equal(state.phase, 'error');
  assert.equal(updateNotice(state), null);

  // Retry downloads the same version again: no second notice.
  state = reduceUpdate(state, { type: 'check-start' });
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 4000 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 5000 });
  assert.equal(state.phase, 'ready');
  assert.equal(updateNotice(state), null);
  assert.deepEqual(installDecision(state), { allowed: true });

  // A newer version shows the notice again.
  state = reduceUpdate(state, { type: 'found', version: '1.4.1', now: 6000 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.1', now: 7000 });
  const notice = updateNotice(state);
  assert.ok(notice);
  assert.equal(notice.version, '1.4.1');
  assert.equal(state.lastSeenVersion, '1.4.1');
});

test('the saved last version starts a new state quiet for that version', () => {
  let state = createUpdateState('1.3.9', '1.4.0');
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  state = reduceUpdate(state, { type: 'downloaded', version: '1.4.0', now: 2000 });
  assert.equal(state.lastSeenVersion, '1.4.0');
  assert.equal(updateNotice(state), null);
});

test('progress stays in range and the release link falls back to latest', () => {
  let state = createUpdateState('1.3.9');
  state = reduceUpdate(state, { type: 'found', version: '1.4.0', now: 1000 });
  state = reduceUpdate(state, { type: 'progress', percent: -5 });
  assert.equal(state.percent, 0);
  state = reduceUpdate(state, { type: 'progress', percent: 250 });
  assert.equal(state.percent, 100);
  assert.equal(releaseTagUrl(null), 'https://github.com/TheMarkkBradonCollective/FREQ/releases/latest');
});
