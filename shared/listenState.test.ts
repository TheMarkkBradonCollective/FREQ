import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LISTEN_IDLE,
  connectionLabel,
  describeMediaError,
  describePlayError,
  listenFromNative,
  listenStatusText,
  localStreamUrl,
  nextListenState,
  reconnectDelayMs,
  relayIngestUrl,
  relayStreamUrl,
  resolveStreamUrl,
  wantsAudioPhase,
} from './listenState.ts';

test('listener state goes connecting -> live on one tap', () => {
  const connecting = nextListenState(LISTEN_IDLE, { type: 'play' });
  assert.equal(connecting.phase, 'connecting');
  assert.equal(listenStatusText(connecting), 'Connecting to the stream…');
  const live = nextListenState(connecting, { type: 'playing' });
  assert.equal(live.phase, 'live');
  assert.equal(listenStatusText(live), 'Live');
});

test('listener state shows buffering without losing the stream', () => {
  const live = { phase: 'live' as const };
  const waiting = nextListenState(live, { type: 'waiting' });
  assert.equal(waiting.phase, 'buffering');
  assert.equal(waiting.error, undefined);
  assert.equal(nextListenState(waiting, { type: 'waiting' }).phase, 'buffering');
  assert.equal(nextListenState(waiting, { type: 'playing' }).phase, 'live');
});

test('idle listener ignores waiting before play', () => {
  assert.deepEqual(nextListenState(LISTEN_IDLE, { type: 'waiting' }), LISTEN_IDLE);
});

test('listener error states carry a real reason', () => {
  const network = nextListenState({ phase: 'connecting' }, { type: 'error', code: 2 });
  assert.equal(network.phase, 'error');
  assert.match(network.error ?? '', /stream link did not answer/);
  const missing = nextListenState({ phase: 'connecting' }, { type: 'error', code: 4 });
  assert.match(missing.error ?? '', /host may be off air/);
  const decode = nextListenState({ phase: 'live' }, { type: 'error', code: 3 });
  assert.match(decode.error ?? '', /could not be decoded/);
  const detail = nextListenState({ phase: 'live' }, { type: 'error', code: 2, detail: 'HTTP 503' });
  assert.match(detail.error ?? '', /HTTP 503/);
  const ended = nextListenState({ phase: 'live' }, { type: 'ended' });
  assert.equal(ended.phase, 'error');
  assert.match(ended.error ?? '', /stream ended/i);
});

test('play error text explains blocked autoplay', () => {
  assert.match(describePlayError({ name: 'NotAllowedError' }), /Tap Play again/);
  assert.match(describePlayError({ name: 'NotSupportedError' }), /cannot play this stream format/);
  assert.match(describeMediaError(1), /stopped/);
});

test('pause returns to idle and clears the error', () => {
  assert.deepEqual(nextListenState({ phase: 'error', error: 'x' }, { type: 'pause' }), LISTEN_IDLE);
});

test('a call or another app interrupts live audio without losing the station', () => {
  const live = nextListenState({ phase: 'live' }, { type: 'interrupted' });
  assert.equal(live.phase, 'interrupted');
  assert.match(listenStatusText(live), /call or another app/i);
  assert.equal(listenStatusText(live), 'Paused by a call or another app. It will resume when audio is free.');
  // The browser can fire pause while audio is interrupted; do not turn it into idle.
  assert.equal(nextListenState(live, { type: 'pause' }).phase, 'interrupted');
  assert.equal(nextListenState(live, { type: 'playing' }).phase, 'live');
  // Idle and error states ignore a stray interruption notice.
  assert.deepEqual(nextListenState(LISTEN_IDLE, { type: 'interrupted' }), LISTEN_IDLE);
  assert.equal(nextListenState({ phase: 'error', error: 'x' }, { type: 'interrupted' }).phase, 'error');
});

test('public site never resolves a LAN or http stream link', () => {
  const origin = 'https://freq.themarkkbrandoncollective.workers.dev';
  const ctx = { origin, localSession: false };
  assert.equal(resolveStreamUrl('http://192.168.1.10:8787/live.mp3', ctx), '');
  assert.equal(resolveStreamUrl('http://10.85.223.53:8787/live.mp3', ctx), '');
  assert.equal(resolveStreamUrl('http://localhost:8787/live.mp3', ctx), '');
  assert.equal(resolveStreamUrl('http://studio.local/live.mp3', ctx), '');
  assert.equal(resolveStreamUrl('http://freq.example/live.mp3', ctx), '');
  const relay = relayStreamUrl(origin, 'Night Drive');
  assert.equal(resolveStreamUrl(relay, ctx), relay);
});

