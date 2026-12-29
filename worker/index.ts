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
import { publicStreamUrl } from '../shared/publicLinks';
import { sniffVisualType } from '../shared/security';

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

/** A playing listener that stops pinging is removed after this grace period. */
const PRESENCE_TTL_MS = 15_000;

/** Listener ids come from the player. Keep them short and plain. */
function cleanListenerId(raw: string): string {
  const id = raw.trim().slice(0, 80);
  return /^[A-Za-z0-9_.:-]+$/.test(id) ? id : '';
}

type RelayStatus = {
  listeners?: number;
  live?: boolean;
  currentTrack?: string;
  activity?: string;
  visualVersion?: number;
  visualType?: string;
};

type ShowState = { currentTrack: string; activity: string; updatedAt: number };
type VisualMeta = { type: string; size: number; chunks: number; updatedAt: number };

const VISUAL_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'];
const MAX_VISUAL_BYTES = 12 * 1024 * 1024;
const VISUAL_CHUNK_BYTES = 60 * 1024;
const SHOW_TTL_MS = 25_000;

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

// ------------------------------------------------------------------ ingest token
// Short-lived signed token scoped to one station handle. Studio asks for it
// once on Go on air, then sends small chunk uploads without a database check
// on every chunk. Cloudflare buffers one long streaming POST until it ends,
// so chunk uploads are the reliable path on the edge.
const enc = new TextEncoder();
const b64u = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey(secret: string) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signIngestToken(secret: string, station: string): Promise<string> {
  const body = b64u(enc.encode(JSON.stringify({ k: 'relay-ingest', s: station, exp: Date.now() + 12 * 60 * 60 * 1000 })));
  const sig = b64u(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return `${body}.${sig}`;
}

async function verifyIngestToken(secret: string, token: string, station: string): Promise<boolean> {
  const [body, sig] = token.split('.');
  if (!body || !sig || !secret) return false;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64u(sig), enc.encode(body));
    if (!ok) return false;
    const payload = JSON.parse(new TextDecoder().decode(unb64u(body))) as { k?: string; s?: string; exp?: number };
    return payload.k === 'relay-ingest' && payload.s === station && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

/**
 * One Durable Object per station handle. Studio posts MP3 chunks to /chunk
 * (or a streaming body to the legacy /ingest); every listener GET /listen
 * holds a chunked MP3 response open.
 */
export class LiveRelay {
  private listeners = new Map<number, ReadableStreamDefaultController<Uint8Array>>();
  /** Stream connection id -> the player's listener id (when it sent one). */
  private listenerOwner = new Map<number, string>();
  /** Listener id -> last presence ping time (ms). */
  private presences = new Map<string, number>();
  private nextListenerId = 1;
  /** First bytes of the current stream (ID3 tag + first MP3 frames). Sent to each new listener. */
  private primer: Uint8Array[] = [];
  private primerBytes = 0;
  /** Changes on each new show so a stale upload cannot write into a new show. */
  private generation = 0;
  private lastChunkAt = 0;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly maxPrimerBytes = 16_384;
  private state: DurableObjectState;
  private loaded = false;
  private show: ShowState = { currentTrack: '', activity: '', updatedAt: 0 };
  private visualMeta: VisualMeta | null = null;
  private visualVersion = 0;

  constructor(state: DurableObjectState, _env: unknown) {
    this.state = state;
  }

  /** Show info and live visual survive Durable Object restarts in storage. */
  private async ensureLoaded() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const [show, meta, version] = await Promise.all([
        this.state.storage.get<ShowState>('show'),
        this.state.storage.get<VisualMeta>('visualMeta'),
        this.state.storage.get<number>('visualVersion'),
      ]);
      if (show) this.show = show;
      if (meta && meta.chunks > 0 && meta.size > 0) this.visualMeta = meta;
      if (typeof version === 'number') this.visualVersion = version;
    } catch {
      /* start fresh if storage is unavailable */
    }
  }

  private isLiveNow(): boolean {
    return this.generation > 0 && this.lastChunkAt > 0 && Date.now() - this.lastChunkAt < INGEST_IDLE_MS;
  }

  private touch() {
    this.lastChunkAt = Date.now();
    if (!this.idleTimer) this.scheduleIdleCheck();
  }

  /** Close listeners when no audio arrived in time (Studio crashed or closed). */
  private scheduleIdleCheck() {
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.isLiveNow()) {
        this.scheduleIdleCheck();
        return;
      }
      this.endAll();
    }, INGEST_IDLE_MS + 500);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/listen' && request.method === 'GET') {
      return this.listen(request);
    }
    if (url.pathname === '/reset' && request.method === 'POST') {
      this.endAll();
      this.generation += 1;
      return json({ ok: true });
    }
    if (url.pathname === '/chunk' && request.method === 'POST') {
      return this.chunk(request);
    }
    if (url.pathname === '/presence' && request.method === 'POST') {
      return this.presence(request);
    }
    if (url.pathname === '/end' && request.method === 'POST') {
      this.endAll();
      return json({ ok: true });
    }
    if (url.pathname === '/ingest' && request.method === 'POST') {
      return this.ingest(request);
    }
    if (url.pathname === '/status' && request.method === 'GET') {
      await this.ensureLoaded();
      return json(this.statusNow());
    }
    if (url.pathname === '/show' && request.method === 'POST') {
      return this.setShow(request);
    }
    if (url.pathname === '/visual') {
      if (request.method === 'GET') return this.getVisual();
      if (request.method === 'POST') return this.putVisual(request);
      if (request.method === 'DELETE') return this.deleteVisual();
    }
    return new Response('Not found', { status: 404 });
  }

  /** Listener count plus what the studio is doing right now. */
  private statusNow(): RelayStatus {
    const base = this.counts();
    const out: RelayStatus = { ...base };
    if (base.live && this.show.updatedAt > 0 && Date.now() - this.show.updatedAt < SHOW_TTL_MS) {
      if (this.show.currentTrack) out.currentTrack = this.show.currentTrack;
      if (this.show.activity) out.activity = this.show.activity;
    }
    if (this.visualMeta) {
      out.visualVersion = this.visualVersion || 1;
      out.visualType = this.visualMeta.type;
    }
    return out;
  }

  private async setShow(request: Request): Promise<Response> {
    await this.ensureLoaded();
    let body: { currentTrack?: unknown; activity?: unknown } = {};
    try {
      body = (await request.json()) as { currentTrack?: unknown; activity?: unknown };
    } catch {
      body = {};
    }
    this.show = {
      currentTrack: typeof body.currentTrack === 'string' ? body.currentTrack.trim().slice(0, 160) : '',
      activity: typeof body.activity === 'string' ? body.activity.trim().slice(0, 200) : '',
      updatedAt: Date.now(),
    };
    try {
      await this.state.storage.put('show', this.show);
    } catch {
      /* status still works from memory */
    }
    return json({ ok: true });
  }

  private async getVisual(): Promise<Response> {
    await this.ensureLoaded();
    const meta = this.visualMeta;
    if (!meta || meta.chunks <= 0) return json({ error: 'No live visual set.' }, 404);
    try {
      const parts = await Promise.all(
        Array.from({ length: meta.chunks }, (_, index) => this.state.storage.get<ArrayBuffer>(`visual:${index}`)),
      );
      const bytes = new Uint8Array(meta.size);
      let offset = 0;
      for (const part of parts) {
        if (!part) continue;
        const view = new Uint8Array(part);
        const take = Math.min(view.byteLength, bytes.byteLength - offset);
        bytes.set(view.subarray(0, take), offset);
        offset += take;
      }
      const headers = new Headers({
        'Content-Type': meta.type,
        'Content-Length': String(offset),
        'Cache-Control': 'public, max-age=86400, immutable',
        'Access-Control-Allow-Origin': '*',
      });
      return new Response(bytes.subarray(0, offset), { status: 200, headers });
    } catch {
      return json({ error: 'Could not read the live visual.' }, 500);
    }
  }

  private async putVisual(request: Request): Promise<Response> {
    await this.ensureLoaded();
    const rawType = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!VISUAL_TYPES.includes(rawType)) {
      return json({ error: 'Use a PNG, JPG, GIF, WebP, MP4 or WebM file.' }, 415);
    }
    const body = new Uint8Array(await request.arrayBuffer());
    if (!body.byteLength) return json({ error: 'The file is empty.' }, 400);
    if (body.byteLength > MAX_VISUAL_BYTES) {
      return json({ error: 'The live visual is too big. Keep it under 12 MB.' }, 413);
    }
    // Never trust the file extension or Content-Type header: check the real bytes.
    const sniffed = sniffVisualType(body);
    if (!sniffed || sniffed !== rawType) {
      return json({ error: 'That file is not a real PNG, JPG, GIF, WebP, MP4 or WebM picture.' }, 415);
    }
    const chunks = Math.ceil(body.byteLength / VISUAL_CHUNK_BYTES);
    const previous = this.visualMeta?.chunks ?? 0;
    try {
      for (let index = 0; index < chunks; index += 1) {
        const slice = body.slice(index * VISUAL_CHUNK_BYTES, (index + 1) * VISUAL_CHUNK_BYTES);
        await this.state.storage.put(`visual:${index}`, slice.buffer);
      }
      for (let index = chunks; index < previous; index += 1) {
        await this.state.storage.delete(`visual:${index}`);
      }
      const meta: VisualMeta = { type: rawType, size: body.byteLength, chunks, updatedAt: Date.now() };
      this.visualMeta = meta;
      this.visualVersion += 1;
      await this.state.storage.put('visualMeta', meta);
      await this.state.storage.put('visualVersion', this.visualVersion);
      return json({ ok: true, version: this.visualVersion, bytes: body.byteLength, type: rawType });
    } catch {
      return json({ error: 'Could not save the live visual.' }, 500);
    }
  }

  private async deleteVisual(): Promise<Response> {
    await this.ensureLoaded();
    const previous = this.visualMeta?.chunks ?? 0;
    try {
      for (let index = 0; index < previous; index += 1) {
        await this.state.storage.delete(`visual:${index}`);
      }
      await this.state.storage.delete('visualMeta');
      this.visualMeta = null;
      this.visualVersion += 1;
      await this.state.storage.put('visualVersion', this.visualVersion);
      return json({ ok: true, version: this.visualVersion });
    } catch {
      return json({ error: 'Could not remove the live visual.' }, 500);
    }
  }

  /** Live listener count: active players plus raw stream connections with no player id. */
  private counts(): { listeners: number; live: boolean } {
    if (!this.isLiveNow()) return { listeners: 0, live: false };
    const now = Date.now();
    for (const [id, at] of [...this.presences]) {
      if (now - at > PRESENCE_TTL_MS) this.presences.delete(id);
    }
    let anonymous = 0;
    for (const id of this.listeners.keys()) {
      if (!this.listenerOwner.has(id)) anonymous += 1;
    }
    return { listeners: this.presences.size + anonymous, live: true };
  }

  private async presence(request: Request): Promise<Response> {
    let body: { id?: unknown; leave?: unknown } = {};
    try {
      body = (await request.json()) as { id?: unknown; leave?: unknown };
    } catch {
      body = {};
    }
    const id = cleanListenerId(typeof body.id === 'string' ? body.id : '');
    if (!id) return json({ error: 'Missing listener id.' }, 400);
    if (body.leave || !this.isLiveNow()) this.presences.delete(id);
    else this.presences.set(id, Date.now());
    return json({ ok: true, ...this.counts() });
  }

  private listen(request: Request): Response {
    if (!this.isLiveNow()) {
      return json({ error: 'This station is off air.' }, 404);
    }
    const listenerId = cleanListenerId(new URL(request.url).searchParams.get('listener') || '');
    let id = 0;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        id = this.nextListenerId++;
        this.listeners.set(id, controller);
        if (listenerId) {
          this.listenerOwner.set(id, listenerId);
          this.presences.set(listenerId, Date.now());
        }
        // Start a late listener on a valid MP3 boundary (ID3 tag + frames), not mid-frame.
        for (const head of this.primer) controller.enqueue(head);
      },
      cancel: () => {
        this.listeners.delete(id);
        this.listenerOwner.delete(id);
      },
    });
    const headers = new Headers(RELAY_HEADERS);
    return new Response(stream, { status: 200, headers });
  }

  private async chunk(request: Request): Promise<Response> {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!bytes.byteLength) return json({ ok: true });
    if (this.generation === 0) this.generation = 1;
    this.touch();
    this.send(bytes);
    return json({ ok: true });
  }

  private async ingest(request: Request): Promise<Response> {
    const body = request.body;
    if (!body) return json({ error: 'Missing audio body' }, 400);
    const gen = ++this.generation;
    this.primer = [];
    this.primerBytes = 0;
    const reader = body.getReader();
    try {
      while (this.generation === gen) {
        const result = await readWithTimeout(reader, INGEST_IDLE_MS);
        if (result === 'timeout') {
          console.error('[relay] ingest idle timeout');
          break;
        }
        const { done, value } = result;
        if (done) break;
        if (value && value.byteLength && this.generation === gen) {
          this.touch();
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
      if (this.generation === gen) this.endAll();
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
        this.listenerOwner.delete(id);
      }
    }
  }

  private endAll() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.generation = 0;
    this.lastChunkAt = 0;
    this.primer = [];
    this.primerBytes = 0;
    this.presences.clear();
    this.listenerOwner.clear();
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

async function accountAllowsIngest(request: Request, env: WorkerEnv, url: URL, station: string): Promise<boolean> {
  if (env.RELAY_DEV === '1') return true;
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token || !station) return false;
  try {
    // The API checks that the signed-in account owns this station handle. A valid
    // session alone is not enough: nobody can publish to another host's relay.
    const check = new Request(new URL(`/api/station-relay-access?station=${encodeURIComponent(station)}`, url).toString(), {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const res = await onRequest({ request: check, env });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => null)) as { allowed?: boolean } | null;
    return data?.allowed === true;
  } catch {
    return false;
  }
}

