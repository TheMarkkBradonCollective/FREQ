/**
 * Controller profiles: verified output (lamp) maps and model capabilities.
 *
 * Input controls are handled by the universal DDJ-family map in
 * src/dj/controllerMap.ts; any MIDI controller can drive the decks. Lamps need
 * per-model message numbers because every model wires its LEDs differently.
 *
 * Message numbers for the Pioneer family come from AlphaTheta/Pioneer MIDI
 * message lists and the Mixxx controller mappings:
 * - DDJ-RB: AlphaTheta DDJ-RB MIDI message list, as used by the Mixxx DDJ-RB
 *   mapping (jbramsden/DDJ-RB-MIXXX, Pioneer-DDJ-RB-scripts.js) and the openDJ
 *   DDJ-RB mapping. Deck lamps: 0x0B play, 0x0C cue, 0x58 sync, 0x54 PFL,
 *   0x1A key lock, 0x4E slip, 0x5C quantize. Pads: channel 8/9 (status
 *   0x97/0x98), notes 0x00-0x03 and 0x40-0x43, value 0x7F on / 0x00 off.
 *   Loop pads: notes 0x20/0x21/0x22/0x23 on the pad channel. Channel level
 *   meters: CC 0x02 on channels 1-4 (0xB0..0xB3), value 0..0x7F. FX ON lamp:
 *   notes 0x47 on channel 5/6 (0x94/0x95).
 * - DDJ-1000: AlphaTheta DDJ-1000 MIDI message list; jog display CC 20-23
 *   and notes 66-68/73/74, pad colour values, beat FX note 0x46 on channel 5.
 * - DDJ-400 / DDJ-FLX4 / DDJ-SB3 / DDJ-SX / FLX6 / DDJ-800: same Pioneer
 *   deck family lamps (0x0B, 0x0C, 0x58, 0x54, ...) and pad channels from the
 *   Mixxx Pioneer DDJ family overview.
 * - Numark, Hercules, Reloop, Traktor: community Mixxx mappings; these give
 *   sensible defaults and every lamp remains learnable with Light Learn.
 */

export type LampSpec = number | { command: number; note: number; on?: number; off?: number };

export type LampKey =
  | 'play'
  | 'cue'
  | 'sync'
  | 'master'
  | 'pfl'
  | 'keylock'
  | 'slip'
  | 'quantize'
  | 'loopin'
  | 'loopout'
  | 'reloop'
  | 'beatloop';

export type ControllerProfile = {
  id: string;
  name: string;
  vendor: string;
  decks: 2 | 4;
  /** Lowercase substrings matched against the MIDI port name. */
  match: string[];
  /** Deck lamps. A plain number is a note on 0x90 | (deck channel). */
  lamps: Partial<Record<LampKey, LampSpec>>;
  /** Pad MIDI channels, zero-based, one per deck. */
  padChannels: number[];
  /** Pad note for hot cue 1..8. */
  padNotes: number[];
  /** 'color' sends rekordbox colour values; 'onoff' sends 0x7F / 0x00. */
  padStyle: 'color' | 'onoff';
  /** Hot cue colour values for padStyle 'color'. */
  padColors: number[] | null;
  /** FX ON lamp per deck. */
  fxLamp: { command: number; note: number } | null;
  /** Channel level meter LEDs. `command | deckIndex` sends value 0..127 on `cc`. */
  meter: { command: number; cc: number } | null;
  /** Jog display / screen messages. */
  jogDisplay: boolean;
  /** Latched beat FX lamp (DDJ-1000 class). */
  beatFxNote: { command: number; note: number } | null;
  /** Plain-English list of things this model cannot show over MIDI. */
  limits: string[];
  /** Where the map comes from. */
  source: string;
  /** Built-in confidence: 'verified' = checked against a message list. */
  verified: boolean;
};

const RB_PAD_CHANNELS = [7, 8];
const RB_PAD_NOTES = [0x00, 0x01, 0x02, 0x03, 0x40, 0x41, 0x42, 0x43];
const PAD_NOTES = [0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07];
const SERATO_PAD_CHANNELS = [7, 8, 9, 10];
const DDJ1000_PAD_CHANNELS = [7, 9, 11, 13];

