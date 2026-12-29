import { fetchStationStats } from '../services/socialService';
import { fetchStationChat } from '../services/cohostService';

const warmed = new Set<string>();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Warm the station page data on hover or keyboard focus: stats and chat load
 * once per visit, so opening the station feels instant. Failures are silent.
 */
export function prefetchStationPage(stationId: string): void {
  if (!UUID_RE.test(stationId) || warmed.has(stationId)) return;
  warmed.add(stationId);
  void fetchStationStats(stationId, false).catch(() => undefined);
  void fetchStationChat(stationId).catch(() => undefined);
}
