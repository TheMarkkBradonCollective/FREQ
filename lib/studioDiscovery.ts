import type { Station } from '../types';
import { formatCrew, type StationCrewMember, type StationShown } from '../shared/stationDetails';
import { studioApiBase } from './hostBase';
import { createLocalNetworkStation } from './localStation';

export type StudioInfo = {
  channel: 'local';
  purpose: 'testing';
  live: boolean;
  phase?: 'green-room' | 'on-air' | 'off-air';
  preview?: boolean;
  joinOpen?: boolean;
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

export function localStationFromStudio(info: StudioInfo | null): Station {
  if (!info) return createLocalNetworkStation({ isLive: false });
  const phase = info.phase ?? (info.live ? 'on-air' : 'green-room');
  const written = info.description?.trim();
  const fallback = phase === 'on-air'
    ? 'Your host is on air on this network. Press play to hear the Studio mix.'
    : phase === 'off-air'
      ? 'This channel is off air.'
      : info.preview
        ? 'The show is in the green room. Preview is on — the mix is fuzzy until they go on air.'
        : 'Connected to FREQ Host Studio on this Wi‑Fi. The show is in the green room — not on air yet.';
  return createLocalNetworkStation({
    name: info.title,
    host: info.host,
    genre: info.genre,
    isLive: phase === 'on-air' && info.live,
    phase,
    preview: Boolean(info.preview),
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
