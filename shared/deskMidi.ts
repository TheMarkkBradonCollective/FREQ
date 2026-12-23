/**
 * Browser desk MIDI mapping layer.
 * Reuses the shared controller profiles, the desktop MidiControllerEngine
 * (profiles + MIDI Learn) and the desktop FeedbackEngine (lamps/jog display).
 * Pure module: no DOM or Web MIDI calls, so Node tests cover it.
 */
import {
  CONTROLLER_PROFILES,
  GENERIC_PROFILE,
  detectControllerProfile,
  profileById,
  type ControllerProfile,
} from './controllerProfiles.ts';
import {
  addBinding,
  bindingLabel,
  clearAllBindings,
  clearBinding,
  exportMappingProfile,
  importMappingProfile,
  readMappingProfile,
  type ImportResult,
  type MappingProfile,
  type MidiBinding,
} from './midiMappings.ts';
import {
  actionName,
  defaultBindingForAction,
  MidiControllerEngine,
  relativeDeltaFor,
  type EngineHandleResult,
} from '../desktop/src/dj/controllerMap.ts';
import {
  buildFeedback,
  feedbackModelFor,
  messageBytes,
  type FeedbackState,
} from '../desktop/src/dj/midiOut.ts';
import type { CustomLightMap } from './controllerProfiles.ts';

export { CONTROLLER_PROFILES, GENERIC_PROFILE, actionName, profileById };
export type { ControllerProfile, EngineHandleResult, ImportResult, MappingProfile, MidiBinding };

/** Auto-pick the profile from the MIDI port / device name. */
export function profileForDevice(deviceName: string): ControllerProfile {
  return detectControllerProfile(deviceName);
}

/** True when the profile defines at least one output message for lights/meters/screens. */
export function profileHasLights(profile: ControllerProfile): boolean {
  if (Object.keys(profile.lamps).length > 0) return true;
  return Boolean(
    profile.meter ||
      profile.masterMeter ||
      profile.fxLamp ||
      profile.padModeLeds ||
      profile.jogDisplay ||
      profile.beatFxNote,
  );
}

/** Plain line shown on /desk when lights cannot be sent. */
export function lightSupportNote(profile: ControllerProfile, outputCount: number): string {
  if (!profileHasLights(profile)) {
    return `${profile.name} has no light map over MIDI. Lights are skipped; every input still works.`;
  }
  if (outputCount === 0) {
    return 'No MIDI output port was found, so lights are off for now. Replug the controller to try again.';
  }
  return '';
}

/* ---------------- Relative jog ---------------- */

export function jogKind(action: string): 'side' | 'top' | null {
  const [kind, , side] = action.split(':');
  if (kind !== 'jog') return null;
  return side === 'side' ? 'side' : 'top';
}

/** Signed ticks from one relative jog message, using the profile's encoder mode. */
export function jogStep(raw: number, encoderMode: 'signed' | 'twos'): number {
  return relativeDeltaFor(raw, encoderMode);
}

/** Top jog / scratch step in seconds. */
export function jogSeekOffset(delta: number, secondsPerTick = 0.02): number {
  return delta * secondsPerTick;
}

/** Side jog / pitch bend playback-rate factor. */
export function jogBendFactor(delta: number): number {
  if (delta > 0) return 1.025;
  if (delta < 0) return 0.975;
  return 1;
}

/* ---------------- Session (engine + saved map) ---------------- */

/**
 * One connected controller on the browser desk: profile detection, input
 * engine, saved MIDI Learn map (inputs) and export/import.
 */
export class DeskMidiSession {
  port = '';
  profile: ControllerProfile = GENERIC_PROFILE;
  mapping: MappingProfile;
  engine: MidiControllerEngine;

  constructor(port = '') {
    this.engine = new MidiControllerEngine(port);
    this.mapping = readMappingProfile(port);
    this.setPort(port);
  }

  setPort(port: string) {
    this.port = port;
    this.profile = profileForDevice(port);
    this.mapping = readMappingProfile(port);
    this.engine.setPort(port, this.mapping.bindings);
  }

  /** Re-read the saved map after a learn/import/clear change. */
  reload() {
    this.mapping = readMappingProfile(this.port);
    this.engine.setCustom(this.mapping.bindings);
  }

  arm(action: string | null, shift = false) {
    this.engine.arm(action, shift);
  }

