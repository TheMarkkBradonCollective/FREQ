/**
 * Shared shapes for channels and the live Studio breakdown shown on the
 * station About tab. Used by the API, the website and FREQ Studio.
 */

export const MAX_CHANNELS = 3;

export type DeckBreakdown = {
  title: string;
  artist: string;
  playing: boolean;
  elapsedSec: number;
  durationSec: number;
  timeLeftSec: number;
  bpm: number;
  key: string;
};

export type LiveBreakdown = {
  controller: string;
  controllerConnected: boolean;
  djName: string;
  listenNow: string;
  decks: { A: DeckBreakdown; B: DeckBreakdown };
  showStartedAt: string | null;
  peakListeners: number;
  updatedAt: string;
};

export type StationChannel = {
  id: string;
  name: string;
  host: string;
  genre: string;
  description: string;
  relayKey: string;
  channelSlot: number;
  isLive: boolean;
  selected: boolean;
  listeners: number;
  currentTrack: string | null;
  artworkUrl: string | null;
  updatedAt: string | null;
};

export type ChannelList = {
  channels: StationChannel[];
  activeChannelId: string | null;
  maxChannels: number;
};

export function emptyDeck(): DeckBreakdown {
  return { title: '', artist: '', playing: false, elapsedSec: 0, durationSec: 0, timeLeftSec: 0, bpm: 0, key: '' };
}

export function emptyLiveBreakdown(): LiveBreakdown {
  return {
    controller: '',
    controllerConnected: false,
    djName: '',
    listenNow: '',
    decks: { A: emptyDeck(), B: emptyDeck() },
    showStartedAt: null,
    peakListeners: 0,
    updatedAt: new Date(0).toISOString(),
  };
}

function txt(value: unknown, max = 120): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function num(value: unknown, max = 100_000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(Math.min(n, max) * 100) / 100;
}

function deckOf(raw: unknown): DeckBreakdown {
  const body = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const durationSec = num(body.durationSec);
  const elapsedSec = num(body.elapsedSec);
  const computedLeft = durationSec > 0 ? Math.max(0, durationSec - elapsedSec) : 0;
  return {
    title: txt(body.title, 140),
    artist: txt(body.artist, 100),
    playing: Boolean(body.playing),
    elapsedSec,
    durationSec,
    timeLeftSec: 'timeLeftSec' in body ? num(body.timeLeftSec) : computedLeft,
    bpm: num(body.bpm, 400),
    key: txt(body.key, 24),
  };
}

/** Sanitise a breakdown from Studio or the database before storing or showing it. */
export function normalizeLiveBreakdown(raw: unknown): LiveBreakdown {
  const base = emptyLiveBreakdown();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Record<string, unknown>;
  const decks = body.decks && typeof body.decks === 'object' ? (body.decks as Record<string, unknown>) : {};
  let showStartedAt: string | null = null;
  if (typeof body.showStartedAt === 'string' && Number.isFinite(Date.parse(body.showStartedAt))) {
    showStartedAt = new Date(body.showStartedAt).toISOString();
  }
  return {
    controller: txt(body.controller, 100),
    controllerConnected: Boolean(body.controllerConnected),
    djName: txt(body.djName, 80),
    listenNow: txt(body.listenNow, 160),
    decks: { A: deckOf(decks.A), B: deckOf(decks.B) },
    showStartedAt,
    peakListeners: Math.floor(num(body.peakListeners, 1_000_000)),
    updatedAt: typeof body.updatedAt === 'string' && Number.isFinite(Date.parse(body.updatedAt))
      ? new Date(body.updatedAt).toISOString()
      : base.updatedAt,
  };
}

/** Relay/DO key for a channel slot: first channel uses the account handle. */
export function channelRelayKey(handle: string, slot: number): string {
  const clean = handle.trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9_]/g, '').slice(0, 40) || 'station';
  return slot <= 1 ? clean : `${clean}_${slot}`;
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}
