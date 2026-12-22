import type { Station } from '../types';

export const FOLLOWS_KEY = 'freq.follows';

/** Station ids the listener follows, saved on this device. */
export function readFollows(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(FOLLOWS_KEY) || '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function writeFollows(ids: string[]) {
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify(ids));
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

/** Followed stations, live ones first. */
export function followedStations(stations: Station[]): Station[] {
  const ids = new Set(readFollows());
  return stations
    .filter((station) => ids.has(station.id))
    .sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.listeners - a.listeners);
}
