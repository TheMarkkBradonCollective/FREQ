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

/**
 * One Durable Object per station handle. Studio posts MP3 chunks to /ingest;
 * every listener GET /listen holds a chunked MP3 response open.
 */
export class LiveRelay {
  private listeners = new Set<WritableStreamDefaultWriter<Uint8Array>>();
  /** First bytes of the current stream (ID3 tag + first MP3 frames). Sent to each new listener. */
  private primer: Uint8Array[] = [];
  private primerBytes = 0;
  private active = false;
  private readonly maxPrimerBytes = 8192;

  constructor(_state: DurableObjectState, _env: unknown) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/listen' && request.method === 'GET') {
      return this.listen(request);
    }
    if (url.pathname === '/ingest' && request.method === 'POST') {
      return this.ingest(request);
    }
    if (url.pathname === '/status' && request.method === 'GET') {
      return new Response(JSON.stringify({ listeners: this.listeners.size, live: this.active || this.listeners.size > 0 }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    return new Response('Not found', { status: 404 });
  }

  private listen(request: Request): Response {
    const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
    const writer = writable.getWriter();
    this.listeners.add(writer);
    let dropped = false;
    const drop = () => {
      if (dropped) return;
      dropped = true;
      this.listeners.delete(writer);
      try {
        writer.close().catch(() => undefined);
      } catch {
        /* already closed */
      }
    };
    request.signal.addEventListener('abort', drop);
    // Start a late listener on a valid MP3 boundary (ID3 tag + frames), not mid-frame.
    for (const head of this.primer) {
      writer.write(head).catch(() => this.listeners.delete(writer));
    }
    const headers = new Headers(RELAY_HEADERS);
    headers.set('Connection', 'keep-alive');
    return new Response(readable, { status: 200, headers });
  }

  private async ingest(request: Request): Promise<Response> {
    const body = request.body;
    if (!body) {
      return new Response(JSON.stringify({ error: 'Missing audio body' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    const reader = body.getReader();
    this.primer = [];
    this.primerBytes = 0;
    this.active = true;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength) this.send(value);
      }
    } catch (err) {
      console.error('[relay] ingest stream ended early:', err instanceof Error ? err.message : 'unknown');
    } finally {
      this.endAll();
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  private send(chunk: Uint8Array) {
    if (this.primerBytes < this.maxPrimerBytes) {
      const room = this.maxPrimerBytes - this.primerBytes;
      const copy = chunk.slice(0, Math.min(room, chunk.byteLength));
      this.primer.push(copy);
      this.primerBytes += copy.byteLength;
    }
    for (const writer of [...this.listeners]) {
      writer.write(chunk).catch(() => {
        this.listeners.delete(writer);
      });
    }
  }

  private endAll() {
    this.active = false;
    for (const writer of [...this.listeners]) {
      this.listeners.delete(writer);
      try {
        writer.close().catch(() => undefined);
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
  if (!station) {
    return new Response(JSON.stringify({ error: 'Missing station.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }
  const stub = env.LIVE_RELAY.get(env.LIVE_RELAY.idFromName(station));

  if (url.pathname === '/api/relay/stream' && request.method === 'GET') {
    const inner = await stub.fetch('https://relay.internal/listen', { method: 'GET' });
    const headers = new Headers(inner.headers);
    for (const [key, value] of Object.entries(RELAY_HEADERS)) headers.set(key, value);
    return new Response(inner.body, { status: inner.status, headers });
  }

  if (url.pathname === '/api/relay/status' && request.method === 'GET') {
    return stub.fetch('https://relay.internal/status', { method: 'GET' });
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
      return new Response(JSON.stringify({ error: 'Sign in to FREQ Studio to go live on the web.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      });
    }
    return stub.fetch(`https://relay.internal/ingest?station=${encodeURIComponent(station)}`, {
      method: 'POST',
      body: request.body,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  }

  return new Response('Not found', { status: 404 });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/relay/')) {
      return handleRelay(request, env, url);
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};
