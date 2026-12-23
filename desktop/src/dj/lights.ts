/**
 * FREQ Studio 1.4.13 — DJ desk lights.
 * Fixed colour per control group, plus simple green/amber/red meter helpers.
 * The lights are pure CSS on top of the charcoal and faded green desk.
 * Turn them off in Settings and the calm 1.4.12 look comes back.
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

/** Meter colours, from the bottom of the bar to the top. */
export const METER_COLORS = {
  green: '#4ade80',
  amber: '#ffc857',
  red: '#ff5c5c',
  off: '#0c110d',
  peak: '#f4f7f2',
} as const;

export type MeterBand = 'green' | 'amber' | 'red';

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

/** Green up to 60%, amber up to 82%, then red. */
export function meterBand(level: number): MeterBand {
  const at = clampLevel(level);
  if (at < 0.6) return 'green';
  if (at < 0.82) return 'amber';
  return 'red';
}

/** Colour for a meter ring or bar at this level. */
export function meterColor(level: number): string {
  return METER_COLORS[meterBand(level)];
}

/** Class helper for lit controls: "on" glows, "" is the dim idle state. */
export function lightClass(on: boolean): 'on' | '' {
  return on ? 'on' : '';
}

const KEY = 'freq.djLights';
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

/** Puts or removes the html.dj-lights class that switches the CSS lights on. */
export function applyLights(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dj-lights', readLightsOn());
}

export function setLightsOn(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* private mode */
  }
  applyLights();
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIGHTS_EVENT, { detail: { on } }));
}

/** Called once at app start before React renders. */
export function initLights(): void {
  applyLights();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    applyLights();
    window.dispatchEvent(new CustomEvent(LIGHTS_EVENT, { detail: { on: readLightsOn() } }));
  });
}
