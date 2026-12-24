import type { Station } from '../types';
import { dedupeStations } from '../shared/stationList';

export const FOLLOWS_KEY = 'freq.follows';

/** Station ids the listener follows, saved on this device. */
export function readFollows(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FOLLOWS_KEY) || '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      if (typeof item !== 'string') continue;
      const id = item.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  } catch {
    return [];
  }
}

export function writeFollows(ids: string[]) {
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify([...new Set(ids.filter((id) => typeof id === 'string' && id.trim()))]));
  } catch {
    /* storage can be blocked in private modes */
  }
}

export function toggleFollow(stationId: string): boolean {
  const saved = new Set(readFollows());
  if (saved.has(stationId)) saved.delete(stationId);
  else saved.add(stationId);
  writeFollows([...saved]);
  return saved.has(stationId);
}

/** Followed stations, live ones first, one row per station and per channel handle. */
export function followedStations(stations: Station[]): Station[] {
  const ids = new Set(readFollows());
  return dedupeStations<Station>(stations)
    .filter((station) => ids.has(station.id))
    .sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.listeners - a.listeners);
}