test('Studio WiFi page may play its own LAN stream', () => {
  const ctx = { origin: 'http://192.168.1.10:8787', localSession: true };
  assert.equal(resolveStreamUrl('/live.mp3', ctx), 'http://192.168.1.10:8787/live.mp3');
  assert.equal(resolveStreamUrl('http://192.168.1.10:8787/live.mp3', ctx), 'http://192.168.1.10:8787/live.mp3');
  assert.equal(localStreamUrl(ctx), 'http://192.168.1.10:8787/live.mp3');
  assert.equal(localStreamUrl({ origin: 'https://freq.example', localSession: false }), '');
});

test('relay URLs use the station handle', () => {
  assert.equal(relayStreamUrl('https://freq.example/', 'Night Drive'), 'https://freq.example/api/relay/stream?station=night%20drive');
  assert.equal(relayIngestUrl('https://freq.example', ' Station '), 'https://freq.example/api/relay/ingest?station=station');
  assert.equal(relayIngestUrl('https://freq.example/', 'station'), 'https://freq.example/api/relay/ingest?station=station');
});

test('every player has the four plain states: Connecting, Live, Reconnecting, Offline', () => {
  assert.equal(connectionLabel('connecting'), 'Connecting');
  assert.equal(connectionLabel('live'), 'Live');
  assert.equal(connectionLabel('reconnecting'), 'Reconnecting');
  assert.equal(connectionLabel('offline'), 'Offline');
  assert.equal(connectionLabel('idle'), 'Stopped');
  assert.equal(connectionLabel('error'), 'Can’t play');
  assert.match(listenStatusText({ phase: 'reconnecting' }), /Reconnecting/);
  assert.match(listenStatusText({ phase: 'offline' }), /offline/i);
  assert.equal(wantsAudioPhase('connecting'), true);
  assert.equal(wantsAudioPhase('live'), true);
  assert.equal(wantsAudioPhase('buffering'), true);
  assert.equal(wantsAudioPhase('reconnecting'), true);
  assert.equal(wantsAudioPhase('offline'), true);
  assert.equal(wantsAudioPhase('idle'), false);
  assert.equal(wantsAudioPhase('error'), false);
});

test('stream drop, network loss and network return move to the right state', () => {
  const live = { phase: 'live' as const };
  assert.equal(nextListenState(live, { type: 'reconnecting' }).phase, 'reconnecting');
  assert.equal(nextListenState(live, { type: 'offline' }).phase, 'offline');
  assert.equal(nextListenState({ phase: 'offline' }, { type: 'online' }).phase, 'connecting');
  assert.equal(nextListenState({ phase: 'reconnecting' }, { type: 'online' }).phase, 'connecting');
  assert.equal(nextListenState(live, { type: 'online' }).phase, 'live');
  assert.equal(nextListenState({ phase: 'offline' }, { type: 'retry' }).phase, 'connecting');
  assert.equal(nextListenState({ phase: 'error', error: 'x' }, { type: 'retry' }).phase, 'connecting');
  assert.equal(nextListenState(LISTEN_IDLE, { type: 'reconnecting' }).phase, 'idle');
  assert.equal(nextListenState(LISTEN_IDLE, { type: 'offline' }).phase, 'idle');
  // Phase text stays plain and never says just "error".
  assert.match(nextListenState(live, { type: 'error', code: 2 }).error ?? '', /did not answer/);
});

test('reconnect backoff starts at one second and caps at fifteen', () => {
  assert.equal(reconnectDelayMs(0), 1_000);
  assert.equal(reconnectDelayMs(1), 1_000);
  assert.equal(reconnectDelayMs(2), 2_000);
  assert.equal(reconnectDelayMs(3), 4_000);
  assert.equal(reconnectDelayMs(4), 8_000);
  assert.equal(reconnectDelayMs(5), 15_000);
  assert.equal(reconnectDelayMs(40), 15_000);
});

test('native Android states map to the same plain states and never take over another station', () => {
  assert.equal(listenFromNative({ playing: true, connection: 'live' }).phase, 'live');
  assert.equal(listenFromNative({ buffering: true, connection: 'connecting' }).phase, 'connecting');
  assert.equal(listenFromNative({ reconnecting: true, connection: 'reconnecting' }).phase, 'reconnecting');
  assert.equal(listenFromNative({ offline: true, connection: 'offline' }).phase, 'offline');
  assert.deepEqual(listenFromNative({ connection: 'error', error: 'Can’t reach this station.' }), {
    phase: 'error',
    error: 'Can’t reach this station.',
  });
  assert.equal(listenFromNative({ playing: true, connection: 'live' }, false).phase, 'idle');
  assert.equal(listenFromNative({}).phase, 'idle');
  // Offline wins over buffering while reconnecting, so the listener sees the truth.
  assert.equal(listenFromNative({ buffering: true, offline: true, reconnecting: true }).phase, 'offline');
});
