/**
 * MIDI output layer: state mirror -> controller lamp / jog display messages.
 * Pure module: no React, no DOM. Safe to test with Node.
 *
 * Lamp numbers per controller model come from shared/controllerProfiles.ts.
 * The DDJ-1000 map (jog display, pad colours, beat FX) is kept here unchanged.
 * Custom Light Learn bindings override the built-in map per port/model.
 */

import {
  CONTROLLER_PROFILES,
  GENERIC_PROFILE,
  HOT_CUE_COLOR_VALUES,
  detectControllerProfile,
  lampNote,
  lampStatus,
  profileById,
  type ControllerProfile,
  type CustomLightMap,
  type LampKey,
} from '../../../shared/controllerProfiles.ts';

export type DeckLetter = 'A' | 'B' | 'C' | 'D';
export type LampMode = 'off' | 'on' | 'blink';
export type FeedbackModel = 'ddj-1000' | 'ddj-two-deck' | 'ddj-rb' | 'ddj-400' | string;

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
  /** Channel output level 0..1 for controllers with channel meter LEDs. */
  meter?: number;
  /** Active pad mode on this deck. */
  padMode?: string;
  /** Track is in the queued / up-next list. */
  queued?: boolean;
  /** Beat FX type and beat setting for pad / beat FX LEDs. */
  fxType?: string;
  fxBeats?: number;
  /** Beat FX depth 0..1 for a learned FX level LED. */
  fxWet?: number;
  loopBeats?: number | null;
  semitones?: number;
};

