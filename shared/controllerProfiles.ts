/**
 * Controller profiles: model catalog, input family, pad layout and lamp maps.
 *
 * Input bindings are built per profile in desktop/src/dj/controllerMap.ts.
 * Lamp numbers come from vendor/Pioneer MIDI message lists and community
 * Mixxx mappings where available. Profiles marked verified:false use a
 * best-effort default map and can be fully remapped with MIDI Learn (inputs
 * and lights), then exported/imported as a JSON mapping profile.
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
  | 'beatloop'
  | 'load'
  | 'queued'
  | 'shift'
  | 'temprange'
  | 'browse'
  | 'fxlevel';

export type PadModeKey = 'cue' | 'loop' | 'jump' | 'fx' | 'sampler' | 'roller' | 'key';

export type InputStyle =
  | 'pioneer-ddj'
  | 'pioneer-nexus'
  | 'denon'
  | 'numark'
  | 'hercules'
  | 'traktor'
  | 'reloop'
  | 'roland'
  | 'allen-heath'
  | 'vestax'
  | 'rane'
  | 'gemini'
  | 'akai'
  | 'stanton'
  | 'generic';

export type EncoderMode = 'signed' | 'twos';

export type ControllerProfile = {
  id: string;
  name: string;
  vendor: string;
  decks: 2 | 4;
  /** Lowercase substrings matched against the MIDI port name. */
  match: string[];
  /** Input template family. */
  inputStyle: InputStyle;
  /** Relative encoder encoding: signed (64 = centre) or two's complement. */
  encoderMode: EncoderMode;
  /** Deck lamps. A plain number is a note on 0x90 | (deck channel). */
  lamps: Partial<Record<LampKey, LampSpec>>;
  /** Pad MIDI channels, zero-based, one per deck. */
  padChannels: number[];
  /** Pad note for hot cue 1..8. */
  padNotes: number[];
  /** 'color' sends rekordbox colour values; 'onoff' sends 0x7F / 0x00. */
  padStyle: 'color' | 'onoff';
  padColors: number[] | null;
  /** Pad-mode button lamps; command is 0x90-style and deck index is added. */
  padModeLeds: { command: number; notes: Record<PadModeKey, number> } | null;
  /** FX ON lamp per deck. */
  fxLamp: { command: number; note: number } | null;
  /** Channel level meter LEDs. `command | deckIndex` sends value 0..127 on `cc`. */
  meter: { command: number; cc: number } | null;
  /** Master level meter CC (value 0..127) when the model exposes one. */
  masterMeter: { command: number; cc: number } | null;
  /** Jog display / screen messages. */
  jogDisplay: boolean;
  /** Latched beat FX lamp (DDJ-1000 class). */
  beatFxNote: { command: number; note: number } | null;
  /** Plain-English list of things this model cannot show over MIDI. */
  limits: string[];
  /** Where the map comes from. */
  source: string;
  /** Built-in confidence: true = checked against a message list. */
  verified: boolean;
};

const RB_PAD_CHANNELS = [7, 8];
export const RB_PAD_NOTES = [0x00, 0x01, 0x02, 0x03, 0x40, 0x41, 0x42, 0x43];
export const PAD_NOTES = [0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07];
const SERATO_PAD_CHANNELS = [7, 8, 9, 10];
const DDJ1000_PAD_CHANNELS = [7, 9, 11, 13];
const DEFAULT_PAD_COLORS = [1, 18, 14, 22, 30, 42, 56, 62];

export const PAD_MODE_KEYS: PadModeKey[] = ['cue', 'loop', 'jump', 'fx', 'sampler', 'roller', 'key'];
export const PAD_MODE_NAMES: Record<PadModeKey, string> = {
  cue: 'Hot cue',
  loop: 'Beat loop',
  jump: 'Beat jump',
  fx: 'Pad FX',
  sampler: 'Sampler',
  roller: 'Roller',
  key: 'Key shift',
};

const DEFAULT_PAD_MODE_NOTES: Record<PadModeKey, number> = {
  cue: 0x1d,
  loop: 0x1e,
  jump: 0x1f,
  fx: 0x20,
  sampler: 0x21,
  roller: 0x22,
  key: 0x23,
};