  handle(data: ArrayLike<number> | null | undefined, now = Date.now()): EngineHandleResult {
    const result = this.engine.handle(data, this.port, now);
    if (result.learn) {
      this.mapping = addBinding(this.port, result.learn.binding);
      this.engine.setCustom(this.mapping.bindings);
    }
    return result;
  }

  learnedCount(): number {
    return this.mapping.bindings.length;
  }

  hasMapping(): boolean {
    return this.mapping.bindings.length > 0 || Object.keys(this.mapping.lights).length > 0;
  }

  customBinding(action: string, shift = false): MidiBinding | undefined {
    return this.mapping.bindings.find((item) => item.action === action && Boolean(item.shift) === shift);
  }

  /** Text for the learn screen: custom binding, else the built-in default. */
  bindingText(action: string, shift = false): string {
    const custom = this.customBinding(action, shift);
    if (custom) return bindingLabel(custom);
    const def = defaultBindingForAction(action, this.port, shift);
    if (!def) return '';
    return `Default · ${bindingLabel({ ...def, shift })}`;
  }

  clear(action: string, shift = false) {
    this.mapping = clearBinding(this.port, action, shift);
    this.reload();
  }

  clearAll() {
    this.mapping = clearAllBindings(this.port);
    this.reload();
  }

  lights(): CustomLightMap {
    return this.mapping.lights;
  }

  exportMap(): string {
    return exportMappingProfile(this.port);
  }

  importMap(json: string): ImportResult {
    const result = importMappingProfile(this.port, json);
    if (result.ok) this.reload();
    return result;
  }
}

/* ---------------- Feedback bytes ---------------- */

/** Build the controller light messages for this port/profile and return 3-byte MIDI arrays. */
export function deskFeedbackBytes(
  port: string,
  state: FeedbackState,
  blinkOn: boolean,
  custom?: CustomLightMap,
): Map<string, Uint8Array> {
  const desired = buildFeedback(state, feedbackModelFor(port), blinkOn, custom);
  const out = new Map<string, Uint8Array>();
  for (const [key, message] of desired) out.set(key, messageBytes(message));
  return out;
}

/* ---------------- Learn screen targets ---------------- */

export type LearnTarget = { action: string; label: string; group: string };

const DECKS: ('A' | 'B')[] = ['A', 'B'];
const PAD_MODES = ['cue', 'loop', 'jump', 'fx', 'sampler', 'roller', 'key'];

