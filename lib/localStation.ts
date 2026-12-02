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
    genre: partial?.genre ?? 'Local station',
    isLive: partial?.isLive ?? false,
    phase: partial?.phase,
    avatarUrl: partial?.avatarUrl ?? stationThumb('Local Network'),
    description:
      partial?.description ??
      `Listen to this station from FREQ Producer Studio. The radio stream starts when the producer goes on air.`,
    currentTrack: partial?.currentTrack,
    crew: partial?.crew,
    shown: partial?.shown,
  };
}
