import { isLocalStudioSession } from './hostBase';
import { isBundledListener } from './clientMode';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';

/**
 * How this listener session receives audio and show data.
 *
 * - **local** — FREQ Host Studio on your WiFi (LAN). One host PC, `/live.mp3` + `/api/live` on a private address.
 * - **satellite** — Public FREQ site (or app browsing the site). Stations belong to signed-in hosts; audio and social data use the cloud.
 */
export type FreqChannelKind = 'local' | 'satellite';

export function channelKind(): FreqChannelKind {
  return isLocalStudioSession() ? 'local' : 'satellite';
}

export function isLocalChannel(): boolean {
  return channelKind() === 'local';
}

export function isSatelliteChannel(): boolean {
  return channelKind() === 'satellite';
}

export const CHANNEL_SPECS: Record<
  FreqChannelKind,
  {
    label: string;
    shortLabel: string;
    audience: string;
    host: string;
    audio: string;
    interactions: string;
    persistence: string;
  }
> = {
  local: {
    label: 'Local channel',
    shortLabel: 'Local · WiFi',
    audience: 'Phones and laptops on the same WiFi as the host PC (EXE hosts, APK/listener reaches it on the LAN)',
    host: `FREQ Host Studio on Windows — ${BROADCAST.goOnAir} on the host PC; session is served from that machine only`,
    audio: 'Host mix from the Studio PC (`/live.mp3` on the WiFi link, e.g. port 8787)',
    interactions: 'Full listener UI for testing and preview; guest display name on the LAN',
    persistence: 'Nothing saved — chat, polls, follow, and tips reset when you leave or the host stops',
  },
  satellite: {
    label: 'Satellite channel',
    shortLabel: 'Satellite · Online',
    audience: 'Anyone on the public FREQ website or app pointed at the site',
    host: `Creators with a channel page; they go on air from FREQ Host Studio (or future encoders) into cloud stream settings`,
    audio: 'Internet stream from the host’s configured mount (Icecast / CDN), not the Studio WiFi link',
    interactions: 'Same features as local, but sign-in required for chat, follow, tips, voice line, and requests',
    persistence: 'Follows, chat history, billing, and station metadata stored in Supabase for real broadcasts',
  },
};

/** One-line hint for the listener shell header. */
export function channelKindHint(): string {
  const kind = channelKind();
  if (kind === 'local') {
    return 'Local channel — same-room WiFi test. Nothing is saved to the cloud.';
  }
  if (isBundledListener()) {
    return `${CATALOG.onAirOnline} stations from the public site, plus optional FREQ Host Studio on your Wi‑Fi for local ${BROADCAST.preview.toLowerCase()}.`;
  }
  return 'Satellite channel — online stations from the FREQ community. Sign in to interact.';
}
