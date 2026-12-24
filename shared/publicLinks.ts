/**
 * Public station links and address safety.
 * The public site must never expose a private, local or bare IP address.
 * Public stream links always use our own public relay origin.
 */

export const PUBLIC_SITE_URL = 'https://freq.themarkkbrandoncollective.workers.dev';

function cleanHost(hostname: string): string {
  return hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
}

/** True for localhost, mDNS names and private LAN ranges. */
export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = cleanHost(hostname);
  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  if (host === '0.0.0.0' || host === '127.0.0.1' || host.startsWith('127.')) return true;
  if (host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan')) return true;
  return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

/** True for any bare IPv4 or IPv6 address, public or private. */
export function isBareIpAddress(hostname: string): boolean {
  const host = cleanHost(hostname);
  if (!host) return false;
  if (host.includes(':')) {
    return /^[0-9a-f:.%]+$/i.test(host);
  }
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255);
}

/** Host WebView uses for the files inside the APK. Never a public address. */
export const APP_ASSET_HOST = 'appassets.androidplatform.net';

/** A host we may show publicly: not local/private, not a bare IP, not the APK asset host. */
export function isPublicHost(hostname: string): boolean {
  const host = cleanHost(hostname);
  if (!host) return false;
  if (host === APP_ASSET_HOST) return false;
  return !isPrivateOrLocalHost(host) && !isBareIpAddress(host);
}

/**
 * Our public site origin. A LAN, localhost or bare IP origin falls back to
 * the public FREQ site so share links never contain a host address.
 */
export function publicOrigin(origin?: string | null): string {
  const raw = (origin || '').trim();
  if (raw) {
    try {
      const url = new URL(raw);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && isPublicHost(url.hostname)) {
        return url.origin;
      }
    } catch {
      /* fall back to the public site */
    }
  }
  return PUBLIC_SITE_URL;
}

/** Public relay stream URL for a station handle on our public origin. */
export function publicRelayStreamUrl(base: string, relayKey: string): string {
  const key = relayKey.trim().toLowerCase();
  if (!key) return '';
  return `${publicOrigin(base)}/api/relay/stream?station=${encodeURIComponent(key)}`;
}

/** A stored public stream URL that is safe to show. Private, local or bare IP links are dropped. */
export function safeStoredStreamUrl(raw: string | null | undefined, base?: string | null): string {
  const value = (raw || '').trim();
  if (!value) return '';
  try {
    const url = new URL(value, publicOrigin(base));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!isPublicHost(url.hostname)) return '';
    if (publicOrigin(base).startsWith('https:') && url.protocol === 'http:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

/**
 * The public stream address for a station. Uses our relay path on our public
 * domain when a relay key exists; otherwise keeps only a safe public URL.
 */
export function publicStreamUrl(
  stored: string | null | undefined,
  base: string | null | undefined,
  relayKey?: string | null,
): string {
  const key = (relayKey || '').trim().toLowerCase();
  if (key) return publicRelayStreamUrl(base || PUBLIC_SITE_URL, key);
  return safeStoredStreamUrl(stored, base);
}

/** Public station page share link on our public domain. */
export function publicStationShareUrl(stationId?: string | null, origin?: string | null): string {
  const base = publicOrigin(origin);
  const id = (stationId || '').trim();
  return id ? `${base}/?station=${encodeURIComponent(id)}` : `${base}/`;
}
