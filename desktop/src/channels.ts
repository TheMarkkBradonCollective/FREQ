import { useEffect, useState } from 'react';
import {
  MAX_CHANNELS,
  type ChannelList,
  type StationChannel,
} from '../../shared/liveBreakdown';
import {
  SESSION_ENDED_MESSAGE,
  STUDIO_SESSION_ENDED_EVENT,
  readStudioAccount,
  signOutStudioAccount,
  studioAccountReady,
} from './liveCatalog';

/**
 * Channels for the signed-in FREQ account. One account can own up to three
 * channels; each has its own relay key (handle, handle_2, handle_3).
 * Kept in a tiny module store so the top bar, Live page, Setup and the live
 * visual dock all see the same selected channel without prop drilling.
 */

type ChannelStatus = 'idle' | 'loading' | 'ready' | 'error' | 'signed-out';

export type ChannelState = {
  status: ChannelStatus;
  channels: StationChannel[];
  activeChannelId: string | null;
  selectedId: string | null;
  maxChannels: number;
  error: string;
};

const SELECTED_KEY = 'freq.channel.selected';
const CACHE_KEY = 'freq.channel.cache';
export const CHANNELS_EVENT = 'freq-channels';

const EMPTY: ChannelState = {
  status: 'idle',
  channels: [],
  activeChannelId: null,
  selectedId: null,
  maxChannels: MAX_CHANNELS,
  error: '',
};

function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || '').replace(/\/+$/, '');
}

function readStoredSelected(): string {
  try {
    return localStorage.getItem(SELECTED_KEY) || '';
  } catch {
    return '';
  }
}

function writeStoredSelected(id: string | null) {
  try {
    if (id) localStorage.setItem(SELECTED_KEY, id);
    else localStorage.removeItem(SELECTED_KEY);
  } catch {
    /* storage can be blocked */
  }
}

type CachedChannels = { userId: string; channels: StationChannel[]; activeChannelId: string | null; selectedId: string | null };

function readCache(): CachedChannels | null {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as CachedChannels | null;
    if (!raw || !Array.isArray(raw.channels)) return null;
    return raw;
  } catch {
    return null;
  }
}

function writeCache(state: ChannelState) {
  const account = readStudioAccount();
  if (!account) return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      userId: account.user_id,
      channels: state.channels,
      activeChannelId: state.activeChannelId,
      selectedId: state.selectedId,
    }));
  } catch {
    /* storage can be blocked */
  }
}

function initial(): ChannelState {
  const account = readStudioAccount();
  if (!account || !studioAccountReady()) return { ...EMPTY, status: account ? 'idle' : 'signed-out' };
  const cached = readCache();
  if (!cached || cached.userId !== account.user_id || !cached.channels.length) return { ...EMPTY, status: 'idle' };
  const ids = new Set(cached.channels.map((item) => item.id));
  const stored = readStoredSelected();
  const selectedId = [stored, cached.selectedId, cached.activeChannelId].find((id) => id && ids.has(id)) ?? cached.channels[0].id;
  return {
    status: 'idle',
    channels: cached.channels,
    activeChannelId: cached.activeChannelId,
    selectedId,
    maxChannels: MAX_CHANNELS,
    error: '',
  };
}

let state: ChannelState = initial();
const listeners = new Set<() => void>();
let loadedFor = '';
let loading: Promise<ChannelState> | null = null;

function emit(next: ChannelState) {
  state = next;
  for (const listener of [...listeners]) listener();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CHANNELS_EVENT));
}

function pickId(channels: StationChannel[], ...wanted: Array<string | null | undefined>): string | null {
  const ids = new Set(channels.map((item) => item.id));
  for (const id of wanted) if (id && ids.has(id)) return id;
  return channels[0]?.id ?? null;
}

