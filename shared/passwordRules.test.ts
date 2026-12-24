import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MIN_PASSWORD_LENGTH, PASSWORD_MIN_HINT, PASSWORD_MIN_PLACEHOLDER } from './passwordRules.ts';
import { validateAccountPatch } from './accountValidation.ts';

test('password rule is 8 characters everywhere in signup and desk auth', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 8);
  assert.match(PASSWORD_MIN_HINT, /at least 8/);
  assert.match(PASSWORD_MIN_PLACEHOLDER, /At least 8/);
  const files = ['../components/AuthView.tsx', '../components/ChannelGoLive.tsx', '../components/DeskLivePanel.tsx'];
  for (const file of files) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.match(source, /MIN_PASSWORD_LENGTH/, `${file} must use the shared password rule`);
    assert.equal(/at least 6|At least 6|length < 6|minLength=\{6\}/.test(source), false, `${file} must not advertise 6 characters`);
  }
  const api = readFileSync(new URL('../functions/api/[[path]].ts', import.meta.url), 'utf8');
  assert.match(api, /MIN_PASSWORD_LENGTH/);
  assert.equal(/Password must be at least 6/.test(api), false);
});

test('account patch validation rejects bad email, display name, billing and stream values', () => {
  assert.equal(validateAccountPatch({}), null);
  assert.equal(validateAccountPatch({ profile: { email: 'New@Example.com', displayName: ' New   Name ', handle: '@New_Handle', stationName: 'My Station' } }), null);
  assert.equal(validateAccountPatch({ profile: { email: 'not-an-email' } }), 'Enter a valid email.');
  assert.equal(validateAccountPatch({ profile: { email: '' } }), 'Enter a valid email.');
  assert.equal(validateAccountPatch({ profile: { displayName: '   ' } }), 'Display name is required.');
  assert.equal(validateAccountPatch({ profile: { displayName: 'x'.repeat(61) } }), 'Display name must be 60 characters or fewer.');
  assert.equal(validateAccountPatch({ profile: { handle: 'ab' } }), 'Handle must be 3 to 20 letters, numbers or underscores.');
  assert.equal(validateAccountPatch({ stream: { bitrateKbps: 'abc' } }), 'Bitrate must be a whole number between 8 and 320 kbps.');
  assert.equal(validateAccountPatch({ stream: { bitrateKbps: 1000 } }), 'Bitrate must be a whole number between 8 and 320 kbps.');
  assert.equal(validateAccountPatch({ stream: { icecastPort: 0 } }), 'Icecast port must be a whole number between 1 and 65535.');
  assert.equal(validateAccountPatch({ billing: { planId: 'toString' } }), 'Unknown plan.');
  assert.equal(validateAccountPatch({ billing: { planId: 'constructor' } }), 'Unknown plan.');
  assert.equal(validateAccountPatch({ billing: { status: 'hacked' } }), 'Unknown billing status.');
  assert.equal(validateAccountPatch({ billing: { renewsAt: 'not a date' } }), 'Renewal date is not a valid date.');
  assert.equal(validateAccountPatch({ billing: { paymentMethodLast4: '12' } }), 'Card last4 must be four digits.');
  assert.equal(validateAccountPatch(null), 'Account update must be an object.');
});
