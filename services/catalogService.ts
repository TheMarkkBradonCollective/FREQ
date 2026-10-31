import type { Station } from '../types';
import { stationAvatar } from '../lib/stationArt';
import { api, getSessionToken, isBackendConfigured } from './apiClient';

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
}

function mapStation(row: StationRow): Station {
  return {
    id: row.id,
    name: row.name,
    host: row.host_name,
    listeners: row.listeners,
    genre: row.genre,
    isLive: row.is_live,
    avatarUrl: stationAvatar(row.name),
    description: row.description,
    currentTrack: row.current_track ?? undefined,
    listenUrl: row.listen_url ?? undefined,
    phase: row.is_live ? 'on-air' : undefined,
    premiumStream: Boolean(row.listen_url),
  };
}

/** Stations currently on air. Empty when the API is not configured or unreachable. */
export async function listLiveStations(): Promise<Station[]> {
  if (!isBackendConfigured()) return [];
  try {
    const data = await api<{ stations: StationRow[] }>('/stations', { auth: false });
    return (data.stations ?? []).map(mapStation);
  } catch {
    return [];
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
    },
  });
}
