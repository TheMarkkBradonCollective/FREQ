/**
 * FREQ Studio 1.4.15 — DJ desk lights.
 * Fixed colour per control group, two light levels (Soft default, Bright = 1.4.13),
 * and simple green/amber/red meter helpers.
 * The lights are pure CSS on top of the charcoal and faded green desk.
 * Turn them off in Settings and the calm green desk comes back.
 */

export type LightGroup =
  | 'play'
  | 'cue'
  | 'sync'
  | 'master'
  | 'loop'
  | 'jump'
  | 'keyLock'
  | 'slip'
  | 'quantize'
  | 'pfl'
  | 'fx'
  | 'assignA'
  | 'assignThru'
  | 'assignB'
  | 'mic'
  | 'deckA'
  | 'deckB'
  | 'deckC'
  | 'deckD'
  | 'toolbar'
  | 'record';

/** One fixed light colour for each control group on the DJ desk. */
export const LIGHT_COLORS: Record<LightGroup, string> = {
  play: '#57e389',
  cue: '#ffb44d',
  sync: '#4fd8ff',
  master: '#ffe45e',
  loop: '#5dffa8',
  jump: '#4fd8ff',
  keyLock: '#7c8cff',
  slip: '#ff7aa8',
  quantize: '#b8f25e',
  pfl: '#ffb44d',
  fx: '#c07dff',
  assignA: '#5dffa8',
  assignThru: '#9fb696',
  assignB: '#4fd8ff',
  mic: '#ffb44d',
  deckA: '#5dffa8',
  deckB: '#4fd8ff',
  deckC: '#ffb44d',
  deckD: '#c07dff',
  toolbar: '#8fae7b',
  record: '#ff5c5c',
};

/** Bright meter colours (the 1.4.13 look), from the bottom of the bar to the top. */
export const METER_COLORS = {
  green: '#4ade80',
  amber: '#ffc857',
  red: '#ff5c5c',
  off: '#0c110d',
  peak: '#f4f7f2',
} as const;

/** Soft meter colours: low-brightness bands, near-black unlit segments, muted peak. */
export const METER_COLORS_SOFT = {
  green: '#4f9a70',
  amber: '#b08a4a',
  red: '#ad5555',
  off: '#080c09',
  peak: '#c9d2c5',
} as const;

export type MeterBand = 'green' | 'amber' | 'red';
export type MeterPalette = { green: string; amber: string; red: string; off: string; peak: string };

/** The two desk light levels: Soft is the new default, Bright is the 1.4.13 look. */
export type LightsLevel = 'soft' | 'bright';
export const LIGHTS_DEFAULT_LEVEL: LightsLevel = 'soft';

export function normalizeLightsLevel(value: unknown): LightsLevel {
  return value === 'bright' ? 'bright' : 'soft';
}

/** 0 to 1, clamped. Used for meter rings and LED bars. */
export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(1, level));
}

/** Position of a knob value between its min and max, 0 to 1. */
export function meterLevel(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || max === min) return 0;
  return clampLevel((value - min) / (max - min));
}

/** Green up to 60%, amber up to 82%, then red. Same bands at both levels. */
export function meterBand(level: number): MeterBand {
  const at = clampLevel(level);
  if (at < 0.6) return 'green';
  if (at < 0.82) return 'amber';
  return 'red';
}

export function meterPalette(lightsLevel: LightsLevel): MeterPalette {
  return normalizeLightsLevel(lightsLevel) === 'bright' ? METER_COLORS : METER_COLORS_SOFT;
}

/** Colour for a meter ring or bar at this level. Defaults to the Soft palette. */
export function meterColor(level: number, lightsLevel: LightsLevel = LIGHTS_DEFAULT_LEVEL): string {
  return meterPalette(lightsLevel)[meterBand(level)];
}

/** Gap between meter segments, in CSS pixels. Soft uses thinner segments. */
export function meterGap(lightsLevel: LightsLevel): number {
  return normalizeLightsLevel(lightsLevel) === 'bright' ? 1 : 2;
}

/** Side inset for meter segments, in CSS pixels. Soft draws a narrower lit strip. */
export function meterInset(lightsLevel: LightsLevel): number {
  return normalizeLightsLevel(lightsLevel) === 'bright' ? 0 : 1;
}

/** Class helper for lit controls: "on" glows, "" is the dim idle state. */
export function lightClass(on: boolean): 'on' | '' {
  return on ? 'on' : '';
}

const KEY = 'freq.djLights';
export const LIGHTS_LEVEL_KEY = 'freq.djLightsLevel';
export const LIGHTS_EVENT = 'freq-lights-change';

/** Lights are on by default. Stored per computer. */
export function readLightsOn(): boolean {
  try {
    if (typeof localStorage === 'undefined') return true;
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
}

/** Soft is the default. Stored per computer; only an explicit "bright" selects Bright. */
export function readLightsLevel(): LightsLevel {
  try {
    if (typeof localStorage === 'undefined') return LIGHTS_DEFAULT_LEVEL;
    return normalizeLightsLevel(localStorage.getItem(LIGHTS_LEVEL_KEY));
  } catch {
    return LIGHTS_DEFAULT_LEVEL;
  }
}

/** Puts or removes the html.dj-lights and level classes that switch the CSS lights on. */
export function applyLights(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement.classList;
  const level = readLightsLevel();
  root.toggle('dj-lights', readLightsOn());
  root.toggle('dj-lights-soft', level === 'soft');
  root.toggle('dj-lights-bright', level === 'bright');
}

function announceLights(level: LightsLevel = readLightsLevel()): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LIGHTS_EVENT, { detail: { on: readLightsOn(), level } }));
  }
}

export function setLightsOn(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
  applyLights();
  announceLights();
}

export function setLightsLevel(level: LightsLevel): void {
  const next = normalizeLightsLevel(level);
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LIGHTS_LEVEL_KEY, next);
  } catch {
    /* private mode */
  }
  applyLights();
  announceLights(next);
}

/** Called once at app start before React renders. */
export function initLights(): void {
  applyLights();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY && event.key !== LIGHTS_LEVEL_KEY) return;
    applyLights();
    announceLights();
  });
}
