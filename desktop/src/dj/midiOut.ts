/**
 * MIDI output layer: state mirror -> controller lamp / jog display messages.
 * Pure module: no React, no DOM. Safe to test with Node.
 *
 * Message numbers come from public references (see PR notes):
 * - AlphaTheta "DDJ-1000 List of MIDI messages v1.00" (MIDI-OUT table):
 *   deck LED notes, pad colour values, jog display CC 20-23 / notes 66-68, 73, 74,
 *   89-91, beat FX note 0x46 on channel 5.
 * - alexrster/rekordbox-dj src/DDJ-1000.midi.csv: play 0x0B, cue 0x0C, sync 0x58,
 *   master 0x5C, key lock 0x1A, slip 0x40, PFL 0x54, loop 0x10/0x11/0x14/0x4D.
 * - SergioAlexo/ddj1000-mixxx REKORDBOX_LEDS.md: hot cue colour palette
 *   (1, 5, 9, 14, 18, 22, 26, 30, 34, 39, 42, 45, 49, 56, 60, 62) and pad channels
 *   (decks 1-4 = ch 8/10/12/14 zero-based 7/9/11/13; 2-deck units ch 8/9 = 7/8).
 * - Mixxx wiki DDJ-1000 page + Pioneer DDJ controller family for lamp semantics.
 */

export type DeckLetter = 'A' | 'B' | 'C' | 'D';
export type LampMode = 'off' | 'on' | 'blink';
export type FeedbackModel = 'ddj-1000' | 'ddj-two-deck';

export type DeckFeedbackState = {
  loaded: boolean;
  playing: boolean;
  cuePreview: boolean;
  atCue: boolean;
  sync: boolean;
  master: boolean;
  pfl: boolean;
  slip: boolean;
  keyLock: boolean;
  fxOn: boolean;
  quantize: boolean;
  loopActive: boolean;
  loopIn: boolean;
  loopOut: boolean;
  reloopReady: boolean;
  pitchRange: 6 | 8 | 10 | 16 | 50;
  /** Per pad: stored cue and "this cue is playing". */
  hot: { stored: boolean; playing: boolean }[];
  bpm: number;
  duration: number;
  time: number;
  pitchPct: number;
  cueTime: number;
  keyIndex: number | null;
  /** Channel is audible (fader above zero); drives the jog ring light. */
  channelLive: boolean;
};

export type FeedbackState = {
  decks: Partial<Record<DeckLetter, DeckFeedbackState>>;
  beatFxOn: boolean;
};

export type OutMessage = {
  /** Unique key for the state mirror (deck + control). */
  key: string;
  status: number;
  data1: number;
  data2: number;
  label: string;
};

/** Rekordbox hot cue colour numbers (pad LED value). Index = pad 1..8. */
export const HOT_CUE_COLORS = [1, 18, 14, 22, 30, 42, 56, 62];

/** Deck LED notes on the deck channel (0x90 | deck). */
export const DECK_LEDS = {
  play: 0x0b,
  cue: 0x0c,
  loopIn: 0x10,
  loopOut: 0x11,
  beatLoop: 0x14,
  keyLock: 0x1a,
  quantize: 0x35,
  slip: 0x40,
  reloop: 0x4d,
  pfl: 0x54,
  sync: 0x58,
  master: 0x5c,
} as const;

export const PAD_CHANNELS: Record<FeedbackModel, number[]> = {
  'ddj-1000': [7, 9, 11, 13],
  'ddj-two-deck': [7, 8],
};

export const BEAT_FX_ON = { status: 0x94, data1: 0x46 } as const;

export function feedbackModelFor(port: string): FeedbackModel {
  if (/ddj[-_\s]?(1000|flx10|sx|rx|sz|800)|xdj[-_\s]?(xz|rx)/i.test(port)) return 'ddj-1000';
  return 'ddj-two-deck';
}

export function deckIndex(letter: DeckLetter): number {
  return letter.charCodeAt(0) - 65;
}

export function padChannelFor(model: FeedbackModel, letter: DeckLetter): number | undefined {
  const index = deckIndex(letter);
  return PAD_CHANNELS[model][index];
}

