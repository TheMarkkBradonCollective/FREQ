import { useEffect, useState } from 'react';
import { LIGHTS_EVENT, readLightsLevel, readLightsOn, type LightsLevel } from '../dj/lights';

/** React state for the "RGB lights on the DJ desk" setting. */
export function useLightsOn(): boolean {
  const [on, setOn] = useState(readLightsOn);
  useEffect(() => {
    const sync = () => setOn(readLightsOn());
    window.addEventListener(LIGHTS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(LIGHTS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return on;
}

/** React state for the Desk lights level: Soft (default) or Bright. */
export function useLightsLevel(): LightsLevel {
  const [level, setLevel] = useState(readLightsLevel);
  useEffect(() => {
    const sync = () => setLevel(readLightsLevel());
    window.addEventListener(LIGHTS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(LIGHTS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return level;
}
