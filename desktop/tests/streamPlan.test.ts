import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStreamArgs,
  nextStreamStatus,
  normalizeCaptureRate,
  pushStderrLine,
  relayRetryMs,
  streamExitError,
} from '../electron/streaming/streamPlan.ts';
import type { StreamConfig, StreamStatus } from '../electron/controllers/types.ts';

const baseConfig: StreamConfig = {
  source: 'studio',
  audioDeviceName: '',
  icecastHost: 'ingest.freq.radio',
  icecastPort: 8000,
  mount: '/live.mp3',
  username: 'source',
  password: '',
  bitrateKbps: 128,
  sampleRate: 44100,
};

test('studio PCM input matches the capture sample rate', () => {
  const args = buildStreamArgs({ ...baseConfig, captureRate: 48000 });
  const inputEnd = args.indexOf('-i');
  const input = args.slice(0, inputEnd);
  assert.ok(input.includes('-f'));
  assert.equal(input[input.indexOf('-f') + 1], 's16le');
  assert.equal(input[input.indexOf('-ar') + 1], '48000');
  assert.equal(input[input.indexOf('-ac') + 1], '2');
  assert.equal(args[inputEnd + 1], 'pipe:0');
  assert.ok(!args.includes('dshow'));
});

test('capture rate falls back to the output setting and rejects bad values', () => {
  const args = buildStreamArgs({ ...baseConfig, sampleRate: 44100 });
  const input = args.slice(0, args.indexOf('-i'));
  assert.equal(input[input.indexOf('-ar') + 1], '44100');
  assert.equal(normalizeCaptureRate(48000), 48000);
  assert.equal(normalizeCaptureRate(0), 48000);
  assert.equal(normalizeCaptureRate('nope'), 48000);
  assert.equal(normalizeCaptureRate(999999), 48000);
});

test('MP3 output is lightweight and goes to stdout when there is no Icecast password', () => {
  const args = buildStreamArgs({ ...baseConfig, captureRate: 48000, bitrateKbps: 128 });
  assert.equal(args[args.lastIndexOf('-f') + 1], 'mp3');
  assert.equal(args[args.length - 1], 'pipe:1');
  assert.equal(args[args.indexOf('-c:a') + 1], 'libmp3lame');
  assert.equal(args[args.indexOf('-b:a') + 1], '128k');
  assert.equal(args[args.indexOf('-threads') + 1], '1');
  assert.ok(args.includes('-probesize'));
  assert.ok(!args.includes('icecast://'));
});

test('Icecast output is used when a password is set', () => {
  const args = buildStreamArgs({ ...baseConfig, source: 'device', audioDeviceName: 'Line 1', password: 'secret', captureRate: 48000 });
  assert.ok(args.some((a) => a.startsWith('icecast://')));
  assert.ok(args.includes('dshow'));
});

test('stream status goes starting -> live when audio flows', () => {
  let status: StreamStatus = { state: 'idle' };
  status = nextStreamStatus(status, { type: 'starting' });
  assert.equal(status.state, 'starting');
  status = nextStreamStatus(status, { type: 'stderr', line: '[aist#0:0/pcm_s16le] Guessed Channel Layout: stereo' });
  assert.equal(status.state, 'starting');
  assert.match(status.ffmpegLine ?? '', /Guessed Channel Layout/);
  status = nextStreamStatus(status, { type: 'audio' });
  assert.equal(status.state, 'live');
  assert.ok(status.startedAt);
});

test('a stream stopped on purpose returns to idle, never to error', () => {
  let status: StreamStatus = { state: 'starting' };
  status = nextStreamStatus(status, { type: 'audio' });
  status = nextStreamStatus(status, { type: 'stopping' });
  assert.equal(status.state, 'stopping');
  status = nextStreamStatus(status, {
    type: 'exit',
    code: null,
    signal: 'SIGTERM',
    stderr: ['[aist#0:0/pcm_s16le] Guessed Channel Layout: stereo'],
    intentional: true,
  });
  assert.equal(status.state, 'idle');
  assert.equal(status.error, undefined);
});

test('a crash reports the real FFmpeg stderr lines', () => {
  const lines = pushStderrLine([], 'line one\n[aist#0:0/pcm_s16le] Guessed Channel Layout: stereo\nError opening output pipe:1: Broken pipe');
  const error = streamExitError(1, null, lines);
  assert.match(error, /code 1/);
  assert.match(error, /Broken pipe/);
  const status = nextStreamStatus({ state: 'live' }, { type: 'exit', code: 1, signal: null, stderr: lines, intentional: false });
  assert.equal(status.state, 'error');
  assert.match(status.error ?? '', /Error opening output/);
  assert.match(status.error ?? '', /Guessed Channel Layout/);
});

test('a code null exit without a stop shows stderr, not only code null', () => {
  const lines = ['[aist#0:0/pcm_s16le] Guessed Channel Layout: stereo', 'PCM input closed'];
  const error = streamExitError(null, null, lines);
  assert.match(error, /FFmpeg stopped/);
  assert.match(error, /PCM input closed/);
  assert.ok(!/code null/.test(error));
});

test('stderr history is capped and keeps the newest lines', () => {
  let lines: string[] = [];
  for (let i = 0; i < 12; i += 1) lines = pushStderrLine(lines, `line ${i}`, 4);
  assert.deepEqual(lines, ['line 8', 'line 9', 'line 10', 'line 11']);
});

test('a dropped relay keeps the show state and reconnecting resumes live', () => {
  let status: StreamStatus = nextStreamStatus({ state: 'idle' }, { type: 'starting' });
  status = nextStreamStatus(status, { type: 'audio' });
  assert.equal(status.state, 'live');
  const startedAt = status.startedAt;
  status = nextStreamStatus(status, { type: 'relay-lost' });
  assert.equal(status.state, 'reconnecting');
  assert.equal(status.relayDown, true);
  assert.equal(status.startedAt, startedAt, 'the show timer keeps its start time');
  assert.equal(status.error, undefined, 'a relay drop is not a stream failure');
  status = nextStreamStatus(status, { type: 'relay-restored' });
  assert.equal(status.state, 'live');
  assert.equal(status.relayDown, false);
  assert.equal(status.startedAt, startedAt);
});

test('relay lost before audio flows does not go live until real audio arrives', () => {
  let status: StreamStatus = nextStreamStatus({ state: 'idle' }, { type: 'starting' });
  status = nextStreamStatus(status, { type: 'relay-lost' });
  assert.equal(status.relayDown, true);
  status = nextStreamStatus(status, { type: 'audio' });
  assert.equal(status.state, 'reconnecting');
  status = nextStreamStatus(status, { type: 'relay-restored' });
  assert.equal(status.state, 'live');
  assert.equal(status.relayDown, false);
});

test('stopping during a relay reconnect ends cleanly at idle', () => {
  let status: StreamStatus = nextStreamStatus({ state: 'live', startedAt: 5 }, { type: 'relay-lost' });
  status = nextStreamStatus(status, { type: 'stopping' });
  assert.equal(status.state, 'stopping');
  status = nextStreamStatus(status, { type: 'exit', code: null, signal: 'SIGTERM', stderr: [], intentional: true });
  assert.equal(status.state, 'idle');
});

test('relay reconnect backoff is short and capped', () => {
  assert.equal(relayRetryMs(0), 1000);
  assert.equal(relayRetryMs(1), 2000);
  assert.equal(relayRetryMs(2), 4000);
  assert.equal(relayRetryMs(3), 8000);
  assert.equal(relayRetryMs(10), 8000);
});
