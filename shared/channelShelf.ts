/**
 * FREQ 3D channel shelf: pure logic shared by the listener website and tests.
 * It keeps the shelf honest (only real stations, only real live dots), caps
 * rendered cards, and computes the cover-flow positions and snapping without
 * touching audio playback.
 */

export type ShelfFilterId = 'live' | 'genres' | 'trending' | 'recommended' | 'following';

export const SHELF_FILTERS: ReadonlyArray<{ id: ShelfFilterId; label: string }> = [
  { id: 'live', label: 'Live now' },
  { id: 'genres', label: 'Genres' },
  { id: 'trending', label: 'Trending' },
  { id: 'recommended', label: 'Recommended' },
  { id: 'following', label: 'Following' },
];

export const MAX_SHELF_CARDS = 24;
export const SHELF_LIST_CAP = 60;
export const SHELF_FULL_NEIGHBOURS = 2;
export const SHELF_LITE_NEIGHBOURS = 1;

export interface ShelfStation {
  id: string;
  name: string;
  host?: string;
  genre?: string;
  isLive: boolean;
  listeners?: number;
  phase?: string;
  description?: string;
  currentTrack?: string;
  artworkUrl?: string;
  avatarUrl?: string;
  onAirName?: string | null;
  driverName?: string | null;
}

export interface ShelfFilterOptions {
  genre?: string | null;
  followedIds?: Iterable<string>;
  signedIn?: boolean;
}

export type ShelfMode = 'flat' | 'lite' | 'full';

export interface ShelfPerformance {
  mode: ShelfMode;
  maxNeighbours: number;
  reflection: boolean;
  parallax: boolean;
  maxCards: number;
}

export interface ShelfCardTransform {
  x: number;
  y: number;
  z: number;
  rotateY: number;
  scale: number;
  opacity: number;
  zIndex: number;
}

/** True only when the station is really on air. Never infer live from listeners or old phase text. */
export function isStationOnAir(station: Pick<ShelfStation, 'isLive'> | null | undefined): boolean {
  return station?.isLive === true;
}

/** Live state shown on a card. Offline stations get a quiet label and no live dot. */
export function shelfCardState(station: Pick<ShelfStation, 'isLive'>): { live: boolean; label: string; dot: boolean } {
  const live = isStationOnAir(station);
  return live ? { live: true, label: 'Live now', dot: true } : { live: false, label: 'Offline', dot: false };
}

export function shelfHostLabel(station: Pick<ShelfStation, 'host' | 'onAirName' | 'driverName'>): string {
  const onAir = String(station.onAirName || station.driverName || '').trim();
  if (onAir) return onAir;
  const host = String(station.host || '').trim().replace(/^@+/, '');
  return host ? `@${host}` : 'FREQ host';
}

function compactListeners(value: number): string {
  const n = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(n);
}

export function shelfListenerLabel(station: Pick<ShelfStation, 'isLive' | 'listeners'>): string {
  if (!isStationOnAir(station)) return 'Offline';
  const count = Math.max(0, Number(station.listeners) || 0);
  return `${compactListeners(count)} ${count === 1 ? 'listener' : 'listeners'}`;
}

