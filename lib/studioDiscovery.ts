import type { Station } from '../types';
import { studioApiBase } from './hostBase';
import { createLocalNetworkStation } from './localStation';

export type StudioInfo = {
  channel: 'local';
  purpose: 'testing';
  live: boolean;
  port: number;
  title: string;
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
  return createLocalNetworkStation({
    name: info.title,
    isLive: info.live,
    description: info.live
      ? 'Your host is on air on this network. Press play to hear the Studio mix.'
      : 'Connected to FREQ Studio on this Wi‑Fi. The host has not pressed GO LIVE yet.',
  });
}