const BASE_LAMPS: Partial<Record<LampKey, LampSpec>> = {
  play: 0x0b,
  cue: 0x0c,
  sync: 0x58,
  master: 0x5c,
  pfl: 0x54,
  keylock: 0x1a,
  slip: 0x40,
  quantize: 0x35,
  loopin: 0x10,
  loopout: 0x11,
  reloop: 0x4d,
  beatloop: 0x14,
  load: 0x45,
  queued: 0x44,
  shift: 0x46,
};

const DDJ_TWO_DECK_LAMPS: Partial<Record<LampKey, LampSpec>> = {
  ...BASE_LAMPS,
  slip: 0x4e,
  quantize: 0x5c,
};

type FamilySpec = {
  inputStyle: InputStyle;
  padChannels: number[];
  padNotes?: number[];
  padStyle?: 'color' | 'onoff';
  padColors?: number[] | null;
  meter?: { command: number; cc: number } | null;
  masterMeter?: { command: number; cc: number } | null;
  encoderMode?: EncoderMode;
  beatFxNote?: { command: number; note: number } | null;
  jogDisplay?: boolean;
  lamps?: Partial<Record<LampKey, LampSpec>>;
};

const FAMILY: Record<string, FamilySpec> = {
  pioneerDdj2: {
    inputStyle: 'pioneer-ddj', padChannels: RB_PAD_CHANNELS, padNotes: PAD_NOTES,
    padStyle: 'onoff', padColors: null, meter: null, encoderMode: 'signed',
  },
  pioneerDdj2Color: {
    inputStyle: 'pioneer-ddj', padChannels: RB_PAD_CHANNELS, padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed',
  },
  pioneerSerato: {
    inputStyle: 'pioneer-ddj', padChannels: SERATO_PAD_CHANNELS, padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed',
  },
  pioneer4: {
    inputStyle: 'pioneer-ddj', padChannels: DDJ1000_PAD_CHANNELS, padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed',
    masterMeter: { command: 0xb6, cc: 0x02 },
    beatFxNote: { command: 0x94, note: 0x46 }, jogDisplay: true,
  },
  pioneerNexus: {
    inputStyle: 'pioneer-nexus', padChannels: [0, 1, 2, 3], padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'signed',
  },
  denon: {
    inputStyle: 'denon', padChannels: [0, 1, 2, 3], padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'twos',
    lamps: { ...BASE_LAMPS, play: 0x0b, cue: 0x0c, sync: 0x58 },
  },
  numark: {
    inputStyle: 'numark', padChannels: [0, 1], padNotes: PAD_NOTES,
    padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 },
    encoderMode: 'signed', lamps: { ...BASE_LAMPS, quantize: 0x5c, slip: 0x4e },
  },
  hercules: {
    inputStyle: 'hercules', padChannels: [0, 1], padNotes: PAD_NOTES,
    padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 },
    encoderMode: 'twos', lamps: { ...BASE_LAMPS, sync: 0x58, master: 0x5c },
  },
  traktor: {
    inputStyle: 'traktor', padChannels: [0, 1, 2, 3], padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'twos',
  },
  reloop: {
    inputStyle: 'reloop', padChannels: [0, 1], padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    encoderMode: 'signed',
  },
  roland: {
    inputStyle: 'roland', padChannels: SERATO_PAD_CHANNELS, padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'signed',
  },
  allenHeath: {
    inputStyle: 'allen-heath', padChannels: [0, 1], padNotes: PAD_NOTES,
    padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'signed',
    lamps: { ...BASE_LAMPS, play: 0x0b, cue: 0x0c, pfl: 0x54 },
  },
  vestax: {
    inputStyle: 'vestax', padChannels: [0, 1], padNotes: PAD_NOTES,
    padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 },
    encoderMode: 'signed',
  },
  rane: {
    inputStyle: 'rane', padChannels: [0, 1, 2, 3], padNotes: PAD_NOTES,
    padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: { command: 0xb6, cc: 0x02 }, encoderMode: 'signed',
  },
  gemini: { inputStyle: 'gemini', padChannels: [0, 1], padNotes: PAD_NOTES, padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed' },
  akai: { inputStyle: 'akai', padChannels: [0, 1], padNotes: PAD_NOTES, padStyle: 'color', padColors: DEFAULT_PAD_COLORS, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed' },
  stanton: { inputStyle: 'stanton', padChannels: [0, 1], padNotes: PAD_NOTES, padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 }, encoderMode: 'signed' },
};

