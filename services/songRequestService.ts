import { api } from './apiClient';
import type { SongRequest, SongRequestTrack } from '../shared/songRequests';

export type SongRequestList = { enabled: boolean; tracks: SongRequestTrack[] };
export type HostSongRequestList = { enabled: boolean; requests: SongRequest[] };

/** Public host music list. The server returns no tracks when requests are off. */
export async function fetchSongRequests(stationId: string): Promise<SongRequestList> {
  const data = await api<{ enabled?: unknown; tracks?: SongRequestTrack[] }>(
    `/station-song-requests?stationId=${encodeURIComponent(stationId)}`,
    { auth: false },
  );
  return {
    enabled: data.enabled === true,
    tracks: Array.isArray(data.tracks) ? data.tracks : [],
  };
}

export async function setSongRequestsEnabled(stationId: string, enabled: boolean): Promise<{ enabled: boolean }> {
  const data = await api<{ enabled?: unknown }>('/station-song-requests/setting', {
    method: 'POST',
    body: { stationId, enabled },
  });
  return { enabled: data.enabled === true };
}

export async function postSongRequest(stationId: string, trackId: string): Promise<{ request: SongRequest; message: string }> {
  const data = await api<{ request: SongRequest; message?: string }>('/station-song-requests', {
    method: 'POST',
    body: { stationId, trackId },
  });
  return { request: data.request, message: data.message || 'Request sent to the host.' };
}

export async function fetchHostSongRequests(stationId: string): Promise<HostSongRequestList> {
  const data = await api<{ enabled?: unknown; requests?: SongRequest[] }>(
    `/station-song-requests/host?stationId=${encodeURIComponent(stationId)}`,
  );
  return {
    enabled: data.enabled === true,
    requests: Array.isArray(data.requests) ? data.requests : [],
  };
}

export async function resolveSongRequest(
  stationId: string,
  requestId: string,
  action: 'accept' | 'dismiss',
): Promise<{ request: SongRequest }> {
  const data = await api<{ request: SongRequest }>('/station-song-requests/resolve', {
    method: 'POST',
    body: { stationId, requestId, action },
  });
  return { request: data.request };
}
