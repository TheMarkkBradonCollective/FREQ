import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Top tracks is gone from the web UI, stats panels and charts copy', () => {
  const files = [
    '../components/StationStatsPanel.tsx',
    '../components/ProfileStats.tsx',
    '../components/ChartsPage.tsx',
    '../components/SiteLanding.tsx',
    '../components/DjPage.tsx',
    '../components/StationListenerView.tsx',
  ];
  for (const file of files) {
    const source = read(file);
    assert.equal(/top\s+tracks/i.test(source), false, `${file} should not mention Top tracks`);
  }
  const stats = read('../components/StationStatsPanel.tsx');
  assert.equal(stats.includes('compact'), false);
  assert.match(stats, /Recent plays/);
  const listener = read('../components/StationListenerView.tsx');
  assert.equal(listener.includes('compact title='), false);
});

test('station show area, team room and host panel all use the same ranked song request board', () => {
  const listener = read('../components/StationListenerView.tsx');
  assert.match(listener, /import SongRequestBoard from '\.\/SongRequestBoard';/);
  assert.match(listener, /<SongRequestBoard\s+stationId=\{station\.id\}\s+signedIn=\{Boolean\(user\)\}\s+onNeedSignIn=\{onNeedSignIn\}\s+hideWhenOff\s*\/>/);
  assert.match(listener, /<SongRequestsPanel/);

  const room = read('../components/TeamRoom.tsx');
  assert.match(room, /import SongRequestBoard from '\.\/SongRequestBoard';/);
  assert.match(room, /<SongRequestBoard stationId=\{stationId\} signedIn/);

  const host = read('../components/HostSongRequests.tsx');
  assert.match(host, /import SongRequestBoard from '\.\/SongRequestBoard';/);
  assert.match(host, /<SongRequestBoard\s+stationId=\{stationId\}\s+signedIn\s+embedded/);
  assert.match(host, /<SongRequestsSwitch/);

  const board = read('../components/SongRequestBoard.tsx');
  assert.match(board, /Loading song requests…/);
  assert.match(board, /No song requests yet\./);
  assert.match(board, /Could not load song requests\. Check your connection and try again\./);
  assert.match(board, /Song requests are off\./);
  assert.match(board, /Sign in to upvote/);
  assert.match(board, /Sign in to downvote/);
  assert.match(board, /nextSongRequestVote/);
  assert.match(board, /rankSongRequests/);
  assert.match(board, /Accept/);
  assert.match(board, /Dismiss/);
  assert.match(board, /window\.setInterval\(\(\) => void load\(true\), BOARD_POLL_MS\)/);
  assert.match(board, /freq:song-request-changed/);
  assert.match(board, /request\.requesterName/);
  assert.match(board, /request\.trackTitle/);
  assert.match(board, /request\.trackArtist/);
  assert.match(board, /request\.score/);
  assert.equal(/Math\.random|mockScore|fake/i.test(board), false);
});

test('song request board API, vote table schema, migration and request limit are in place', () => {
  const cohost = read('../functions/api/cohost.ts');
  assert.match(cohost, /path === '\/station-song-requests\/board' && m === 'GET'/);
  assert.match(cohost, /path === '\/station-song-requests\/vote'/);
  assert.match(cohost, /\/station-song-requests\/vote\/remove/);
  assert.match(cohost, /create table if not exists station_song_request_votes/);
  assert.match(cohost, /primary key \(request_id, user_id\)/);
  assert.match(cohost, /on conflict \(request_id, user_id\) do update set value = excluded\.value/);
  assert.match(cohost, /rateLimit\(sql, `song-request:\$\{uid\}:\$\{stationId\}`, 5, 60\)/);
  assert.match(cohost, /Song requests are off for this channel\./);
  assert.match(cohost, /Voting is not ready yet\. Try again in a moment\./);
  assert.match(cohost, /song request votes schema/);

  const schema = read('../db/schema.sql');
  assert.match(schema, /create table if not exists station_song_request_votes/);
  assert.match(schema, /value smallint not null check \(value in \(-1, 1\)\)/);
  assert.match(schema, /primary key \(request_id, user_id\)/);

  const migration = read('../db/migrations/20261224_song_request_votes.sql');
  assert.match(migration, /create table if not exists station_song_request_votes/);
  assert.match(migration, /primary key \(request_id, user_id\)/);

  const service = read('../services/songRequestService.ts');
  assert.match(service, /fetchSongRequestBoard/);
  assert.match(service, /voteSongRequest/);
  assert.match(service, /removeSongRequestVote/);
  assert.match(service, /\/station-song-requests\/board/);
  assert.match(service, /\/station-song-requests\/vote\/remove/);
});
