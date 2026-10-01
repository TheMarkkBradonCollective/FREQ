import { useEffect, useState } from 'react';
import type { Station } from '../types';
import { isLocalStudioSession } from './hostBase';
import { createLocalNetworkStation } from './localStation';
import { fetchStudioInfo, localStationFromStudio } from './studioDiscovery';

const POLL_MS = 4000;

/** Polls the host PC on the LAN for live state (EXE WiFi share). */
export function useLocalNetworkStation(enabled: boolean): Station | null {
  const [station, setStation] = useState<Station | null>(() =>
    enabled && isLocalStudioSession() ? createLocalNetworkStation() : null,
  );

  useEffect(() => {
    if (!enabled) {
      setStation(null);
      return;
    }

    let active = true;
    const tick = async () => {
      if (!isLocalStudioSession()) {
        if (active) setStation(null);
        return;
      }
      const info = await fetchStudioInfo();
      if (!active) return;
      setStation(localStationFromStudio(info) ?? null);
    };

    void tick();
    const interval = setInterval(() => void tick(), POLL_MS);
    const onHostChange = () => void tick();
    window.addEventListener('freq:host-changed', onHostChange);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener('freq:host-changed', onHostChange);
    };
  }, [enabled]);

  return station;
}
