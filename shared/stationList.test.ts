import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dedupeBy,
  dedupeChannels,
  dedupeChannelVisits,
  dedupePlays,
  dedupeStations,
  stationChannelKey,
  stationKeys,
} from './stationList.ts';

test('one station listed once by id even when a poll or cache returns it again', () => {
  const rows = [
    { id: 'a', name: 'TheFrequency', host: 'thefrequency', relayKey: 'thefrequency', isLive: true, listeners: 3 },
    { id: 'b', name: 'TMBC Works', host: 'markk', relayKey: 'markk', isLive: true, listeners: 8 },
    { id: 'a', name: 'TheFrequency', host: 'thefrequency', relayKey: 'thefrequency', isLive: true, listeners: 4 },
  ];
  const out = dedupeStations(rows);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((row) => row.id), ['a', 'b']);
  // The busier, fresher row wins in the same position.
  assert.equal(out[0].listeners, 4);
});

test('one channel listed once by handle even when the station id differs', () => {
  const rows = [
    { id: 'old-row', name: 'TheFrequency', host: '@TheFrequency', relayKey: 'TheFrequency', isLive: false, listeners: 0 },
    { id: 'new-row', name: 'TheFrequency', host: 'thefrequency', relayKey: 'thefrequency', isLive: true, listeners: 12 },
    { id: 'channel-2', name: 'TheFrequency 2', host: 'thefrequency', relayKey: 'thefrequency_2', isLive: true, listeners: 2 },
  ];
  const out = dedupeStations(rows);
  assert.equal(out.length, 2);
  assert.equal(out[0].id, 'new-row');
  assert.equal(out[1].id, 'channel-2');
  assert.equal(stationChannelKey({ relayKey: 'TheFrequency_2' }), 'thefrequency_2');
  assert.deepEqual(stationKeys(rows[0]), ['id:old-row', 'ch:thefrequency']);
});

test('a local Studio row and a cloud row stay separate unless they share a channel key', () => {
  const rows = [
    { id: 'local-network-host', name: 'Studio on your network', host: 'local-host', isLive: true, listeners: 0 },
    { id: 'cloud-1', name: 'TheFrequency', host: 'thefrequency', relayKey: 'thefrequency', isLive: true, listeners: 1 },
  ];
  assert.equal(dedupeStations(rows).length, 2);
  const clash = dedupeStations([
    { id: 'local-network-host', name: 'Studio on your network', host: 'thefrequency', isLive: true, listeners: 0 },
    { id: 'cloud-1', name: 'TheFrequency', host: 'thefrequency', relayKey: 'thefrequency', isLive: true, listeners: 1 },
  ]);
  assert.equal(clash.length, 1);
  assert.equal(clash[0].id, 'cloud-1');
});

test('rows without id or handle are dropped instead of repeated', () => {
  const out = dedupeStations([
    { id: '', name: 'Broken', host: '' },
    { id: 'x', name: 'Good', host: 'good', relayKey: 'good', isLive: true },
    { id: '', name: 'Broken again', host: '' },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 'x');
});

test('owner channel lists drop repeated channels but keep channel 2 and 3', () => {
  const channels = dedupeChannels([
    { id: '1', name: 'Main', host: 'markk', relayKey: 'markk' },
    { id: '2', name: 'Second', host: 'markk', relayKey: 'markk_2' },
    { id: '1', name: 'Main copy', host: 'markk', relayKey: 'markk' },
    { id: '3', name: 'Third', host: 'markk', relayKey: 'markk_3' },
  ]);
  assert.deepEqual(channels.map((channel) => channel.id), ['1', '2', '3']);
});

test('plays and chart rows remove duplicates', () => {
  const plays = dedupePlays([
    { id: 'p1', stationName: 'A', fullTitle: 'Song One', playedAt: '2026-01-01T10:00:00Z' },
    { id: 'p2', stationName: 'A', fullTitle: 'Song Two', playedAt: '2026-01-01T10:03:00Z' },
    { id: 'p1', stationName: 'A', fullTitle: 'Song One', playedAt: '2026-01-01T10:00:00Z' },
    { stationId: 's1', stationName: 'A', fullTitle: 'Song One', playedAt: '2026-01-01T10:04:00Z' },
    { stationId: 's1', stationName: 'A', fullTitle: 'Song One', playedAt: '2026-01-01T10:04:00Z' },
  ]);
  assert.deepEqual(plays.map((play) => play.id ?? 'no-id'), ['p1', 'p2', 'no-id']);

  const stations = dedupeBy(
    [
      { id: 'a', name: 'TheFrequency' },
      { id: 'b', name: 'thefrequency' },
      { id: 'c', name: 'TMBC Works' },
    ],
    (row) => row.name,
  );
  assert.deepEqual(stations.map((row) => row.id), ['a', 'c']);
});

test('channel history lists each channel once with its newest visit', () => {
  const visits = dedupeChannelVisits([
    { stationId: 'a', stationName: 'TheFrequency', hostName: 'DJ A', at: 2000 },
    { stationId: 'b', stationName: 'TMBC Works', hostName: 'DJ B', at: 3000 },
    { stationId: 'a', stationName: 'TheFrequency', hostName: 'DJ A2', at: 5000 },
    { stationId: '', stationName: 'TheFrequency', hostName: 'DJ A3', at: 9000 },
  ]);
  assert.equal(visits.length, 2);
  assert.equal(visits[0].stationName, 'TheFrequency');
  assert.equal(visits[0].at, 9000);
  assert.equal(visits[0].hostName, 'DJ A3');
  assert.equal(visits[1].stationName, 'TMBC Works');
});
