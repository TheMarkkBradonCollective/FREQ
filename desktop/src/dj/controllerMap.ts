/**
 * Built-in DJ controller MIDI maps and message parsing.
 * Pure module: no React, no DOM. Safe to test with Node.
 *
 * The built-in map is generated from the detected controller profile
 * (pad channels, pad notes, encoder mode, profile match) and can be extended
 * or replaced completely by saved MIDI Learn bindings per controller.
 */

import {
  detectControllerProfile,
  type ControllerProfile,
} from '../../../shared/controllerProfiles.ts';
import type { MidiBinding } from '../../../shared/midiMappings.ts';
import {
  applyAbsoluteCalibration,
  applyJogCalibration,
  calibrationKindForAction,
  isCalibratedAbsoluteAction,
  normalizeCalibration,
  type ControllerCalibration,
} from '../../../shared/controllerCalibration.ts';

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

export type MidiActionEvent = {
  action: string;
  /** Normalized 0..1 (14-bit aware). */
  value: number;
  edge: MidiEdge;
  /** Control value 0..127 compatible with legacy desk handlers (relative encoders are 64-centred). */
  raw: number;
  /** Source resolution: 14-bit pair, relative encoder, absolute. */
  bits: 7 | 14;
  relative?: boolean;
  shifted?: boolean;
};

export type LearnResult = {
  action: string;
  shift: boolean;
  binding: MidiBinding;
};

export type EngineHandleResult = {
  event: MidiActionEvent | null;
  raw?: RawMidiInput;
  mapped: string;
  action: string;
  learn?: LearnResult;
};

/** Parse a Web MIDI data array into a control change or note message. */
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

