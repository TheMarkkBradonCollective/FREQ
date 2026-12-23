import { useEffect, useState } from 'react';
import { LIGHTS_EVENT, readLightsOn } from '../dj/lights';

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