export const CONTROLLER_PROFILES: ControllerProfile[] = [
  {
    id: 'ddj-rb',
    name: 'Pioneer DDJ-RB',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 2,
    match: ['ddj-rb', 'ddj rb', 'ddj_rb'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      pfl: 0x54,
      keylock: 0x1a,
      slip: 0x4e,
      quantize: 0x5c,
      loopin: { command: 0x97, note: 0x20 },
      loopout: { command: 0x97, note: 0x21 },
      reloop: { command: 0x97, note: 0x22 },
      beatloop: { command: 0x97, note: 0x12 },
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: RB_PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: { command: 0x94, note: 0x47 },
    meter: { command: 0xb0, cc: 0x02 },
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'Jog wheels have no screens on the DDJ-RB, so there is no jog display to light.',
      'Pads only light for stored hot cues and pad modes. There is no separate “track loaded” or “queued” pad lamp on this model.',
      'The MASTER key has no separate lamp message. Master is set with a long press of SYNC.',
      'The channel level meters are 4-LED channel meters (CC 0x02 on channels 1–2). They show deck level, not master level.',
    ],
    source: 'AlphaTheta DDJ-RB MIDI message list; Mixxx DDJ-RB mapping (jbramsden/DDJ-RB-MIXXX, Pioneer-DDJ-RB-scripts.js); openDJ DDJ-RB mapping.',
    verified: true,
  },
  {
    id: 'ddj-400',
    name: 'Pioneer DDJ-400',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 2,
    match: ['ddj-400', 'ddj 400', 'ddj_400'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      pfl: 0x54,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
      beatloop: 0x14,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: { command: 0x94, note: 0x47 },
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'The DDJ-400 has no channel level meter LEDs to drive.',
      'There is no jog display; the jog wheels have no screens.',
      'Pads have one colour and no separate “track loaded” lamp: pads light for stored hot cues only.',
      'There is no MASTER lamp message; master is set with SHIFT + SYNC.',
    ],
    source: 'AlphaTheta DDJ-400 MIDI message list; Mixxx built-in DDJ-400 mapping.',
    verified: true,
  },
  {
    id: 'ddj-sb3',
    name: 'Pioneer DDJ-SB3',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 2,
    match: ['ddj-sb3', 'ddj sb3', 'ddj_sb3', 'ddj-sb2', 'ddj-sb'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      master: 0x5c,
      pfl: 0x54,
      slip: 0x40,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
      beatloop: 0x14,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: RB_PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: { command: 0x94, note: 0x47 },
    meter: { command: 0xb0, cc: 0x02 },
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'There is no jog display on the DDJ-SB3.',
      'Pads are single colour. There is no separate “track loaded” pad lamp.',
    ],
    source: 'Pioneer DDJ-SB family MIDI message list; Mixxx DDJ-SB2/SB3 mapping (CC 0x02 meter, RB-style pads).',
    verified: true,
  },
  {
    id: 'ddj-flx4',
    name: 'Pioneer DDJ-FLX4',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 2,
    match: ['ddj-flx4', 'ddj flx4', 'ddj_flx4'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      master: 0x5c,
      pfl: 0x54,
      keylock: 0x1a,
      slip: 0x4e,
      quantize: 0x5c,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
      beatloop: 0x14,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: RB_PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: { command: 0x94, note: 0x47 },
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'The DDJ-FLX4 has no channel level meter LEDs to drive.',
      'There is no jog display.',
      'Pads light for stored hot cues only; there is no separate “track loaded” lamp.',
    ],
    source: 'AlphaTheta DDJ-FLX4 MIDI message list; Pioneer DDJ-RB/400 family lamp layout.',
    verified: true,
  },
  {
    id: 'ddj-1000',
    name: 'Pioneer DDJ-1000',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 4,
    match: ['ddj-1000', 'ddj 1000', 'ddj_1000', 'ddj-flx10'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      loopin: 0x10,
      loopout: 0x11,
      beatloop: 0x14,
      keylock: 0x1a,
      quantize: 0x35,
      slip: 0x40,
      reloop: 0x4d,
      pfl: 0x54,
      sync: 0x58,
      master: 0x5c,
    },
    padChannels: DDJ1000_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'color',
    padColors: [1, 18, 14, 22, 30, 42, 56, 62],
    fxLamp: null,
    meter: null,
    jogDisplay: true,
    beatFxNote: { command: 0x94, note: 0x46 },
    limits: [
      'The DDJ-1000 has no channel level meter LEDs to drive; it shows levels on its jog screens.',
      'Pads have no separate “track loaded” lamp; they show hot cues and pad colours.',
    ],
    source: 'AlphaTheta DDJ-1000 MIDI message list; Mixxx DDJ-1000 mapping; alexrster/rekordbox-dj DDJ-1000.midi.csv.',
    verified: true,
  },
  {
    id: 'ddj-800',
    name: 'Pioneer DDJ-800',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 2,
    match: ['ddj-800', 'ddj 800', 'ddj_800'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      loopin: 0x10,
      loopout: 0x11,
      beatloop: 0x14,
      keylock: 0x1a,
      quantize: 0x35,
      slip: 0x40,
      reloop: 0x4d,
      pfl: 0x54,
      sync: 0x58,
      master: 0x5c,
    },
    padChannels: [7, 8],
    padNotes: PAD_NOTES,
    padStyle: 'color',
    padColors: [1, 18, 14, 22, 30, 42, 56, 62],
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: { command: 0x94, note: 0x46 },
    limits: [
      'The DDJ-800 has no jog display and no channel level meter LEDs.',
      'Pads have no separate “track loaded” lamp; they show hot cues and pad colours.',
    ],
    source: 'AlphaTheta DDJ-800 MIDI message list; Pioneer DDJ-1000 family LED layout.',
    verified: true,
  },
  {
    id: 'ddj-sx',
    name: 'Pioneer DDJ-SX / SX2 / SX3',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 4,
    match: ['ddj-sx', 'ddj sx', 'ddj_sx'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      master: 0x5c,
      pfl: 0x54,
      keylock: 0x1a,
      slip: 0x40,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
      beatloop: 0x14,
    },
    padChannels: SERATO_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'color',
    padColors: [1, 18, 14, 22, 30, 42, 56, 62],
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'There is no jog display on the DDJ-SX.',
      'There is no MIDI channel level meter message on the DDJ-SX.',
      'Pads have no separate “track loaded” lamp; they show hot cues and pad colours.',
    ],
    source: 'Pioneer DDJ-SX MIDI message list; Mixxx DDJ-SX mapping; Mixxx Pioneer DDJ channel overview (Serato pads on channels 8–11).',
    verified: true,
  },
  {
    id: 'ddj-flx6',
    name: 'Pioneer DDJ-FLX6',
    vendor: 'AlphaTheta / Pioneer DJ',
    decks: 4,
    match: ['ddj-flx6', 'ddj flx6', 'ddj_flx6'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      master: 0x5c,
      pfl: 0x54,
      keylock: 0x1a,
      slip: 0x4e,
      quantize: 0x5c,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
      beatloop: 0x14,
    },
    padChannels: SERATO_PAD_CHANNELS,
    padNotes: RB_PAD_NOTES,
    padStyle: 'color',
    padColors: [1, 18, 14, 22, 30, 42, 56, 62],
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'There is no jog display on the DDJ-FLX6.',
      'The DDJ-FLX6 has no channel level meter LEDs to drive over MIDI.',
      'Pads have no separate “track loaded” lamp.',
    ],
    source: 'AlphaTheta DDJ-FLX6 MIDI message list; Pioneer DDJ family pad channels.',
    verified: true,
  },
  {
    id: 'mixtrack',
    name: 'Numark Mixtrack (Pro / Platinum / Pro 3)',
    vendor: 'Numark',
    decks: 2,
    match: ['mixtrack', 'mixtrack pro', 'mixtrack platinum'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      pfl: 0x54,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'No jog display.',
      'No channel level meter MIDI message; use Light Learn if your model exposes one.',
      'Pads light for stored hot cues only.',
    ],
    source: 'Community Mixxx Numark Mixtrack mappings; common MIDI note layout. Verify with Light Learn if a lamp differs.',
    verified: false,
  },
  {
    id: 'inpulse',
    name: 'Hercules Inpulse (300 / 500)',
    vendor: 'Hercules',
    decks: 2,
    match: ['inpulse', 'djcontrol inpulse', 'hercules'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      pfl: 0x54,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'No jog display.',
      'No channel level meter MIDI message.',
      'Pads light for stored hot cues only.',
    ],
    source: 'Community Mixxx Hercules Inpulse mappings. Verify with Light Learn if a lamp differs.',
    verified: false,
  },
  {
    id: 'reloop',
    name: 'Reloop Beatpad / Mixon',
    vendor: 'Reloop',
    decks: 2,
    match: ['reloop', 'beatpad', 'mixon', 'terminal mix'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      pfl: 0x54,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'No jog display.',
      'No channel level meter MIDI message on most models.',
      'Pads light for stored hot cues only.',
    ],
    source: 'Community Mixxx Reloop Beatpad/Mixon mappings. Verify with Light Learn if a lamp differs.',
    verified: false,
  },
  {
    id: 'traktor-kontrol',
    name: 'Traktor Kontrol S2 / S4',
    vendor: 'Native Instruments',
    decks: 2,
    match: ['traktor kontrol', 'kontrol s2', 'kontrol s4', 'traktor s2', 'traktor s4', 'traktor'],
    lamps: {
      play: 0x0b,
      cue: 0x0c,
      sync: 0x58,
      master: 0x5c,
      pfl: 0x54,
      loopin: 0x10,
      loopout: 0x11,
      reloop: 0x4d,
    },
    padChannels: RB_PAD_CHANNELS,
    padNotes: PAD_NOTES,
    padStyle: 'onoff',
    padColors: null,
    fxLamp: null,
    meter: null,
    jogDisplay: false,
    beatFxNote: null,
    limits: [
      'No jog display.',
      'No channel level meter MIDI message in generic MIDI mode.',
      'Pads light for stored hot cues only.',
    ],
    source: 'Community Mixxx Traktor Kontrol S2/S4 mappings. Verify with Light Learn if a lamp differs.',
    verified: false,
  },
];

