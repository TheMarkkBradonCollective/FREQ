import type { Station } from '../types';
import { CATALOG } from '../shared/broadcastLanguage';
import { formatCrew, type StationCrewMember, type StationShown } from '../shared/stationDetails';
import { studioApiBase } from './hostBase';
import { createLocalNetworkStation } from './localStation';

export type StudioInfo = {
  channel: 'local';
  purpose: 'testing';
  live: boolean;
  phase?: 'pre-stream' | 'on-air' | 'day-closed';
  videoEnabled?: boolean;
  joinOpen?: boolean;
  handle?: string;
  hidden?: boolean;
  port: number;
  title: string;
  host?: string;
  genre?: string;
  description?: string;
  currentTrack?: string;
  crew?: StationCrewMember[];
  shown?: StationShown;
  clips?: { id: string; title: string; note: string }[];
};

export async function fetchStudioInfo(base?: string): Promise<StudioInfo | null> {
  const root = (base ?? studioApiBase()).replace(/\/+$/, '');
  const url = root ? `${root}/api/studio` : '/api/studio';
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as StudioInfo;
  } catch {
    return null;
  }
}

export function localStationFromStudio(info: StudioInfo | null): Station | null {
  if (!info || info.hidden || info.phase === 'day-closed') return null;
  const phase = info.phase ?? (info.live ? 'on-air' : 'pre-stream');
  const written = info.description?.trim();
  const fallback = phase === 'on-air'
    ? 'This station is on air. Press play to hear the stream.'
    : CATALOG.preStreamStandby;
  return createLocalNetworkStation({
    name: info.title,
    host: info.handle || info.host,
    genre: info.genre,
    isLive: phase === 'on-air' && info.live,
    phase,
    videoEnabled: Boolean(info.videoEnabled),
    description: written || fallback,
    currentTrack: info.currentTrack || undefined,
    crew: info.shown?.crew === false ? undefined : formatCrew(info.crew) || undefined,
    shown: info.shown
      ? {
          about: info.shown.about,
          chat: info.shown.chat,
          schedule: info.shown.schedule,
          videos: info.shown.videos,
        }
      : undefined,
    clips: Array.isArray(info.clips) ? info.clips : undefined,
  });
}
