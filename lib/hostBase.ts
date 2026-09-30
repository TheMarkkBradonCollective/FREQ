const KEY = 'freq_host';

function normalize(raw: string): string {
  let value = raw.trim().replace(/\/+$/, '');
  if (!value) return '';
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return '';
  }
}

export function getStoredHost(): string {
  try {
    return normalize(localStorage.getItem(KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveHost(raw: string): string {
  const host = normalize(raw);
  try {
    if (host) localStorage.setItem(KEY, host);
    else localStorage.removeItem(KEY);
  } catch {
    /* storage can be unavailable in private modes */
  }
  return host;
}

/** True when this page itself is served by a FREQ Studio (same origin has /live.mp3). */
export function servedByHost(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname } = window.location;
  if (protocol !== 'http:' && protocol !== 'https:') return false;
  return hostname !== 'appassets.androidplatform.net';
}

/** Base URL for /live.mp3 and /api/live. Empty string means same origin. */
export function hostBase(): string {
  return getStoredHost();
}

export function hostAvailable(): boolean {
  return Boolean(getStoredHost()) || servedByHost();
}