export const GENERIC_PROFILE: ControllerProfile = {
  id: 'generic',
  name: 'Generic MIDI controller',
  vendor: 'Any MIDI device',
  decks: 4,
  match: [],
  lamps: {},
  padChannels: [],
  padNotes: PAD_NOTES,
  padStyle: 'onoff',
  padColors: null,
  fxLamp: null,
  meter: null,
  jogDisplay: false,
  beatFxNote: null,
  limits: [
    'No built-in lamp map for this controller. Every action works as an input; use Light Learn to teach each light.',
  ],
  source: 'Universal MIDI input; custom light bindings from Light Learn.',
  verified: false,
};

/** Extra aliases used by existing callers and older saved settings. */
const PROFILE_ALIASES: Record<string, string> = {
  'ddj-two-deck': 'ddj-400',
  'ddj-1000': 'ddj-1000',
};

export function profileById(id: string): ControllerProfile | undefined {
  const wanted = PROFILE_ALIASES[id] ?? id;
  if (wanted === 'generic') return GENERIC_PROFILE;
  return CONTROLLER_PROFILES.find((profile) => profile.id === wanted);
}

/** Detect the controller profile from a MIDI port name. Falls back to generic. */
export function detectControllerProfile(port: string): ControllerProfile {
  const name = (port || '').toLowerCase();
  if (name) {
    for (const profile of CONTROLLER_PROFILES) {
      if (profile.match.some((needle) => name.includes(needle))) return profile;
    }
  }
  return GENERIC_PROFILE;
}

