import type { Station } from '../types';
import { normalizeLiveBreakdown } from '../shared/liveBreakdown';
import { stationAvatar } from '../lib/stationArt';
import { api, getSessionToken, isBackendConfigured } from './apiClient';
import { publicStreamUrl } from '../shared/publicLinks';

interface StationRow {
  id: string;
  owner_id: string;
  name: string;
  host_name: string;
  genre: string;
  description: string;
  is_live: boolean;
  listeners: number;
  current_track: string | null;
  listen_url: string | null;
  show_title?: string | null;
  show_description?: string | null;
  artwork_url?: string | null;
  controller_activity?: string | null;
  visual_url?: string | null;
  visual_type?: string | null;
  relay_key?: string | null;
  channel_slot?: number | null;
  live_breakdown?: unknown;
  driver_name?: string | null;
  driver_role?: string | null;
  driver_at?: number | null;
  studio_online?: boolean;
  studio_window_closed?: boolean;
  on_air_name?: string | null;
  deck_a_holder_id?: string | null;
  deck_a_holder_name?: string | null;
  deck_b_holder_id?: string | null;
  deck_b_holder_name?: string | null;
  team_live?: boolean;
}

const CACHE_KEY = 'freq.cachedStations';

function mapStation(row: StationRow): Station {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    host: row.host_name,
    listeners: row.listeners,
    genre: row.genre,
    isLive: row.is_live,
    avatarUrl: row.artwork_url || stationAvatar(row.name),
    description: row.description,
    currentTrack: row.current_track ?? undefined,
    listenUrl: publicStreamUrl(row.listen_url, typeof window !== 'undefined' ? window.location.origin : null, row.relay_key || row.host_name) || undefined,
    showTitle: row.show_title ?? undefined,
    showDescription: row.show_description ?? undefined,
    artworkUrl: row.artwork_url ?? undefined,
    controllerActivity: row.controller_activity ?? undefined,
    visualUrl: row.visual_url ?? undefined,
    visualType: row.visual_type ?? undefined,
    relayKey: row.relay_key ? String(row.relay_key).toLowerCase() : undefined,
    channelSlot: row.channel_slot ? Number(row.channel_slot) : undefined,
    liveBreakdown: row.live_breakdown ? normalizeLiveBreakdown(row.live_breakdown) : undefined,
    phase: row.is_live ? 'on-air' : undefined,
    premiumStream: Boolean(publicStreamUrl(row.listen_url, typeof window !== 'undefined' ? window.location.origin : null, row.relay_key || row.host_name)),
    driverName: row.driver_name ?? null,
    driverRole: row.driver_role ?? null,
    driverAt: row.driver_at ?? null,
    studioOnline: Boolean(row.studio_online),
    studioWindowClosed: Boolean(row.studio_window_closed),
    onAirName: row.on_air_name ?? null,
    deckAHolderId: row.deck_a_holder_id ?? null,
    deckAHolderName: row.deck_a_holder_name ?? null,
    deckBHolderId: row.deck_b_holder_id ?? null,
    deckBHolderName: row.deck_b_holder_name ?? null,
    teamLive: Boolean(row.team_live),
  };
}

/** Last catalog that loaded, used for a calm offline state instead of an empty screen. */
export function readCachedStations(): Station[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const rows = JSON.parse(raw) as unknown;
    if (!Array.isArray(rows)) return [];
    const origin = typeof window !== 'undefined' ? window.location.origin : null;
    return rows
      .filter((row): row is Station => Boolean(row && typeof row === 'object' && typeof (row as Station).id === 'string' && typeof (row as Station).name === 'string'))
      .map((row) => ({
        ...row,
        listenUrl: publicStreamUrl(row.listenUrl, origin, row.relayKey || row.host) || undefined,
      }));
  } catch {
    return [];
  }
}

function writeCache(stations: Station[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(stations.slice(0, 80)));
  } catch {
    /* storage full or unavailable: skip cache */
  }
}

/** Stations currently on air. Falls back to the saved catalog when offline. */
export async function listLiveStations(): Promise<Station[]> {
  if (!isBackendConfigured()) return readCachedStations();
  try {
    const data = await api<{ stations: StationRow[] }>('/stations', { auth: false });
    const rows = (data.stations ?? []).map(mapStation);
    writeCache(rows);
    return rows;
  } catch {
    return readCachedStations();
  }
}

/** One public station by id, live or offline. Used by shared station links. */
export async function getStationById(stationId: string): Promise<Station | null> {
  const id = String(stationId || '').trim();
  if (!id) return null;
  if (!isBackendConfigured()) return readCachedStations().find((station) => station.id === id) ?? null;
  try {
    const data = await api<{ stations: StationRow[] }>(`/stations?station=${encodeURIComponent(id)}`, { auth: false });
    const row = (data.stations ?? [])[0];
    return row ? mapStation(row) : null;
  } catch {
    return null;
  }
}

/** Create or update the signed-in user's station row. */
export async function publishOwnedStation(input: {
  name: string;
  host: string;
  genre?: string;
  description?: string;
  isLive?: boolean;
  listeners?: number;
  currentTrack?: string;
  listenUrl?: string;
  channelId?: string;
  liveBreakdown?: unknown;
}): Promise<void> {
  if (!isBackendConfigured() || !getSessionToken()) return;
  await api('/stations', {
    method: 'POST',
    body: {
      name: input.name.trim() || 'Station',
      host: input.host.trim(),
      genre: input.genre?.trim() ?? '',
      description: input.description?.trim() ?? '',
      isLive: Boolean(input.isLive),
      listeners: input.listeners ?? 0,
      currentTrack: input.currentTrack ?? null,
      listenUrl: input.listenUrl ?? null,
      ...(input.channelId ? { channelId: input.channelId } : {}),
      ...(input.liveBreakdown ? { liveBreakdown: input.liveBreakdown } : {}),
    },
  });
}
