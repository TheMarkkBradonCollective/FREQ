/// <reference types="@cloudflare/workers-types" />
/**
 * FREQ Cloudflare Worker: serves the built site from ./dist, routes /api/* to
 * the same handler that Pages Functions use (functions/api/[[path]].ts), and
 * relays live Studio audio to public listeners.
 *
 * Deploy: npx wrangler deploy (uses wrangler.toml at the repo root)
 * Secrets (Worker settings): DATABASE_URL, JWT_SECRET. Optional var: CORS_ORIGIN.
 */
import { onRequest } from '../functions/api/[[path]]';

type WorkerEnv = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DATABASE_URL: string;
  JWT_SECRET: string;
  CORS_ORIGIN?: string;
  LIVE_RELAY: DurableObjectNamespace;
  /** Local test only: allow ingest without an account. Never set in production. */
  RELAY_DEV?: string;
};

function stationFrom(url: URL): string {
  return (url.searchParams.get('station') || '').trim().toLowerCase().slice(0, 80);
}

const RELAY_HEADERS = {
  'Content-Type': 'audio/mpeg',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Access-Control-Allow-Origin': '*',
  'X-Accel-Buffering': 'no',
};

/** An ingest with no MP3 bytes for this long is treated as dead. */
const INGEST_IDLE_MS = 10_000;

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', ...extra },
  });

async function readWithTimeout<T>(reader: ReadableStreamDefaultReader<T>, ms: number): Promise<ReadableStreamReadResult<T> | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      reader.read(),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * One Durable Object per station handle. Studio posts MP3 chunks to /ingest;
 * every listener GET /listen holds a chunked MP3 response open.
 */
export class LiveRelay {
  private listeners = new Map<number, ReadableStreamDefaultController<Uint8Array>>();
  private nextListenerId = 1;
  /** First bytes of the current stream (ID3 tag + first MP3 frames). Sent to each new listener. */
  private primer: Uint8Array[] = [];
  private primerBytes = 0;
  /** Changes on each ingest so a stale upload cannot write into a new show. */
  private ingestToken = 0;
  private lastChunkAt = 0;
  private readonly maxPrimerBytes = 16_384;

  constructor(_state: DurableObjectState, _env: unknown) {}

  private isLiveNow(): boolean {
    return this.ingestToken > 0 && Date.now() - this.lastChunkAt < INGEST_IDLE_MS;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/listen' && request.method === 'GET') {
      return this.listen(request);
    }
    if (url.pathname === '/ingest' && request.method === 'POST') {
      return this.ingest(request);
    }
    if (url.pathname === '/status' && request.method === 'GET') {
      return json({ listeners: this.listeners.size, live: this.isLiveNow() });
    }
    return new Response('Not found', { status: 404 });
  }

  private listen(_request: Request): Response {
    if (!this.isLiveNow()) {
      return json({ error: 'This station is off air.' }, 404);
    }
    let id = 0;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        id = this.nextListenerId++;
        this.listeners.set(id, controller);
        // Start a late listener on a valid MP3 boundary (ID3 tag + frames), not mid-frame.
        for (const head of this.primer) controller.enqueue(head);
      },
      cancel: () => {
        this.listeners.delete(id);
      },
    });
    const headers = new Headers(RELAY_HEADERS);
    return new Response(stream, { status: 200, headers });
  }

  private async ingest(request: Request): Promise<Response> {
    const body = request.body;
    if (!body) return json({ error: 'Missing audio body' }, 400);
    const token = ++this.ingestToken;
    this.primer = [];
    this.primerBytes = 0;
    this.lastChunkAt = Date.now();
    const reader = body.getReader();
    try {
      while (this.ingestToken === token) {
        const result = await readWithTimeout(reader, INGEST_IDLE_MS);
        if (result === 'timeout') {
          console.error('[relay] ingest idle timeout');
          break;
        }
        const { done, value } = result;
        if (done) break;
        if (value && value.byteLength && this.ingestToken === token) {
          this.lastChunkAt = Date.now();
          this.send(value);
        }
      }
    } catch (err) {
      console.error('[relay] ingest stream ended early:', err instanceof Error ? err.message : 'unknown');
    } finally {
      try {
        await reader.cancel();
      } catch {
        /* already closed */
      }
      if (this.ingestToken === token) this.endAll();
    }
    return json({ ok: true });
  }

  private send(chunk: Uint8Array) {
    if (this.primerBytes < this.maxPrimerBytes) {
      const room = this.maxPrimerBytes - this.primerBytes;
      const copy = chunk.slice(0, Math.min(room, chunk.byteLength));
      this.primer.push(copy);
      this.primerBytes += copy.byteLength;
    }
    for (const [id, controller] of [...this.listeners]) {
      try {
        controller.enqueue(chunk);
      } catch {
        this.listeners.delete(id);
      }
    }
  }

  private endAll() {
    this.ingestToken = 0;
    this.primer = [];
    this.primerBytes = 0;
    for (const [id, controller] of [...this.listeners]) {
      this.listeners.delete(id);
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    }
  }
}