/** Status byte for a deck lamp from a LampSpec. */
export function lampStatus(spec: LampSpec, deckIndex: number): number {
  if (typeof spec === 'number') return 0x90 | (deckIndex & 0x0f);
  return (spec.command & 0xf0) | ((spec.command & 0x0f) + deckIndex);
}

export function lampNote(spec: LampSpec): number {
  return typeof spec === 'number' ? spec : spec.note;
}

/** Rekordbox hot cue colour numbers (pad LED value). Index = pad 1..8. */
export const HOT_CUE_COLOR_VALUES = [1, 18, 14, 22, 30, 42, 56, 62];

export type LightLearnMessage = { type: 'note' | 'cc'; channel: number; number: number; value: number };

/** Turn a captured inbound MIDI message into a Light Learn output binding. */
export function learnLightBinding(message: LightLearnMessage, continuous = false): LightBinding {
  const status = (message.type === 'note' ? 0x90 : 0xb0) | (message.channel & 0x0f);
  return {
    status,
    data1: message.number & 0x7f,
    // On/off lamps send 0x7F when on and 0x00 when off (computed from state).
    // Meter lights send the live level value instead. `continuous` documents the target kind.
    data2: continuous ? undefined : undefined,
    label: `${message.type === 'note' ? 'Note' : 'CC'} ${message.number} · ch ${message.channel + 1}`,
  };
}