function splitGenres(genre: unknown): string[] {
  return String(genre ?? '')
    .split(/[\/,|]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Unique genre tokens from the real station list, sorted for a calm filter row. */
export function shelfGenres(stations: ReadonlyArray<Pick<ShelfStation, 'genre'>>): string[] {
  const seen = new Map<string, string>();
  for (const station of stations) {
    for (const genre of splitGenres(station.genre)) {
      const key = genre.toLowerCase();
      if (!seen.has(key)) seen.set(key, genre);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function stationMatchesGenre(station: Pick<ShelfStation, 'genre' | 'name'>, genre: string | null | undefined): boolean {
  const wanted = String(genre ?? '').trim().toLowerCase();
  if (!wanted) return true;
  const tokens = splitGenres(station.genre).map((token) => token.toLowerCase());
  if (tokens.some((token) => token === wanted || token.includes(wanted) || wanted.includes(token))) return true;
  return `${station.genre || ''} ${station.name || ''}`.toLowerCase().includes(wanted);
}

function uniqueStations<T extends Pick<ShelfStation, 'id'>>(stations: ReadonlyArray<T>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const station of stations) {
    if (!station || typeof station.id !== 'string' || seen.has(station.id)) continue;
    seen.add(station.id);
    out.push(station);
  }
  return out;
}

function listenersOf(station: Pick<ShelfStation, 'listeners'>): number {
  return Number.isFinite(Number(station.listeners)) ? Math.max(0, Number(station.listeners)) : 0;
}

function byLiveThenListeners(a: ShelfStation, b: ShelfStation): number {
  return Number(isStationOnAir(b)) - Number(isStationOnAir(a)) || listenersOf(b) - listenersOf(a) || a.name.localeCompare(b.name);
}

/** Filter and sort real stations for the shelf. No fake placeholder stations are ever made here. */
export function filterShelfStations<T extends ShelfStation>(
  stations: ReadonlyArray<T>,
  filter: ShelfFilterId,
  options: ShelfFilterOptions = {},
): T[] {
  const all = uniqueStations(stations);
  const live = all.filter(isStationOnAir);
  const followed = new Set<string>(options.followedIds ? Array.from(options.followedIds) : []);

  if (filter === 'live') {
    return live.slice().sort((a, b) => listenersOf(b) - listenersOf(a) || a.name.localeCompare(b.name));
  }

  if (filter === 'genres') {
    const genre = String(options.genre ?? '').trim();
    const matched = genre ? all.filter((station) => stationMatchesGenre(station, genre)) : all;
    return matched.slice().sort(byLiveThenListeners);
  }

  if (filter === 'trending') {
    return live.slice().sort((a, b) => listenersOf(b) - listenersOf(a) || a.name.localeCompare(b.name));
  }

  if (filter === 'recommended') {
    const followedGenres = new Set<string>();
    for (const station of all) {
      if (!followed.has(station.id)) continue;
      for (const token of splitGenres(station.genre)) followedGenres.add(token.toLowerCase());
    }
    const score = (station: T) => {
      const genres = splitGenres(station.genre).map((token) => token.toLowerCase());
      const genreMatch = genres.some((token) => followedGenres.has(token)) ? 1 : 0;
      return (
        (isStationOnAir(station) ? 1_000_000 : 0) +
        genreMatch * 10_000 +
        (followed.has(station.id) ? 5_000 : 0) +
        listenersOf(station)
      );
    };
    return all.slice().sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  }

  // following: only stations the listener follows. Signed-out listeners follow nothing.
  if (options.signedIn === false) return [];
  return all.filter((station) => followed.has(station.id)).sort(byLiveThenListeners);
}

// ------------------------------------------------------------------ snapping and 3D math

export function shelfCardLimit(count: number, maxCards = MAX_SHELF_CARDS): number {
  const total = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  const cap = Math.max(0, Math.floor(Number.isFinite(maxCards) ? maxCards : MAX_SHELF_CARDS));
  return Math.min(total, cap);
}

export function clampShelfPosition(position: number, count: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (!Number.isFinite(position)) return 0;
  return Math.min(count - 1, Math.max(0, position));
}

export function clampShelfIndex(index: number, count: number): number {
  return clampShelfIndexRound(index, count);
}

function clampShelfIndexRound(index: number, count: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(index)));
}

/** Snap a fractional shelf position to the nearest real card index. */
export function snapShelfIndex(rawPosition: number, count: number): number {
  return clampShelfIndexRound(rawPosition, count);
}

/** Move one card left/right without leaving the shelf. */
export function stepShelfIndex(index: number, delta: number, count: number): number {
  const base = clampShelfIndexRound(index, count);
  const amount = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return clampShelfIndexRound(base + amount, count);
}

/**
 * Pick the card to settle on after a drag or swipe. Velocity is in cards per
 * second; a quick fling carries to the next card, a slow drag snaps to nearest.
 */
export function settleShelfIndex(position: number, count: number, velocity = 0): number {
  if (!Number.isFinite(count) || count <= 1) return 0;
  const bounded = clampShelfPosition(position, count);
  const speed = Math.max(-6, Math.min(6, Number.isFinite(velocity) ? velocity : 0));
  return clampShelfIndexRound(bounded + speed * 0.16, count);
}

/** Neighbour indices around the centre, used to keep DOM cards low. */
export function visibleShelfIndices(centerIndex: number, count: number, maxNeighbours = SHELF_FULL_NEIGHBOURS): number[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const center = clampShelfIndexRound(centerIndex, count);
  const neighbours = Math.max(0, Math.min(4, Math.floor(Number.isFinite(maxNeighbours) ? maxNeighbours : SHELF_FULL_NEIGHBOURS)));
  const start = Math.max(0, center - neighbours);
  const end = Math.min(count - 1, center + neighbours);
  const out: number[] = [];
  for (let i = start; i <= end; i += 1) out.push(i);
  return out;
}

/** A window of at most maxCards indices around the centre. */
export function shelfRenderWindow(
  centerIndex: number,
  count: number,
  maxCards = MAX_SHELF_CARDS,
): { start: number; end: number; indices: number[] } {
  const total = shelfCardLimit(count, maxCards);
  if (total <= 0) return { start: 0, end: -1, indices: [] };
  const center = clampShelfIndexRound(centerIndex, count);
  let start = Math.max(0, center - Math.floor(total / 2));
  let end = Math.min(count, start + total);
  start = Math.max(0, end - total);
  end = start + total;
  const indices: number[] = [];
  for (let i = start; i < end; i += 1) indices.push(i);
  return { start, end, indices };
}

/** Flat mode for reduced motion; lite for slow devices; full for capable screens. */
export function shelfPerformance(input: { reducedMotion?: boolean; slowDevice?: boolean } = {}): ShelfPerformance {
  if (input.reducedMotion) {
    return { mode: 'flat', maxNeighbours: 0, reflection: false, parallax: false, maxCards: 0 };
  }
  if (input.slowDevice) {
    return { mode: 'lite', maxNeighbours: SHELF_LITE_NEIGHBOURS, reflection: false, parallax: false, maxCards: 12 };
  }
  return {
    mode: 'full',
    maxNeighbours: SHELF_FULL_NEIGHBOURS,
    reflection: true,
    parallax: true,
    maxCards: MAX_SHELF_CARDS,
  };
}

/**
 * Position one card relative to the current continuous shelf position.
 * Offset 0 is the big, straight centre card; neighbours angle away and sit
 * deeper. Flat mode removes depth and rotation for the calm list fallback.
 */
export function shelfCardTransform(
  offset: number,
  options: { mode?: ShelfMode; cardWidth?: number } = {},
): ShelfCardTransform {
  const mode = options.mode ?? 'full';
  const cardWidth = Math.max(120, Number.isFinite(options.cardWidth) ? Number(options.cardWidth) : 248);
  const raw = Number.isFinite(offset) ? offset : 0;
  if (mode === 'flat') {
    return { x: raw * cardWidth * 0.9, y: 0, z: 0, rotateY: 0, scale: 1, opacity: 1, zIndex: 0 };
  }
  const abs = Math.abs(raw);
  const sign = Math.sign(raw);
  const depth = Math.min(abs, 4);
  return {
    x: raw * cardWidth * 0.58,
    y: depth * 4,
    z: depth === 0 ? 0 : -depth * 88,
    rotateY: sign === 0 ? 0 : -sign * Math.min(44, 20 + depth * 11),
    scale: Math.max(0.56, 1 - depth * 0.15),
    opacity: abs <= 2 ? 1 - Math.max(0, abs - 0.4) * 0.18 : Math.max(0.12, 0.62 - (abs - 2) * 0.25),
    zIndex: Math.round(100 - depth * 10),
  };
}
