/**
 * Listener presence: the player tells the FREQ relay that it is playing a
 * station. The relay expires the listener 15 seconds after the last ping, so a
 * closed tab or lost signal drops out even if no leave message arrives.
 */
import { useEffect } from 'react';
import type { Station } from '../types';
import { nativePlaybackAvailable } from '../lib/nativePlayback';
import { apiBase } from './apiClient';

const PING_MS = 5_000;

let currentListenerId = '';

/** One stable id per page load; each open player counts as one listener. */
export function getListenerId(): string {
  if (!currentListenerId) {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const random =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    currentListenerId = `l_${random}`;
  }
  return currentListenerId;
}

/** Add the listener id to a FREQ relay stream link so one player counts once. */
export function withListenerParam(raw: string): string {
  if (!raw) return raw;
  try {
    const origin = typeof window !== 'undefined' && window.location ? window.location.origin : undefined;
    const url = new URL(raw, origin);
    if (!url.pathname.includes('/api/relay/stream')) return raw;
    url.searchParams.set('listener', getListenerId());
    return url.toString();
  } catch {
    return raw;
  }
}

function sendPresence(host: string, leave: boolean): void {
  const base = apiBase();
  if (!base || !host) return;
  try {
    void fetch(`${base}/api/relay/presence?station=${encodeURIComponent(host)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: getListenerId(), ...(leave ? { leave: true } : {}) }),
      keepalive: leave,
      cache: 'no-store',
    }).catch(() => undefined);
  } catch {
    /* presence is best effort */
  }
}

/**
 * Ping presence while this player is actually playing. Pause, error, or page
 * close sends a leave message at once.
 */
export function useListenerPresence(station: Station | null | undefined, playing: boolean): void {
  // First channel uses the account handle; extra channels use their own relay key.
  const host = (station?.relayKey || station?.host || '').trim().toLowerCase();
  // In the Android APK the native player sends presence pings (also while the
  // screen is off), so the WebView must not count the same listener twice.
  const native = nativePlaybackAvailable();
  const enabled = Boolean(playing && host && host !== 'local-host' && apiBase() && !native);
  useEffect(() => {
    if (!enabled || !host) return;
    sendPresence(host, false);
    const timer = window.setInterval(() => sendPresence(host, false), PING_MS);
    const leave = () => sendPresence(host, true);
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', leave);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', leave);
      sendPresence(host, true);
    };
  }, [enabled, host]);
}
