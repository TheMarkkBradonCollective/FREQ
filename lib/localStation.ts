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
    videoEnabled: partial?.videoEnabled,
    avatarUrl: partial?.avatarUrl ?? stationThumb('Local Network'),
    description:
      partial?.description ??
      `Watch this station from FREQ Producer Studio. Pre-stream is static until the producer goes on air.`,
    currentTrack: partial?.currentTrack,
    crew: partial?.crew,
    shown: partial?.shown,
    clips: partial?.clips,
  };
}