async function handleRelay(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      },
    });
  }
  const station = stationFrom(url);
  if (!station) return json({ error: 'Missing station.' }, 400);
  const stub = env.LIVE_RELAY.get(env.LIVE_RELAY.idFromName(station));

  if (url.pathname === '/api/relay/stream' && request.method === 'GET') {
    const inner = await stub.fetch('https://relay.internal/listen', { method: 'GET' });
    if (!inner.ok) {
      return json({ error: 'This station is off air.' }, inner.status === 404 ? 404 : inner.status);
    }
    const headers = new Headers(RELAY_HEADERS);
    return new Response(inner.body, { status: 200, headers });
  }

  if (url.pathname === '/api/relay/status' && request.method === 'GET') {
    const res = await stub.fetch('https://relay.internal/status', { method: 'GET' });
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  }

  if (url.pathname === '/api/relay/ingest' && request.method === 'POST') {
    let allowed = env.RELAY_DEV === '1';
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!allowed && token) {
      try {
        const check = new Request(new URL('/api/account', url).toString(), {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        const res = await onRequest({ request: check, env });
        allowed = res.ok;
      } catch {
        allowed = false;
      }
    }
    if (!allowed) {
      return json({ error: 'Sign in to FREQ Studio to go live on the web.' }, 401);
    }
    return stub.fetch(`https://relay.internal/ingest?station=${encodeURIComponent(station)}`, {
      method: 'POST',
      body: request.body,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  }

  return new Response('Not found', { status: 404 });
}

/**
 * GET /api/stations: merge the live catalog with the relay.
 * The relay is the truth for "is a show playing right now" and the listener
 * count, so a finished or crashed show clears at once, not when a timer fires.
 */
async function handleStations(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  const res = await onRequest({ request, env });
  if (!res.ok) return res;
  const body = (await res.json().catch(() => ({}))) as { stations?: Array<Record<string, unknown>> };
  const rows = Array.isArray(body.stations) ? body.stations : [];
  const live: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const handle = String(row.host_name ?? '').trim().toLowerCase();
    let relay: { listeners?: number; live?: boolean } | null = null;
    if (handle && env.LIVE_RELAY) {
      try {
        const stub = env.LIVE_RELAY.get(env.LIVE_RELAY.idFromName(handle));
        const statusRes = await stub.fetch('https://relay.internal/status', { method: 'GET' });
        if (statusRes.ok) relay = (await statusRes.json()) as { listeners?: number; live?: boolean };
      } catch {
        relay = null;
      }
    }
    const relayLive = relay ? Boolean(relay.live) : true;
    const updatedAt = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : 0;
    const justPublished = updatedAt > 0 && Date.now() - updatedAt < 10_000;
    if (!relayLive && !justPublished) continue;
    const listeners = relay && typeof relay.listeners === 'number' ? relay.listeners : Number(row.listeners) || 0;
    const listenUrl =
      typeof row.listen_url === 'string' && row.listen_url.trim()
        ? row.listen_url
        : handle
          ? `${url.origin}/api/relay/stream?station=${encodeURIComponent(handle)}`
          : null;
    live.push({ ...row, listeners, listen_url: listenUrl, is_live: true });
  }
  live.sort((a, b) => (Number(b.listeners) || 0) - (Number(a.listeners) || 0));
  return json({ stations: live });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/relay/')) {
      return handleRelay(request, env, url);
    }
    if (url.pathname === '/api/stations' && request.method === 'GET') {
      return handleStations(request, env, url);
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
