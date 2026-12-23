import { SESSION_ENDED_MESSAGE } from '../../shared/activeSession';
import type { LiveBreakdown } from '../../shared/liveBreakdown';
import { isNetworkError, isOnline, offlineMessage, readCache, writeCache } from './offline';

const TOKEN_KEY = 'freq.session.studio';
export const STUDIO_SESSION_ENDED_EVENT = 'freq:studio-session-ended';
export { SESSION_ENDED_MESSAGE };
let flushGeneration = 0;
const CATALOG_CACHE = 'studio.catalog';
const PENDING_CACHE = 'studio.pendingAir';
const LAST_AIR_CACHE = 'studio.lastAir';

export type SavedSession = {
  access_token: string;
  user_id: string;
  email: string;
  handle?: string;
  displayName?: string;
  stationName?: string;
};

export type StudioStation = {
  id?: string;
  name: string;
  host: string;
  isLive: boolean;
  listenUrl: string | null;
};

export type StudioCatalogCache = {
  at: number;
  stations: StudioStation[];
  offline?: boolean;
};

type PendingAir = { input: Parameters<typeof publishStudioAir>[0]; at: number };

/** FREQ API base (the Cloudflare Pages deployment), e.g. https://freq.pages.dev. Baked in at build time. */
function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || '').replace(/\/+$/, '');
}

export function studioAccountReady(): boolean {
  return Boolean(apiBase());
}

/** Public site / Worker origin used for listener links and the live relay. */
export function publicSiteBase(): string {
  return apiBase() || 'https://freq.themarkkbrandoncollective.workers.dev';
}

export function readStudioAccount(): SavedSession | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(TOKEN_KEY) || '') as SavedSession;
    if (parsed?.access_token && parsed.user_id) return parsed;
  } catch {
    /* unsigned */
  }
  return null;
}

/** Cache a station in the last known catalog so the station list still loads offline. */
function rememberStation(input: { name: string; host: string; isLive: boolean; listenUrl: string }): void {
  const cached = readCache<StudioStation[]>(CATALOG_CACHE);
  const stations = cached?.value?.slice() ?? [];
  const key = `${input.host.trim().toLowerCase()}|${input.name.trim().toLowerCase()}`;
  const existing = stations.findIndex((item) => `${item.host.trim().toLowerCase()}|${item.name.trim().toLowerCase()}` === key);
  const station: StudioStation = { name: input.name, host: input.host, isLive: input.isLive, listenUrl: input.listenUrl || null };
  if (existing >= 0) stations[existing] = { ...stations[existing], ...station };
  else stations.unshift(station);
  writeCache(CATALOG_CACHE, stations.slice(0, 100));
  writeCache(LAST_AIR_CACHE, { ...station, at: Date.now() });
}

/** Last station catalog saved on this computer. Works with no internet. */
export function readCachedCatalog(): StudioCatalogCache | null {
  const cached = readCache<StudioStation[]>(CATALOG_CACHE);
  if (!cached) {
    const lastAir = readCache<StudioStation & { at: number }>(LAST_AIR_CACHE);
    if (!lastAir) return null;
    return { at: lastAir.at, stations: [lastAir.value], offline: !isOnline() };
  }
  return { at: cached.at, stations: cached.value, offline: !isOnline() };
}