function clamp7(value: number): number {
  return Math.max(0, Math.min(0x7f, Math.round(value)));
}

function lampValue(mode: LampMode, blinkOn: boolean): number {
  if (mode === 'on') return 0x7f;
  if (mode === 'blink') return blinkOn ? 0x7f : 0x00;
  return 0x00;
}

function beatFxOnMessage(on: boolean): OutMessage {
  return {
    key: 'fx:beatfx',
    status: BEAT_FX_ON.status,
    data1: BEAT_FX_ON.data1,
    data2: on ? 0x7f : 0x00,
    label: 'Beat FX on',
  };
}

/** Split a 14-bit value into MSB and LSB CC values (Pioneer jog display uses MSB on CC n, LSB on CC n+0x20). */
export function split14(value: number): { msb: number; lsb: number } {
  const v = Math.max(0, Math.min(0x3fff, Math.round(value)));
  return { msb: (v >> 7) & 0x7f, lsb: v & 0x7f };
}

/** Position / cue angle 0..359 degrees encoded as 0..0x267 (615), per the MIDI message list. */
export function angle14(degrees: number): number {
  const d = Math.max(0, Math.min(359, degrees));
  return Math.round((d / 359) * 0x267);
}

/** Platter rotation angle in degrees for a playhead time (33 1/3 RPM = one turn per 1.8 s). */
export function platterAngle(timeSec: number): number {
  const t = Number.isFinite(timeSec) && timeSec > 0 ? timeSec : 0;
  return ((t / 1.8) * 360) % 360;
}

/** BPM value for CC 21/53: 0.0..999.9 encoded as BPM * 10 (max 9999 = 0x4E0F). */
export function bpm14(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return 0;
  return Math.max(0, Math.min(9999, Math.round(bpm * 10)));
}

/** Playing speed for CC 22/54: -100.0%..+100.0% encoded as (pct + 100) * 50. */
export function speed14(pitchPct: number): number {
  const pct = Math.max(-100, Math.min(100, Number.isFinite(pitchPct) ? pitchPct : 0));
  return Math.max(0, Math.min(9999, Math.round((pct + 100) * 50)));
}

