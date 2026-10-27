import type { Station } from '../types';
import { isLocalStudioSession } from './hostBase';
import { isBundledListener } from './clientMode';
import { LOCAL_NETWORK_STATION_ID } from './localStation';

export function isLocalNetworkStation(station: Station): boolean {
  return station.id === LOCAL_NETWORK_STATION_ID;
}

/** Listener APK + web: LAN host (when connected) plus stations loaded from the FREQ API. */
export function buildListenerHomeCatalog(localHost: Station | null, online: Station[]): Station[] {
  if (!isBundledListener()) return online;
  if (!localHost || !isLocalStudioSession()) return online;
  return [localHost, ...online.filter((station) => station.id !== LOCAL_NETWORK_STATION_ID)];
}
