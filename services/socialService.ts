import type { Station } from '../types';
import type { LiveBreakdown } from '../shared/liveBreakdown';
import {
  addChannelVisit,
  makeChannelVisit,
  normalizeChannelHistory,
  timeAgoText,
  type ChannelVisit,
  type ChannelVisitSource,
} from '../shared/channelHistory';
import { dedupeBy, dedupePlays } from '../shared/stationList';
import { api } from './apiClient';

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
    id: string; name: string; host: string; hostName?: string; genre: string; description: string;
    isLive: boolean; listeners: number; currentTrack: string | null; artworkUrl: string | null; updatedAt: string | null;
    relayKey?: string; channelSlot?: number; liveBreakdown?: LiveBreakdown;
    showStartedAt?: string | null; peakListeners?: number;
  } | null;
  followers?: number;
  following?: boolean;
  rating?: { average: number; count: number; myRating: number | null };
};
export type ProfileData = {
  profile: { id: string; displayName: string; handle: string; hasStation: boolean; stationName: string | null; createdAt: string | null } | null;
  station: { id: string; name: string; host: string; genre: string; isLive: boolean; listeners: number; currentTrack: string | null } | null;
  stats: { plays: number; listeners: number; uniqueListeners: number; topTracks: ChartTrack[]; topArtists: ChartArtist[]; recent: PlayItem[] };
};

/** Local channel visits only: channel, DJ/host and time. No track names are saved. */
const CHANNEL_HISTORY_KEY = 'freq.channelHistory';
const LEGACY_TRACK_HISTORY_KEY = 'freq.listeningHistory';

export function readChannelHistory(): ChannelVisit[] {
  try {
    localStorage.removeItem(LEGACY_TRACK_HISTORY_KEY);
    const raw = JSON.parse(localStorage.getItem(CHANNEL_HISTORY_KEY) || '[]') as unknown;
    return normalizeChannelHistory(raw);
  } catch {
    return [];
  }
}

export function recordChannelVisit(source: ChannelVisitSource): ChannelVisit | null {
  const visit = makeChannelVisit(source, Date.now());
  if (!visit) return null;
  try {
    const current = readChannelHistory();
    const next = addChannelVisit(current, visit, { now: visit.at });
    // Write the clean list, one row per channel, so old duplicates are removed too.
    localStorage.setItem(CHANNEL_HISTORY_KEY, JSON.stringify(normalizeChannelHistory(next)));
  } catch {
    /* storage unavailable */
  }
  return visit;
}

function cleanCharts(data: ChartsData): ChartsData {
  return {
    ...data,
    topTracks: dedupeBy(data.topTracks ?? [], (track) => track.fullTitle || `${track.title}|${track.artist}`),
    topArtists: dedupeBy(data.topArtists ?? [], (artist) => artist.artist),
  };
}

function cleanStats(data: StationStats): StationStats {
  return {
    ...data,
    topTracks: dedupeBy(data.topTracks ?? [], (track) => track.fullTitle || `${track.title}|${track.artist}`),
    topArtists: dedupeBy(data.topArtists ?? [], (artist) => artist.artist),
    recent: dedupePlays(data.recent ?? []),
  };
}

export async function fetchCharts(days = 30): Promise<ChartsData> {
  return cleanCharts(await api<ChartsData>(`/charts?days=${encodeURIComponent(String(days))}`, { auth: false }));
}

export async function fetchHistory(limit = 40, stationId?: string): Promise<PlayItem[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (stationId) query.set('station', stationId);
  const data = await api<{ plays: PlayItem[] }>(`/history?${query.toString()}`, { auth: false });
  return Array.isArray(data.plays) ? dedupePlays(data.plays) : [];
}

export async function fetchStationStats(stationId: string, signedIn = false): Promise<StationStats> {
  return cleanStats(await api<StationStats>(`/station-stats?station=${encodeURIComponent(stationId)}`, { auth: signedIn }));
}

export async function rateStation(stationId: string, rating: number): Promise<{ rating: { average: number; count: number; myRating: number } }> {
  return api(`/station-rating`, { method: 'POST', body: { stationId, rating } });
}

export async function followStation(stationId: string, follow: boolean): Promise<{ followers: number; following: boolean }> {
  return api(`/station-follow`, { method: 'POST', body: { stationId, follow } });
}

export async function fetchProfileStats(handle?: string): Promise<ProfileData> {
  const query = handle ? `?handle=${encodeURIComponent(handle)}` : '';
  const data = await api<ProfileData>(`/profile-stats${query}`, { auth: !handle });
  if (!data?.stats) return data;
  return {
    ...data,
    stats: {
      ...data.stats,
      topTracks: dedupeBy(data.stats.topTracks ?? [], (track) => track.fullTitle || `${track.title}|${track.artist}`),
      topArtists: dedupeBy(data.stats.topArtists ?? [], (artist) => artist.artist),
      recent: dedupePlays(data.stats.recent ?? []),
    },
  };
}

export function timeAgo(iso: string | number): string {
  const at = typeof iso === 'number' ? iso : new Date(iso).getTime();
  return timeAgoText(at, Date.now());
}
