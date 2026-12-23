import type { DeckBreakdown, LiveBreakdown } from '../../shared/liveBreakdown';
import type { DeckId, XfAssign } from './studioEngine';

export type BreakdownDeckInput = {
  title: string;
  trackId: string | null;
  bpm: number;
  key: string;
  keyName: string;
};

export type StudioBreakdownInput = {
  decks: Record<DeckId, BreakdownDeckInput>;
  activeDecks: DeckId[];
  position: (id: DeckId) => { time: number; duration: number; playing: boolean };
  trackArtist: (trackId: string | null) => string;
  fader: Record<DeckId, number>;
  assign: Record<DeckId, XfAssign>;
  cross: number;
  micOn: boolean;
  controller: string;
  controllerConnected: boolean;
  djName: string;
  showStartedAt: number | null;
  peakListeners: number;
  now?: number;
};

export type BuiltBreakdown = {
  breakdown: LiveBreakdown;
  currentTrack: string;
  activity: string;
};

function cleanTitle(value: string): string {
  const text = value.trim();
  return text && text !== 'Empty' ? text : '';
}

function round(value: number, places = 2): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  const factor = 10 ** places;
  return Math.round(n * factor) / factor;
}

function trackLine(deck: { title: string; artist: string }): string {
  if (!deck.title) return '';
  return deck.artist ? `${deck.artist} - ${deck.title}` : deck.title;
}

export function crossGain(assign: XfAssign, cross: number): number {
  const x = Math.min(1, Math.max(0, Number(cross) || 0));
  if (assign === 'A') return 1 - x;
  if (assign === 'B') return x;
  return 1;
}

function deckOf(input: StudioBreakdownInput, id: DeckId): { data: DeckBreakdown; gain: number } {
  const state = input.decks[id];
  const pos = input.position(id);
  const title = cleanTitle(state?.title || '');
  const artist = title ? (input.trackArtist(state.trackId) || '').trim() : '';
  const durationSec = round(pos.duration || 0);
  const elapsedSec = round(Math.min(pos.time || 0, durationSec > 0 ? durationSec : Number.MAX_SAFE_INTEGER));
  const fader = Math.min(1, Math.max(0, Number(input.fader[id]) || 0));
  const gain = fader * crossGain(input.assign[id] || 'THRU', input.cross);
  const data: DeckBreakdown = {
    title,
    artist,
    playing: Boolean(title && pos.playing),
    elapsedSec,
    durationSec,
    timeLeftSec: durationSec > 0 ? round(Math.max(0, durationSec - elapsedSec)) : 0,
    bpm: round(state?.bpm || 0, 1),
    key: (state?.key || state?.keyName || '').trim(),
  };
  return { data, gain };
}

/**
 * Build the real live breakdown from FREQ Studio state: controller, DJ name,
 * both decks, what listeners hear now, show start and peak listeners.
 */
export function buildStudioBreakdown(input: StudioBreakdownInput): BuiltBreakdown {
  const a = deckOf(input, 'A');
  const b = deckOf(input, 'B');
  const order = input.activeDecks.length ? input.activeDecks : (['A', 'B'] as DeckId[]);

  // Decks that are actually audible on the stream (playing, loaded and not
  // faded down): the loudest audible deck is what listeners hear now.
  const audible = order
    .map((id) => ({ id, ...(id === 'A' ? a : id === 'B' ? b : deckOf(input, id)) }))
    .filter((item) => item.data.playing && item.data.title && item.gain > 0.02)
    .sort((x, y) => y.gain - x.gain);
  const heard = audible[0];
  const heardLine = heard
    ? `Deck ${heard.id} · ${trackLine(heard.data)}${input.micOn ? ' + mic' : ''}`
    : input.micOn
      ? 'Mic / talk'
      : 'Nothing playing';

  // Current track: what is audible, else a loaded ready deck.
  const loaded = order
    .map((id) => ({ id, data: id === 'A' ? a.data : id === 'B' ? b.data : deckOf(input, id).data }))
    .filter((item) => item.data.title);
  const currentDeck = heard ?? loaded.find((item) => item.data.playing) ?? loaded[0] ?? null;
  const currentTrack = currentDeck ? trackLine(currentDeck.data) : '';

  const now = input.now ?? Date.now();
  const breakdown: LiveBreakdown = {
    controller: (input.controller || '').trim().slice(0, 100),
    controllerConnected: Boolean(input.controllerConnected),
    djName: (input.djName || '').trim().slice(0, 80),
    listenNow: heardLine.slice(0, 160),
    decks: { A: a.data, B: b.data },
    showStartedAt: input.showStartedAt ? new Date(input.showStartedAt).toISOString() : null,
    peakListeners: Math.max(0, Math.floor(Number(input.peakListeners) || 0)),
    updatedAt: new Date(now).toISOString(),
  };

  let activity = '';
  if (heard) {
    activity = `Deck ${heard.id} playing${heard.data.bpm ? ` · ${heard.data.bpm.toFixed(1)} BPM` : ''}`;
  } else if (currentDeck) {
    activity = `Deck ${currentDeck.id} ready`;
  } else if (input.micOn) {
    activity = 'Mic live';
  }

  return { breakdown, currentTrack, activity };
}
