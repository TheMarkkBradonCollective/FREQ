/**
 * Listener channel history: only the channel, who was on air and when.
 * No track names are stored or shown. Shared by the site and Node tests.
 */

export type ChannelVisit = {
  stationId: string;
  stationName: string;
  hostName: string;
  at: number;
};

export type ChannelVisitSource = {
  id?: string;
  name?: string;
  host?: string | null;
  driverName?: string | null;
  /** Channel team on-air name: deck holders, or the channel name when no one holds a deck. */
  onAirName?: string | null;
  liveBreakdown?: { djName?: string | null } | null;
};

function clean(value: unknown, max = 120): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** The DJ or host on air for a station right now, or '' when unknown. */
export function visitHostName(source: ChannelVisitSource): string {
  if (typeof source.onAirName === 'string' && source.onAirName.trim()) {
    const onAir = clean(source.onAirName, 80);
    // When no one holds a deck the API falls back to the channel name.
    return onAir.toLowerCase() === clean(source.name, 120).toLowerCase() ? '' : onAir;
  }
  const driver = clean(source.driverName, 80);
  if (driver) return driver;
  const dj = clean(source.liveBreakdown?.djName, 80);
  if (dj) return dj;
  const handle = clean(source.host, 60);
  return handle ? (handle.startsWith('@') ? handle : `@${handle}`) : '';
}

/** Build one channel visit record. Track fields are never copied. */
export function makeChannelVisit(source: ChannelVisitSource, at: number = Date.now()): ChannelVisit | null {
  const stationName = clean(source.name, 120);
  if (!stationName || !Number.isFinite(at)) return null;
  const stationId = clean(source.id, 80);
  return {
    stationId,
    stationName,
    hostName: visitHostName(source),
    at: Math.floor(at),
  };
}

/** Keep only the four history fields from a stored object. */
export function normalizeChannelVisit(raw: unknown): ChannelVisit | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  const at = Number(body.at);
  return makeChannelVisit(
    {
      id: typeof body.stationId === 'string' ? body.stationId : '',
      name: typeof body.stationName === 'string' ? body.stationName : '',
      driverName: typeof body.hostName === 'string' ? body.hostName : '',
    },
    at,
  );
}

/**
 * Sanitize a stored list, list each channel once with its newest visit, and
 * sort newest first. A channel is the same channel by station id, or by name
 * when old rows have no id.
 */
export function normalizeChannelHistory(raw: unknown, limit = 150): ChannelVisit[] {
  if (!Array.isArray(raw)) return [];
  const rows: ChannelVisit[] = [];
  const byKey = new Map<string, number>();
  for (const item of raw) {
    const visit = normalizeChannelVisit(item);
    if (!visit) continue;
    const idKey = visit.stationId ? `id:${visit.stationId.toLowerCase()}` : '';
    const nameKey = `name:${visit.stationName.toLowerCase()}`;
    const found = (idKey ? byKey.get(idKey) : undefined) ?? byKey.get(nameKey);
    if (found === undefined) {
      const index = rows.length;
      rows.push(visit);
      if (idKey) byKey.set(idKey, index);
      byKey.set(nameKey, index);
      continue;
    }
    if (visit.at > rows[found].at) {
      rows[found] = visit;
      if (idKey) byKey.set(idKey, found);
      byKey.set(nameKey, found);
    }
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}

/** Add a visit, skipping a repeat of the same channel within the dedupe window. */
export function addChannelVisit(
  list: ChannelVisit[],
  visit: ChannelVisit,
  options: { now?: number; dedupeMs?: number } = {},
): ChannelVisit[] {
  const now = options.now ?? visit.at;
  const dedupeMs = options.dedupeMs ?? 60_000;
  const last = list[0];
  if (last && last.stationId === visit.stationId && Math.abs(now - last.at) <= dedupeMs) return list;
  return [visit, ...list].slice(0, 200);
}

export function timeAgoText(at: number, now: number = Date.now()): string {
  const sec = Math.max(0, Math.floor((now - at) / 1000));
  if (!Number.isFinite(at) || sec < 45) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} hr ago`;
  if (sec < 86400 * 7) return `${Math.floor(sec / 86400)} d ago`;
  return new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** One plain line, for example "TheFrequency · DJ Markk · 1 hr ago". */
export function formatChannelVisit(visit: ChannelVisit, now: number = Date.now()): string {
  const parts = [visit.stationName];
  if (visit.hostName) parts.push(visit.hostName);
  parts.push(timeAgoText(visit.at, now));
  return parts.join(' · ');
}