/** Build the full desired output map for a state snapshot. Deterministic for tests. */
export function buildFeedback(state: FeedbackState, model: FeedbackModel, blinkOn: boolean): Map<string, OutMessage> {
  const out = new Map<string, OutMessage>();
  const put = (message: OutMessage) => out.set(message.key, message);
  const deckLed = (channel: number, key: string, note: number, mode: LampMode, label: string) => {
    put({ key: `lamp:${channel}:${key}`, status: 0x90 | channel, data1: note, data2: lampValue(mode, blinkOn), label: `Deck ${channel + 1} ${label}` });
  };

  (Object.keys(state.decks) as DeckLetter[]).forEach((letter) => {
    const deck = state.decks[letter];
    if (!deck) return;
    const ch = deckIndex(letter);
    const label = `Deck ${letter}`;

    // Transport lamps. Play 0x0B / cue 0x0C on the deck channel (alexrster CSV, FREQ input map).
    deckLed(ch, 'play', DECK_LEDS.play, deck.playing ? 'on' : 'off', 'play');
    deckLed(ch, 'cue', DECK_LEDS.cue, deck.cuePreview ? 'on' : deck.loaded ? (deck.atCue ? 'on' : 'off') : 'off', 'cue');
    deckLed(ch, 'key', DECK_LEDS.keyLock, deck.keyLock ? 'on' : 'off', 'key lock');
    deckLed(ch, 'slip', DECK_LEDS.slip, deck.slip ? 'on' : 'off', 'slip');
    deckLed(ch, 'sync', DECK_LEDS.sync, deck.sync ? 'on' : 'off', 'sync');
    deckLed(ch, 'master', DECK_LEDS.master, deck.master ? 'on' : 'off', 'master');
    deckLed(ch, 'pfl', DECK_LEDS.pfl, deck.pfl ? 'on' : 'off', 'PFL');
    deckLed(ch, 'quantize', DECK_LEDS.quantize, deck.quantize ? 'on' : 'off', 'quantize');

    // Loop section: LOOP IN / LOOP OUT light while a loop runs; 4 BEAT / RELOOP shows a loop is ready or running.
    deckLed(ch, 'loopin', DECK_LEDS.loopIn, deck.loopActive ? 'on' : deck.loopIn ? 'on' : 'off', 'loop in');
    deckLed(ch, 'loopout', DECK_LEDS.loopOut, deck.loopActive ? 'on' : deck.loopOut ? 'on' : 'off', 'loop out');
    deckLed(ch, 'beatloop', DECK_LEDS.beatLoop, deck.loopActive ? 'on' : 'off', '4 beat loop');
    deckLed(ch, 'reloop', DECK_LEDS.reloop, deck.loopActive ? 'blink' : deck.reloopReady ? 'on' : 'off', 'reloop');

    // Hot cue pads: colour number when stored, 0 when empty; blink while that cue plays.
    const padCh = padChannelFor(model, letter);
    if (padCh != null) {
      for (let pad = 0; pad < 8; pad += 1) {
        const info = deck.hot[pad];
        const color = HOT_CUE_COLORS[pad];
        const value = info?.stored ? (info.playing ? (blinkOn ? color : 0) : color) : 0;
        put({
          key: `pad:${padCh}:${pad}`,
          status: 0x90 | padCh,
          data1: pad,
          data2: value,
          label: `${label} hot cue ${pad + 1}`,
        });
      }
    }

    // Jog display (DDJ-1000 class): position bar, BPM, speed, time, cue marker, key, sync/master icons, ring light.
    if (model === 'ddj-1000') {
      const st = 0x90 | ch;
      const cc = (number: number, value: number, name: string) => {
        const { msb, lsb } = split14(value);
        put({ key: `jog:${ch}:${name}`, status: 0xb0 | ch, data1: number, data2: msb, label: `${label} jog ${name} MSB` });
        put({ key: `jog:${ch}:${name}lsb`, status: 0xb0 | ch, data1: number + 0x20, data2: lsb, label: `${label} jog ${name} LSB` });
      };
      cc(20, angle14(platterAngle(deck.time)), 'position');
      cc(21, bpm14(deck.bpm), 'bpm');
      cc(22, speed14(deck.pitchPct), 'speed');
      if (deck.duration > 0 && deck.cueTime >= 0) {
        cc(23, angle14(Math.min(359, (deck.cueTime / deck.duration) * 359)), 'cue');
      } else {
        // Hide the cue marker: MSB 0x7F, LSB 0x7F.
        put({ key: `jog:${ch}:cue`, status: 0xb0 | ch, data1: 23, data2: 0x7f, label: `${label} jog cue MSB` });
        put({ key: `jog:${ch}:cuel`, status: 0xb0 | ch, data1: 0x37, data2: 0x7f, label: `${label} jog cue LSB` });
      }
      const minutes = Math.max(0, Math.min(99, Math.floor(deck.time / 60)));
      const seconds = Math.max(0, Math.min(59, Math.floor(deck.time % 60)));
      put({ key: `jog:${ch}:min`, status: st, data1: 66, data2: minutes, label: `${label} jog time minutes` });
      put({ key: `jog:${ch}:sec`, status: st, data1: 67, data2: seconds, label: `${label} jog time seconds` });
      put({ key: `jog:${ch}:timemode`, status: st, data1: 68, data2: 0x7f, label: `${label} jog time remaining` });
      put({ key: `jog:${ch}:key`, status: st, data1: 73, data2: clamp7(deck.keyIndex ?? 0), label: `${label} jog key` });
      put({ key: `jog:${ch}:keyvar`, status: st, data1: 74, data2: 0x0d, label: `${label} jog key shift 0` });
      put({ key: `jog:${ch}:master`, status: st, data1: 89, data2: deck.master ? 0x7f : 0, label: `${label} jog master icon` });
      put({ key: `jog:${ch}:syncicon`, status: st, data1: 90, data2: deck.sync ? 0x7f : 0, label: `${label} jog sync icon` });
      put({ key: `jog:${ch}:ring`, status: st, data1: 91, data2: deck.channelLive ? 0x01 : 0x00, label: `${label} jog ring LED` });
    }
  });

  put(beatFxOnMessage(state.beatFxOn));
  return out;
}