/** Light Learn targets shown in the UI. */
export const LIGHT_TARGETS: { key: string; label: string; continuous?: boolean }[] = [
  { key: 'play', label: 'Play' },
  { key: 'cue', label: 'Cue' },
  { key: 'sync', label: 'Sync' },
  { key: 'master', label: 'Master' },
  { key: 'pfl', label: 'PFL' },
  { key: 'keylock', label: 'Key lock' },
  { key: 'slip', label: 'Slip' },
  { key: 'quantize', label: 'Quantize' },
  { key: 'loopin', label: 'Loop in' },
  { key: 'loopout', label: 'Loop out' },
  { key: 'reloop', label: 'Reloop / exit' },
  { key: 'meter', label: 'Channel level meter', continuous: true },
  { key: 'pad:0', label: 'Pad 1 (hot cue 1)' },
  { key: 'pad:1', label: 'Pad 2 (hot cue 2)' },
  { key: 'pad:2', label: 'Pad 3 (hot cue 3)' },
  { key: 'pad:3', label: 'Pad 4 (hot cue 4)' },
  { key: 'pad:4', label: 'Pad 5 (hot cue 5)' },
  { key: 'pad:5', label: 'Pad 6 (hot cue 6)' },
  { key: 'pad:6', label: 'Pad 7 (hot cue 7)' },
  { key: 'pad:7', label: 'Pad 8 (hot cue 8)' },
];

/** One learned light binding: an exact MIDI message used when the target is on. */
export type LightBinding = { status: number; data1: number; data2?: number; label?: string };
export type CustomLightMap = Record<string, LightBinding>;
export type CustomProfile = { name: string; bindings: CustomLightMap };

export const CUSTOM_LIGHT_KEY = 'freq.midi.lightProfiles';

export function readCustomProfiles(): Record<string, CustomProfile> {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_LIGHT_KEY) || '{}') as Record<string, CustomProfile>;
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function writeCustomProfiles(value: Record<string, CustomProfile>) {
  try {
    localStorage.setItem(CUSTOM_LIGHT_KEY, JSON.stringify(value));
  } catch {
    /* private mode */
  }
}

/** A stable model key for custom light profiles: profile id plus a port hint. */
export function customProfileKey(profile: ControllerProfile, port: string): string {
  const clean = port.replace(/\s*(midi|in|out|input|output)\s*/gi, '').trim().toLowerCase();
  return `${profile.id}:${clean || 'default'}`;
}

/** Bindings saved for this port/model, or an empty map. */
export function customBindingsFor(profile: ControllerProfile, port: string): CustomLightMap {
  const all = readCustomProfiles();
  const key = customProfileKey(profile, port);
  if (all[key]) return all[key].bindings;
  // Also accept bindings keyed by the profile id alone.
  return all[profile.id]?.bindings ?? {};
}
