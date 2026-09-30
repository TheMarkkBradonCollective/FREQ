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
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('freq:host-changed'));
  }
  return host;
}

/** LAN / loopback — typical FREQ Host Studio WiFi share addresses. */
export function isPrivateNetworkHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true;
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(hostname);
}

/**
 * Listener UI is being served from FREQ Host Studio on the LAN (WiFi share link).
 * APK loads `http://<host-pc>:8787` or phones open the same link in a browser.
 */
export function servedByStudioWifi(): boolean {
  if (typeof window === 'undefined') return false;
  const { protocol, hostname } = window.location;
  if (protocol !== 'http:' && protocol !== 'https:') return false;
  if (hostname === 'appassets.androidplatform.net') return false;
  return isPrivateNetworkHost(hostname);
}

/** Connected to a host PC (saved address or this page is Studio WiFi). */
export function isLocalStudioSession(): boolean {
  return Boolean(getStoredHost()) || servedByStudioWifi();
}

/**
 * Base URL for /live.mp3 and /api/live.
 * Empty string = same origin (Studio WiFi page in the phone browser).
 */
export function studioApiBase(): string {
  const stored = getStoredHost();
  if (stored) return stored;
  if (servedByStudioWifi()) return '';
  return '';
}

export function hostAvailable(): boolean {
  return isLocalStudioSession();
}

/** @deprecated use studioApiBase / isLocalStudioSession */
export function hostBase(): string {
  return studioApiBase();
}

export function servedByHost(): boolean {
  return servedByStudioWifi();
}
