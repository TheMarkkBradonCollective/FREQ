import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_SHELF_CARDS,
  SHELF_FILTERS,
  SHELF_LIST_CAP,
  clampShelfIndex,
  clampShelfPosition,
  filterShelfStations,
  isStationOnAir,
  settleShelfIndex,
  shelfCardLimit,
  shelfCardState,
  shelfCardTransform,
  shelfGenres,
  shelfHostLabel,
  shelfListenerLabel,
  shelfPerformance,
  shelfRenderWindow,
  snapShelfIndex,
  stationMatchesGenre,
  stepShelfIndex,
  visibleShelfIndices,
  type ShelfStation,
} from './channelShelf.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const stations: ShelfStation[] = [
  { id: 'a', name: 'Morning Green', host: 'green', onAirName: 'DJ Green', genre: 'Lofi / Chill', isLive: true, listeners: 40 },
  { id: 'b', name: 'Night Bass', host: 'bass', genre: 'EDM / House', isLive: true, listeners: 120 },
  { id: 'c', name: 'Quiet Soul', host: 'soul', genre: 'R&B / Soul', isLive: false, listeners: 25 },
  { id: 'd', name: 'Following FM', host: 'talk', genre: 'Talk', isLive: false, listeners: 5 },
];

test('shelf snapping clamps, steps and settles on a real card index', () => {
  assert.equal(clampShelfPosition(-2, 5), 0);
  assert.equal(clampShelfPosition(1.4, 5), 1.4);
  assert.equal(clampShelfPosition(8, 5), 4);
  assert.equal(clampShelfPosition(3, 0), 0);
  assert.equal(clampShelfIndex(2.4, 5), 2);
  assert.equal(clampShelfIndex(2.6, 5), 3);
  assert.equal(clampShelfIndex(-1, 5), 0);
  assert.equal(clampShelfIndex(99, 5), 4);
  assert.equal(clampShelfIndex(1, 0), 0);

  assert.equal(snapShelfIndex(2.4, 5), 2);
  assert.equal(snapShelfIndex(2.6, 5), 3);
  assert.equal(snapShelfIndex(0.4, 1), 0);
  assert.equal(snapShelfIndex(0.4, 0), 0);

  assert.equal(stepShelfIndex(0, 1, 5), 1);
  assert.equal(stepShelfIndex(4, 1, 5), 4);
  assert.equal(stepShelfIndex(0, -1, 5), 0);
  assert.equal(stepShelfIndex(2, 99, 5), 4);

  assert.equal(settleShelfIndex(2.2, 5, 0), 2);
  assert.equal(settleShelfIndex(2.2, 5, 5), 3);
  assert.equal(settleShelfIndex(2.8, 5, -5), 2);
  assert.equal(settleShelfIndex(0.2, 5, -5), 0);
  assert.equal(settleShelfIndex(3.5, 1, 4), 0);
});

test('shelf cards get depth, rotation and scale on neighbours, centre stays flat and big', () => {
  const centre = shelfCardTransform(0, { cardWidth: 250 });
  assert.equal(centre.x, 0);
  assert.equal(centre.z, 0);
  assert.equal(centre.rotateY, 0);
  assert.equal(centre.scale, 1);
  assert.equal(centre.zIndex, 100);

  const left = shelfCardTransform(-1, { cardWidth: 250 });
  const right = shelfCardTransform(1, { cardWidth: 250 });
  assert.ok(left.x < 0);
  assert.ok(right.x > 0);
  assert.ok(left.z < 0);
  assert.ok(right.z < 0);
  assert.ok(left.rotateY > 0);
  assert.ok(right.rotateY < 0);
  assert.ok(left.scale < centre.scale);
  assert.ok(right.scale < centre.scale);
  assert.ok(left.zIndex < centre.zIndex);

  const far = shelfCardTransform(-3, { cardWidth: 250 });
  assert.ok(far.scale < left.scale);
  assert.ok(far.z < left.z);
  assert.ok(far.opacity < left.opacity);

  const flat = shelfCardTransform(-2, { mode: 'flat', cardWidth: 250 });
  assert.equal(flat.z, 0);
  assert.equal(flat.rotateY, 0);
  assert.equal(flat.scale, 1);
  assert.equal(flat.opacity, 1);
});

