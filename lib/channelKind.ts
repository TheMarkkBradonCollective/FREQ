import { isLocalStudioSession } from './hostBase';
import { isBundledListener } from './clientMode';
import { CATALOG } from '../shared/broadcastLanguage';

/**
 * How this listener session receives audio and show data.
 *
 * - **local** — FREQ Producer Studio on your WiFi (LAN). One station, `/live.mp3` when on air.
 * - **satellite** — Public FREQ site (or app browsing the site). Stations belong to signed-in producers.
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
    audience: 'Anyone with the station link, on the web or in FREQ Listener',
    host: `FREQ Studio — the host starts the stream; the station link is served from that computer`,
    audio: 'Static in pre-stream. The real stream (`/live.mp3`) after the host starts it in FREQ Studio.',
    interactions: 'Anyone can listen. Registered listeners can comment. Pre-stream comments are not pushed.',
    persistence: 'The show is saved on the producer’s station. Pre-stream comments stay on the station page.',
  },
  satellite: {
    label: 'Satellite channel',
    shortLabel: 'Satellite · Online',
    audience: 'Anyone on the public FREQ website or FREQ Listener',
    host: `Approved hosts with a station page start the stream from FREQ Studio.`,
    audio: 'Internet stream from the host’s mount after they start it in FREQ Studio. Pre-stream is static.',
    interactions: 'Anyone can listen. Registered listeners can comment.',
    persistence: 'Follows, billing, and station metadata stored for the station.',
  },
};

/** One-line hint for the listener shell header. */
export function channelKindHint(): string {
  const kind = channelKind();
  if (kind === 'local') {
    return 'Local channel — same-room WiFi test. Nothing is saved to the cloud.';
  }
  if (isBundledListener()) {
    return `${CATALOG.onAirOnline} stations from the public site, plus a station link from FREQ Producer Studio.`;
  }
  return 'Satellite channel — online stations from the FREQ community. Sign in to interact.';
}
