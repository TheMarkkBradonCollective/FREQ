import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BUNDLE_ENTRY_PATH,
  isAbsoluteHttpsUrl,
  resolveAppRoute,
} from './appRoute.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('boots the bundled web at /freq-web/index.html as listener Home, not the 404 page', () => {
  const boot = resolveAppRoute('/freq-web/index.html', true);
  assert.equal(boot.route, 'app', 'bundled entry renders the listener App, not NotFoundPage');
  assert.notEqual(boot.route, 'not_found');
  assert.equal(boot.bundledPath, true);
  assert.equal(boot.indexHtml, true);
  // The source picks the App branch for route === 'app' and 404 only for not_found.
  const index = read('../index.tsx');
  assert.match(index, /resolveAppRoute\(window\.location\.pathname, bundledListener\)/);
  assert.match(index, /isNotFoundRoute = route\.route === 'not_found'/);
  assert.match(index, /isDeskRoute = route\.route === 'desk'/);
  assert.match(index, /<App \/>/);

  // Other bundle paths and any /index.html URL are the same app root.
  for (const path of ['/freq-web/', '/freq-web', '/freq-web/station/abc', '/freq-web/anything', '/index.html', '/freq-web/index.html']) {
    assert.equal(resolveAppRoute(path, true).route, 'app', `${path} is a known bundled route`);
  }
});

test('Back to FREQ resolves to a served bundle path inside the APK', () => {
  const bundled = resolveAppRoute('/freq-web/index.html', true);
  assert.equal(bundled.homeHref, BUNDLE_ENTRY_PATH);
  assert.equal(bundled.homeHref, '/freq-web/index.html');
  assert.ok(bundled.homeHref.startsWith('/freq-web/'), 'Back to FREQ stays under the served bundle prefix');

  const unknownBundled = resolveAppRoute('/unexpected', true);
  assert.equal(unknownBundled.route, 'not_found');
  assert.equal(unknownBundled.homeHref, BUNDLE_ENTRY_PATH, 'even the bundled 404 backs to the served bundle entry');

  const webNotFound = resolveAppRoute('/unexpected', false);
  assert.equal(webNotFound.route, 'not_found');
  assert.equal(webNotFound.homeHref, '/');

  const index = read('../index.tsx');
  assert.match(index, /href=\{route\.homeHref\}/);
  assert.equal(index.includes('href="/"'), false, 'no bare href="/" that leaves the bundle host');
});

test('/desk renders the Studio desk only outside the bundled listener', () => {
  assert.equal(resolveAppRoute('/desk', false).route, 'desk');
  const bundledDesk = resolveAppRoute('/desk', true);
  assert.notEqual(bundledDesk.route, 'desk', 'bundled listener never renders DeskPage');
  assert.equal(bundledDesk.route, 'not_found');
  // A bundled path /freq-web/desk is still under the bundle prefix, so it opens the listener app.
  assert.equal(resolveAppRoute('/freq-web/desk', true).route, 'app');
});

test('every external link used from the APK is an absolute https URL', () => {
  const hosting = read('./hosting.ts');
  const windows = /HOSTING_WINDOWS_URL\s*=\s*\n?\s*'([^']+)'/.exec(hosting)?.[1];
  const chromebook = /HOSTING_CHROMEBOOK_PAGE_URL\s*=\s*'([^']+)'/.exec(hosting)?.[1];
  assert.ok(windows && isAbsoluteHttpsUrl(windows), 'Windows Studio download is absolute https');
  assert.ok(chromebook && isAbsoluteHttpsUrl(chromebook), 'Chromebook Studio page is absolute https');
  assert.equal(chromebook, 'https://freq.themarkkbrandoncollective.workers.dev/desk');

  const androidRules = read('../android/listener-web/vite.listener.config.mjs');
  assert.match(androidRules, /const CHROMEBOOK_URL = 'https:\/\/freq\.themarkkbrandoncollective\.workers\.dev\/desk';/);
  assert.equal(isAbsoluteHttpsUrl('/desk'), false);
  assert.equal(isAbsoluteHttpsUrl('http://github.com/TheMarkkBradonCollective/FREQ/releases'), false);
});
