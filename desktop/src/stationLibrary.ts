import { emptyCrewDesk, normalizeCrewDesk, type CrewDeskState } from '../../shared/crewDesk';
import { defaultStationDetails, normalizeStationDetails, type StationDetails } from '../../shared/stationDetails';
import { readCrewDesk, writeCrewDesk } from './crewDesk';
import { readShowBug, writeShowBug, type ShowBug } from './showBug';
import { readStationDetails, writeStationDetails } from './stationDetails';
import { noteShowSwitched } from './broadcastSession';
import { subscribeStationLive } from './stationLive';
import { VIDEO_LOAD_EVENT, VIDEO_STORAGE } from './video/types';

const LIBRARY_KEY = 'freq.stations';
const ACTIVE_KEY = 'freq.station.active';
export const LIBRARY_EVENT = 'freq-stations';

export type StationPlaylistItem = { id: string; title: string };

/** One saved station: crew, listener settings, on-air title, rundown, set list, and video scenes. */
export type SavedStation = {
  id: string;
  details: StationDetails;
  show: ShowBug;
  crew: CrewDeskState;
  playlist: StationPlaylistItem[];
  /** JSON from freq.video.studio, or null for a fresh video desk. */
  video: string | null;
};

let applying = false;
let playlistNow: StationPlaylistItem[] = [];

function makeId() {
  return `station-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function readVideo(): string | null {
  const raw = localStorage.getItem(VIDEO_STORAGE);
  return raw && raw.length ? raw : null;
}

function writeVideo(raw: string | null) {
  if (raw) localStorage.setItem(VIDEO_STORAGE, raw);
  else localStorage.removeItem(VIDEO_STORAGE);
  window.dispatchEvent(new CustomEvent(VIDEO_LOAD_EVENT));
}

function normalizePlaylist(raw: unknown): StationPlaylistItem[] {
  if (!Array.isArray(raw)) return [];
  const items: StationPlaylistItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof (item as { id?: unknown }).id === 'string' ? (item as { id: string }).id.slice(0, 80) : '';
    const title = typeof (item as { title?: unknown }).title === 'string' ? (item as { title: string }).title.slice(0, 160) : '';
    if (!id || !title) continue;
    items.push({ id, title });
    if (items.length >= 200) break;
  }
  return items;
}

function normalizeSaved(raw: unknown): SavedStation | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Partial<SavedStation>;
  const id = typeof body.id === 'string' ? body.id.slice(0, 80) : '';
  if (!id) return null;
  const show = body.show && typeof body.show === 'object' ? body.show : { title: '', subtitle: '' };
  return {
    id,
    details: normalizeStationDetails(body.details),
    show: {
      title: typeof show.title === 'string' ? show.title.slice(0, 80) : '',
      subtitle: typeof show.subtitle === 'string' ? show.subtitle.slice(0, 160) : '',
    },
    crew: normalizeCrewDesk(body.crew),
    playlist: normalizePlaylist(body.playlist),
    video: typeof body.video === 'string' && body.video.length ? body.video : null,
  };
}

export function readActiveId(): string {
  return localStorage.getItem(ACTIVE_KEY) || '';
}

export function listStations(): SavedStation[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LIBRARY_KEY) || '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeSaved).filter((item): item is SavedStation => Boolean(item));
  } catch {
    return [];
  }
}

function writeLibrary(stations: SavedStation[]) {
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(stations));
}

export function currentStation(): SavedStation | null {
  const id = readActiveId();
  if (!id) return null;
  return listStations().find((item) => item.id === id) ?? null;
}

export function readActivePlaylist(): StationPlaylistItem[] {
  return currentStation()?.playlist ?? [];
}

function capture(id: string): SavedStation {
  const details = readStationDetails();
  const show = readShowBug();
  return {
    id,
    details,
    show,
    crew: readCrewDesk(),
    playlist: playlistNow.map((item) => ({ id: item.id, title: item.title })),
    video: readVideo(),
  };
}

function snapshotActive() {
  if (applying) return;
  const id = readActiveId();
  if (!id) return;
  const stations = listStations();
  const next = capture(id);
  const index = stations.findIndex((item) => item.id === id);
  if (index >= 0 && JSON.stringify(stations[index]) === JSON.stringify(next)) return;
  if (index >= 0) stations[index] = next;
  else stations.unshift(next);
  writeLibrary(stations);
}

function freshStation(name: string): SavedStation {
  const details = defaultStationDetails();
  details.name = name.trim().slice(0, 80);
  details.at = Date.now();
  return {
    id: makeId(),
    details,
    show: { title: details.name || 'My Station', subtitle: '' },
    crew: emptyCrewDesk(),
    playlist: [],
    video: null,
  };
}

function install(saved: SavedStation, switched: boolean) {
  snapshotActive();
  let stations = listStations().filter((item) => item.id !== saved.id);
  stations.unshift(saved);
  writeLibrary(stations);
  applying = true;
  playlistNow = saved.playlist.map((item) => ({ ...item }));
  const previous = localStorage.getItem(ACTIVE_KEY) || '';
  try {
    localStorage.setItem(ACTIVE_KEY, saved.id);
    writeStationDetails({ ...saved.details, at: Date.now() });
    writeShowBug(saved.show);
    writeCrewDesk(saved.crew);
    writeVideo(saved.video);
  } finally {
    applying = false;
  }
  snapshotActive();
  if (switched && previous !== saved.id) noteShowSwitched(saved.id);
  window.dispatchEvent(new CustomEvent(LIBRARY_EVENT));
}

/** Keep the open station's set list with the rest of its saved show. */
export function notePlaylist(items: StationPlaylistItem[]) {
  playlistNow = items.map((item) => ({ id: item.id.slice(0, 80), title: item.title.slice(0, 160) })).filter((item) => item.id && item.title);
  snapshotActive();
}

/**
 * Remember a station that was already on this computer before the library existed.
 * Returns true when a station is open.
 */
export function prepareStations(): boolean {
  const id = readActiveId();
  const stations = listStations();
  if (id && stations.some((item) => item.id === id)) return true;
  if (id) {
    const saved = capture(id);
    stations.unshift(saved);
    writeLibrary(stations);
    return true;
  }
  const details = readStationDetails();
  const show = readShowBug();
  const named = details.name.trim() || details.producerName.trim() || (details.at > 0 ? show.title.trim() : '');
  if (!named && details.at <= 0) return false;
  const saved = capture(makeId());
  if (!saved.details.name.trim()) saved.details = { ...saved.details, name: named.slice(0, 80) };
  const next = listStations().filter((item) => item.id !== saved.id);
  next.unshift(saved);
  writeLibrary(next);
  localStorage.setItem(ACTIVE_KEY, saved.id);
  window.dispatchEvent(new CustomEvent(LIBRARY_EVENT));
  return true;
}

export function startStation(name: string, extended = true): SavedStation | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (!extended) {
    const existing = currentStation() ?? listStations()[0] ?? null;
    if (existing) {
      const renamed: SavedStation = {
        ...existing,
        details: { ...existing.details, name: trimmed.slice(0, 80), at: Date.now() },
        show: { ...existing.show, title: trimmed.slice(0, 80) },
      };
      install(renamed, false);
      return renamed;
    }
  }
  const saved = freshStation(trimmed);
  install(saved, true);
  return saved;
}

export function openStation(id: string): SavedStation | null {
  const found = listStations().find((item) => item.id === id);
  if (!found || found.id === readActiveId()) return found ?? null;
  install(found, true);
  return found;
}

subscribeStationLive(snapshotActive);
