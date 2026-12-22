/**
 * Built-in DJ controller MIDI maps and message parsing.
 * Pure module: no React, no DOM. Safe to test with Node.
 *
 * Pioneer DDJ-1000, DDJ-RB, DDJ-400, DDJ-SB, DDJ-FLX and XDJ models share the
 * same core CC and note numbers for decks, mixer, loops, and browser.
 * Sources: Pioneer MIDI message lists and Mixxx / openDJ mappings.
 */

export const DECK_CHANNELS = ['A', 'B', 'C', 'D'] as const;

export type MidiKind = 'cc' | 'note';
export type MidiEdge = 'cc' | 'note-on' | 'note-off';

export type RawMidiInput = {
  type: MidiKind;
  /** 0-based MIDI channel (0 = channel 1). */
  channel: number;
  /** CC number or note number. */
  number: number;
  value: number;
  edge: MidiEdge;
};

export type DefaultBinding = {
  type: MidiKind;
  channel: number;
  number: number;
  action: string;
};

/**
 * Parse a Web MIDI data array into a control change or note message.
 * Other messages (clock, sysex, pitch bend, aftertouch) return null and are
 * shown only in the raw monitor.
 */
export function decodeMidi(data: ArrayLike<number> | null | undefined): RawMidiInput | null {
  if (!data || data.length < 2) return null;
  const status = Number(data[0]);
  if (!Number.isFinite(status)) return null;
  const channel = status & 0x0f;
  const cmd = status & 0xf0;
  if (cmd === 0xb0) {
    return { type: 'cc', channel, number: Number(data[1]) & 0x7f, value: Number(data[2] ?? 0) & 0x7f, edge: 'cc' };
  }
  if (cmd === 0x90) {
    const value = Number(data[2] ?? 0) & 0x7f;
    return { type: 'note', channel, number: Number(data[1]) & 0x7f, value, edge: value > 0 ? 'note-on' : 'note-off' };
  }
  if (cmd === 0x80) {
    return { type: 'note', channel, number: Number(data[1]) & 0x7f, value: Number(data[2] ?? 0) & 0x7f, edge: 'note-off' };
  }
  return null;
}

/** Signed movement for Pioneer relative encoders: center 64, below 64 is back, above 64 is forward. */
export function relativeDelta(value: number): number {
  return value - 64;
}

/** Text for one raw MIDI message in the monitor. */
export function midiMessageText(input: RawMidiInput): string {
  const ch = input.channel + 1;
  if (input.type === 'cc') return `CC ${input.number} · ch ${ch} · value ${input.value}`;
  return `Note ${input.number} · ch ${ch} · velocity ${input.value}${input.edge === 'note-off' ? ' (off)' : ''}`;
}

/** Hex bytes such as "90 0B 7F". Long system messages are trimmed. */
export function rawHex(data: ArrayLike<number>): string {
  const bytes = Array.from(data, (byte) => (Number(byte) & 0xff).toString(16).toUpperCase().padStart(2, '0'));
  if (bytes.length > 10) return `${bytes.slice(0, 10).join(' ')} …`;
  return bytes.join(' ');
}

export function isPioneerPort(port: string): boolean {
  return /ddj|xdj|cdj|pioneer|alphatheta/i.test(port);
}

/**
 * Pads use different MIDI channels on 2-deck and 4-deck DDJ models:
 * DDJ-RB / DDJ-400 / DDJ-SB / DDJ-FLX4: deck 1 = ch 8 (0x97), deck 2 = ch 9 (0x98).
 * DDJ-1000 / DDJ-FLX10 / DDJ-SX / XDJ: deck 1 = ch 8 (0x97), deck 2 = ch 10 (0x99),
 * deck 3 = ch 12 (0x9B), deck 4 = ch 14 (0x9D).
 */
export function padChannelsFor(port: string): number[] {
  if (/ddj[-_\s]?(rb|400|sb2?|sb3|flx4|flx2|200|rev|rr)|xdj[-_\s]?rr/i.test(port)) return [7, 8];
  return [7, 9, 11, 13];
}

let cachedPadsKey = '';
let cachedMap = new Map<string, DefaultBinding>();

function mapKey(type: MidiKind, channel: number, number: number): string {
  return `${type}:${channel}:${number}`;
}

