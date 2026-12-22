// Live end-to-end check against the deployed Worker using Studio's chunk protocol:
// signup test account -> stream real MP3 in chunks -> publish station -> fetch station JSON ->
// listen over HTTPS -> decode audio -> go off air -> confirm live clears and stream is gone.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const FF = process.env.FFMPEG || 'ffmpeg';
const BASE = 'https://freq.themarkkbrandoncollective.workers.dev';
const stamp = Date.now().toString(36);
const email = `relay-e2e-${stamp}@example.com`;
const password = `Pass-${stamp}-12345`;
const handle = `e2e${stamp}`.slice(0, 20);
const outFile = `/tmp/freq-live-e2e-${stamp}.mp3`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const signup = await fetch(`${BASE}/api/auth/signup`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password, displayName: 'E2E Test' }),
});
const signupBody = await signup.json();
console.log('signup:', signup.status, signupBody.user?.id ? 'ok' : JSON.stringify(signupBody));
if (!signup.ok) process.exit(1);
const token = signupBody.token;
const userId = signupBody.user.id;
console.log('handle:', handle, 'userId:', userId);
fs.writeFileSync('/tmp/freq-live-e2e-result.json', JSON.stringify({ ok: false, email, userId, handle }));
const auth = { Authorization: `Bearer ${token}` };

const start = await fetch(`${BASE}/api/relay/ingest/start?station=${handle}`, { method: 'POST', headers: auth });
const startBody = await start.json();
console.log('ingest start:', start.status, startBody.ingestToken ? 'token ok' : JSON.stringify(startBody));
if (!start.ok || !startBody.ingestToken) process.exit(1);
const ingestToken = startBody.ingestToken;
const chunkUrl = `${BASE}/api/relay/ingest/chunk?station=${handle}`;
const endUrl = `${BASE}/api/relay/ingest/end?station=${handle}`;

