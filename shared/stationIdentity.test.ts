import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveStationIdentity } from './stationIdentity.ts';

test('studio publishes the real station name and handle', () => {
  const id = resolveStationIdentity({ name: 'Night Drive Radio', sessionHandle: 'nightdrive', accountHandle: 'ada' });
  assert.deepEqual(id, { name: 'Night Drive Radio', host: 'nightdrive' });
});

test('default My Station and @station are never published', () => {
  const id = resolveStationIdentity({
    name: 'My Station',
    showTitle: 'My Station',
    sessionName: '',
    sessionHandle: 'station',
    accountHandle: 'owner',
    displayName: 'Mark',
  });
  assert.equal(id.name, "Mark's Station");
  assert.equal(id.host, 'owner');
});

test('show title names a station that was never named', () => {
  const id = resolveStationIdentity({ name: '', showTitle: 'Friday House Party', sessionHandle: '', email: 'dj@example.com' });
  assert.equal(id.name, 'Friday House Party');
  assert.equal(id.host, 'fridayhouseparty');
});

test('email makes a fallback name when nothing else exists', () => {
  const id = resolveStationIdentity({ email: 'dj.lee@example.com' });
  assert.equal(id.name, 'dj lee Station');
  assert.equal(id.host, 'djleestation');
});
