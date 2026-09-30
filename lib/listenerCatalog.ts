import { MOCK_STATIONS } from '../constants';
import type { Station } from '../types';
import { isLocalStudioSession } from './hostBase';
import { isBundledListener } from './clientMode';
import { LOCAL_NETWORK_STATION_ID } from './localStation';

/** Online / satellite stations (public site catalog — mock until live API). */
export function satelliteStationCatalog(): Station[] {
  return MOCK_STATIONS;
}

export function isLocalNetworkStation(station: Station): boolean {
  return station.id === LOCAL_NETWORK_STATION_ID;
}

/** Listener APK + web: LAN host (when connected) plus live online stations. */
export function buildListenerHomeCatalog(localHost: Station | null): Station[] {
  const online = satelliteStationCatalog();
  if (!isBundledListener()) return online;
  if (!localHost || !isLocalStudioSession()) return online;
  return [localHost, ...online.filter((s) => s.id !== LOCAL_NETWORK_STATION_ID)];
}