const ff = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-f', 'mp3', 'pipe:1']);
let sent = 0;
let chunkFails = 0;
let pending = [];
let pendingBytes = 0;
let pumping = false;
let closed = false;
let timer = null;

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (!closed || pending.length) {
      if (pending.length) {
        const body = Buffer.concat(pending);
        pending = [];
        pendingBytes = 0;
        const res = await fetch(chunkUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${ingestToken}`, 'Content-Type': 'audio/mpeg' },
          body,
        });
        if (!res.ok) { chunkFails += 1; console.log('chunk failed:', res.status, await res.text()); }
        else sent += body.length;
        continue;
      }
      if (closed) break;
      await sleep(20);
    }
    if (closed) {
      const res = await fetch(endUrl, { method: 'POST', headers: { Authorization: `Bearer ${ingestToken}` } });
      console.log('ingest end:', res.status);
    }
  } finally {
    pumping = false;
    if (pending.length && !closed) pump();
  }
}

ff.stdout.on('data', (c) => {
  if (closed) return;
  pending.push(c);
  pendingBytes += c.length;
  if (pendingBytes >= 8192) {
    if (timer) { clearTimeout(timer); timer = null; }
    void pump();
  } else if (!timer) {
    timer = setTimeout(() => { timer = null; void pump(); }, 250);
  }
});
ff.stderr.on('data', (c) => console.log('ffmpeg err:', c.toString().trim()));

// Wait up to 6s for the relay to see audio.
let relayStatus = { listeners: 0, live: false };
for (let i = 0; i < 12; i += 1) {
  await sleep(500);
  relayStatus = await fetch(`${BASE}/api/relay/status?station=${handle}`).then((r) => r.json());
  console.log(`relay status t=${(i + 1) * 500}ms:`, JSON.stringify(relayStatus), 'sent', sent);
  if (relayStatus.live) break;
}

const pub = await fetch(`${BASE}/api/stations`, {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'E2E Relay Test Station',
    host: handle,
    genre: 'Test',
    description: 'Live end to end test station.',
    showTitle: 'Test Show Live',
    showDescription: 'Testing the relay from the public site.',
    isLive: true,
    listenUrl: `${BASE}/api/relay/stream?station=${handle}`,
  }),
});
console.log('publish live:', pub.status);

const listenStart = Date.now();
let resolveListen;
const listenDone = new Promise((resolve) => { resolveListen = resolve; });
let firstChunkAt = 0;
const collect = await fetch(`${BASE}/api/relay/stream?station=${handle}`);
console.log('stream response:', collect.status, collect.headers.get('content-type'), 'cors:', collect.headers.get('access-control-allow-origin'));
await sleep(300);
const stations = await fetch(`${BASE}/api/stations`).then((r) => r.json());
const row = stations.stations?.find((s) => s.host_name === handle);
console.log('station JSON while live:', JSON.stringify(row));
relayStatus = await fetch(`${BASE}/api/relay/status?station=${handle}`).then((r) => r.json());
console.log('relay status while live:', JSON.stringify(relayStatus));
if (collect.ok && collect.body) {
  const out = fs.createWriteStream(outFile);
  let got = 0;
  const reader = collect.body.getReader();
  (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!firstChunkAt) firstChunkAt = Date.now();
        got += value.length;
        out.write(value);
        if (got > 200000) break;
      }
    } catch (e) {
      console.log('listener error:', e.message);
    }
    out.end();
    console.log('listener ended: bytes', got, 'first byte ms', firstChunkAt ? firstChunkAt - listenStart : 0, 'total ms', Date.now() - listenStart);
    resolveListen({ got });
  })();
} else {
  resolveListen({ got: 0 });
}

await sleep(3000);
ff.kill('SIGTERM');
closed = true;
if (timer) { clearTimeout(timer); timer = null; }
await pump();
while (pumping) await sleep(50);

const { got } = await Promise.race([listenDone, sleep(4000).then(() => ({ got: -1 }))]);
const decode = got > 0 ? spawnSync(FF, ['-hide_banner', '-v', 'error', '-i', outFile, '-f', 'null', '-'], { encoding: 'utf8' }) : { status: -1, stderr: 'no bytes' };
console.log('decode exit:', decode.status, decode.stderr.trim().split('\n').slice(0, 2).join(' | '));

// Go off air: clear the station row (Studio does this at once).
const off = await fetch(`${BASE}/api/stations`, {
  method: 'POST',
  headers: { ...auth, 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'E2E Relay Test Station', host: handle, isLive: false, listenUrl: '' }),
});
console.log('publish off:', off.status);
await sleep(500);
const stationsAfter = await fetch(`${BASE}/api/stations`).then((r) => r.json());
const stillThere = stationsAfter.stations?.some((s) => s.host_name === handle);
const relayAfter = await fetch(`${BASE}/api/relay/status?station=${handle}`).then((r) => r.json());
const streamAfter = await fetch(`${BASE}/api/relay/stream?station=${handle}`);
console.log('station after off in list:', stillThere, 'relay status:', JSON.stringify(relayAfter), 'stream after off:', streamAfter.status);

const health = await fetch(`${BASE}/api/health`).then((r) => r.status);
console.log('health:', health, 'stations after off:', JSON.stringify(stationsAfter.stations?.map((s) => s.host_name)));

const ok =
  signup.ok && pub.ok && row && row.is_live === true && row.name === 'E2E Relay Test Station' &&
  row.show_title === 'Test Show Live' && row.listen_url === `${BASE}/api/relay/stream?station=${handle}` &&
  row.listeners === 1 && relayStatus.live === true && relayStatus.listeners === 1 &&
  collect.ok && got > 0 && firstChunkAt > 0 && decode.status === 0 && chunkFails === 0 &&
  off.ok && !stillThere && relayAfter.live === false && relayAfter.listeners === 0 &&
  streamAfter.status === 404 && health === 200;
console.log(ok ? 'LIVE E2E PASS' : 'LIVE E2E FAIL');
fs.writeFileSync('/tmp/freq-live-e2e-result.json', JSON.stringify({ ok, email, userId, handle, ingestBytes: sent }));
process.exit(ok ? 0 : 1);