type ProfileSeed = {
  id: string;
  name: string;
  vendor: string;
  decks: 2 | 4;
  match: string[];
  family: FamilySpec;
  inputStyle?: InputStyle;
  verified?: boolean;
  lamps?: Partial<Record<LampKey, LampSpec>>;
  padChannels?: number[];
  padNotes?: number[];
  padStyle?: 'color' | 'onoff';
  padColors?: number[] | null;
  fxLamp?: { command: number; note: number } | null;
  meter?: { command: number; cc: number } | null;
  masterMeter?: { command: number; cc: number } | null;
  beatFxNote?: { command: number; note: number } | null;
  jogDisplay?: boolean;
  limits?: string[];
  source: string;
};

function makeProfile(seed: ProfileSeed): ControllerProfile {
  const f = seed.family;
  const supported = Boolean(seed.fxLamp || f.beatFxNote);
  return {
    id: seed.id,
    name: seed.name,
    vendor: seed.vendor,
    decks: seed.decks,
    match: seed.match,
    inputStyle: seed.inputStyle ?? f.inputStyle,
    encoderMode: f.encoderMode ?? 'signed',
    lamps: seed.lamps ?? f.lamps ?? BASE_LAMPS,
    padChannels: seed.padChannels ?? f.padChannels,
    padNotes: seed.padNotes ?? f.padNotes ?? PAD_NOTES,
    padStyle: seed.padStyle ?? f.padStyle ?? 'onoff',
    padColors: seed.padColors !== undefined ? seed.padColors : (f.padColors ?? null),
    padModeLeds: { command: 0x90, notes: { ...DEFAULT_PAD_MODE_NOTES } },
    fxLamp: seed.fxLamp !== undefined ? seed.fxLamp : { command: 0x94, note: 0x47 },
    meter: seed.meter !== undefined ? seed.meter : (f.meter ?? null),
    masterMeter: seed.masterMeter !== undefined ? seed.masterMeter : (f.masterMeter ?? null),
    jogDisplay: seed.jogDisplay ?? f.jogDisplay ?? false,
    beatFxNote: seed.beatFxNote !== undefined ? seed.beatFxNote : (f.beatFxNote ?? null),
    limits: seed.limits ?? [
      supported ? 'Built-in beat FX lights follow the app FX state.' : 'No dedicated beat FX lamp message in the default map; use Light Learn to bind one.',
      'Pad mode and loaded/queued lamps use the default template; use Light Learn if a model wires them to different notes.',
      'Every input and every lamp can be remapped with MIDI Learn and exported as a JSON mapping profile.',
    ],
    source: seed.source,
    verified: Boolean(seed.verified),
  };
}

const PIONEER_SOURCE = 'AlphaTheta/Pioneer DJ MIDI message lists; Mixxx / community DDJ mappings.';
const COMMUNITY_SOURCE = 'Built-in default map from community Mixxx mappings and standard DJ MIDI layout. Use MIDI Learn for model-specific differences.';

