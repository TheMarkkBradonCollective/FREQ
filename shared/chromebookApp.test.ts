import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { isAppInstalled, shouldShowInstallButton } from '../lib/pwa.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const rootFile = (path: string) => new URL(`../${path}`, import.meta.url);

test('Chromebook manifest is a standalone FREQ Studio app that starts on the desk', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
    name: string;
    short_name: string;
    start_url: string;
    scope: string;
    display: string;
    background_color: string;
    theme_color: string;
    id?: string;
    icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
  };
  assert.match(manifest.name, /FREQ Studio/i);
  assert.match(manifest.name, /Chromebook/i);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './desk');
  assert.equal(manifest.scope, './desk');
  assert.equal(manifest.id, './desk');
  assert.equal(manifest.background_color, '#0b0d0b');
  assert.equal(manifest.theme_color, '#8fae7b');

  const any = manifest.icons.filter((icon) => icon.purpose === 'any');
  const maskable = manifest.icons.filter((icon) => icon.purpose === 'maskable');
  assert.ok(any.some((icon) => icon.sizes === '192x192' && icon.src === 'icons/icon-192.png'));
  assert.ok(any.some((icon) => icon.sizes === '512x512' && icon.src === 'icons/icon-512.png'));
  assert.ok(maskable.some((icon) => icon.sizes === '192x192' && icon.src === 'icons/icon-maskable-192.png'));
  assert.ok(maskable.some((icon) => icon.sizes === '512x512' && icon.src === 'icons/icon-maskable-512.png'));

  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png');
    assert.ok(existsSync(rootFile(`public/${icon.src}`)), `${icon.src} must exist`);
    const png = readFileSync(rootFile(`public/${icon.src}`));
    const expected = icon.sizes.split('x').map(Number);
    assert.equal(png.readUInt32BE(16), expected[0]);
    assert.equal(png.readUInt32BE(20), expected[1]);
  }
});