export type FeedbackUpdate = {
  /** Messages to send now. Only changed values, paced. */
  messages: OutMessage[];
  /** Number of changed controls still waiting for the next paced batch. */
  pending: number;
};

const ECHO_WINDOW_MS = 30;

/**
 * State mirror that sends only changes, paces sends, and suppresses echoes of
 * messages that just came in from the controller.
 */
export class FeedbackEngine {
  private sent = new Map<string, string>();
  private recentInput = new Map<string, number>();
  private model: FeedbackModel;
  private readonly minIntervalMs: number;
  private readonly maxPerBatch: number;

  constructor(model: FeedbackModel, minIntervalMs = 8, maxPerBatch = 16) {
    this.model = model;
    this.minIntervalMs = minIntervalMs;
    this.maxPerBatch = maxPerBatch;
  }

  setModel(model: FeedbackModel) {
    if (model === this.model) return;
    this.model = model;
    this.sent.clear();
  }

  reset() {
    this.sent.clear();
  }

  /** Remember an inbound message so an identical outbound echo is dropped for a short window. */
  noteIncoming(status: number, data1: number, data2: number, now: number) {
    const signature = `${status & 0xf0}:${data1 & 0x7f}:${data2 & 0x7f}`;
    for (const [key, at] of this.recentInput) {
      if (now - at > ECHO_WINDOW_MS * 4) this.recentInput.delete(key);
    }
    this.recentInput.set(signature, now);
  }

  private isEcho(message: OutMessage, now: number): boolean {
    const signature = `${message.status & 0xf0}:${message.data1 & 0x7f}:${message.data2 & 0x7f}`;
    const at = this.recentInput.get(signature);
    return at != null && now - at < ECHO_WINDOW_MS;
  }

  /**
   * Compare desired state to what the controller already shows.
   * Returns changed messages in stable key order, at most `maxPerBatch`,
   * and no faster than `minIntervalMs` between batches.
   */
  update(state: FeedbackState, blinkOn: boolean, now: number): FeedbackUpdate {
    const desired = buildFeedback(state, this.model, blinkOn);
    // Clear keys that no longer exist (for example a deck was removed).
    for (const key of [...this.sent.keys()]) {
      if (!desired.has(key)) this.sent.delete(key);
    }
    const changed: OutMessage[] = [];
    for (const [key, message] of desired) {
      const value = `${message.status}:${message.data1}:${message.data2}`;
      if (this.sent.get(key) === value) continue;
      if (this.isEcho(message, now)) continue;
      changed.push(message);
    }
    if (!changed.length) return { messages: [], pending: 0 };
    const lastAt = this.lastBatchAt;
    if (now - lastAt < this.minIntervalMs) {
      return { messages: [], pending: changed.length };
    }
    this.lastBatchAt = now;
    const batch = changed.slice(0, this.maxPerBatch);
    for (const message of batch) {
      this.sent.set(message.key, `${message.status}:${message.data1}:${message.data2}`);
    }
    return { messages: batch, pending: Math.max(0, changed.length - batch.length) };
  }

  private lastBatchAt = -Infinity;

  /** Test helper: what the controller currently mirrors. */
  snapshot(): Record<string, string> {
    return Object.fromEntries(this.sent);
  }
}

/** Encode a message as a 3-byte MIDI array for Web MIDI output. */
export function messageBytes(message: Pick<OutMessage, 'status' | 'data1' | 'data2'>): Uint8Array {
  return new Uint8Array([message.status & 0xff, message.data1 & 0x7f, message.data2 & 0x7f]);
}

export function statusText(status: number): string {
  const command = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  if (command === 0x90) return `Note · ch ${channel}`;
  if (command === 0xb0) return `CC · ch ${channel}`;
  return `0x${status.toString(16).toUpperCase()} · ch ${channel}`;
}