/** Load the station catalog online, or return the last cached copy offline. */
export async function refreshStudioCatalog(): Promise<StudioCatalogCache> {
  const cached = readCachedCatalog();
  const base = apiBase();
  if (!isOnline()) {
    return { at: cached?.at ?? 0, stations: cached?.stations ?? [], offline: true };
  }
  if (!base) {
    return { at: cached?.at ?? 0, stations: cached?.stations ?? [], offline: false };
  }
  try {
    const response = await fetch(`${base}/api/stations`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Catalog returned ${response.status}`);
    const body = (await response.json()) as unknown;
    const list = Array.isArray(body)
      ? body
      : Array.isArray((body as { stations?: unknown }).stations)
        ? (body as { stations: unknown[] }).stations
        : [];
    const stations: StudioStation[] = list.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      // The public API returns snake_case columns; older callers used camelCase.
      const raw = item as Partial<StudioStation> & { host_name?: unknown; is_live?: unknown; listen_url?: unknown };
      if (typeof raw.name !== 'string') return [];
      const host = typeof raw.host === 'string' ? raw.host : typeof raw.host_name === 'string' ? raw.host_name : '';
      const listenUrl = typeof raw.listenUrl === 'string' ? raw.listenUrl : typeof raw.listen_url === 'string' ? raw.listen_url : null;
      return [{
        id: typeof raw.id === 'string' ? raw.id : undefined,
        name: raw.name.slice(0, 120),
        host: host.slice(0, 80),
        isLive: Boolean(raw.isLive ?? raw.is_live),
        listenUrl,
      }];
    });
    writeCache(CATALOG_CACHE, stations);
    return { at: Date.now(), stations, offline: false };
  } catch (error) {
    if (isNetworkError(error)) {
      return { at: cached?.at ?? 0, stations: cached?.stations ?? [], offline: true };
    }
    return { at: cached?.at ?? 0, stations: cached?.stations ?? [], offline: false };
  }
}

export async function signInStudioAccount(email: string, password: string): Promise<SavedSession> {
  const base = apiBase();
  if (!base) throw new Error('FREQ account is not configured in this build.');
  if (!isOnline()) throw new Error('You are offline. Sign in needs internet.');
  let response: Response;
  try {
    response = await fetch(`${base}/api/auth/signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch (error) {
    if (isNetworkError(error)) throw new Error('You are offline. Sign in needs internet.');
    throw error;
  }
  const body = (await response.json().catch(() => ({}))) as {
    token?: string;
    user?: { id?: string; email?: string; handle?: string; displayName?: string; stationName?: string };
    error?: string;
  };
  if (!response.ok || !body.token || !body.user?.id) throw new Error(body.error || 'Sign in failed.');
  const session: SavedSession = {
    access_token: body.token,
    user_id: body.user.id,
    email: body.user.email || email.trim(),
    handle: body.user.handle || undefined,
    displayName: body.user.displayName || undefined,
    stationName: body.user.stationName || undefined,
  };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(session));
  return session;
}

function clearPendingAir(): void {
  flushGeneration += 1;
  try {
    localStorage.removeItem('freq.cache.' + PENDING_CACHE);
  } catch {
    /* storage unavailable */
  }
}

/** The session is dead (newer login). Sign out here at once and cancel pending station saves. */
function handleDeadStudioSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  clearPendingAir();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(STUDIO_SESSION_ENDED_EVENT, { detail: { message: SESSION_ENDED_MESSAGE } }));
  }
}

export function signOutStudioAccount() {
  localStorage.removeItem(TOKEN_KEY);
  clearPendingAir();
}

