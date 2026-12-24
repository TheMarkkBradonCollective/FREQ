import type { Station } from '../types';
import { dedupeStations } from '../shared/stationList';
import { isLocalStudioSession } from './hostBase';
import { isBundledListener } from './clientMode';
import { LOCAL_NETWORK_STATION_ID } from './localStation';

export function isLocalNetworkStation(station: Station): boolean {
  return station.id === LOCAL_NETWORK_STATION_ID;
}

/** Listener APK + web: LAN host (when connected) plus stations loaded from the FREQ API, one row each. */
export function buildListenerHomeCatalog(localHost: Station | null, online: Station[]): Station[] {
  const uniqueOnline = dedupeStations<Station>(online);
  if (!isBundledListener()) return uniqueOnline;
  if (!localHost || !isLocalStudioSession()) return uniqueOnline;
  return dedupeStations<Station>([localHost, ...uniqueOnline.filter((station) => station.id !== LOCAL_NETWORK_STATION_ID)]);
}
