import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

test('M2: FREQ ships its own icon set and no third-party icon pack', () => {
  assert.ok(existsSync(resolve(root, 'components/FreqIcons.tsx')));
  const icons = read('components/FreqIcons.tsx');
  assert.match(icons, /FREQ icon set/);
  assert.match(icons, /data-freq-icon/);
  assert.match(icons, /strokeLinecap="square"/);
  const files = ['App.tsx', ...readdirSync(resolve(root, 'components')).filter((name) => name.endsWith('.tsx')).map((name) => `components/${name}`)];
  for (const file of files) {
    const source = read(file);
    assert.ok(!source.includes('lucide-react'), `${file} must not import lucide-react`);
  }
  const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string> };
  assert.equal(pkg.dependencies?.['lucide-react'], undefined);
});

test('H2, H6, J5, J9 are wired in components and styles', () => {
  const stationCard = read('components/StationCard.tsx');
  assert.match(stationCard, /markStationOrigin/);
  assert.match(stationCard, /data-vt-art/);
  const stationView = read('components/StationListenerView.tsx');
  assert.match(stationView, /STATION_HERO_VT/);
  const app = read('App.tsx');
  assert.match(app, /runViewTransition\(\(\) => \{/);
  const share = read('components/ShareSheet.tsx');
  assert.match(share, /useFocusStage\(open\)/);
  assert.match(share, /freq-stage-scrim/);
  const nowPlaying = read('components/NowPlayingScreen.tsx');
  assert.match(nowPlaying, /useFocusStage\(true\)/);
  const css = read('styles.css');
  assert.match(css, /::view-transition-group\(freq-station-hero\)/);
  assert.match(css, /data-freq-focus-stage="on"/);
  assert.match(css, /0 12px 28px rgba\(4, 8, 4, 0\.22\)/);
  assert.match(css, /\.freq-edge-fade/);
  for (const file of ['components/ChatPanel.tsx', 'components/NotificationsView.tsx', 'components/SongRequestBoard.tsx']) {
    assert.match(read(file), /freq-edge-fade/);
  }
});

test('P3-P6: type scale, full-bleed hero, layered glass and ambient light', () => {
  const css = read('styles.css');
  assert.match(css, /six-step type scale/);
  assert.match(css, /font-size: clamp\(40px, 7vw, 60px\) !important/);
  assert.match(css, /\.freq-hero-scene/);
  assert.match(css, /width: 100vw/);
  assert.match(css, /\.freq-hero-art/);
  assert.match(css, /\.freq-hero-light/);
  assert.match(css, /backdrop-filter: blur\(14px\) saturate\(1\.15\)/);
  for (const file of ['components/FreqHero.tsx', 'components/DesktopHome.tsx', 'components/TabletHome.tsx']) {
    const src = read(file);
    assert.match(src, /freq-hero-scene/);
    assert.match(src, /freq-hero-art/);
    assert.match(src, /freq-hero-light/);
    assert.match(src, /freq-scene-glass/);
  }
});

test('S3, S4, S6, S7, S8, S9, S10 navigation upgrades are present', () => {
  const top = read('components/TopNav.tsx');
  assert.match(top, /freq-more-menu/);
  assert.match(top, /--menu-origin-x/);
  assert.match(top, /freq-collapsed-title/);
  assert.match(top, /onMenu/);
  const nav = read('components/BottomNavigation.tsx');
  assert.match(nav, /label="Search"/);
  assert.match(nav, /onHomeTab\('SEARCH'\)/);
  const app = read('App.tsx');
  assert.match(app, /useSwipeNavigation/);
  assert.match(app, /freq-push-drawer/);
  assert.match(app, /freq-shell-push/);
  assert.match(app, /handleEdgeBack/);
  assert.match(app, /onTouchStartCapture=\{swipe\.onTouchStart\}/);
  const gestures = read('lib/touchGestures.ts');
  assert.match(gestures, /swipe left or right/i);
  assert.match(gestures, /clientX <= 24/);
  const card = read('components/StationCard.tsx');
  assert.match(card, /useLongPress/);
  assert.match(card, /freq-quick-menu/);
  const css = read('styles.css');
  assert.match(css, /@keyframes freqMenuGrow/);
  assert.match(css, /is-drawer-open/);
  assert.match(css, /\.freq-collapsed-title\.is-in/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('R3: first load shrinks and the catalog query is batched', () => {
  const app = read('App.tsx');
  assert.match(app, /lazy\(\(\) => import\('\.\/components\/StationListenerView'\)\)/);
  assert.match(app, /lazy\(\(\) => import\('\.\/components\/CohostConsole'\)\)/);
  const index = read('index.tsx');
  assert.match(index, /lazy\(\(\) => import\('\.\/components\/DeskPage'\)\)/);
  const feed = read('components/HomeFeed.tsx');
  assert.match(feed, /lazy\(\(\) => import\('\.\/DesktopHome'\)\)/);
  const api = read('functions/api/[[path]].ts');
  assert.match(api, /teamPublicFieldsForStations/);
  assert.ok(!api.includes('teamPublicFieldsForStation(sql'));
  const team = read('functions/api/team.ts');
  assert.match(team, /jsonb_array_elements_text/);
  const worker = read('worker/index.ts');
  assert.match(worker, /Promise\.all\(rows\.map\(async \(row\)/);
  assert.ok(existsSync(resolve(root, 'db/migrations/20261230_perf_indexes.sql')));
  assert.match(read('db/schema.sql'), /station_plays_charts_idx/);
});