test('service worker caches the desk shell and offline page, with auto reconnect', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /freq-shell-v2/);
  assert.match(sw, /'\.\/desk'/);
  assert.match(sw, /\.\/offline/);
  assert.match(sw, /cacheOfflinePage/);
  assert.match(sw, /\/assets\//);
  assert.match(sw, /\/api\//);
  assert.match(sw, /cache\.match\(shellUrl\('\.\/offline'\)\)/);
  assert.match(sw, /request\.headers\.has\('range'\)/);
  assert.match(sw, /caches\.delete/);
  assert.match(sw, /clients\.claim\(\)/);

  const offline = read('public/offline.html');
  assert.match(offline, /You are offline/);
  assert.match(offline, /local mixing/);
  assert.match(offline, /Go Live waits for the network/);
  assert.match(offline, /addEventListener\('online'/);
  assert.match(offline, /\/api\/health/);
  assert.match(offline, /location\.reload\(\)/);
  assert.match(offline, /Try again now/);
});

test('desk install button text is exact and hides when already installed', () => {
  assert.equal(shouldShowInstallButton({ installed: true, canPrompt: true }), false);
  assert.equal(shouldShowInstallButton({ installed: true, canPrompt: false }), false);
  assert.equal(shouldShowInstallButton({ installed: false, canPrompt: false }), false);
  assert.equal(shouldShowInstallButton({ installed: false, canPrompt: true }), true);
  assert.equal(isAppInstalled(), false);

  const pwa = read('lib/pwa.ts');
  assert.match(pwa, /beforeinstallprompt/);
  assert.match(pwa, /appinstalled/);
  assert.match(pwa, /display-mode: standalone/);
  assert.match(pwa, /window-controls-overlay/);
  assert.match(pwa, /shouldShowInstallButton/);

  const button = read('components/DeskInstallButton.tsx');
  assert.match(button, /Install FREQ Studio for Chromebook/);
  assert.match(button, /if \(!shouldShowInstallButton\(\{ installed, canPrompt \}\)\) return null;/);
  assert.match(button, /promptFreqInstall\(\)/);

  const desk = read('components/DeskPage.tsx');
  assert.match(desk, /import DeskInstallButton from '\.\/DeskInstallButton';/);
  assert.match(desk, /<DeskInstallButton \/>/);
  assert.match(desk, /Offline — local mixing works\. Go Live waits for the network\./);
});

test('desk keeps every DJ and host feature and blocks Go Live offline', () => {
  const desk = read('components/DeskPage.tsx');
  for (const feature of [
    'FREQ DESK',
    'DeskLibraryPanel',
    'DeskLivePanel',
    'DeckPanel',
    'MixerStrip',
    'useDeskMidi',
    'useDeskCohostBridge',
    'FeedbackEngine',
    'DeskInstallButton',
    'useOnline',
  ]) {
    assert.ok(desk.includes(feature), `desk must keep ${feature}`);
  }

  const livePanel = read('components/DeskLivePanel.tsx');
  for (const feature of ['HostSongRequests', 'ChannelTeamPanel', 'StationOwnerCohosts', 'Go Live', 'disabled={!online}']) {
    assert.ok(livePanel.includes(feature), `desk live panel must keep ${feature}`);
  }
  const goLive = read('lib/useDeskGoLive.ts');
  assert.match(goLive, /navigator\.onLine === false/);
  assert.match(goLive, /Go Live waits for the network/);
});

test('normal listener site has no browser hosting links or host tools outside the desk', () => {
  const listenerFiles = [
    'App.tsx',
    'index.html',
    'components/TopNav.tsx',
    'components/HomeFeed.tsx',
    'components/DesktopHome.tsx',
    'components/TabletHome.tsx',
    'components/FreqHero.tsx',
    'components/ProfileView.tsx',
    'components/SiteLanding.tsx',
    'components/StationListenerView.tsx',
    'components/BottomNavigation.tsx',
    'components/ProfileStats.tsx',
    'components/ChannelGoLive.tsx',
    'components/TeamInvitesPanel.tsx',
  ];
  for (const file of listenerFiles) {
    const source = read(file);
    assert.doesNotMatch(source, /Go on air/i, `${file} must not show Go on air`);
    assert.doesNotMatch(
      source,
      /onHostWifi|hostPanel|HostChannelBar|HostAppsGate|CreatorDashboard|BroadcasterStudio|DesktopBroadcastControls|CreateStationWizard/,
      `${file} must not include browser hosting controls`,
    );
  }

  const app = read('App.tsx');
  assert.doesNotMatch(app, /AppView\.(STUDIO|HOST_APPS|DASHBOARD|CREATE_STATION|SCHEDULE|MUSIC_MANAGER|MONETIZATION|ANALYTICS|SETTINGS)/);
  assert.doesNotMatch(app, /TeamRoom|#team=|openLocalHost|openStudioForChannel/);
  assert.match(app, /CohostConsole/, 'co-host invite links still open the desk co-host console');

  const profile = read('components/ProfileView.tsx');
  assert.doesNotMatch(profile, /Download broadcaster app|Station & stream settings|Creator|Go on air/);
  const nav = read('components/BottomNavigation.tsx');
  assert.doesNotMatch(nav, /Go live|aria-label="Creator"|AppView\.(STUDIO|DASHBOARD|SCHEDULE|ANALYTICS)/);
  const channelBar = read('components/ChannelGoLive.tsx');
  assert.doesNotMatch(channelBar, /Go Live|HostChannelBar|channel picker/);
  const invites = read('components/TeamInvitesPanel.tsx');
  assert.doesNotMatch(invites, /Open team room|#team=/);

  const landingMeta = read('index.html');
  assert.doesNotMatch(landingMeta, /go live from FREQ Studio|go on air/i);
});

test('docs describe the Chromebook app and keep the Windows Studio split plain', () => {
  const docs = read('docs/BROWSER-DESK.md');
  assert.match(docs, /FREQ Studio for Chromebook/);
  assert.match(docs, /Windows exe is the full FREQ Studio/);
  assert.match(docs, /Chromebook app is the browser-based DJ and host app/);
  assert.match(docs, /Install FREQ Studio for Chromebook/);
  assert.match(docs, /display: standalone/);
  assert.match(docs, /Go Live waits for the network/);
  assert.doesNotMatch(docs, /browser desk is gone|desk is gone|removed the browser desk/i);

  const readme = read('README.md');
  assert.match(readme, /Chromebook/);
  assert.match(readme, /docs\/BROWSER-DESK\.md/);
});
