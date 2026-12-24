import type { Station } from '../types';
import { normalizeLiveBreakdown } from '../shared/liveBreakdown';
import { publicStreamUrl } from '../shared/publicLinks';
import { dedupeStations } from '../shared/stationList';
import { stationAvatar } from '../lib/stationArt';
import { api, apiBase, getSessionToken, isBackendConfigured } from './apiClient';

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

/** The public FREQ origin for stream links: the baked API base in the APK, the site origin on the web. */
function streamBase(): string {
  return apiBase() || (typeof window !== 'undefined' && window.location.hostname !== 'appassets.androidplatform.net' ? window.location.origin : '');
}

function mapStation(row: StationRow): Station {
  const relayKey = row.relay_key ? String(row.relay_key).toLowerCase() : undefined;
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
    // Public listen link on our own domain from the API. Never a local IP.
    listenUrl: publicStreamUrl(row.listen_url, streamBase(), relayKey || row.host_name) || undefined,
    showTitle: row.show_title ?? undefined,
    showDescription: row.show_description ?? undefined,
    artworkUrl: row.artwork_url ?? undefined,
    controllerActivity: row.controller_activity ?? undefined,
    visualUrl: row.visual_url ?? undefined,
    visualType: row.visual_type ?? undefined,
    relayKey,
    channelSlot: row.channel_slot ? Number(row.channel_slot) : undefined,
    liveBreakdown: row.live_breakdown ? normalizeLiveBreakdown(row.live_breakdown) : undefined,
    phase: row.is_live ? 'on-air' : undefined,
    premiumStream: Boolean(publicStreamUrl(row.listen_url, streamBase(), relayKey || row.host_name)),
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
    const base = streamBase();
    return dedupeStations<Station>(
      rows
        .filter((row): row is Station => Boolean(row && typeof row === 'object' && typeof (row as Station).id === 'string' && typeof (row as Station).name === 'string'))
        .map((row) => ({
          ...row,
          listenUrl: publicStreamUrl(row.listenUrl, base, row.relayKey || row.host) || undefined,
        })),
    );
  } catch {
    return [];
  }
}

function writeCache(stations: Station[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(dedupeStations<Station>(stations).slice(0, 80)));
  } catch {
    /* storage full or unavailable: skip cache */
  }
}

export type LiveCatalogResult = {
  stations: Station[];
  /** True when the live request failed and saved stations were used. */
  fromCache: boolean;
  ok: boolean;
  error?: string;
};

/** Load the live catalog and say plainly whether it came from the network or saved rows. */
export async function loadLiveStations(): Promise<LiveCatalogResult> {
  if (!isBackendConfigured()) return { stations: readCachedStations(), fromCache: true, ok: false };
  try {
    const data = await api<{ stations: StationRow[] }>('/stations', { auth: false });
    const rows = dedupeStations<Station>((data.stations ?? []).map(mapStation));
    writeCache(rows);
    return { stations: rows, fromCache: false, ok: true };
  } catch (error) {
    return {
      stations: readCachedStations(),
      fromCache: true,
      ok: false,
      error: error instanceof Error ? error.message : 'Can’t reach FREQ. Check your connection and try again.',
    };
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

/** Stations currently on air. Falls back to the saved catalog when offline. */
export async function listLiveStations(): Promise<Station[]> {
  return (await loadLiveStations()).stations;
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