test('rendered cards are capped and only real neighbours are visible', () => {
  assert.equal(shelfCardLimit(100), MAX_SHELF_CARDS);
  assert.equal(shelfCardLimit(5), 5);
  assert.equal(shelfCardLimit(0), 0);

  assert.deepEqual(visibleShelfIndices(0, 10, 2), [0, 1, 2]);
  assert.deepEqual(visibleShelfIndices(5, 10, 2), [3, 4, 5, 6, 7]);
  assert.deepEqual(visibleShelfIndices(5, 10, 1), [4, 5, 6]);
  assert.deepEqual(visibleShelfIndices(5, 0, 2), []);
  assert.deepEqual(visibleShelfIndices(99, 4, 2), [1, 2, 3]);

  const big = shelfRenderWindow(50, 100, MAX_SHELF_CARDS);
  assert.equal(big.indices.length, MAX_SHELF_CARDS);
  assert.equal(big.indices.includes(50), true);
  assert.equal(big.indices[0], big.start);
  assert.equal(big.indices[big.indices.length - 1], big.end - 1);
  const small = shelfRenderWindow(0, 2, MAX_SHELF_CARDS);
  assert.deepEqual(small.indices, [0, 1]);
  assert.deepEqual(shelfRenderWindow(0, 0).indices, []);
});

test('filters cover Live now, Genres, Trending, Recommended and Following', () => {
  assert.deepEqual(SHELF_FILTERS.map((item) => item.label), ['Live now', 'Genres', 'Trending', 'Recommended', 'Following']);

  const live = filterShelfStations(stations, 'live');
  assert.deepEqual(live.map((station) => station.id), ['b', 'a']);
  assert.equal(live.every(isStationOnAir), true);

  const allGenres = filterShelfStations(stations, 'genres');
  assert.deepEqual(allGenres.map((station) => station.id), ['b', 'a', 'c', 'd']);
  const soul = filterShelfStations(stations, 'genres', { genre: 'Soul' });
  assert.deepEqual(soul.map((station) => station.id), ['c']);
  assert.equal(soul[0].isLive, false);
  const lofi = filterShelfStations(stations, 'genres', { genre: 'lofi' });
  assert.deepEqual(lofi.map((station) => station.id), ['a']);

  const trending = filterShelfStations(stations, 'trending');
  assert.deepEqual(trending.map((station) => station.id), ['b', 'a']);
  const offlineOnly = stations.filter((station) => !station.isLive);
  assert.deepEqual(filterShelfStations(offlineOnly, 'trending'), []);

  const recommended = filterShelfStations(stations, 'recommended');
  assert.deepEqual(recommended.map((station) => station.id), ['b', 'a', 'c', 'd']);
  assert.equal(recommended.some((station) => !station.isLive), true);

  const following = filterShelfStations(stations, 'following', { signedIn: true, followedIds: ['d', 'a'] });
  assert.deepEqual(following.map((station) => station.id), ['a', 'd']);
  assert.deepEqual(filterShelfStations(stations, 'following', { signedIn: false, followedIds: ['a'] }), []);
  assert.deepEqual(filterShelfStations(stations, 'following', { signedIn: true, followedIds: [] }), []);

  const genres = shelfGenres(stations);
  assert.deepEqual(new Set(genres), new Set(['Lofi', 'Chill', 'EDM', 'House', 'R&B', 'Soul', 'Talk']));
  assert.equal(stationMatchesGenre(stations[0], 'Chill'), true);
  assert.equal(stationMatchesGenre(stations[0], 'EDM'), false);
  assert.equal(stationMatchesGenre(stations[2], ''), true);
  assert.equal(shelfHostLabel(stations[0]), 'DJ Green');
  assert.equal(shelfHostLabel(stations[2]), '@soul');
});

test('offline cards show a quiet state and never a live dot or listener live label', () => {
  const offline = { id: 'z', name: 'Off Air FM', host: 'quiet', isLive: false, listeners: 9999, phase: 'on-air' };
  assert.equal(isStationOnAir(offline), false);
  assert.equal(isStationOnAir({ isLive: true }), true);
  assert.deepEqual(shelfCardState(offline), { live: false, label: 'Offline', dot: false });
  assert.equal(shelfListenerLabel(offline), 'Offline');
  assert.deepEqual(shelfCardState({ isLive: true }), { live: true, label: 'Live now', dot: true });
  assert.equal(shelfListenerLabel({ isLive: true, listeners: 1 }), '1 listener');
  assert.equal(shelfListenerLabel({ isLive: true, listeners: 1234 }), '1.2K listeners');

  const shelf = read('components/ChannelShelf.tsx');
  assert.doesNotMatch(shelf, />\s*LIVE\s*</);
  assert.match(shelf, /\{live \? <i className="freq-live-dot freq-shelf-live-dot" \/> : null\}/);
  assert.match(shelf, /freq-shelf-quiet/);
});

