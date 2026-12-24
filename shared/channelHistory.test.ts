import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addChannelVisit,
  formatChannelVisit,
  makeChannelVisit,
  normalizeChannelHistory,
  visitHostName,
} from './channelHistory.ts';

test('history visit keeps only channel, DJ/host and time', () => {
  const visit = makeChannelVisit(
    {
      id: 'station-1',
      name: 'TheFrequency',
      host: 'markk',
      driverName: 'DJ Markk',
      liveBreakdown: { djName: 'DJ Markk' },
      currentTrack: 'Party Mix — Artist',
      showTitle: 'Friday night show',
    },
    1_000_000,
  );
  assert.deepEqual(visit, {
    stationId: 'station-1',
    stationName: 'TheFrequency',
    hostName: 'DJ Markk',
    at: 1_000_000,
  });
  assert.deepEqual(Object.keys(visit || {}).sort(), ['at', 'hostName', 'stationId', 'stationName']);
  assert.equal(JSON.stringify(visit).includes('Party Mix'), false);
});

test('history line is one line with channel, host and time and no track', () => {
  const visit = makeChannelVisit({ id: 'station-1', name: 'TheFrequency', driverName: 'DJ Markk' }, 1_000_000)!;
  const line = formatChannelVisit(visit, 1_000_000 + 3_600_000);
  assert.equal(line, 'TheFrequency · DJ Markk · 1 hr ago');
  assert.equal(line.includes('·'), true);
  assert.equal(line.includes('Party Mix'), false);
});

test('history falls back to live DJ, then host handle, then channel and time only', () => {
  assert.equal(visitHostName({ liveBreakdown: { djName: 'DJ Nova' }, host: 'nova' }), 'DJ Nova');
  assert.equal(visitHostName({ host: 'markk' }), '@markk');
  assert.equal(visitHostName({ host: '' }), '');

  const unknownHost = makeChannelVisit({ id: 'station-2', name: 'Quiet Channel' }, 1_000_000)!;
  assert.equal(unknownHost.hostName, '');
  assert.equal(formatChannelVisit(unknownHost, 1_000_000 + 300_000), 'Quiet Channel · 5 min ago');
});

test('stored history strips old track fields and keeps newest first', () => {
  const rows = normalizeChannelHistory([
    { stationId: 'a', stationName: 'Old Station', hostName: '@old', track: 'Old Song', at: 1000 },
    { stationId: 'b', stationName: 'New Station', hostName: 'DJ New', track: 'New Song', trackTitle: 'New Song', at: 5000 },
    { stationId: 'c', stationName: '', at: 9000 },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].stationName, 'New Station');
  assert.equal(rows[1].stationName, 'Old Station');
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['at', 'hostName', 'stationId', 'stationName']);
    assert.equal('track' in row, false);
    assert.equal('trackTitle' in row, false);
  }
});

test('stored history lists each channel once and keeps its newest visit', () => {
  const rows = normalizeChannelHistory([
    { stationId: 'a', stationName: 'TheFrequency', hostName: 'DJ A', at: 1000 },
    { stationId: 'a', stationName: 'TheFrequency', hostName: 'DJ A', at: 9000 },
    { stationId: 'b', stationName: 'TMBC Works', hostName: 'DJ B', at: 5000 },
    { stationId: 'b', stationName: 'TMBC Works', hostName: 'DJ B2', at: 4000 },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].stationId, 'a');
  assert.equal(rows[0].at, 9000);
  assert.equal(rows[1].stationId, 'b');
  assert.equal(rows[1].at, 5000);
});

test('one visit per tune in, rapid repeats dedupe, new visit after window', () => {
  const first = makeChannelVisit({ id: 'a', name: 'Channel A', driverName: 'DJ A' }, 10_000)!;
  const again = makeChannelVisit({ id: 'a', name: 'Channel A', driverName: 'DJ A' }, 20_000)!;
  const later = makeChannelVisit({ id: 'a', name: 'Channel A', driverName: 'DJ A' }, 200_000)!;
  const other = makeChannelVisit({ id: 'b', name: 'Channel B', driverName: 'DJ B' }, 210_000)!;

  let list = addChannelVisit([], first);
  assert.equal(list.length, 1);
  list = addChannelVisit(list, again, { now: 20_000 });
  assert.equal(list.length, 1);
  list = addChannelVisit(list, later, { now: 200_000 });
  assert.equal(list.length, 2);
  list = addChannelVisit(list, other, { now: 210_000 });
  assert.equal(list.length, 3);
  assert.equal(list[0].stationName, 'Channel B');
});