/** Every browser desk control that can be bound on the learn screen. */
export const DESK_LEARN_TARGETS: LearnTarget[] = [
  { action: 'cross', label: 'Crossfader', group: 'Mixer' },
  { action: 'mastergain', label: 'Master level', group: 'Mixer' },
  { action: 'fxwet', label: 'Beat FX level', group: 'Mixer' },
  { action: 'fxbeats', label: 'Beat FX beat select', group: 'Mixer' },
  { action: 'beatfx', label: 'Beat FX on / off', group: 'Mixer' },
  { action: 'fxnext', label: 'Beat FX next', group: 'Mixer' },
  { action: 'fxprev', label: 'Beat FX previous', group: 'Mixer' },
  { action: 'fxbeatnext', label: 'Beat FX beats +', group: 'Mixer' },
  { action: 'fxbeatprev', label: 'Beat FX beats -', group: 'Mixer' },
  { action: 'fxselect:1', label: 'Beat FX 1', group: 'Mixer' },
  { action: 'fxselect:2', label: 'Beat FX 2', group: 'Mixer' },
  { action: 'fxselect:3', label: 'Beat FX 3', group: 'Mixer' },
  { action: 'fxselect:4', label: 'Beat FX 4', group: 'Mixer' },
  { action: 'mic', label: 'Mic level', group: 'Mixer' },
  { action: 'cuemix', label: 'Headphone mix', group: 'Mixer' },
  { action: 'cuelevel', label: 'Headphone level', group: 'Mixer' },
  { action: 'browse', label: 'Browse / select track', group: 'Browser' },
  { action: 'load:A', label: 'Load track to Deck A', group: 'Browser' },
  { action: 'load:B', label: 'Load track to Deck B', group: 'Browser' },
  { action: 'quantize', label: 'Quantize', group: 'Mixer' },
  { action: 'shift', label: 'Shift layer button', group: 'Mixer' },
  ...DECKS.flatMap((deck): LearnTarget[] => [
    { action: `play:${deck}`, label: `Deck ${deck} play / pause`, group: `Deck ${deck}` },
    { action: `cue:${deck}`, label: `Deck ${deck} cue`, group: `Deck ${deck}` },
    { action: `cueset:${deck}`, label: `Deck ${deck} set cue point`, group: `Deck ${deck}` },
    { action: `sync:${deck}`, label: `Deck ${deck} sync`, group: `Deck ${deck}` },
    { action: `master:${deck}`, label: `Deck ${deck} master sync`, group: `Deck ${deck}` },
    { action: `mastersync:${deck}`, label: `Deck ${deck} master sync`, group: `Deck ${deck}` },
    { action: `pfl:${deck}`, label: `Deck ${deck} headphone cue`, group: `Deck ${deck}` },
    { action: `slip:${deck}`, label: `Deck ${deck} slip`, group: `Deck ${deck}` },
    { action: `key:${deck}`, label: `Deck ${deck} key lock`, group: `Deck ${deck}` },
    { action: `fx:${deck}`, label: `Deck ${deck} channel FX`, group: `Deck ${deck}` },
    { action: `fxoff:${deck}`, label: `Deck ${deck} channel FX off`, group: `Deck ${deck}` },
    { action: `padmodecycle:${deck}`, label: `Deck ${deck} next pad mode`, group: `Deck ${deck}` },
    ...PAD_MODES.map((mode): LearnTarget => ({
      action: `padmode:${deck}:${mode}`,
      label: `Deck ${deck} pad mode ${mode}`,
      group: `Deck ${deck}`,
    })),
    { action: `loopin:${deck}`, label: `Deck ${deck} loop in`, group: `Deck ${deck}` },
    { action: `loopout:${deck}`, label: `Deck ${deck} loop out`, group: `Deck ${deck}` },
    { action: `reloop:${deck}`, label: `Deck ${deck} reloop / exit`, group: `Deck ${deck}` },
    { action: `beatloop:${deck}`, label: `Deck ${deck} beat loop`, group: `Deck ${deck}` },
    { action: `loophalf:${deck}`, label: `Deck ${deck} loop half`, group: `Deck ${deck}` },
    { action: `loopdouble:${deck}`, label: `Deck ${deck} loop double`, group: `Deck ${deck}` },
    { action: `assign:${deck}:A`, label: `Deck ${deck} crossfader A`, group: `Deck ${deck}` },
    { action: `assign:${deck}:THRU`, label: `Deck ${deck} crossfader THRU`, group: `Deck ${deck}` },
    { action: `assign:${deck}:B`, label: `Deck ${deck} crossfader B`, group: `Deck ${deck}` },
    { action: `fader:${deck}`, label: `Deck ${deck} channel fader`, group: `Deck ${deck}` },
    { action: `pitch:${deck}`, label: `Deck ${deck} tempo fader`, group: `Deck ${deck}` },
    { action: `filter:${deck}`, label: `Deck ${deck} filter`, group: `Deck ${deck}` },
    { action: `trim:${deck}`, label: `Deck ${deck} trim`, group: `Deck ${deck}` },
    { action: `eqhi:${deck}`, label: `Deck ${deck} EQ high`, group: `Deck ${deck}` },
    { action: `eqmid:${deck}`, label: `Deck ${deck} EQ mid`, group: `Deck ${deck}` },
    { action: `eqlow:${deck}`, label: `Deck ${deck} EQ low`, group: `Deck ${deck}` },
    { action: `jog:${deck}:side`, label: `Deck ${deck} jog bend (side)`, group: `Deck ${deck}` },
    { action: `jog:${deck}:top`, label: `Deck ${deck} jog / scratch`, group: `Deck ${deck}` },
    { action: `bend:${deck}:down`, label: `Deck ${deck} pitch bend down`, group: `Deck ${deck}` },
    { action: `bend:${deck}:up`, label: `Deck ${deck} pitch bend up`, group: `Deck ${deck}` },
    ...Array.from({ length: 8 }, (_, index): LearnTarget => ({
      action: `hot:${deck}:${index}`,
      label: `Deck ${deck} pad ${index + 1}`,
      group: `Deck ${deck}`,
    })),
  ]),
];

export function learnTargetLabel(action: string): string {
  return DESK_LEARN_TARGETS.find((item) => item.action === action)?.label ?? actionName(action);
}