/** Check the session on focus and on a timer. Returns false when the session is dead. */
export async function checkStudioSession(): Promise<boolean> {
  const session = readStudioAccount();
  const base = apiBase();
  if (!session || !base || !isOnline()) return Boolean(session);
  try {
    const response = await fetch(`${base}/api/account`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: 'no-store',
    });
    if (response.status === 401) {
      handleDeadStudioSession();
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

/** Queue a station publish for when the computer is back online. */
function queuePendingAir(input: Parameters<typeof publishStudioAir>[0]) {
  const cached = readCache<PendingAir[]>(PENDING_CACHE);
  const list = cached?.value?.filter((item) => !(item.input.name === input.name && item.input.host === input.host)) ?? [];
  list.push({ input, at: Date.now() });
  writeCache(PENDING_CACHE, list.slice(-20));
}

export function pendingAirCount(): number {
  return readCache<PendingAir[]>(PENDING_CACHE)?.value?.length ?? 0;
}

export type StudioAirInput = {
  name: string;
  host: string;
  isLive: boolean;
  listenUrl: string;
  /** Channel row this publish belongs to (1 to 3 per account). */
  channelId?: string;
  /** Relay key for the channel: handle, handle_2 or handle_3. */
  relayKey?: string;
  genre?: string;
  description?: string;
  showTitle?: string;
  showDescription?: string;
  artworkUrl?: string;
  currentTrack?: string;
  /** Real Studio state shown on the station About tab. */
  liveBreakdown?: LiveBreakdown;
};

async function sendStudioAir(input: StudioAirInput): Promise<void> {
  const base = apiBase();
  const session = readStudioAccount();
  if (!base) return;
  if (!session) throw new Error('Sign in on Station.');
  const response = await fetch(`${base}/api/stations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name.trim() || 'Station',
      host: input.host.trim(),
      isLive: input.isLive,
      listenUrl: input.listenUrl || null,
      ...(input.channelId ? { channelId: input.channelId } : {}),
      ...(input.genre !== undefined ? { genre: input.genre.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
      ...(input.showTitle !== undefined ? { showTitle: input.showTitle.trim() } : {}),
      ...(input.showDescription !== undefined ? { showDescription: input.showDescription.trim() } : {}),
      ...(input.artworkUrl !== undefined ? { artworkUrl: input.artworkUrl.trim() } : {}),
      ...(input.currentTrack !== undefined ? { currentTrack: input.currentTrack.trim() || null } : {}),
      ...(input.liveBreakdown !== undefined ? { liveBreakdown: input.liveBreakdown } : {}),
    }),
  });
  if (!response.ok) {
    if (response.status === 401) {
      handleDeadStudioSession();
      const ended = new Error(SESSION_ENDED_MESSAGE);
      ended.name = 'SessionEndedError';
      throw ended;
    }
    const raw = await response.text();
    let detail = raw;
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) detail = parsed.error;
    } catch {
      /* plain text error */
    }
    throw new Error(detail || 'Could not update the live catalog.');
  }
  rememberStation(input);
}

/** Retry queued station updates. Runs when the online event fires. */
export async function flushPendingAir(): Promise<void> {
  if (!isOnline()) return;
  if (!readStudioAccount()) return;
  const generation = flushGeneration;
  const cached = readCache<PendingAir[]>(PENDING_CACHE);
  const pending = cached?.value ?? [];
  if (!pending.length) return;
  const remaining: PendingAir[] = [];
  for (const item of pending) {
    if (generation !== flushGeneration) return;
    try {
      await sendStudioAir(item.input);
    } catch (error) {
      if (error instanceof Error && error.name === 'SessionEndedError') return;
      if (generation !== flushGeneration) return;
      if (isNetworkError(error) || /offline/i.test(error instanceof Error ? error.message : '')) remaining.push(item);
    }
  }
  if (generation !== flushGeneration) return;
  if (remaining.length) writeCache(PENDING_CACHE, remaining);
  else localStorage.removeItem('freq.cache.' + PENDING_CACHE);
}

/** Puts this station on the same catalog the website and FREQ Listener read. */
export async function publishStudioAir(input: StudioAirInput): Promise<void> {
  const base = apiBase();
  if (!base) return;
  rememberStation(input);
  if (!isOnline()) {
    queuePendingAir(input);
    throw new Error(offlineMessage('Publishing the station'));
  }
  if (!readStudioAccount()) throw new Error('Sign in on Station.');
  try {
    await sendStudioAir(input);
  } catch (error) {
    if (isNetworkError(error)) {
      queuePendingAir(input);
      throw new Error(offlineMessage('Publishing the station'));
    }
    throw error;
  }
}

/** Current song and controller activity for the public station page. Pass the channel relay key (not always the account handle). */
export async function publishStudioLive(
  relayKey: string,
  info: { currentTrack?: string; activity?: string },
): Promise<void> {
  const base = apiBase();
  const session = readStudioAccount();
  const station = relayKey.trim().toLowerCase();
  if (!base || !session || !station || !isOnline()) return;
  try {
    const response = await fetch(`${base}/api/relay/show?station=${encodeURIComponent(station)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentTrack: (info.currentTrack || '').trim().slice(0, 160),
        activity: (info.activity || '').trim().slice(0, 200),
      }),
      cache: 'no-store',
    });
    if (response.status === 401) handleDeadStudioSession();
  } catch {
    /* show info is best effort */
  }
}

/** Full live Studio breakdown (decks, controller, DJ, timers) for the About tab. */
export async function publishStudioBreakdown(
  channelId: string,
  currentTrack: string,
  liveBreakdown: LiveBreakdown,
): Promise<void> {
  const base = apiBase();
  const session = readStudioAccount();
  if (!base || !session || !channelId || !isOnline()) return;
  try {
    const response = await fetch(`${base}/api/stations`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelId,
        isLive: true,
        currentTrack: (currentTrack || '').trim() || null,
        liveBreakdown,
      }),
      cache: 'no-store',
    });
    if (response.status === 401) handleDeadStudioSession();
  } catch {
    /* the 4 second breakdown tick is best effort; the heartbeat retries */
  }
}