export const CONTROLLER_PROFILES: ControllerProfile[] = [
  // -------- Pioneer DJ / AlphaTheta DDJ --------
  {
    id: 'ddj-rb', name: 'Pioneer DDJ-RB', vendor: 'AlphaTheta / Pioneer DJ', decks: 2,
    match: ['ddj-rb', 'ddj rb', 'ddj_rb'], inputStyle: 'pioneer-ddj', encoderMode: 'signed',
    lamps: {
      play: 0x0b, cue: 0x0c, sync: 0x58, pfl: 0x54, keylock: 0x1a, slip: 0x4e, quantize: 0x5c,
      loopin: { command: 0x97, note: 0x20 }, loopout: { command: 0x97, note: 0x21 },
      reloop: { command: 0x97, note: 0x22 }, beatloop: { command: 0x97, note: 0x12 },
    },
    padChannels: RB_PAD_CHANNELS, padNotes: RB_PAD_NOTES, padStyle: 'onoff', padColors: null,
    padModeLeds: { command: 0x90, notes: { ...DEFAULT_PAD_MODE_NOTES } },
    fxLamp: { command: 0x94, note: 0x47 }, meter: { command: 0xb0, cc: 0x02 },
    masterMeter: null, jogDisplay: false, beatFxNote: null,
    limits: [
      'Jog wheels have no screens on the DDJ-RB, so there is no jog display to light.',
      'Pads light for stored hot cues and pad modes. Empty pads stay dark until a cue is stored or a pad-mode light is learned.',
      'The MASTER key has no separate lamp message. Master is set with a long press of SYNC.',
      'Channel level meters are 4-LED channel meters (CC 0x02 on channels 1-4). The master meter is learned with Light Learn.',
      'Tempo range, browse/load and Beat FX level lamp notes are not in the verified built-in map; they are Light Learn targets. Tempo range input and split cue input are MIDI Learn targets.',
      'The controller PHONES jack is USB audio channels 3/4. Studio tries the native 4-channel WASAPI helper (the Pioneer DDJ-RB driver is needed for Windows to expose 4 channels) and otherwise falls back to the 1.4.17 stereo path with a second output for cue.',
      'Master cue is a separate learnable input action that adds the master bus to headphones; split cue, tempo range and master cue can be mapped to spare buttons.',
    ],
    source: 'AlphaTheta DDJ-RB MIDI message list; Mixxx DDJ-RB mapping (jbramsden/DDJ-RB-MIXXX, Pioneer-DDJ-RB-scripts.js); openDJ DDJ-RB mapping.',
    verified: true,
  },
  makeProfile({ id: 'ddj-400', name: 'Pioneer DDJ-400', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-400', 'ddj 400', 'ddj_400'], family: FAMILY.pioneerDdj2, verified: true, source: PIONEER_SOURCE, limits: ['No channel level meter LEDs or jog screen on the DDJ-400. Pad mode and loaded/queued lamps use the default template; learn them if needed.'] }),
  makeProfile({ id: 'ddj-sb3', name: 'Pioneer DDJ-SB3 / SB2 / SB', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-sb3', 'ddj sb3', 'ddj_sb3', 'ddj-sb2', 'ddj-sb'], family: FAMILY.pioneerDdj2Color, verified: true, source: PIONEER_SOURCE, padNotes: RB_PAD_NOTES, padStyle: 'onoff', padColors: null, meter: { command: 0xb0, cc: 0x02 } }),
  makeProfile({ id: 'ddj-flx4', name: 'Pioneer DDJ-FLX4', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-flx4', 'ddj flx4', 'ddj_flx4'], family: FAMILY.pioneerDdj2, lamps: DDJ_TWO_DECK_LAMPS, verified: true, source: PIONEER_SOURCE, padNotes: RB_PAD_NOTES, padStyle: 'onoff', padColors: null }),
  makeProfile({ id: 'ddj-flx2', name: 'Pioneer DDJ-FLX2', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-flx2', 'ddj flx2'], family: FAMILY.pioneerDdj2, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-200', name: 'Pioneer DDJ-200', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-200', 'ddj 200'], family: FAMILY.pioneerDdj2, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-wego', name: 'Pioneer DDJ-WEGO / WEGO2-4', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-wego', 'ddj wego', 'ddj- rr', 'ddj-rr', 'ddj-rr'], family: FAMILY.pioneerDdj2, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-rev1', name: 'Pioneer DDJ-REV1', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-rev1', 'ddj rev1', 'ddj-rev1'], family: FAMILY.pioneerDdj2, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-rev5', name: 'Pioneer DDJ-REV5', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-rev5', 'ddj rev5'], family: FAMILY.pioneerDdj2Color, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-rev7', name: 'Pioneer DDJ-REV7', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-rev7', 'ddj rev7'], family: FAMILY.pioneerSerato, source: PIONEER_SOURCE, jogDisplay: true }),
  makeProfile({ id: 'ddj-flx6', name: 'Pioneer DDJ-FLX6 / FLX6-GT', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-flx6', 'ddj flx6', 'ddj_flx6'], family: FAMILY.pioneerSerato, verified: true, source: PIONEER_SOURCE, padNotes: RB_PAD_NOTES }),
  makeProfile({ id: 'ddj-800', name: 'Pioneer DDJ-800', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-800', 'ddj 800', 'ddj_800'], family: FAMILY.pioneerDdj2Color, verified: true, source: PIONEER_SOURCE, beatFxNote: { command: 0x94, note: 0x46 } }),
  makeProfile({
    id: 'ddj-1000', name: 'Pioneer DDJ-1000 / 1000SRT', vendor: 'AlphaTheta / Pioneer DJ', decks: 4,
    match: ['ddj-1000', 'ddj 1000', 'ddj_1000'], family: FAMILY.pioneer4, verified: true, source: PIONEER_SOURCE,
    limits: [
      'Built-in beat FX on/off lamps follow the app FX state.',
      'Channel meters and master meter follow live levels; jog display follows position, BPM, speed, time, cue, key and sync/master icons.',
      'Tempo range, browse/load and Beat FX level/select lamp notes are Light Learn targets; tempo range and split cue inputs are MIDI Learn targets.',
      'The controller PHONES jack is USB audio channels 3/4. When Windows exposes a 4-channel DDJ-1000 endpoint, Studio drives it with the native WASAPI helper (shared or exclusive); with only 2 channels it falls back to a separate Windows output for cue.',
      'Pad mode and loaded/queued lamps use the default template; use Light Learn if a model wires them to different notes.',
    ],
  }),
  makeProfile({ id: 'ddj-flx10', name: 'Pioneer DDJ-FLX10', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-flx10', 'ddj flx10', 'ddj_flx10'], family: FAMILY.pioneer4, source: PIONEER_SOURCE, verified: true }),
  makeProfile({ id: 'ddj-sx', name: 'Pioneer DDJ-SX / SX2 / SX3', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-sx', 'ddj sx', 'ddj_sx'], family: FAMILY.pioneerSerato, verified: true, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-sz', name: 'Pioneer DDJ-SZ / SZ2', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-sz', 'ddj sz', 'ddj_sz'], family: FAMILY.pioneerSerato, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-rz', name: 'Pioneer DDJ-RZ / RX / RX2', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-rz', 'ddj rz', 'ddj-rx', 'ddj rx'], family: FAMILY.pioneer4, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-rx3', name: 'Pioneer DDJ-RX3 / RX3', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['ddj-rx3', 'ddj rx3', 'rx3'], family: FAMILY.pioneer4, source: PIONEER_SOURCE }),
  makeProfile({ id: 'ddj-xz', name: 'Pioneer DDJ-XZ / XZ', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['ddj-xz', 'ddj xz', 'ddj_xz'], family: FAMILY.pioneer4, source: PIONEER_SOURCE }),
  makeProfile({ id: 'xdj-rr', name: 'Pioneer XDJ-RR / RX2 / RX3', vendor: 'AlphaTheta / Pioneer DJ', decks: 2, match: ['xdj-rr', 'xdj rr', 'xdj-rx2', 'xdj-rx3'], family: FAMILY.pioneerNexus, source: PIONEER_SOURCE }),
  makeProfile({ id: 'xdj-xz', name: 'Pioneer XDJ-XZ / AZ', vendor: 'AlphaTheta / Pioneer DJ', decks: 4, match: ['xdj-xz', 'xdj xz', 'xdj-az', 'xdj az'], family: FAMILY.pioneerNexus, source: PIONEER_SOURCE }),

  // -------- Denon DJ --------
  makeProfile({ id: 'denon-mc4000', name: 'Denon DJ MC4000', vendor: 'Denon DJ', decks: 2, match: ['mc4000', 'mc 4000'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-mc6000', name: 'Denon DJ MC6000 MK2', vendor: 'Denon DJ', decks: 4, match: ['mc6000', 'mc 6000'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-mc7000', name: 'Denon DJ MC7000', vendor: 'Denon DJ', decks: 4, match: ['mc7000', 'mc 7000'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-mcx8000', name: 'Denon DJ MCX8000', vendor: 'Denon DJ', decks: 4, match: ['mcx8000', 'mcx 8000'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-prime2', name: 'Denon DJ Prime 2', vendor: 'Denon DJ', decks: 2, match: ['prime 2', 'prime2', 'sc live 2'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-prime4', name: 'Denon DJ Prime 4 / Prime 4+', vendor: 'Denon DJ', decks: 4, match: ['prime 4', 'prime4', 'sc live 4'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-primego', name: 'Denon DJ Prime Go', vendor: 'Denon DJ', decks: 2, match: ['prime go', 'primego'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'denon-sc', name: 'Denon DJ SC5000 / SC6000 / SC Live', vendor: 'Denon DJ', decks: 4, match: ['sc5000', 'sc6000', 'sc live', 'denon dj sc'], family: FAMILY.denon, source: COMMUNITY_SOURCE }),

  // -------- Numark --------
  makeProfile({ id: 'mixtrack', name: 'Numark Mixtrack Pro 3 / Platinum FX / Pro FX', vendor: 'Numark', decks: 2, match: ['mixtrack', 'mixtrack pro', 'mixtrack platinum'], family: FAMILY.numark, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'numark-party', name: 'Numark Party Mix / Party Mix II', vendor: 'Numark', decks: 2, match: ['party mix', 'partymix'], family: FAMILY.numark, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'numark-ns6', name: 'Numark NS6II / NS6', vendor: 'Numark', decks: 4, match: ['ns6ii', 'ns6', 'ns 6'], family: FAMILY.numark, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'numark-nv', name: 'Numark NV / NVII', vendor: 'Numark', decks: 2, match: ['numark nv', 'nvii'], family: FAMILY.numark, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'numark-ns7', name: 'Numark NS7III / NS7II', vendor: 'Numark', decks: 2, match: ['ns7', 'ns 7'], family: FAMILY.numark, source: COMMUNITY_SOURCE }),

  // -------- Hercules --------
  makeProfile({ id: 'inpulse', name: 'Hercules DJControl Inpulse 200 / 300 / 500', vendor: 'Hercules', decks: 2, match: ['inpulse', 'djcontrol inpulse', 'hercules'], family: FAMILY.hercules, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'hercules-starlight', name: 'Hercules DJControl Starlight / Mix', vendor: 'Hercules', decks: 2, match: ['starlight', 'djcontrol mix', 'djcontrol compact'], family: FAMILY.hercules, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'hercules-rmx', name: 'Hercules DJConsole RMX / 4-Mx', vendor: 'Hercules', decks: 4, match: ['rmx', '4-mx', '4mx', 'dj console'], family: FAMILY.hercules, source: COMMUNITY_SOURCE }),

  // -------- Native Instruments Traktor --------
  makeProfile({ id: 'traktor-kontrol', name: 'Traktor Kontrol S2 / S3 / S4 / S5 / S8', vendor: 'Native Instruments', decks: 2, match: ['traktor kontrol', 'kontrol s2', 'kontrol s3', 'kontrol s4', 'kontrol s5', 'kontrol s8', 'traktor s2', 'traktor s4', 'traktor kontrol'], family: FAMILY.traktor, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'traktor-z1', name: 'Traktor Kontrol Z1 / Z2', vendor: 'Native Instruments', decks: 2, match: ['kontrol z1', 'kontrol z2', 'traktor z1'], family: FAMILY.traktor, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'traktor-x1', name: 'Traktor Kontrol X1 / X1 MK2', vendor: 'Native Instruments', decks: 4, match: ['kontrol x1', 'traktor x1'], family: FAMILY.traktor, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'traktor-f1', name: 'Traktor Kontrol F1 / D2', vendor: 'Native Instruments', decks: 4, match: ['kontrol f1', 'kontrol d2', 'traktor f1'], family: FAMILY.traktor, source: COMMUNITY_SOURCE }),

  // -------- Reloop --------
  makeProfile({ id: 'reloop', name: 'Reloop Beatpad 2 / Beatmix / Neon', vendor: 'Reloop', decks: 2, match: ['reloop', 'beatpad', 'beatmix', 'terminal mix'], family: FAMILY.reloop, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'reloop-mixon', name: 'Reloop Mixon 4 / Mixon 8', vendor: 'Reloop', decks: 4, match: ['mixon 4', 'mixon 8', 'mixon4', 'mixon8'], family: FAMILY.reloop, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'reloop-ready', name: 'Reloop Ready / Ready 4', vendor: 'Reloop', decks: 2, match: ['reloop ready', 'ready 4'], family: FAMILY.reloop, source: COMMUNITY_SOURCE }),

  // -------- Roland --------
  makeProfile({ id: 'roland-dj505', name: 'Roland DJ-505 / DJ-202', vendor: 'Roland', decks: 2, match: ['dj-505', 'dj 505', 'dj-202', 'dj 202', 'roland dj-20'], family: FAMILY.roland, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'roland-dj808', name: 'Roland DJ-808 / DJ-707M', vendor: 'Roland', decks: 4, match: ['dj-808', 'dj 808', 'dj-707', 'dj 707'], family: FAMILY.roland, source: COMMUNITY_SOURCE }),

  // -------- Allen & Heath --------
  makeProfile({ id: 'allen-heath-xone', name: 'Allen & Heath Xone:96 / K2 / PX5', vendor: 'Allen & Heath', decks: 4, match: ['xone', 'allen & heath'], family: FAMILY.allenHeath, inputStyle: 'allen-heath', source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'allen-heath-k', name: 'Allen & Heath XONE:K1 / K2', vendor: 'Allen & Heath', decks: 4, match: ['allen & heath xone:k', 'allen & heath xone k', 'xone:k1', 'xone:k2', 'xone k2'], family: FAMILY.allenHeath, inputStyle: 'allen-heath', source: COMMUNITY_SOURCE }),

  // -------- Vestax --------
  makeProfile({ id: 'vestax-vci', name: 'Vestax VCI-100 / VCI-300 / VCI-380', vendor: 'Vestax', decks: 2, match: ['vestax', 'vci-100', 'vci-300', 'vci-380', 'vci'], family: FAMILY.vestax, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'vestax-vcm', name: 'Vestax VCM-100 / Typhoon / Spin', vendor: 'Vestax', decks: 2, match: ['vcm-100', 'typhoon', 'vestax spin'], family: FAMILY.vestax, source: COMMUNITY_SOURCE }),

  // -------- Rane / other majors --------
  makeProfile({ id: 'rane', name: 'Rane One / Seventy / Seventy-Two / Four', vendor: 'Rane', decks: 2, match: ['rane one', 'rane seventy', 'rane four', 'rane performer', 'rane mp2015', 'rane'], family: FAMILY.rane, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'gemini', name: 'Gemini G2V / GMX / CDJ', vendor: 'Gemini', decks: 2, match: ['gemini', 'g2v', 'gmx'], family: FAMILY.gemini, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'akai', name: 'Akai Professional / AFX / AMX', vendor: 'Akai', decks: 2, match: ['akai', 'afx', 'amx'], family: FAMILY.akai, source: COMMUNITY_SOURCE }),
  makeProfile({ id: 'stanton', name: 'Stanton DJ / SC / SCS', vendor: 'Stanton', decks: 2, match: ['stanton', 'scs'], family: FAMILY.stanton, source: COMMUNITY_SOURCE }),
];

export const GENERIC_PROFILE: ControllerProfile = {
  id: 'generic',
  name: 'Generic MIDI controller',
  vendor: 'Any MIDI device',
  decks: 4,
  match: [],
  inputStyle: 'generic',
  encoderMode: 'signed',
  lamps: {},
  padChannels: [],
  padNotes: PAD_NOTES,
  padStyle: 'onoff',
  padColors: null,
  padModeLeds: null,
  fxLamp: null,
  meter: null,
  masterMeter: null,
  jogDisplay: false,
  beatFxNote: null,
  limits: [
    'No built-in map for this controller yet. Every action can be learned as an input in MIDI Learn.',
    'Every lamp can be learned in Light Learn, then saved and exported as a JSON mapping profile.',
  ],
  source: 'Universal MIDI input; learned mappings and lights.',
  verified: false,
};

const PROFILE_ALIASES: Record<string, string> = {
  'ddj-two-deck': 'ddj-400',
  'denon-dj-prime': 'denon-prime4',
  'hercules-dj': 'inpulse',
  'native-instruments-traktor': 'traktor-kontrol',
  'pioneer-ddj-rb': 'ddj-rb',
  'pioneer-ddj-series': 'ddj-400',
  'pioneer-nexus': 'xdj-xz',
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
    // Specific models first: longer match strings win, so DDJ-FLX10 does not
    // fall into DDJ-FLX or DDJ-1000, and DDJ-FLX4 does not fall into FLX.
    let best: { profile: ControllerProfile; score: number } | null = null;
    for (const profile of CONTROLLER_PROFILES) {
      for (const needle of profile.match) {
        if (needle && name.includes(needle)) {
          const score = needle.length + (profile.verified ? 0.5 : 0);
          if (!best || score > best.score) best = { profile, score };
        }
      }
    }
    if (best) return best.profile;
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
    data2: continuous ? undefined : undefined,
    label: `${message.type === 'note' ? 'Note' : 'CC'} ${message.number} · ch ${message.channel + 1}`,
  };
}

/** Light Learn targets shown in the UI. Deck targets are prefixed A:/B: in the stored map. */
export const LIGHT_TARGETS: { key: string; label: string; continuous?: boolean; global?: boolean }[] = [
  { key: 'play', label: 'Play / pause' },
  { key: 'cue', label: 'Cue' },
  { key: 'sync', label: 'Sync' },
  { key: 'master', label: 'Master sync' },
  { key: 'pfl', label: 'Headphone cue (PFL)' },
  { key: 'keylock', label: 'Key lock' },
  { key: 'slip', label: 'Slip' },
  { key: 'quantize', label: 'Quantize' },
  { key: 'loopin', label: 'Loop in' },
  { key: 'loopout', label: 'Loop out' },
  { key: 'reloop', label: 'Reloop / exit' },
  { key: 'beatloop', label: 'Beat loop' },
  { key: 'load', label: 'Track loaded' },
  { key: 'queued', label: 'Track queued' },
  { key: 'padmode:cue', label: 'Pad mode: Hot cue' },
  { key: 'padmode:loop', label: 'Pad mode: Beat loop' },
  { key: 'padmode:jump', label: 'Pad mode: Beat jump' },
  { key: 'padmode:fx', label: 'Pad mode: Pad FX' },
  { key: 'padmode:sampler', label: 'Pad mode: Sampler' },
  { key: 'padmode:roller', label: 'Pad mode: Roller' },
  { key: 'padmode:key', label: 'Pad mode: Key shift' },
  { key: 'fx', label: 'Channel FX' },
  { key: 'meter', label: 'Channel level meter', continuous: true },
  { key: 'pad:0', label: 'Pad 1' },
  { key: 'pad:1', label: 'Pad 2' },
  { key: 'pad:2', label: 'Pad 3' },
  { key: 'pad:3', label: 'Pad 4' },
  { key: 'pad:4', label: 'Pad 5' },
  { key: 'pad:5', label: 'Pad 6' },
  { key: 'pad:6', label: 'Pad 7' },
  { key: 'pad:7', label: 'Pad 8' },
  { key: 'temprange', label: 'Tempo range lamp' },
  { key: 'browse', label: 'Browse / load lamp' },
  { key: 'fxlevel', label: 'Beat FX level lamp (follows FX knob)', continuous: true },
  { key: 'beatfx', label: 'Beat FX on lamp', global: true },
  { key: 'beatfx:echo', label: 'Beat FX Echo lamp', global: true },
  { key: 'beatfx:delay', label: 'Beat FX Delay lamp', global: true },
  { key: 'beatfx:reverb', label: 'Beat FX Reverb lamp', global: true },
  { key: 'beatfx:flanger', label: 'Beat FX Flanger lamp', global: true },
  { key: 'beatfx:phaser', label: 'Beat FX Phaser lamp', global: true },
  { key: 'beatfx:crush', label: 'Beat FX Crusher lamp', global: true },
  { key: 'beatfx:filter', label: 'Beat FX Filter lamp', global: true },
  { key: 'mastermeter', label: 'Master level meter', continuous: true, global: true },
];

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
  return all[profile.id]?.bindings ?? {};
}
