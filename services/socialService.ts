import type { Station } from '../types';
import { api, apiBase } from './apiClient';

export type PlayItem = {
  id: string;
  title: string;
  artist: string;
  fullTitle: string;
  stationId: string | null;
  stationName: string;
  hostName: string;
  genre: string;
  isLive: boolean;
  listeners: number;
  playedAt: string;
};

export type ChartTrack = { rank: number; title: string; artist: string; fullTitle: string; plays: number; station: string };
export type ChartArtist = { rank: number; artist: string; plays: number };
export type ChartsData = { days: number; topTracks: ChartTrack[]; topArtists: ChartArtist[]; totalPlays: number };
export type StationStats = {
  plays: number;
  listeners: number;
  uniqueListeners: number;
  topTracks: ChartTrack[];
  topArtists: ChartArtist[];
  recent: PlayItem[];
  station: {
    id: string; name: string; host: string; genre: string; description: string;
    isLive: boolean; listeners: number; currentTrack: string | null; artworkUrl: string | null; updatedAt: string | null;
  } | null;
};
export type ProfileData = {
  profile: { id: string; displayName: string; handle: string; hasStation: boolean; stationName: string | null; createdAt: string | null } | null;
  station: { id: string; name: string; host: string; genre: string; isLive: boolean; listeners: number; currentTrack: string | null } | null;
  stats: { plays: number; listeners: number; uniqueListeners: number; topTracks: ChartTrack[]; topArtists: ChartArtist[]; recent: PlayItem[] };
};
export type LocalPlay = { stationId: string; stationName: string; hostName: string; track: string; at: number };

const LOCAL_HISTORY_KEY = 'freq.listeningHistory';
const LISTENER_KEY = 'freq.listener.id';
const API_READY = () => Boolean(apiBase());

function listenerKey(): string {
  try {
    let id = localStorage.getItem(LISTENER_KEY);
    if (!id) {
      id = `web_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(LISTENER_KEY, id);
    }
    return id;
  } catch {
    return 'anonymous';
  }
}

export function readLocalHistory(): LocalPlay[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_HISTORY_KEY) || '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((item): item is LocalPlay => Boolean(item && typeof (item as LocalPlay).track === 'string' && typeof (item as LocalPlay).at === 'number')) : [];
  } catch {
    return [];
  }
}

function writeLocalPlay(play: LocalPlay) {
  try {
    const current = readLocalHistory();
    const last = current[0];
    if (last && last.stationId === play.stationId && last.track.toLowerCase() === play.track.toLowerCase() && Date.now() - last.at < 60_000) return;
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify([play, ...current].slice(0, 150)));
  } catch {
    /* storage unavailable */
  }
}

/** Record a real play on the station API and in this browser's own history. */
export function recordStationPlay(station: Pick<Station, 'id' | 'name' | 'host' | 'currentTrack' | 'showTitle'>) {
  const track = (station.currentTrack || station.showTitle || '').trim();
  if (!track) return;
  writeLocalPlay({ stationId: station.id, stationName: station.name, hostName: station.host || '', track, at: Date.now() });
  if (!API_READY()) return;
  void api('/history', {
    method: 'POST',
    auth: false,
    body: {
      stationId: /^[0-9a-f-]{36}$/i.test(station.id) ? station.id : undefined,
      stationName: station.name,
      hostName: station.host || '',
      track,
      listener: listenerKey(),
    },
  }).catch(() => undefined);
}

export async function fetchCharts(days = 30): Promise<ChartsData> {
  return api<ChartsData>(`/charts?days=${encodeURIComponent(String(days))}`, { auth: false });
}

export async function fetchHistory(limit = 40, stationId?: string): Promise<PlayItem[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (stationId) query.set('station', stationId);
  const data = await api<{ plays: PlayItem[] }>(`/history?${query.toString()}`, { auth: false });
  return Array.isArray(data.plays) ? data.plays : [];
}

export async function fetchStationStats(stationId: string): Promise<StationStats> {
  return api<StationStats>(`/station-stats?station=${encodeURIComponent(stationId)}`, { auth: false });
}

export async function fetchProfileStats(handle?: string): Promise<ProfileData> {
  const query = handle ? `?handle=${encodeURIComponent(handle)}` : '';
  return api<ProfileData>(`/profile-stats${query}`, { auth: !handle });
}

export function timeAgo(iso: string | number): string {
  const at = typeof iso === 'number' ? iso : new Date(iso).getTime();
  const sec = Math.max(0, Math.floor((Date.now() - at) / 1000));
  if (!Number.isFinite(at) || sec < 45) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} hr ago`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)} d ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