/** Signed movement for a relative encoder: signed (64 centre) or two's complement. */
export function relativeDeltaFor(value: number, mode: 'signed' | 'twos' = 'signed'): number {
  const v = Math.max(0, Math.min(127, Number(value) || 0));
  if (mode === 'twos') return v >= 64 ? v - 128 : v;
  return v - 64;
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

export function padChannelsFor(port: string): number[] {
  return [...detectControllerProfile(port).padChannels];
}

const PAD_MODE_INPUTS: { note: number; mode: string }[] = [
  { note: 0x31, mode: 'cue' },
  { note: 0x32, mode: 'loop' },
  { note: 0x33, mode: 'jump' },
  { note: 0x34, mode: 'fx' },
  { note: 0x36, mode: 'sampler' },
  { note: 0x37, mode: 'roller' },
  { note: 0x38, mode: 'key' },
];

function mapKey(type: MidiKind, channel: number, number: number, shift = false): string {
  return `${shift ? 'S:' : ''}${type}:${channel}:${number}`;
}

const cachedMaps = new Map<string, Map<string, DefaultBinding>>();

function buildCoreMap(profileKey: string, profile: ControllerProfile): Map<string, DefaultBinding> {
  const map = new Map<string, DefaultBinding>();
  const add = (type: MidiKind, channel: number, number: number, action: string) => {
    map.set(mapKey(type, channel, number), { type, channel, number, action });
  };

  DECK_CHANNELS.forEach((deck, index) => {
    // Deck transport and performance buttons.
    add('note', index, 0x0b, `play:${deck}`);
    add('note', index, 0x0c, `cue:${deck}`);
    add('note', index, 0x58, `sync:${deck}`);
    add('note', index, 0x5d, `mastersync:${deck}`);
    add('note', index, 0x5c, `master:${deck}`);
    add('note', index, 0x1a, `key:${deck}`);
    add('note', index, 0x40, `slip:${deck}`);
    add('note', index, 0x54, `pfl:${deck}`);
    add('note', index, 0x10, `loopin:${deck}`);
    add('note', index, 0x11, `loopout:${deck}`);
    add('note', index, 0x4d, `reloop:${deck}`);
    add('note', index, 0x14, `beatloop:${deck}`);
    add('note', index, 0x15, `cueset:${deck}`);
    add('note', index, 0x35, 'quantize');
    add('note', index, 0x42, `fx:${deck}`);
    add('note', index, 0x43, `fxoff:${deck}`);
    add('note', index, 0x5e, `bend:${deck}:down`);
    add('note', index, 0x5f, `bend:${deck}:up`);
    add('note', index, 0x16, `assign:${deck}:A`);
    add('note', index, 0x1d, `assign:${deck}:THRU`);
    add('note', index, 0x18, `assign:${deck}:B`);

    // Pad mode select buttons.
    for (const item of PAD_MODE_INPUTS) {
      add('note', index, item.note, `padmode:${deck}:${item.mode}`);
    }

    // Deck mixer controls (MSB CCs, 0..127). The LSB CCs at +0x20 are combined
    // into 14-bit values by MidiControllerEngine when the controller sends them.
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

  // Mixer master section, filters, browsing, cue mix.
  add('cc', 6, 0x1f, 'cross');
  add('cc', 6, 0x08, 'mastergain');
  add('cc', 6, 0x03, 'cuemix');
  add('cc', 6, 0x04, 'cuelevel');
  add('cc', 6, 0x02, 'mic');
  add('note', 6, 0x3f, 'shift');
  add('note', 6, 0x4f, 'fxnext');
  add('note', 6, 0x4e, 'fxprev');
  DECK_CHANNELS.forEach((deck, index) => {
    add('cc', 6, 0x17 + index, `filter:${deck}`);
    add('cc', 6, 0x40, 'browse');
    add('note', 6, 0x46 + index, `load:${deck}`);
    add('note', 6, 0x60 + index, `fxselect:${index + 1}`);
  });

  // Beat FX unit (channel 5 = zero-based 4).
  add('cc', 4, 0x02, 'fxwet');
  add('cc', 4, 0x03, 'fxbeats');
  add('note', 4, 0x46, 'beatfx');
  add('note', 4, 0x4f, 'fxbeatnext');
  add('note', 4, 0x4e, 'fxbeatprev');

  // Hot cue / performance pads. Pad notes come from the controller profile.
  profile.padChannels.forEach((channel, deckIndex) => {
    const deck = DECK_CHANNELS[deckIndex];
    if (!deck) return;
    for (let pad = 0; pad < 8; pad += 1) {
      add('note', channel, profile.padNotes[pad] ?? pad, `hot:${deck}:${pad}`);
    }
  });

  // Some profiles expose an explicit shift button / cue mix on other channels.
  if (profile.inputStyle === 'allen-heath' || profile.inputStyle === 'rane' || profile.inputStyle === 'vestax') {
    add('cc', 6, 0x05, 'cuemix');
    add('cc', 6, 0x06, 'cuelevel');
  }
  void profileKey;
  return map;
}

function mapFor(port: string): { profile: ControllerProfile; map: Map<string, DefaultBinding> } {
  const profile = detectControllerProfile(port);
  const key = `${profile.id}|${profile.padChannels.join(',')}|${profile.padNotes.join(',')}`;
  let map = cachedMaps.get(key);
  if (!map) {
    map = buildCoreMap(key, profile);
    cachedMaps.set(key, map);
  }
  return { profile, map };
}

/** Built-in binding for a raw MIDI message for this port's profile. */
export function defaultBindingFor(
  input: { type: MidiKind; channel: number; number: number },
  port = '',
  shift = false,
): DefaultBinding | undefined {
  void shift;
  return mapFor(port).map.get(mapKey(input.type, input.channel, input.number));
}

/** First built-in binding for an action, used to show "Default: CC 7" in MIDI Learn. */
export function defaultBindingForAction(action: string, port = '', shift = false): DefaultBinding | undefined {
  void shift;
  for (const binding of mapFor(port).map.values()) {
    if (binding.action === action) return binding;
  }
  // Shifted actions (clear hot cue, loop half/double, reloop, master) use the base control + Shift.
  for (const binding of mapFor(port).map.values()) {
    if (shiftActionFor(binding.action) === action) return binding;
  }
  return undefined;
}

/** Every built-in binding for a profile/port, for tests and the mapping browser. */
export function builtInBindingsFor(port: string): DefaultBinding[] {
  return [...mapFor(port).map.values()];
}

/** Actions that take a continuous value; used for 14-bit pairing and coalescing. */
export function isContinuousAction(action: string): boolean {
  const kind = action.split(':')[0];
  return ['pitch', 'trim', 'eqhi', 'eqmid', 'eqlow', 'fader', 'filter', 'cross', 'mastergain', 'fxwet', 'mic', 'cuemix', 'cuelevel'].includes(kind);
}

export function isRelativeAction(action: string): boolean {
  const kind = action.split(':')[0];
  return kind === 'jog' || kind === 'browse' || action === 'fxbeat' || action === 'fxselect';
}

/** Shift layer action transform when a controller holds its software/learned shift key. */
export function shiftActionFor(action: string): string {
  const [kind, a, b] = action.split(':');
  if (kind === 'hot') return `clearhot:${a}:${b}`;
  if (kind === 'sync') return `master:${a}`;
  if (kind === 'loopin') return `loophalf:${a}`;
  if (kind === 'loopout') return `loopdouble:${a}`;
  if (kind === 'beatloop') return `reloop:${a}`;
  if (kind === 'play') return `cue:${a}`;
  if (kind === 'fx') return `fxoff:${a}`;
  if (kind === 'padmode') return `padmodecycle:${a}`;
  return action;
}

/**
 * Stateful MIDI input engine for one controller session.
 * Pure TypeScript: testable with a virtual MIDI port and no browser.
 */
export class MidiControllerEngine {
  port = '';
  profile: ControllerProfile;
  custom: MidiBinding[] = [];
  calibration: ControllerCalibration = normalizeCalibration(undefined);
  armedAction: string | null = null;
  armedShift = false;
  shiftHeld = false;
  private customMap = new Map<string, string>();
  private customShiftMap = new Map<string, string>();
  private activeNotes = new Map<string, { action: string; at: number }>();
  private cc14 = new Map<string, { msb: number; at: number }>();
  private lastNoteOn = new Map<string, number>();

  constructor(port = '', custom: MidiBinding[] = [], calibration?: Partial<ControllerCalibration>) {
    this.profile = detectControllerProfile(port);
    this.calibration = normalizeCalibration(calibration);
    this.setPort(port, custom);
  }

  setCalibration(calibration?: Partial<ControllerCalibration>) {
    this.calibration = normalizeCalibration(calibration);
  }

  setPort(port: string, custom?: MidiBinding[]) {
    this.port = port;
    this.profile = detectControllerProfile(port);
    if (custom) this.setCustom(custom);
  }

  setCustom(bindings: MidiBinding[] | undefined) {
    this.custom = bindings ? bindings.slice() : [];
    this.customMap.clear();
    this.customShiftMap.clear();
    for (const binding of this.custom) {
      const key = mapKey(binding.type, binding.channel, binding.number);
      if (binding.shift) this.customShiftMap.set(key, binding.action);
      else this.customMap.set(key, binding.action);
    }
  }

  arm(action: string | null, shift = false) {
    this.armedAction = action;
    this.armedShift = shift;
  }

  /** Reset state after unplug / port switch: release held notes and shift. */
  reset() {
    this.activeNotes.clear();
    this.cc14.clear();
    this.lastNoteOn.clear();
    this.shiftHeld = false;
  }

  /** Clean up stuck notes (a missed note-off) and return their release events. */
  releaseStuck(now = Date.now(), maxMs = 6000): MidiActionEvent[] {
    const out: MidiActionEvent[] = [];
    for (const [key, active] of this.activeNotes) {
      if (now - active.at < maxMs) continue;
      this.activeNotes.delete(key);
      out.push({ action: active.action, value: 0, edge: 'note-off', raw: 0, bits: 7 });
      if (active.action === 'shift') this.shiftHeld = false;
    }
    for (const [key, item] of this.cc14) {
      if (now - item.at > 250) this.cc14.delete(key);
    }
    return out;
  }

  handle(data: ArrayLike<number> | null | undefined, port = this.port, now = Date.now()): EngineHandleResult {
    if (port && port !== this.port) this.setPort(port);
    const raw = decodeMidi(data);
    if (!raw) return { event: null, mapped: 'Other MIDI message', action: '' };

    if (raw.type === 'note') return this.handleNote(raw, now);
    return this.handleCc(raw, now);
  }

  private resolveCustom(type: MidiKind, channel: number, number: number, shift: boolean): string | undefined {
    return (shift ? this.customShiftMap : this.customMap).get(mapKey(type, channel, number));
  }

  private resolve(type: MidiKind, channel: number, number: number, shiftHeld: boolean, port: string): { action: string; shifted: boolean; learned: boolean } | null {
    const normalCustom = this.resolveCustom(type, channel, number, false);
    const shiftCustom = this.resolveCustom(type, channel, number, true);
    if (shiftHeld) {
      if (shiftCustom) return { action: shiftCustom, shifted: true, learned: true };
      if (normalCustom) return { action: shiftActionFor(normalCustom), shifted: true, learned: true };
      const def = defaultBindingFor({ type, channel, number }, port);
      if (def) return { action: shiftActionFor(def.action), shifted: true, learned: false };
      return null;
    }
    if (normalCustom) return { action: normalCustom, shifted: false, learned: true };
    const def = defaultBindingFor({ type, channel, number }, port);
    if (def) return { action: def.action, shifted: false, learned: false };
    // Physical Shift on many controllers sends a different note/CC number.
    // A shift-learned binding is tried when no normal binding exists.
    if (shiftCustom) return { action: shiftCustom, shifted: true, learned: true };
    return null;
  }

  private handleNote(raw: RawMidiInput, now: number): EngineHandleResult {
    const key = `${raw.channel}:${raw.number}`;
    if (raw.edge === 'note-on') {
      // Armed MIDI Learn captures the next button press.
      if (this.armedAction) {
        const learned: LearnResult = {
          action: this.armedAction,
          shift: this.armedShift,
          binding: {
            type: 'note', channel: raw.channel, number: raw.number, action: this.armedAction,
            ...(this.armedShift ? { shift: true } : {}),
          },
        };
        const action = this.armedAction;
        this.armedAction = null;
        this.armedShift = false;
        const isShift = action === 'shift';
        if (isShift) this.shiftHeld = true;
        this.activeNotes.set(key, { action, at: now });
        return {
          event: { action, value: raw.value / 127, edge: 'note-on', raw: raw.value, bits: 7, shifted: learned.shift || undefined },
          raw, mapped: `Bound: ${actionName(action)}`, action, learn: learned,
        };
      }
      // Ignore duplicate note-on while the same physical button is held.
      if (this.activeNotes.has(key)) return { event: null, raw, mapped: 'Held (duplicate ignored)', action: '' };
      const resolved = this.resolve('note', raw.channel, raw.number, this.shiftHeld, this.port);
      if (!resolved) return { event: null, raw, mapped: 'Not mapped', action: '' };
      let action = resolved.action;
      // Software shift on a controller with a learned shift key: do not shift the shift key itself.
      if (this.shiftHeld && resolved.action !== 'shift' && !resolved.shifted) action = shiftActionFor(resolved.action);
      const isShift = action === 'shift';
      if (isShift) this.shiftHeld = true;
      this.activeNotes.set(key, { action, at: now });
      this.lastNoteOn.set(key, now);
      return {
        event: { action, value: raw.value / 127, edge: 'note-on', raw: raw.value, bits: 7, shifted: this.shiftHeld || undefined },
        raw, mapped: actionName(action) + (resolved.learned ? ' · custom' : '') + (this.shiftHeld && !isShift ? ' · shift' : ''), action,
      };
    }

    // note-off / zero-velocity note-on
    const active = this.activeNotes.get(key);
    if (!active) return { event: null, raw, mapped: 'Not mapped', action: '' };
    this.activeNotes.delete(key);
    if (active.action === 'shift') this.shiftHeld = false;
    return {
      event: { action: active.action, value: 0, edge: 'note-off', raw: raw.value, bits: 7 },
      raw, mapped: actionName(active.action) + ' release', action: active.action,
    };
  }

  private handleCc(raw: RawMidiInput, now: number): EngineHandleResult {
    const number = raw.number;
    const msbNumber = number >= 0x20 && number <= 0x5f ? number - 0x20 : null;

    if (this.armedAction && raw.value > 0) {
      // Learn the exact CC that moved. Continuous controls are recognised by the armed action.
      const learned: LearnResult = {
        action: this.armedAction,
        shift: this.armedShift,
        binding: {
          type: 'cc', channel: raw.channel, number: raw.number, action: this.armedAction,
          ...(this.armedShift ? { shift: true } : {}),
        },
      };
      const action = this.armedAction;
      this.armedAction = null;
      this.armedShift = false;
      const isShift = action === 'shift';
      if (isShift) this.shiftHeld = true;
      return {
        event: { action, value: raw.value / 127, edge: 'cc', raw: raw.value, bits: 7 },
        raw, mapped: `Bound: ${actionName(action)}`, action, learn: learned,
      };
    }

    // 14-bit pair: LSB CC at MSB+0x20 with a recent MSB for the same channel.
    if (msbNumber != null) {
      const msbResolved = this.resolve('cc', raw.channel, msbNumber, this.shiftHeld, this.port);
      const pending = this.cc14.get(`${raw.channel}:${msbNumber}:${this.shiftHeld ? 1 : 0}`);
      if (msbResolved && pending && now - pending.at < 120) {
        this.cc14.delete(`${raw.channel}:${msbNumber}:${this.shiftHeld ? 1 : 0}`);
        const combined = ((pending.msb & 0x7f) << 7) | (raw.value & 0x7f);
        let action = msbResolved.action;
        let shifted = msbResolved.shifted;
        if (this.shiftHeld && action !== 'shift' && !shifted) {
          action = shiftActionFor(action);
          shifted = true;
        }
        const relative = isRelativeAction(action);
        const deltaMode = this.profile.encoderMode;
        let legacyRaw = raw.value;
        if (relative) {
          const delta = deltaMode === 'twos' ? (combined >= 8192 ? combined - 16384 : combined) : combined - 8192;
          legacyRaw = Math.max(0, Math.min(127, 64 + Math.round(delta / 128)));
        }
        return {
          event: {
            action,
            value: relative ? Math.abs(combined - 8192) / 8192 : combined / 16383,
            edge: 'cc',
            raw: legacyRaw,
            bits: 14,
            relative,
            shifted: shifted || undefined,
          },
          raw,
          mapped: actionName(action) + ' · 14-bit',
          action,
        };
      }
    }

    const resolved = this.resolve('cc', raw.channel, raw.number, this.shiftHeld, this.port);
    if (!resolved) return { event: null, raw, mapped: 'Not mapped', action: '' };
    let action = resolved.action;
    let shifted = resolved.shifted;
    if (this.shiftHeld && action !== 'shift' && !shifted) {
      action = shiftActionFor(action);
      shifted = true;
    }
    if (action === 'shift') {
      this.shiftHeld = raw.value > 0;
      return {
        event: { action, value: raw.value / 127, edge: 'cc', raw: raw.value, bits: 7 },
        raw, mapped: actionName(action), action,
      };
    }

    // Remember MSB for a possible following 14-bit LSB.
    if (msbNumber == null && raw.number < 0x20) {
      this.cc14.set(`${raw.channel}:${raw.number}:${this.shiftHeld ? 1 : 0}`, { msb: raw.value, at: now });
    }

    const relative = isRelativeAction(action);
    if (relative) {
      const delta = relativeDeltaFor(raw.value, this.profile.encoderMode);
      if (action.startsWith('jog')) {
        // Jog wheels use the jog calibration (centre, deadzone, range, invert).
        const legacyRaw = Math.max(0, Math.min(127, 64 + delta));
        const jog = applyJogCalibration(legacyRaw, this.calibration.jog);
        return {
          event: { action, value: jog.value, edge: 'cc', raw: jog.raw, bits: 7, relative: true, shifted: shifted || undefined },
          raw,
          mapped: actionName(action) + (resolved.learned ? ' · custom' : ''),
          action,
        };
      }
      return {
        event: {
          action,
          value: relative ? Math.abs(delta) / 64 : raw.value / 127,
          edge: 'cc',
          raw: Math.max(0, Math.min(127, 64 + delta)),
          bits: 7,
          relative: true,
          shifted: shifted || undefined,
        },
        raw,
        mapped: actionName(action) + (resolved.learned ? ' · custom' : ''),
        action,
      };
    }
    if (isCalibratedAbsoluteAction(action)) {
      // Faders, crossfader, pitch, filters, EQ, trims, mic and cue knobs follow
      // the saved per-profile range calibration.
      const kind = calibrationKindForAction(action);
      const cal = applyAbsoluteCalibration(raw.value, this.calibration[kind]);
      return {
        event: { action, value: cal.value, edge: 'cc', raw: cal.raw, bits: 7, shifted: shifted || undefined },
        raw,
        mapped: actionName(action) + (resolved.learned ? ' · custom' : '') + (shifted ? ' · shift' : ''),
        action,
      };
    }
    return {
      event: {
        action,
        value: raw.value / 127,
        edge: 'cc',
        raw: raw.value,
        bits: 7,
        shifted: shifted || undefined,
      },
      raw,
      mapped: actionName(action) + (resolved.learned ? ' · custom' : '') + (shifted ? ' · shift' : ''),
      action,
    };
  }
}

/** Human name for an action, shown in the MIDI monitor and learn grid. */
export function actionName(action: string): string {
  const [kind, a, b, c] = action.split(':');
  const deck = a ? `Deck ${a}` : '';
  switch (kind) {
    case 'cross': return 'Crossfader';
    case 'mastergain': return 'Master level';
    case 'fxwet': return 'Beat FX level';
    case 'fxbeats': return 'Beat FX beat select';
    case 'fxselect': return `Beat FX ${a || 'select'}`;
    case 'fxnext': return 'Beat FX next';
    case 'fxprev': return 'Beat FX previous';
    case 'fxbeatnext': return 'Beat FX beats +';
    case 'fxbeatprev': return 'Beat FX beats -';
    case 'beatfx': return 'Beat FX on / off';
    case 'mic': return 'Mic level';
    case 'cuemix': return 'Headphone mix';
    case 'cuelevel': return 'Headphone level';
    case 'splitcue': return 'Split cue (cue left / master right)';
    case 'mastercue': return 'Master cue (listen to master in headphones)';
    case 'temprange': return `${deck} tempo range`;
    case 'browse': return 'Browse / select track';
    case 'quantize': return 'Quantize';
    case 'shift': return 'Shift layer';
    case 'play': return `${deck} play / pause`;
    case 'cue': return `${deck} cue`;
    case 'cueset': return `${deck} set cue point`;
    case 'sync': return `${deck} sync`;
    case 'master': return `${deck} master sync`;
    case 'mastersync': return `${deck} master sync`;
    case 'pfl': return `${deck} headphone cue (PFL)`;
    case 'slip': return `${deck} slip`;
    case 'key': return `${deck} key lock`;
    case 'fx': return `${deck} channel FX`;
    case 'fxoff': return `${deck} channel FX off`;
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
    case 'clearhot': return `${deck} clear hot cue ${Number(b) + 1}`;
    case 'padmode': return `${deck} pad mode ${b}`;
    case 'padmodecycle': return `${deck} next pad mode`;
    default: return action;
  }
}

export type { ControllerProfile };