async function handleRelay(request: Request, env: WorkerEnv, url: URL): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      },
    });
  }
  const station = stationFrom(url);
  if (!station) return json({ error: 'Missing station.' }, 400);
  const stub = env.LIVE_RELAY.get(env.LIVE_RELAY.idFromName(station));

  if (url.pathname === '/api/relay/stream' && request.method === 'GET') {
    const listener = cleanListenerId(url.searchParams.get('listener') || '');
    const target = listener
      ? `https://relay.internal/listen?listener=${encodeURIComponent(listener)}`
      : 'https://relay.internal/listen';
    const inner = await stub.fetch(target, { method: 'GET' });
    if (!inner.ok) {
      return json({ error: 'This station is off air.' }, inner.status === 404 ? 404 : inner.status);
    }
    const headers = new Headers(RELAY_HEADERS);
    return new Response(inner.body, { status: 200, headers });
  }

  // Public presence ping from the player while it is actually playing.
  // No account needed: the owner and every other listener count the same way.
  if (url.pathname === '/api/relay/presence' && request.method === 'POST') {
    let body: { id?: string; leave?: boolean } = {};
    try {
      body = (await request.json()) as { id?: string; leave?: boolean };
    } catch {
      body = {};
    }
    return stub.fetch('https://relay.internal/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: body.id, leave: body.leave }),
    });
  }

  if (url.pathname === '/api/relay/status' && request.method === 'GET') {
    const res = await stub.fetch('https://relay.internal/status', { method: 'GET' });
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  }

  // Studio sends the current song and controller activity while on air. The
  // listener page reads them from GET /api/stations (merged below).
  if (url.pathname === '/api/relay/show' && request.method === 'POST') {
    if (!(await accountAllowsIngest(request, env, url, station))) {
      return json({ error: 'Sign in to publish show info.' }, 401);
    }
    let body: { currentTrack?: unknown; activity?: unknown } = {};
    try {
      body = (await request.json()) as { currentTrack?: unknown; activity?: unknown };
    } catch {
      body = {};
    }
    return stub.fetch('https://relay.internal/show', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentTrack: body.currentTrack, activity: body.activity }),
    });
  }

  // Live visual for a show: picture, GIF or short video. Public read, owner write.
  if (url.pathname === '/api/relay/visual') {
    if (request.method === 'GET') {
      return stub.fetch('https://relay.internal/visual', { method: 'GET' });
    }
    if (request.method === 'POST' || request.method === 'DELETE') {
      if (!(await accountAllowsIngest(request, env, url, station))) {
        return json({ error: 'Sign in to set a live visual.' }, 401);
      }
      if (request.method === 'DELETE') {
        return stub.fetch('https://relay.internal/visual', { method: 'DELETE' });
      }
      const body = await request.arrayBuffer();
      if (body.byteLength > MAX_VISUAL_BYTES + 1024) return json({ error: 'The live visual is too big. Keep it under 12 MB.' }, 413);
      return stub.fetch('https://relay.internal/visual', {
        method: 'POST',
        headers: { 'Content-Type': request.headers.get('Content-Type') || 'application/octet-stream' },
        body,
      });
    }
  }

  // New Studio path: start, then small chunk uploads, then end. Each request
  // has a complete body, so Cloudflare edge buffering does not stall the show.
  if (url.pathname === '/api/relay/ingest/start' && request.method === 'POST') {
    if (!(await accountAllowsIngest(request, env, url, station))) {
      return json({ error: 'Sign in to FREQ Studio to go live on the web.' }, 401);
    }
    await stub.fetch('https://relay.internal/reset', { method: 'POST' });
    const ingestToken = await signIngestToken(env.JWT_SECRET, station);
    return json({ ingestToken });
  }

  if (url.pathname === '/api/relay/ingest/chunk' && request.method === 'POST') {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!(await verifyIngestToken(env.JWT_SECRET, token, station))) {
      return json({ error: 'Ingest token is not valid. Go on air from Studio again.' }, 401);
    }
    const body = await request.arrayBuffer();
    if (body.byteLength > 256 * 1024) return json({ error: 'Chunk too large.' }, 413);
    if (!body.byteLength) return json({ ok: true });
    return stub.fetch('https://relay.internal/chunk', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'audio/mpeg' },
    });
  }

  if (url.pathname === '/api/relay/ingest/end' && request.method === 'POST') {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!(await verifyIngestToken(env.JWT_SECRET, token, station))) {
      return json({ error: 'Ingest token is not valid.' }, 401);
    }
    return stub.fetch('https://relay.internal/end', { method: 'POST' });
  }

  // Legacy streaming ingest. Works in local dev; useful for tools and tests.
  if (url.pathname === '/api/relay/ingest' && request.method === 'POST') {
    if (!(await accountAllowsIngest(request, env, url, station))) {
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
  // R3: read every station's relay status in parallel instead of one by one,
  // so a busy catalog waits for the slowest relay once, not the sum of all.
  const live = (await Promise.all(rows.map(async (row): Promise<Record<string, unknown> | null> => {
    const handle = String(row.host_name ?? '').trim().toLowerCase();
    // Extra channels get their own relay: handle for channel 1, handle_2/handle_3 for more.
    const relayKey = (String(row.relay_key ?? '').trim().toLowerCase() || handle);
    let relay: RelayStatus | null = null;
    if (relayKey && env.LIVE_RELAY) {
      try {
        const stub = env.LIVE_RELAY.get(env.LIVE_RELAY.idFromName(relayKey));
        const statusRes = await stub.fetch('https://relay.internal/status', { method: 'GET' });
        if (statusRes.ok) relay = (await statusRes.json()) as RelayStatus;
      } catch {
        relay = null;
      }
    }
    const relayLive = relay ? Boolean(relay.live) : true;
    const updatedAt = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : 0;
    const justPublished = updatedAt > 0 && Date.now() - updatedAt < 10_000;
    if (!relayLive && !justPublished) return null;
    const listeners = relay && typeof relay.listeners === 'number' ? relay.listeners : Number(row.listeners) || 0;
    const storedListenUrl = typeof row.listen_url === 'string' ? row.listen_url : '';
    const listenUrl = publicStreamUrl(storedListenUrl, url.origin, relayKey) || null;
    const relayTrack = typeof relay?.currentTrack === 'string' ? relay.currentTrack.trim() : '';
    const activity = typeof relay?.activity === 'string' ? relay.activity.trim() : '';
    const visualVersion = typeof relay?.visualVersion === 'number' ? relay.visualVersion : 0;
    return {
      ...row,
      relay_key: relayKey,
      current_track: relayTrack || row.current_track || null,
      controller_activity: activity || null,
      visual_url: visualVersion > 0 && relayKey
        ? `${url.origin}/api/relay/visual?station=${encodeURIComponent(relayKey)}&v=${visualVersion}`
        : null,
      visual_type: visualVersion > 0 ? relay?.visualType || null : null,
      listeners,
      listen_url: listenUrl,
      is_live: true,
    };
  }))).filter((row): row is Record<string, unknown> => row !== null);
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