function applyList(list: ChannelList, chosen?: string | null): ChannelState {
  const channels = Array.isArray(list.channels) ? list.channels : [];
  const stored = typeof chosen === 'string' ? chosen : readStoredSelected();
  // The server's active channel is the truth after a refresh (it also follows a
  // pick made on the website); the local stored choice is the offline fallback.
  const selectedId = pickId(channels, chosen, list.activeChannelId, stored);
  const next: ChannelState = {
    status: 'ready',
    channels,
    activeChannelId: list.activeChannelId ?? null,
    selectedId,
    maxChannels: list.maxChannels ?? MAX_CHANNELS,
    error: '',
  };
  writeStoredSelected(selectedId);
  writeCache(next);
  emit(next);
  return next;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = apiBase();
  const account = readStudioAccount();
  if (!base) throw new Error('FREQ account is not configured in this build.');
  if (!account) throw new Error('Sign in on the Station tab first.');
  let response: Response;
  try {
    response = await fetch(`${base}/api${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${account.access_token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
      cache: 'no-store',
    });
  } catch {
    throw new Error('No connection to FREQ. Try again when you are online.');
  }
  if (response.status === 401) {
    signOutStudioAccount();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STUDIO_SESSION_ENDED_EVENT, { detail: { message: SESSION_ENDED_MESSAGE } }));
    }
    throw new Error(SESSION_ENDED_MESSAGE);
  }
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error || 'Channels could not be loaded. Try again.');
  return body;
}

export async function refreshChannels(): Promise<ChannelState> {
  const account = readStudioAccount();
  if (!account || !studioAccountReady()) {
    loadedFor = '';
    loading = null;
    emit({ ...EMPTY, status: account ? 'idle' : 'signed-out' });
    return state;
  }
  if (loading && loadedFor === account.user_id) return loading;
  loadedFor = account.user_id;
  emit({ ...state, status: state.channels.length ? state.status : 'loading', error: '' });
  const task = (async () => {
    try {
      const list = await request<ChannelList>('/channels');
      return applyList(list);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Channels could not be loaded.';
      if (!readStudioAccount()) {
        emit({ ...EMPTY, status: 'signed-out' });
      } else {
        emit({ ...state, status: 'error', error: message });
      }
      return state;
    } finally {
      loading = null;
    }
  })();
  loading = task;
  return task;
}

function ensureLoaded() {
  const account = readStudioAccount();
  if (!account || !studioAccountReady()) {
    if (state.status !== 'signed-out') emit({ ...EMPTY, status: 'signed-out' });
    return;
  }
  if (loadedFor !== account.user_id && !loading) void refreshChannels();
}

export async function createChannel(input: { name: string; genre?: string; description?: string }): Promise<StationChannel> {
  const base = await request<ChannelList & { channel?: StationChannel | null }>('/channels', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name.trim(),
      ...(input.genre !== undefined ? { genre: input.genre.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
    }),
  });
  const made = base.channel ?? base.channels.find((item) => !state.channels.some((old) => old.id === item.id)) ?? null;
  if (!made) throw new Error('The channel was not created. Try again.');
  applyList(base, made.id);
  try {
    const selected = await request<ChannelList>(`/channels/${encodeURIComponent(made.id)}/select`, { method: 'POST' });
    applyList(selected, made.id);
  } catch {
    /* the new channel is already selected locally; picking it on the server can retry later */
  }
  return state.channels.find((item) => item.id === made.id) ?? made;
}

export async function renameChannel(
  id: string,
  input: { name?: string; genre?: string; description?: string },
): Promise<StationChannel | null> {
  const body = await request<ChannelList>(`/channels/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.genre !== undefined ? { genre: input.genre.trim() } : {}),
      ...(input.description !== undefined ? { description: input.description.trim() } : {}),
    }),
  });
  const next = applyList(body, state.selectedId);
  return next.channels.find((item) => item.id === id) ?? null;
}

export async function selectChannel(id: string): Promise<StationChannel | null> {
  const body = await request<ChannelList>(`/channels/${encodeURIComponent(id)}/select`, { method: 'POST' });
  const next = applyList(body, id);
  return next.channels.find((item) => item.id === id) ?? null;
}

export async function deleteChannel(id: string): Promise<ChannelState> {
  const body = await request<ChannelList & { ok: boolean }>(`/channels/${encodeURIComponent(id)}`, { method: 'DELETE' });
  const keep = state.selectedId === id ? null : state.selectedId;
  return applyList(body, keep);
}

/** Clear local channel choice on sign-out. */
export function resetChannels() {
  loadedFor = '';
  loading = null;
  writeStoredSelected(null);
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
  emit({ ...EMPTY, status: 'signed-out' });
}

/** First channel uses the account handle; extra channels use handle_2 / handle_3. */
export function currentChannel(): StationChannel | null {
  if (!state.channels.length) return null;
  return state.channels.find((item) => item.id === state.selectedId) ?? state.channels[0] ?? null;
}

/** Relay key for every relay endpoint (stream, show, visual, ingest). */
export function currentRelayKey(): string {
  return currentChannel()?.relayKey || '';
}

export function useChannels() {
  const [snapshot, setSnapshot] = useState<ChannelState>(state);
  useEffect(() => {
    const update = () => setSnapshot({ ...state });
    listeners.add(update);
    update();
    ensureLoaded();
    return () => {
      listeners.delete(update);
    };
  }, []);
  const selected = snapshot.channels.find((item) => item.id === snapshot.selectedId) ?? snapshot.channels[0] ?? null;
  return {
    ...snapshot,
    selected,
    loading: snapshot.status === 'loading',
    refresh: refreshChannels,
    create: createChannel,
    rename: renameChannel,
    select: selectChannel,
    remove: deleteChannel,
  };
}

if (typeof window !== 'undefined') {
  window.addEventListener(STUDIO_SESSION_ENDED_EVENT, () => {
    loadedFor = '';
    loading = null;
    writeStoredSelected(null);
    emit({ ...EMPTY, status: 'signed-out' });
  });
}
