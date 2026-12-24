import { useEffect, useState } from 'react';
import { nativeNetworkOnline, subscribeNativeNetwork } from './nativePlayback';

/** True while the phone or browser reports a usable network connection. */
export function readOnline(): boolean {
  const native = nativeNetworkOnline();
  if (native !== null) return native;
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(readOnline);
  useEffect(() => {
    const sync = () => setOnline(readOnline());
    const up = () => {
      const native = nativeNetworkOnline();
      setOnline(native === null ? true : native);
    };
    const down = () => {
      const native = nativeNetworkOnline();
      setOnline(native === null ? false : native);
    };
    const stopNative = subscribeNativeNetwork((value) => setOnline(value));
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    sync();
    return () => {
      stopNative();
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}