test('reduced motion uses the flat list; slow devices use lite mode', () => {
  assert.deepEqual(shelfPerformance({ reducedMotion: true }), {
    mode: 'flat',
    maxNeighbours: 0,
    reflection: false,
    parallax: false,
    maxCards: 0,
  });
  assert.deepEqual(shelfPerformance({ slowDevice: true }), {
    mode: 'lite',
    maxNeighbours: 1,
    reflection: false,
    parallax: false,
    maxCards: 12,
  });
  const full = shelfPerformance({});
  assert.equal(full.mode, 'full');
  assert.equal(full.maxNeighbours, 2);
  assert.equal(full.reflection, true);
  assert.equal(full.parallax, true);
  assert.equal(full.maxCards, MAX_SHELF_CARDS);

  const shelf = read('components/ChannelShelf.tsx');
  assert.match(shelf, /prefers-reduced-motion/);
  assert.match(shelf, /listView \|\| performance\.mode === 'flat'/);
  assert.match(shelf, /Reduced motion is on, so the station list is shown flat\./);
  assert.match(shelf, /ShelfFlatList/);
  assert.match(shelf, /performance\.mode === 'lite'/);
  const logic = read('shared/channelShelf.ts');
  assert.match(logic, /reflection: false/);
  assert.match(logic, /parallax: false/);
  assert.match(shelf, /hardwareConcurrency/);
  assert.match(shelf, /deviceMemory/);
  assert.match(shelf, /saveData/);
});

test('the shelf has a lazy-loaded, capped, focusable card list fallback with keyboard support', () => {
  const shelf = read('components/ChannelShelf.tsx');
  assert.match(shelf, /loading="lazy"/);
  assert.match(shelf, /decoding="async"/);
  assert.match(shelf, /aria-label=\{station\.name\}/);
  assert.match(shelf, /tabIndex=\{0\}/);
  assert.match(shelf, /onKeyDown=\{onStageKeyDown\}/);
  assert.match(shelf, /event\.key === 'ArrowLeft'/);
  assert.match(shelf, /event\.key === 'ArrowRight'/);
  assert.match(shelf, /event\.key === 'Enter'/);
  assert.match(shelf, /addEventListener\('wheel'/);
  assert.match(shelf, /passive: false/);
  assert.match(shelf, /onPointerDown=\{onStagePointerDown\}/);
  assert.match(shelf, /pointermove/);
  assert.match(shelf, /List view/);
  assert.match(shelf, /3D shelf/);
  for (const label of ['Live now', 'Genres', 'Trending', 'Recommended', 'Following']) {
    assert.equal(shelf.includes(label), true, `ChannelShelf should show the ${label} filter`);
  }
  assert.equal(SHELF_LIST_CAP, 60);
  assert.equal(/new Audio|HTMLAudioElement|AudioContext|\.play\(/.test(shelf), false, 'shelf must not touch audio playback');
  assert.equal(/Go Live|Go on air|Creator|hosting/i.test(shelf), false, 'shelf has no host or creator controls');

  const styles = read('styles.css');
  assert.match(styles, /\.freq-shelf-stage[\s\S]{0,400}touch-action:\s*pan-y/);
  assert.match(styles, /perspective:\s*1100px/);
  assert.match(styles, /\.freq-shelf-live-dot[\s\S]{0,200}background:\s*#8fae7b/);
});

test('Home renders the channel shelf and has no fake LIVE wall or placeholder stations', () => {
  const home = read('components/HomeFeed.tsx');
  assert.match(home, /import ChannelShelf from '\.\/ChannelShelf'/);
  assert.match(home, /<ChannelShelf stations=\{stations\}/);
  assert.equal(home.includes('liveRow'), false);
  const app = read('App.tsx');
  assert.equal(app.includes('LiveNowRow'), false);
  assert.match(app, /<HomeFeed/);

  const desktop = read('components/DesktopHome.tsx');
  assert.equal(/PLACEHOLDER_NAMES|desk-wall|WALL_COLORS/.test(desktop), false);
  assert.doesNotMatch(desktop, />\s*LIVE\s*</);
  const hero = read('components/FreqHero.tsx');
  assert.equal(/freq-wall|WALL_COLORS|Night Drive|Lofi Hour/.test(hero), false);
  assert.doesNotMatch(hero, />\s*LIVE\s*</);
  const tablet = read('components/TabletHome.tsx');
  assert.equal(tablet.includes('liveRow'), false);
});
