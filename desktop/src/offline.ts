import { useEffect, useState } from 'react';

const CACHE_PREFIX = 'freq.cache.';

/** True when the computer has a network route. The DJ desk never needs this. */
export function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/** React state for online/offline. Updates on the browser online and offline events. */
export function useOnline(): boolean {
  const [online, setOnline] = useState(isOnline);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export type CachedValue<T> = { at: number; value: T };

export function writeCache<T>(key: string, value: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), value } satisfies CachedValue<T>));
  } catch {
    /* storage full or private mode */
  }
}

export function readCache<T>(key: string): CachedValue<T> | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedValue<T>;
    if (!parsed || typeof parsed.at !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function removeCache(key: string): void {
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
  } catch {
    /* private mode */
  }
}

/** Short status line for a failed network action. */
export function offlineMessage(what: string): string {
  return `You are offline. ${what} needs internet. FREQ will use the last saved copy until you reconnect.`;
}

/** True for fetch failures caused by no network route. */
export function isNetworkError(error: unknown): boolean {
  if (!isOnline()) return true;
  if (error instanceof TypeError) return true;
  const text = error instanceof Error ? error.message : String(error);
  return /failed to fetch|networkerror|network request failed|load failed|offline/i.test(text);
}
