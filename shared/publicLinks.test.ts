import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  PUBLIC_SITE_URL,
  isBareIpAddress,
  isPrivateOrLocalHost,
  isPublicHost,
  publicOrigin,
  publicRelayStreamUrl,
  publicStationShareUrl,
  publicStreamUrl,
  safeStoredStreamUrl,
} from './publicLinks.ts';

test('private, local and bare IP hosts are detected', () => {
  for (const host of ['localhost', '127.0.0.1', '::1', 'studio.local', '192.168.1.10', '10.0.0.5', '172.16.0.4', '172.31.9.9', '169.254.1.2']) {
    assert.equal(isPrivateOrLocalHost(host), true, host);
    assert.equal(isPublicHost(host), false, host);
  }
  for (const host of ['192.168.1.10', '10.0.0.5', '8.8.8.8', '1.1.1.1', '2001:db8::1']) {
    assert.equal(isBareIpAddress(host), true, host);
  }
  assert.equal(isBareIpAddress('freq.themarkkbrandoncollective.workers.dev'), false);
  assert.equal(isPublicHost('freq.themarkkbrandoncollective.workers.dev'), true);
  assert.equal(isPublicHost('172.15.0.1'), false);
  assert.equal(isPublicHost('freq.example'), true);
});

test('public station stream links use our relay domain, never a stored private or bare IP', () => {
  const base = 'https://freq.themarkkbrandoncollective.workers.dev';
  assert.equal(
    publicStreamUrl('http://192.168.1.10:8787/live.mp3', base, 'thefrequency'),
    `${base}/api/relay/stream?station=thefrequency`,
  );
  assert.equal(
    publicStreamUrl('http://8.8.8.8:8787/live.mp3', base, 'thefrequency'),
    `${base}/api/relay/stream?station=thefrequency`,
  );
  assert.equal(publicStreamUrl('http://192.168.1.10:8787/live.mp3', base, ''), '');
  assert.equal(publicStreamUrl('http://10.0.0.8:8787/live.mp3', base, ''), '');
  assert.equal(publicStreamUrl('http://localhost:8787/live.mp3', base, ''), '');
  assert.equal(publicStreamUrl('http://8.8.8.8:8787/live.mp3', base, ''), '');
  assert.equal(safeStoredStreamUrl('https://freq.example/live.mp3', base), 'https://freq.example/live.mp3');
  assert.equal(publicRelayStreamUrl('http://192.168.1.10:8787', 'Night Drive'), `${PUBLIC_SITE_URL}/api/relay/stream?station=night%20drive`);
  assert.equal(publicOrigin('http://192.168.1.10:8787'), PUBLIC_SITE_URL);
  assert.equal(publicOrigin('https://freq.themarkkbrandoncollective.workers.dev'), base);
  assert.equal(publicStationShareUrl('abc', 'http://192.168.1.10:8787'), `${PUBLIC_SITE_URL}/?station=abc`);
  assert.equal(publicStationShareUrl('abc', base), `${base}/?station=abc`);
  // The APK asset host is never a public stream origin.
  assert.equal(isPublicHost('appassets.androidplatform.net'), false);
  assert.equal(publicOrigin('https://appassets.androidplatform.net'), PUBLIC_SITE_URL);
  assert.equal(
    publicStreamUrl('https://appassets.androidplatform.net/api/relay/stream?station=thefrequency', 'https://appassets.androidplatform.net', 'thefrequency'),
    `${PUBLIC_SITE_URL}/api/relay/stream?station=thefrequency`,
  );
});

test('listener station page has no Station link box, no Connect button and no private IP field', () => {
  const listener = readFileSync(new URL('../components/StationListenerView.tsx', import.meta.url), 'utf8');
  assert.equal(/Station link/i.test(listener), false);
  assert.equal(/placeholder="192\.168/.test(listener), false);
  assert.equal(/>Connect<\/button>/.test(listener), false);
  assert.equal(/setHost\(/.test(listener), false);

  const localConnect = readFileSync(new URL('../components/ListenerLocalConnect.tsx', import.meta.url), 'utf8');
  assert.equal(localConnect.includes('192.168.1.10'), false);

  const shareBar = readFileSync(new URL('../components/WifiShareBar.tsx', import.meta.url), 'utf8');
  assert.equal(shareBar.includes('192.168'), false);
  assert.equal(shareBar.includes('status.urls'), false);
  assert.match(shareBar, /publicStationShareUrl/);
});