/** Picture, GIF or short video shown to listeners on the station page. */
export async function uploadLiveVisual(
  host: string,
  file: File,
): Promise<{ ok: boolean; error?: string; version?: number }> {
  const base = apiBase();
  const session = readStudioAccount();
  const station = host.trim().toLowerCase();
  if (!base) return { ok: false, error: 'FREQ is not configured in this build.' };
  if (!session) return { ok: false, error: 'Sign in with your FREQ account first.' };
  if (!station) return { ok: false, error: 'Set up your station first.' };
  if (!isOnline()) return { ok: false, error: 'You are offline. Connect to the internet to set a live visual.' };
  const allowed = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4', 'video/webm'];
  if (!allowed.includes(file.type)) return { ok: false, error: 'Use a PNG, JPG, GIF, WebP, MP4 or WebM file.' };
  if (file.size > 12 * 1024 * 1024) return { ok: false, error: 'That file is too big. Keep the live visual under 12 MB.' };
  try {
    const response = await fetch(`${base}/api/relay/visual?station=${encodeURIComponent(station)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': file.type },
      body: file,
    });
    const body = (await response.json().catch(() => ({}))) as { version?: number; error?: string };
    if (response.status === 401) {
      handleDeadStudioSession();
      return { ok: false, error: 'Sign in again, then try.' };
    }
    if (!response.ok) return { ok: false, error: body.error || 'Could not upload the live visual.' };
    return { ok: true, version: body.version };
  } catch (error) {
    if (isNetworkError(error)) return { ok: false, error: 'No connection to FREQ. Try again when you are online.' };
    return { ok: false, error: 'Could not upload the live visual.' };
  }
}

export async function removeLiveVisual(host: string): Promise<{ ok: boolean; error?: string }> {
  const base = apiBase();
  const session = readStudioAccount();
  const station = host.trim().toLowerCase();
  if (!base || !session || !station) return { ok: false, error: 'Sign in with your FREQ account first.' };
  if (!isOnline()) return { ok: false, error: 'You are offline.' };
  try {
    const response = await fetch(`${base}/api/relay/visual?station=${encodeURIComponent(station)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (response.status === 401) handleDeadStudioSession();
    if (!response.ok) return { ok: false, error: 'Could not remove the live visual.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not remove the live visual.' };
  }
}

/** Version and type of the station's saved live visual (0 when none). */
export async function readLiveVisualState(host: string): Promise<{ version: number; type: string }> {
  const base = apiBase();
  const station = host.trim().toLowerCase();
  if (!base || !station) return { version: 0, type: '' };
  try {
    const response = await fetch(`${base}/api/relay/status?station=${encodeURIComponent(station)}`, { cache: 'no-store' });
    if (!response.ok) return { version: 0, type: '' };
    const body = (await response.json()) as { visualVersion?: number; visualType?: string };
    return { version: Number(body.visualVersion) || 0, type: body.visualType || '' };
  } catch {
    return { version: 0, type: '' };
  }
}

export function liveVisualUrl(host: string, version: number): string {
  const base = publicSiteBase();
  const station = host.trim().toLowerCase();
  if (!base || !station || !version) return '';
  return `${base}/api/relay/visual?station=${encodeURIComponent(station)}&v=${version}`;
}

/** Change the account profile handle (3-20 letters, numbers or _). */
export async function changeStudioHandle(handle: string): Promise<{ ok: boolean; handle?: string; error?: string }> {
  const base = apiBase();
  const session = readStudioAccount();
  if (!base || !session) return { ok: false, error: 'Sign in with your FREQ account first.' };
  if (!isOnline()) return { ok: false, error: 'You are offline. A handle change needs internet.' };
  const clean = handle.trim().toLowerCase().replace(/^@+/, '');
  if (!/^[a-z0-9_]{3,20}$/.test(clean)) return { ok: false, error: 'Handle must be 3 to 20 letters, numbers or _.' };
  try {
    const response = await fetch(`${base}/api/account`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: { handle: clean } }),
    });
    const body = (await response.json().catch(() => ({}))) as { user?: { handle?: string; displayName?: string }; error?: string };
    if (!response.ok || !body.user?.handle) {
      if (response.status === 401) handleDeadStudioSession();
      return { ok: false, error: body.error || 'Could not change the handle.' };
    }
    const next: SavedSession = { ...session, handle: body.user.handle };
    localStorage.setItem(TOKEN_KEY, JSON.stringify(next));
    return { ok: true, handle: body.user.handle };
  } catch {
    return { ok: false, error: 'Could not change the handle.' };
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void flushPendingAir();
  });
  window.addEventListener('focus', () => {
    void checkStudioSession();
  });
  window.setInterval(() => {
    void checkStudioSession();
  }, 15_000);
}
