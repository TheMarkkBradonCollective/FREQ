import { api } from './apiClient';
import type { SongRequest, SongRequestBoard, SongRequestTrack, SongRequestVote } from '../shared/songRequests';

export type SongRequestList = { enabled: boolean; tracks: SongRequestTrack[] };
export type HostSongRequestList = { enabled: boolean; requests: SongRequest[] };

function normalizeRequest(request: SongRequest): SongRequest {
  const score = Number(request?.score);
  const myVote = request?.myVote === 1 || request?.myVote === -1 ? request.myVote : null;
  return { ...request, score: Number.isFinite(score) ? score : 0, myVote };
}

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
    requests: Array.isArray(data.requests) ? data.requests.map(normalizeRequest) : [],
  };
}

/** Public ranked board; sends the session token when present so myVote and canManage come back. */
export async function fetchSongRequestBoard(stationId: string): Promise<SongRequestBoard> {
  const data = await api<{ enabled?: unknown; requests?: SongRequest[]; canManage?: unknown }>(
    `/station-song-requests/board?stationId=${encodeURIComponent(stationId)}`,
  );
  return {
    enabled: data.enabled === true,
    requests: Array.isArray(data.requests) ? data.requests.map(normalizeRequest) : [],
    canManage: data.canManage === true,
  };
}

export async function voteSongRequest(
  stationId: string,
  requestId: string,
  value: SongRequestVote,
): Promise<{ request: SongRequest }> {
  const data = await api<{ request: SongRequest }>('/station-song-requests/vote', {
    method: 'POST',
    body: { stationId, requestId, value },
  });
  return { request: normalizeRequest(data.request) };
}

export async function removeSongRequestVote(stationId: string, requestId: string): Promise<{ request: SongRequest }> {
  const data = await api<{ request: SongRequest }>('/station-song-requests/vote/remove', {
    method: 'POST',
    body: { stationId, requestId },
  });
  return { request: normalizeRequest(data.request) };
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