/** Core Pioneer DDJ family bindings shared by DDJ-1000, DDJ-RB, DDJ-400, and similar models. */
function buildCoreMap(port: string): Map<string, DefaultBinding> {
  const map = new Map<string, DefaultBinding>();
  const add = (type: MidiKind, channel: number, number: number, action: string) => {
    map.set(mapKey(type, channel, number), { type, channel, number, action });
  };

  DECK_CHANNELS.forEach((deck, index) => {
    // Deck transport and performance buttons.
    add('note', index, 0x0b, `play:${deck}`);
    add('note', index, 0x0c, `cue:${deck}`);
    add('note', index, 0x58, `sync:${deck}`);
    add('note', index, 0x5c, `master:${deck}`);
    add('note', index, 0x1a, `key:${deck}`);
    add('note', index, 0x40, `slip:${deck}`);
    add('note', index, 0x54, `pfl:${deck}`);
    add('note', index, 0x10, `loopin:${deck}`);
    add('note', index, 0x11, `loopout:${deck}`);
    add('note', index, 0x4d, `reloop:${deck}`);
    add('note', index, 0x14, `beatloop:${deck}`);
    add('note', index, 0x35, `quantize`);
    add('note', index, 0x16, `assign:${deck}:A`);
    add('note', index, 0x1d, `assign:${deck}:THRU`);
    add('note', index, 0x18, `assign:${deck}:B`);

    // Deck mixer controls (MSB CCs, 0..127). The LSB CCs at +0x20 are ignored.
    add('cc', index, 0x00, `pitch:${deck}`);
    add('cc', index, 0x04, `trim:${deck}`);
    add('cc', index, 0x07, `eqhi:${deck}`);
    add('cc', index, 0x0b, `eqmid:${deck}`);
    add('cc', index, 0x0f, `eqlow:${deck}`);
    add('cc', index, 0x13, `fader:${deck}`);

    // Jog wheel: side rim = pitch bend, top platter = scratch / seek.
    add('cc', index, 0x21, `jog:${deck}:side`);
    add('cc', index, 0x22, `jog:${deck}:top`);
    add('cc', index, 0x23, `jog:${deck}:top`);
  });

  // Mixer master section and filters (MIDI channel 7 = zero-based 6).
  add('cc', 6, 0x1f, 'cross');
  add('cc', 6, 0x08, 'mastergain');
  DECK_CHANNELS.forEach((deck, index) => {
    add('cc', 6, 0x17 + index, `filter:${deck}`);
  });

  // Browse encoder is relative CC 0x40 on channel 7.
  add('cc', 6, 0x40, 'browse');

  // Beat FX depth (channel 5 = zero-based 4).
  add('cc', 4, 0x02, 'fxwet');

  // Load buttons are notes on channel 7 (status 0x96): 0x46, 0x47, 0x48, 0x49.
  DECK_CHANNELS.forEach((deck, index) => {
    add('note', 6, 0x46 + index, `load:${deck}`);
  });

  // Hot cue pads. DDJ-RB pads use notes 0x00-0x03 and 0x40-0x43 on its pad
  // channels (AlphaTheta DDJ-RB MIDI message list; Mixxx DDJ-RB mapping).
  // Other Pioneer DDJ models use the linear notes 0x00..0x07.
  const padNotes = /ddj[-_\s]?(rb|sb2?|sb3)\b/i.test(port) ? [0x00, 0x01, 0x02, 0x03, 0x40, 0x41, 0x42, 0x43] : [0, 1, 2, 3, 4, 5, 6, 7];
  padChannelsFor(port).forEach((channel, deckIndex) => {
    const deck = DECK_CHANNELS[deckIndex];
    if (!deck) return;
    for (let pad = 0; pad < 8; pad += 1) {
      add('note', channel, padNotes[pad], `hot:${deck}:${pad}`);
    }
  });

  return map;
}

function coreMapFor(port: string): Map<string, DefaultBinding> {
  const pads = padChannelsFor(port).join(',');
  if (cachedPadsKey !== pads) {
    cachedMap = buildCoreMap(port);
    cachedPadsKey = pads;
  }
  return cachedMap;
}

/**
 * Built-in binding for a raw MIDI message. Works for any port name that looks
 * like a Pioneer DDJ/XDJ; unknown port names still get the standard DDJ numbers
 * so a generic-named controller port can work.
 */
export function defaultBindingFor(input: { type: MidiKind; channel: number; number: number }, port = ''): DefaultBinding | undefined {
  return coreMapFor(isPioneerPort(port) ? port : '').get(mapKey(input.type, input.channel, input.number));
}

/** First built-in binding for an action, used to show "Default: CC 7" in MIDI Learn. */
export function defaultBindingForAction(action: string, port = ''): DefaultBinding | undefined {
  for (const binding of coreMapFor(isPioneerPort(port) ? port : '').values()) {
    if (binding.action === action) return binding;
  }
  return undefined;
}

/** Human name for an action, shown in the MIDI monitor and learn grid. */
export function actionName(action: string): string {
  const [kind, a, b] = action.split(':');
  const deck = a ? `Deck ${a}` : '';
  switch (kind) {
    case 'cross': return 'Crossfader';
    case 'mastergain': return 'Master level';
    case 'fxwet': return 'FX depth';
    case 'mic': return 'Mic level';
    case 'browse': return 'Browse / select track';
    case 'quantize': return 'Quantize';
    case 'play': return `${deck} play / pause`;
    case 'cue': return `${deck} cue`;
    case 'sync': return `${deck} sync`;
    case 'master': return `${deck} master`;
    case 'pfl': return `${deck} headphone cue (PFL)`;
    case 'slip': return `${deck} slip`;
    case 'key': return `${deck} key lock`;
    case 'fx': return `${deck} FX`;
    case 'fader': return `${deck} channel fader`;
    case 'pitch': return `${deck} tempo / pitch`;
    case 'filter': return `${deck} filter`;
    case 'trim': return `${deck} trim`;
    case 'eqhi': return `${deck} EQ high`;
    case 'eqmid': return `${deck} EQ mid`;
    case 'eqlow': return `${deck} EQ low`;
    case 'loopin': return `${deck} loop in`;
    case 'loopout': return `${deck} loop out`;
    case 'reloop': return `${deck} reloop / exit`;
    case 'beatloop': return `${deck} 4 beat loop`;
    case 'loophalf': return `${deck} loop half`;
    case 'loopdouble': return `${deck} loop double`;
    case 'assign': return `${deck} crossfader assign ${b}`;
    case 'jog': return b === 'side' ? `${deck} jog bend (side)` : `${deck} jog / scratch`;
    case 'load': return `Load track to ${deck}`;
    case 'bend': return `${deck} pitch bend ${b}`;
    case 'hot': return `${deck} hot cue ${Number(b) + 1}`;
    default: return action;
  }
}
