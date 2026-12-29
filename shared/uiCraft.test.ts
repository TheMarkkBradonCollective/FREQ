import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

test('F5: grouped avatar fan lives in shared components and key panels', () => {
  assert.ok(existsSync(resolve(root, 'components/AvatarFan.tsx')));
  const fan = read('components/AvatarFan.tsx');
  assert.match(fan, /freq-avatar-fan/);
  assert.match(fan, /aria-expanded/);
  assert.match(fan, /--fan-i/);
  for (const file of ['components/ChannelTeamPanel.tsx', 'components/StationListenerView.tsx', 'components/SongRequestBoard.tsx']) {
    const src = read(file);
    assert.match(src, /import AvatarFan from '\.\/AvatarFan'/);
    assert.match(src, /<AvatarFan/);
  }
  const css = read('styles.css');
  assert.match(css, /\.freq-avatar-fan-item\s*\{/);
  assert.match(css, /\.freq-avatar-fan:hover \.freq-avatar-fan-item/);
});

test('F7: swipe rows cover notifications and the song request queue', () => {
  assert.ok(existsSync(resolve(root, 'components/SwipeRow.tsx')));
  const swipe = read('components/SwipeRow.tsx');
  assert.match(swipe, /freq-swipe-row/);
  assert.match(swipe, /--swipe-w/);
  assert.match(swipe, /pointerType|setPointerCapture/);
  for (const file of ['components/NotificationsView.tsx', 'components/SongRequestBoard.tsx']) {
    const src = read(file);
    assert.match(src, /import SwipeRow from '\.\/SwipeRow'/);
    assert.match(src, /<SwipeRow/);
  }
  const css = read('styles.css');
  assert.match(css, /\.freq-swipe-actions\s*\{/);
  assert.match(css, /\.freq-swipe-row\.is-open \.freq-swipe-front/);
});

test('motion, typography and metadata fixes from Lists H, I, J, M, N, Q stay in place', () => {
  const css = read('styles.css');
  assert.match(css, /@keyframes freqIconSwapBlur/);
  assert.match(css, /clip-path: inset\(0 0 100% 0\)/);
  assert.match(css, /font-variant-numeric: slashed-zero tabular-nums/);
  assert.match(css, /\.tracking-tighter \{ letter-spacing: -0\.02em !important; \}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  const html = read('index.html');
  assert.ok(!html.includes('—'), 'index.html has no em dash');
  assert.match(html, /property="og:image" content="https:\/\/freq\.themarkkbrandoncollective\.workers\.dev\/icons\/icon-512\.png"/);
  assert.match(html, /name="twitter:image"/);
  for (const file of ['components/SiteLanding.tsx', 'components/FreqHero.tsx', 'components/DesktopHome.tsx', 'components/TabletHome.tsx']) {
    const src = read(file);
    assert.ok(!src.includes('—'), `${file} has no em dash`);
    assert.ok(!src.includes('bg-gradient-to-r from-freq-neon'), `${file} has no rainbow gradient text`);
    assert.ok(!src.includes('blur-3xl'), `${file} has no glow blobs`);
  }
  for (const file of ['components/DesktopHome.tsx', 'components/TabletHome.tsx', 'components/DesktopPlayerBar.tsx', 'components/TabletPlayerBar.tsx', 'components/ChannelGoLive.tsx', 'components/FreqHero.tsx', 'components/SiteLanding.tsx']) {
    assert.ok(!read(file).includes('ArrowRight'), `${file} has no decorative arrow icon`);
  }
  const landing = read('components/SiteLanding.tsx');
  assert.match(landing, /freq-panel divide-y divide-tw-border/);
  assert.ok(!landing.includes('sm:grid-cols-3'), 'feature section is a ruled list, not three cards');
});

test('Q15: no fixed 100vh layouts in the main shell', () => {
  const auth = read('components/AuthView.tsx');
  assert.ok(!auth.includes('100vh'));
  const desk = read('components/DeskPage.tsx');
  assert.ok(!desk.includes('min-h-screen'));
  assert.match(desk, /min-h-dvh/);
});
