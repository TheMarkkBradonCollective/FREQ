// End-to-end relay check against a local or deployed Worker.
// Usage: node scripts/relay-test.mjs  (BASE=http://127.0.0.1:8787 STATION=test)
// Needs FFMPEG env or ffmpeg on PATH. Local Worker: wrangler dev --var RELAY_DEV:1.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';

const FF = process.env.FFMPEG || 'ffmpeg';
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const station = process.env.STATION || 'test';
const outFile = '/tmp/freq-relay-e2e.mp3';

function getJson(path) {
  return fetch(`${BASE}${path}`).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
}

const ff = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=30', '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-f', 'mp3', 'pipe:1']);
let ingestBytes = 0;
const req = http.request(new URL(`${BASE}/api/relay/ingest?station=${station}`), {
  method: 'POST',
  headers: { Authorization: `Bearer ${process.env.RELAY_TOKEN || ''}`, 'Content-Type': 'audio/mpeg', 'Transfer-Encoding': 'chunked' },
});
req.on('response', (res) => { console.log('ingest response:', res.statusCode); res.resume(); });
req.on('error', (e) => console.log('ingest error:', e.message));
ff.stdout.on('data', (c) => { ingestBytes += c.length; req.write(c); });
ff.stderr.on('data', (c) => console.log('ffmpeg err:', c.toString().trim()));

const listenStart = Date.now();
let resolveListen;
const listenDone = new Promise((resolve) => { resolveListen = resolve; });
let firstChunkAt = 0;
const collect = http.get(`${BASE}/api/relay/stream?station=${station}`, (res) => {
  console.log('stream response:', res.statusCode, res.headers['content-type'], 'cors:', res.headers['access-control-allow-origin']);
  const out = fs.createWriteStream(outFile);
  let got = 0;
  res.on('data', (c) => {
    if (!firstChunkAt) firstChunkAt = Date.now();
    got += c.length;
    out.write(c);
  });
  res.on('end', () => {
    out.end();
    console.log('listener ended: bytes', got, 'first byte ms', firstChunkAt ? firstChunkAt - listenStart : 0, 'total ms', Date.now() - listenStart);
    resolveListen({ got });
  });
  res.on('error', (e) => console.log('listener error:', e.message));
});
collect.on('error', (e) => console.log('listener request error:', e.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

setTimeout(async () => {
  console.log('status while live:', JSON.stringify((await getJson(`/api/relay/status?station=${station}`)).body));
}, 3000);

setTimeout(() => { ff.kill('SIGTERM'); req.end(); }, 7000);

setTimeout(async () => {
  // Let the upload close and listeners get end-of-stream.
}, 7000);

(async () => {
  const { got } = await Promise.race([listenDone, sleep(12000).then(() => ({ got: -1 }))]);
  if (got <= 0) {
    console.log('FAIL: no audio bytes reached the listener');
    process.exit(1);
  }
  const decode = spawnSync(FF, ['-hide_banner', '-v', 'error', '-i', outFile, '-f', 'null', '-'], { encoding: 'utf8' });
  console.log('decode exit:', decode.status, decode.stderr.trim().split('\n').slice(0, 2).join(' | '));
  await sleep(1500);
  const statusAfter = await getJson(`/api/relay/status?station=${station}`);
  console.log('status after stop:', JSON.stringify(statusAfter.body));
  const streamAfter = await fetch(`${BASE}/api/relay/stream?station=${station}`);
  console.log('stream after stop:', streamAfter.status, await streamAfter.text());
  const ok = firstChunkAt > 0 && got > 0 && decode.status === 0 && statusAfter.body.live === false && statusAfter.body.listeners === 0 && streamAfter.status === 404;
  console.log(ok ? 'RELAY E2E PASS' : 'RELAY E2E FAIL');
  process.exit(ok ? 0 : 1);
})();
