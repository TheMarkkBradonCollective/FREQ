// End-to-end relay check against a local or deployed Worker (same chunk protocol as Studio).
// Local: FFMPEG=... BASE=http://127.0.0.1:8787 STATION=test node scripts/relay-test.mjs
// (start the local Worker with RELAY_DEV=1 and JWT_SECRET set).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const FF = process.env.FFMPEG || 'ffmpeg';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const station = process.env.STATION || 'test';
const accountToken = process.env.RELAY_TOKEN || '';
const outFile = '/tmp/freq-relay-e2e.mp3';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(path) {
  const r = await fetch(`${BASE}${path}`);
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

const start = await fetch(`${BASE}/api/relay/ingest/start?station=${station}`, {
  method: 'POST',
  headers: accountToken ? { Authorization: `Bearer ${accountToken}` } : {},
});
const startBody = await start.json();
console.log('ingest start:', start.status, startBody.ingestToken ? 'token ok' : JSON.stringify(startBody));
if (!start.ok || !startBody.ingestToken) process.exit(1);
const ingestToken = startBody.ingestToken;
const chunkUrl = `${BASE}/api/relay/ingest/chunk?station=${station}`;
const endUrl = `${BASE}/api/relay/ingest/end?station=${station}`;

const ff = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-f', 'mp3', 'pipe:1']);
let sent = 0;
let pending = [];
let pendingBytes = 0;
let pumping = false;
let closed = false;
let timer = null;

async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (true) {
      if (pending.length) {
        const body = Buffer.concat(pending);
        pending = [];
        pendingBytes = 0;
        const res = await fetch(chunkUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${ingestToken}`, 'Content-Type': 'audio/mpeg' },
          body,
        });
        if (!res.ok) console.log('chunk failed:', res.status, await res.text());
        else sent += body.length;
        continue;
      }
      if (closed) {
        const res = await fetch(endUrl, { method: 'POST', headers: { Authorization: `Bearer ${ingestToken}` } });
        console.log('ingest end:', res.status);
        return;
      }
      return;
    }
  } finally {
    pumping = false;
    if (pending.length && !closed) pump();
  }
}

ff.stdout.on('data', (c) => {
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

// Wait for the relay to see audio.
let relayStatus = { listeners: 0, live: false };
for (let i = 0; i < 12; i += 1) {
  await sleep(250);
  relayStatus = (await getJson(`/api/relay/status?station=${station}`)).body;
  if (relayStatus.live) break;
}
console.log('status while live:', JSON.stringify(relayStatus));

const listenStart = Date.now();
let resolveListen;
const listenDone = new Promise((resolve) => { resolveListen = resolve; });
let firstChunkAt = 0;
const collect = await fetch(`${BASE}/api/relay/stream?station=${station}`);
console.log('stream response:', collect.status, collect.headers.get('content-type'), 'cors:', collect.headers.get('access-control-allow-origin'));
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
        if (got > 250000) break;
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

await sleep(4000);
ff.kill('SIGTERM');
closed = true;
if (timer) { clearTimeout(timer); timer = null; }
// Wait for pending chunks + end to finish.
await pump();
while (pumping) await sleep(50);

const { got } = await Promise.race([listenDone, sleep(4000).then(() => ({ got: -1 }))]);
const decode = got > 0 ? spawnSync(FF, ['-hide_banner', '-v', 'error', '-i', outFile, '-f', 'null', '-'], { encoding: 'utf8' }) : { status: -1, stderr: 'no bytes' };
console.log('decode exit:', decode.status, decode.stderr.trim().split('\n').slice(0, 2).join(' | '));
await sleep(1000);
const statusAfter = await getJson(`/api/relay/status?station=${station}`);
console.log('status after stop:', JSON.stringify(statusAfter.body), 'sent', sent);
const streamAfter = await fetch(`${BASE}/api/relay/stream?station=${station}`);
console.log('stream after stop:', streamAfter.status, await streamAfter.text());

const ok =
  relayStatus.live === true && collect.ok && firstChunkAt > 0 && got > 0 &&
  decode.status === 0 && statusAfter.body.live === false && statusAfter.body.listeners === 0 && streamAfter.status === 404;
console.log(ok ? 'RELAY E2E PASS' : 'RELAY E2E FAIL');
process.exit(ok ? 0 : 1);
