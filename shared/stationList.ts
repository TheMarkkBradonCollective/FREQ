/**
 * One station listed once, one show listed once.
 *
 * The station catalog, history, search, following, charts and Android Auto
 * browsing all receive rows from different sources (live API, saved cache,
 * Studio on WiFi, polls). These pure helpers remove duplicates at the source:
 * by station id and by channel handle (the relay key, for example `handle` or
 * `handle_2`). Different channels of the same account stay separate because
 * their relay keys differ.
 */

export interface StationLike {
  id?: string | null;
  name?: string | null;
  host?: string | null;
  relayKey?: string | null;
  isLive?: boolean;
  listeners?: number;
  listenUrl?: string | null;
  currentTrack?: string | null;
  showTitle?: string | null;
}

export interface PlayLike {
  id?: string | null;
  stationId?: string | null;
  stationName?: string | null;
  fullTitle?: string | null;
  title?: string | null;
  artist?: string | null;
  playedAt?: string | number | null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Station id key. Empty when a row has no id. */
export function stationIdKey(station: { id?: string | null }): string {
  return text(station.id).toLowerCase();
}

/** Channel handle key: relay key first (handle, handle_2, handle_3), then host. */
export function stationChannelKey(station: Pick<StationLike, 'relayKey' | 'host'>): string {
  const key = text(station.relayKey) || text(station.host);
  return key
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
}

/** Every key a station can be recognised by. */
export function stationKeys(station: StationLike): string[] {
  const keys: string[] = [];
  const id = stationIdKey(station);
  if (id) keys.push(`id:${id}`);
  const channel = stationChannelKey(station);
  if (channel) keys.push(`ch:${channel}`);
  return keys;
}

function stationScore(station: StationLike): number {
  const live = station.isLive ? 1_000_000 : 0;
  const listeners = Math.max(0, Number(station.listeners) || 0);
  const hasStream = text(station.listenUrl) ? 100 : 0;
  const hasTrack = text(station.currentTrack) || text(station.showTitle) ? 10 : 0;
  return live + Math.min(listeners, 100_000) + hasStream + hasTrack;
}

/**
 * Keep one row per station id and one row per channel handle. The first
 * position is kept; when two rows clash, the live / busier row wins.
 */
export function dedupeStations<T extends StationLike>(stations: readonly T[]): T[] {
  const out: T[] = [];
  const indexByKey = new Map<string, number>();
  for (const station of stations) {
    if (!station || typeof station !== 'object') continue;
    const keys = stationKeys(station);
    if (keys.length === 0) continue;
    let existing = -1;
    for (const key of keys) {
      const found = indexByKey.get(key);
      if (found !== undefined) {
        existing = found;
        break;
      }
    }
    if (existing < 0) {
      const index = out.length;
      out.push(station);
      for (const key of keys) indexByKey.set(key, index);
      continue;
    }
    const current = out[existing];
    if (stationScore(station) > stationScore(current)) {
      out[existing] = station;
      for (const key of stationKeys(station)) indexByKey.set(key, existing);
    }
  }
  return out;
}

/** Remove repeated channels from an owner channel list by id and relay key. */
export function dedupeChannels<T extends { id?: string | null; relayKey?: string | null; host?: string | null }>(
  channels: readonly T[],
): T[] {
  return dedupeStations(channels as unknown as StationLike[]) as unknown as T[];
}

function playKey(play: PlayLike): string {
  const id = text(play.id);
  if (id) return `id:${id}`;
  const station = text(play.stationId) || text(play.stationName).toLowerCase();
  const track = text(play.fullTitle) || `${text(play.title)}|${text(play.artist)}`.toLowerCase();
  const at = play.playedAt === undefined || play.playedAt === null ? '' : String(play.playedAt);
  return `play:${station}|${track}|${at}`;
}

/** Recent plays: one row per play id (or station + track + time). */
export function dedupePlays<T extends PlayLike>(plays: readonly T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const play of plays) {
    if (!play || typeof play !== 'object') continue;
    const key = playKey(play);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(play);
  }
  return out;
}

/** Chart tracks / stations on air lists: one row per key. */
export function dedupeBy<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const raw = keyOf(item);
    const key = raw.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** Channel history: one row per channel (id, else name), newest visit kept. */
export function dedupeChannelVisits<T extends { stationId?: string | null; stationName?: string | null; at?: number }>(
  visits: readonly T[],
): T[] {
  const byKey = new Map<string, T>();
  const out: T[] = [];
  for (const visit of visits) {
    const idKey = text(visit.stationId).toLowerCase();
    const nameKey = text(visit.stationName).toLowerCase();
    if (!idKey && !nameKey) continue;
    const idFull = idKey ? `id:${idKey}` : '';
    const nameFull = nameKey ? `name:${nameKey}` : '';
    const found = (idFull && byKey.get(idFull)) || (nameFull && byKey.get(nameFull));
    if (!found) {
      out.push(visit);
      if (idFull) byKey.set(idFull, visit);
      if (nameFull) byKey.set(nameFull, visit);
      continue;
    }
    if ((Number(visit.at) || 0) > (Number(found.at) || 0)) {
      const index = out.indexOf(found);
      if (index >= 0) out[index] = visit;
      if (idFull) byKey.set(idFull, visit);
      if (nameFull) byKey.set(nameFull, visit);
      if (text(found.stationId)) byKey.set(`id:${text(found.stationId).toLowerCase()}`, visit);
      if (text(found.stationName)) byKey.set(`name:${text(found.stationName).toLowerCase()}`, visit);
    }
  }
  out.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
  return out;
}
