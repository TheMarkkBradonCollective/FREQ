import type { Station } from '../types';
import { stationThumb } from './stationArt';

/** Station card for EXE → APK / LAN preview (shown alongside satellite catalog in the listener app). */
export const LOCAL_NETWORK_STATION_ID = 'local-network-host';

export function createLocalNetworkStation(partial?: Partial<Station>): Station {
  return {
    id: LOCAL_NETWORK_STATION_ID,
    name: partial?.name ?? 'Studio on your network',
    host: partial?.host ?? 'local-host',
    listeners: partial?.listeners ?? 0,
    genre: partial?.genre ?? 'Local · WiFi preview',
    isLive: partial?.isLive ?? true,
    avatarUrl: partial?.avatarUrl ?? stationThumb('Local Network'),
    description:
      partial?.description ??
      'Live mix from FREQ Host Studio on this Wi‑Fi. For testing, practice, and preview — not listed on the public internet.',
    currentTrack: partial?.currentTrack,
    crew: partial?.crew,
    shown: partial?.shown,
    clips: partial?.clips,
  };
}