export type FeedbackState = {
  decks: Partial<Record<DeckLetter, DeckFeedbackState>>;
  beatFxOn: boolean;
  /** Active beat FX type, for learned FX select lamps. */
  beatFxType?: string;
  /** Master output level 0..1 for controllers with a master meter. */
  masterMeter?: number;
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
export const HOT_CUE_COLORS = HOT_CUE_COLOR_VALUES;

/** Deck LED notes on the deck channel (0x90 | deck). DDJ-1000 / legacy family. */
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

/** Pad channels by model, for callers that only need the pad channel. */
export const PAD_CHANNELS: Record<string, number[]> = {
  'ddj-1000': [7, 9, 11, 13],
  'ddj-two-deck': [7, 8],
  ...Object.fromEntries(CONTROLLER_PROFILES.map((profile) => [profile.id, profile.padChannels])),
  generic: GENERIC_PROFILE.padChannels,
};

export const BEAT_FX_ON = { status: 0x94, data1: 0x46 } as const;

/** Legacy two-deck map (older DDJ family notes, pads 7/8, no jog display). */
const LEGACY_TWO_DECK: ControllerProfile = {
  ...GENERIC_PROFILE,
  id: 'ddj-two-deck',
  name: 'Pioneer DDJ (2-deck family)',
  decks: 2,
  lamps: {
    play: DECK_LEDS.play,
    cue: DECK_LEDS.cue,
    keylock: DECK_LEDS.keyLock,
    slip: DECK_LEDS.slip,
    sync: DECK_LEDS.sync,
    master: DECK_LEDS.master,
    pfl: DECK_LEDS.pfl,
    quantize: DECK_LEDS.quantize,
    loopin: DECK_LEDS.loopIn,
    loopout: DECK_LEDS.loopOut,
    beatloop: DECK_LEDS.beatLoop,
    reloop: DECK_LEDS.reloop,
  },
  padChannels: [7, 8],
  padNotes: [0, 1, 2, 3, 4, 5, 6, 7],
  padStyle: 'color',
  padColors: HOT_CUE_COLORS,
  meter: null,
  source: 'Legacy two-deck DDJ family map.',
};

/** Pick the output profile for a MIDI port name. */
export function feedbackModelFor(port: string): FeedbackModel {
  return detectControllerProfile(port).id;
}

export function profileForModel(model: FeedbackModel): ControllerProfile {
  if (model === 'ddj-two-deck') return LEGACY_TWO_DECK;
  return profileById(model) ?? GENERIC_PROFILE;
}

export function deckIndex(letter: DeckLetter): number {
  return letter.charCodeAt(0) - 65;
}

export function padChannelFor(model: FeedbackModel, letter: DeckLetter): number | undefined {
  const index = deckIndex(letter);
  return profileForModel(model).padChannels[index];
}

function clamp7(value: number): number {
  return Math.max(0, Math.min(0x7f, Math.round(value)));
}

function lampValue(mode: LampMode, blinkOn: boolean): number {
  if (mode === 'on') return 0x7f;
  if (mode === 'blink') return blinkOn ? 0x7f : 0x00;
  return 0x00;
}

function lampModeFor(deck: DeckFeedbackState, key: string): LampMode {
  switch (key) {
    case 'play': return deck.playing ? 'on' : 'off';
    case 'cue': return deck.cuePreview ? 'on' : deck.loaded ? (deck.atCue ? 'on' : 'off') : 'off';
    case 'key':
    case 'keylock': return deck.keyLock ? 'on' : 'off';
    case 'slip': return deck.slip ? 'on' : 'off';
    case 'sync': return deck.sync ? 'on' : 'off';
    case 'master': return deck.master ? 'on' : 'off';
    case 'pfl': return deck.pfl ? 'on' : 'off';
    case 'quantize': return deck.quantize ? 'on' : 'off';
    case 'loopin': return deck.loopActive || deck.loopIn ? 'on' : 'off';
    case 'loopout': return deck.loopActive || deck.loopOut ? 'on' : 'off';
    case 'beatloop': return deck.loopActive ? 'on' : 'off';
    case 'reloop': return deck.loopActive ? 'blink' : deck.reloopReady ? 'on' : 'off';
    case 'load': return deck.loaded ? 'on' : 'off';
    case 'queued': return deck.queued ? 'on' : 'off';
    case 'temprange': return deck.loaded ? 'on' : 'off';
    case 'browse': return deck.loaded ? 'on' : 'off';
    case 'fxlevel': return (deck.fxWet ?? 0) > 0.01 ? 'on' : 'off';
    case 'shift': return 'off';
    default: return 'off';
  }
}

/** Output key name for a lamp target (keylock is stored as "key"). */
function lampKeyName(key: string): string {
  return key === 'keylock' ? 'key' : key;
}

const LAMP_LABELS: Record<string, string> = {
  play: 'play',
  cue: 'cue',
  sync: 'sync',
  master: 'master',
  pfl: 'PFL',
  keylock: 'key lock',
  key: 'key lock',
  slip: 'slip',
  quantize: 'quantize',
  loopin: 'loop in',
  loopout: 'loop out',
  reloop: 'reloop',
  beatloop: '4 beat loop',
  load: 'track loaded',
  queued: 'track queued',
  shift: 'shift',
  temprange: 'tempo range',
  browse: 'browse / load',
  fxlevel: 'Beat FX level',
};

const LAMP_KEYS: LampKey[] = ['play', 'cue', 'sync', 'master', 'pfl', 'keylock', 'slip', 'quantize', 'loopin', 'loopout', 'reloop', 'beatloop', 'load', 'queued', 'temprange', 'browse', 'fxlevel', 'shift'];
const PAD_MODES = ['cue', 'loop', 'jump', 'fx', 'sampler', 'roller', 'key'] as const;
const PAD_LOOP_BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const PAD_KEYS = [-3, -2, -1, 0, 1, 2, 3, 4];
const PAD_FX_TYPES = ['echo', 'delay', 'reverb', 'flanger'];

/** Pad LED value for the current pad mode, with loaded/queued states. */
function padLedValue(
  deck: DeckFeedbackState,
  mode: string,
  pad: number,
  blinkOn: boolean,
  color: number,
  onValue: number,
): number {
  const info = deck.hot[pad];
  const stored = Boolean(info?.stored);
  const playing = Boolean(info?.playing);
  if (mode === 'cue') {
    if (!stored) return 0;
    return playing ? (blinkOn ? onValue : 0) : color;
  }
  const loaded = Boolean(deck.loaded);
  const dim = loaded ? 1 : 0;
  if (mode === 'loop' || mode === 'roller') {
    const active = deck.loopBeats === PAD_LOOP_BEATS[pad];
    return active ? onValue : dim;
  }
  if (mode === 'fx') {
    const active = Boolean(deck.fxOn) && deck.fxType === PAD_FX_TYPES[pad % PAD_FX_TYPES.length];
    return active ? onValue : dim;
  }
  if (mode === 'key') {
    return (deck.semitones ?? 0) === PAD_KEYS[pad] ? onValue : dim;
  }
  // Beat jump and sampler pads light dim when a deck is loaded and bright when active.
  return loaded ? color : 0;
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

/**
 * Build the full desired output map for a state snapshot. Deterministic for tests.
 * `custom` holds Light Learn bindings keyed as "A:play", "B:pad:0", "A:meter", ...
 * A learned binding replaces the built-in message for that deck and target.
 */
export function buildFeedback(
  state: FeedbackState,
  model: FeedbackModel,
  blinkOn: boolean,
  custom?: CustomLightMap,
): Map<string, OutMessage> {
  const out = new Map<string, OutMessage>();
  const put = (message: OutMessage) => out.set(message.key, message);
  const profile = profileForModel(model);

  (Object.keys(state.decks) as DeckLetter[]).forEach((letter) => {
    const deck = state.decks[letter];
    if (!deck) return;
    const ch = deckIndex(letter);
    const label = `Deck ${ch + 1}`;

    // Deck button lamps, with the note numbers this model uses.
    LAMP_KEYS.forEach((key) => {
      const spec = profile.lamps[key];
      if (spec == null) return;
      const mode = lampModeFor(deck, key);
      const outKey = lampKeyName(key);
      const learned = custom?.[`${letter}:${outKey}`] ?? custom?.[`${letter}:${key}`];
      if (learned) {
        put({
          key: `lamp:${ch}:${outKey}`,
          status: learned.status,
          data1: learned.data1,
          data2: learned.data2 ?? lampValue(mode, blinkOn),
          label: `${label} ${LAMP_LABELS[key] ?? outKey} (learned)`,
        });
        return;
      }
      put({
        key: `lamp:${ch}:${outKey}`,
        status: lampStatus(spec, ch),
        data1: lampNote(spec),
        data2: lampValue(mode, blinkOn),
        label: `${label} ${LAMP_LABELS[key] ?? outKey}`,
      });
    });

    // Performance pads: colour and state follow the active pad mode.
    const padCh = profile.padChannels[ch];
    const padMode = deck.padMode ?? 'cue';
    if (padCh != null) {
      for (let pad = 0; pad < 8; pad += 1) {
        const color = profile.padColors?.[pad] ?? HOT_CUE_COLORS[pad];
        const storedValue = profile.padStyle === 'color' ? color : 0x7f;
        const value = padLedValue(deck, padMode, pad, blinkOn, storedValue, profile.padStyle === 'color' ? color : 0x7f);
        const learned = custom?.[`${letter}:pad:${pad}`];
        if (learned) {
          put({
            key: `pad:${padCh}:${pad}`,
            status: learned.status,
            data1: learned.data1,
            data2: learned.data2 ?? value,
            label: `${label} pad ${pad + 1} (learned)`,
          });
          continue;
        }
        const note = profile.padNotes[pad] ?? pad;
        put({
          key: `pad:${padCh}:${pad}`,
          status: 0x90 | padCh,
          data1: note,
          data2: value,
          label: `${label} pad ${pad + 1} · ${padMode}`,
        });
      }
    }

    // Pad mode select lamps: one lit for the active mode.
    if (profile.padModeLeds) {
      PAD_MODES.forEach((mode) => {
        const learned = custom?.[`${letter}:padmode:${mode}`];
        const wanted = padMode === mode || (mode === 'sampler' && padMode === 'sample');
        const status = learned?.status ?? ((profile.padModeLeds!.command & 0xf0) | ((profile.padModeLeds!.command & 0x0f) + ch));
        put({
          key: `padmode:${ch}:${mode}`,
          status,
          data1: learned?.data1 ?? profile.padModeLeds!.notes[mode],
          data2: learned?.data2 ?? (wanted ? 0x7f : 0x00),
          label: `${label} pad mode ${mode}${learned ? ' (learned)' : ''}`,
        });
      });
    }

    // Channel level meter LEDs: one CC per channel, value from the live deck level.
    if (profile.meter) {
      const level = clamp7((deck.meter ?? 0) * 0x7f);
      const learned = custom?.[`${letter}:meter`];
      if (learned) {
        put({
          key: `meter:${ch}`,
          status: learned.status,
          data1: learned.data1,
          data2: learned.data2 != null ? clamp7(deck.meter != null ? level : learned.data2) : level,
          label: `${label} channel meter (learned)`,
        });
      } else {
        put({
          key: `meter:${ch}`,
          status: (profile.meter.command & 0xf0) | ((profile.meter.command & 0x0f) + ch),
          data1: profile.meter.cc,
          data2: level,
          label: `${label} channel meter`,
        });
      }
    }

    // Per-deck FX ON lamp (DDJ-RB: note 0x47 on channel 5/6).
    if (profile.fxLamp) {
      const learned = custom?.[`${letter}:fx`];
      const status = learned?.status ?? ((profile.fxLamp.command & 0xf0) | ((profile.fxLamp.command & 0x0f) + ch));
      put({
        key: `fx:${ch}`,
        status,
        data1: learned?.data1 ?? profile.fxLamp.note,
        data2: learned?.data2 ?? (deck.fxOn ? 0x7f : 0),
        label: `${label} FX on${learned ? ' (learned)' : ''}`,
      });
    }

    // Jog display (DDJ-1000 class): position bar, BPM, speed, time, cue marker, key, sync/master icons, ring light.
    if (profile.jogDisplay) {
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

  // Latched beat FX lamp on models that have one (DDJ-1000, DDJ-800) or a learned lamp.
  const learnedBeatFx = custom?.beatfx;
  if (profile.beatFxNote || learnedBeatFx) {
    put({
      key: 'fx:beatfx',
      status: learnedBeatFx?.status ?? profile.beatFxNote!.command,
      data1: learnedBeatFx?.data1 ?? profile.beatFxNote!.note,
      data2: learnedBeatFx?.data2 ?? (state.beatFxOn ? 0x7f : 0x00),
      label: `Beat FX on${learnedBeatFx ? ' (learned)' : ''}`,
    });
  }
  // Learned per-FX select lamps (global targets beatfx:echo, beatfx:delay, ...).
  if (custom) {
    Object.entries(custom).forEach(([targetKey, binding]) => {
      if (!targetKey.startsWith('beatfx:')) return;
      const fxType = targetKey.slice('beatfx:'.length);
      const active = state.beatFxOn && state.beatFxType === fxType;
      put({
        key: `fx:select:${fxType}`,
        status: binding.status,
        data1: binding.data1,
        data2: binding.data2 ?? (active ? 0x7f : 0x00),
        label: `Beat FX ${fxType}${active ? ' on' : ''} (learned)`,
      });
    });
  }

  // Master output level meter (built-in CC or learned lamp).
  const deckLevels = (Object.values(state.decks) as (DeckFeedbackState | undefined)[])
    .map((item) => item?.meter ?? 0);
  const masterLevel = clamp7((state.masterMeter ?? (deckLevels.length ? Math.max(...deckLevels) : 0)) * 0x7f);
  const learnedMasterMeter = custom?.mastermeter;
  if (profile.masterMeter || learnedMasterMeter) {
    put({
      key: 'meter:master',
      status: learnedMasterMeter?.status ?? profile.masterMeter!.command,
      data1: learnedMasterMeter?.data1 ?? profile.masterMeter!.cc,
      data2: learnedMasterMeter?.data2 ?? masterLevel,
      label: `Master level meter${learnedMasterMeter ? ' (learned)' : ''}`,
    });
  }

  // Any extra learned targets for a deck that the profile does not map at all.
  if (custom) {
    Object.entries(custom).forEach(([targetKey, binding]) => {
      const [letter, ...rest] = targetKey.split(':');
      if (!/^[A-D]$/.test(letter)) return;
      const target = rest.join(':');
      const deck = state.decks[letter as DeckLetter];
      if (!deck) return;
      const ch = deckIndex(letter as DeckLetter);
      if (LAMP_KEYS.includes(target as LampKey) || target === 'key') {
        if (profile.lamps[target as LampKey] != null) return; // already emitted above
        const mode = lampModeFor(deck, target);
        put({
          key: `lamp:${ch}:${lampKeyName(target)}`,
          status: binding.status,
          data1: binding.data1,
          data2: binding.data2 ?? (target === 'fxlevel' ? clamp7((deck.fxWet ?? 0) * 0x7f) : lampValue(mode, blinkOn)),
          label: `Deck ${letter} ${LAMP_LABELS[target] ?? target}${target === 'fxlevel' ? ' level' : ''} (learned)`,
        });
        return;
      }
      if (target.startsWith('padmode:')) {
        if (profile.padModeLeds) return; // already emitted above
        const modeName = target.slice('padmode:'.length);
        const wanted = deck.padMode === modeName || (modeName === 'sampler' && deck.padMode === 'sample');
        put({
          key: `padmode:${ch}:${modeName}`,
          status: binding.status,
          data1: binding.data1,
          data2: binding.data2 ?? (wanted ? 0x7f : 0x00),
          label: `Deck ${letter} pad mode ${modeName} (learned)`,
        });
        return;
      }
      if (target.startsWith('pad:') && profile.padChannels[ch] == null) {
        const pad = Number(target.slice(4));
        const info = deck.hot[pad];
        const active = Boolean(info?.stored);
        put({
          key: `pad:learned:${ch}:${pad}`,
          status: binding.status,
          data1: binding.data1,
          data2: binding.data2 ?? (active ? (info?.playing ? (blinkOn ? 0x7f : 0) : 0x7f) : 0),
          label: `Deck ${letter} pad ${pad + 1} (learned)`,
        });
      }
      if (target === 'meter' && !profile.meter) {
        put({
          key: `meter:${ch}`,
          status: binding.status,
          data1: binding.data1,
          data2: clamp7((deck.meter ?? 0) * 0x7f),
          label: `Deck ${letter} channel meter (learned)`,
        });
      }
      if (target === 'fx' && !profile.fxLamp) {
        put({
          key: `fx:${ch}`,
          status: binding.status,
          data1: binding.data1,
          data2: binding.data2 ?? (deck.fxOn ? 0x7f : 0),
          label: `Deck ${letter} FX on (learned)`,
        });
      }
    });
  }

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
  private custom: CustomLightMap | undefined;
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

  setCustom(custom: CustomLightMap | undefined) {
    this.custom = custom;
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
    const desired = buildFeedback(state, this.model, blinkOn, this.custom);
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
