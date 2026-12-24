/**
 * Controller calibration: low / high / centre / deadzone for the jog wheel,
 * faders and knobs. Saved with each controller mapping profile so the values
 * follow the controller, and clamped so a bad value can never break controls.
 */

export type CalibrationKind = 'jog' | 'fader' | 'knob';

export type CalibrationRange = {
  /** Lowest raw MIDI value (0..127) that the control should reach. */
  low: number;
  /** Highest raw MIDI value (0..127) that the control should reach. */
  high: number;
  /** Centre / resting raw value (64 for a signed relative jog). */
  center: number;
  /** Ignore movement within ±deadzone raw steps around the centre. */
  deadzone: number;
  invert: boolean;
};

export type ControllerCalibration = {
  jog: CalibrationRange;
  fader: CalibrationRange;
  knob: CalibrationRange;
};

export const CALIBRATION_KINDS: CalibrationKind[] = ['jog', 'fader', 'knob'];

export const DEFAULT_CALIBRATION: ControllerCalibration = {
  jog: { low: 0, high: 127, center: 64, deadzone: 0, invert: false },
  fader: { low: 0, high: 127, center: 64, deadzone: 0, invert: false },
  knob: { low: 0, high: 127, center: 64, deadzone: 0, invert: false },
};

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/** Clamp one calibration range into valid MIDI values. */
export function clampCalibrationRange(raw: unknown, fallback: CalibrationRange = DEFAULT_CALIBRATION.knob): CalibrationRange {
  const data = raw && typeof raw === 'object' ? (raw as Partial<CalibrationRange>) : {};
  const fallbackLow = clampInt(fallback.low, 0, 127, 0);
  const fallbackHigh = clampInt(fallback.high, 0, 127, 127);
  const fallbackCenter = clampInt(fallback.center, 0, 127, 64);
  let low = clampInt(data.low, 0, 127, fallbackLow);
  let high = clampInt(data.high, 0, 127, fallbackHigh);
  // Keep at least 2 raw steps between low and high so mapping never divides by zero.
  if (high <= low) {
    if (low >= 126) {
      low = 125;
      high = 127;
    } else {
      high = Math.min(127, low + 2);
    }
  }
  const center = Math.max(low, Math.min(high, clampInt(data.center, low, high, Math.max(low, Math.min(high, fallbackCenter)))));
  const deadzone = clampInt(data.deadzone, 0, 16, clampInt(fallback.deadzone, 0, 16, 0));
  const invert = typeof data.invert === 'boolean' ? data.invert : Boolean(fallback.invert);
  return { low, high, center, deadzone, invert };
}

/** Merge any saved/partial calibration with safe defaults and clamp every value. */
export function normalizeCalibration(raw: unknown): ControllerCalibration {
  const data = raw && typeof raw === 'object' ? (raw as Partial<Record<CalibrationKind, unknown>>) : {};
  return {
    jog: clampCalibrationRange(data.jog, DEFAULT_CALIBRATION.jog),
    fader: clampCalibrationRange(data.fader, DEFAULT_CALIBRATION.fader),
    knob: clampCalibrationRange(data.knob, DEFAULT_CALIBRATION.knob),
  };
}

export type AbsoluteCalibrationResult = { raw: number; value: number };

/** Map an absolute CC (fader / knob) through the calibrated range. */
export function applyAbsoluteCalibration(rawValue: number, rangeInput: CalibrationRange): AbsoluteCalibrationResult {
  const range = clampCalibrationRange(rangeInput);
  const raw = clampInt(rawValue, 0, 127, range.center);
  const clamped = Math.max(range.low, Math.min(range.high, raw));
  let value = (clamped - range.low) / (range.high - range.low);
  if (range.deadzone > 0 && Math.abs(raw - range.center) <= range.deadzone) value = 0.5;
  if (range.invert) value = 1 - value;
  return { raw: clamped, value: Math.max(0, Math.min(1, value)) };
}

export type JogCalibrationResult = { raw: number; delta: number; value: number };

/**
 * Calibrate a signed relative jog value (raw 64 = centre).
 * Values are clamped to [low, high], the deadzone removes jitter around the
 * centre, and each side is scaled so the captured range reaches a full step.
 */
export function applyJogCalibration(rawValue: number, rangeInput: CalibrationRange): JogCalibrationResult {
  const range = clampCalibrationRange(rangeInput, DEFAULT_CALIBRATION.jog);
  const rawIn = clampInt(rawValue, 0, 127, range.center);
  const clamped = Math.max(range.low, Math.min(range.high, rawIn));
  let delta = clamped - range.center;
  if (Math.abs(delta) <= range.deadzone) delta = 0;
  if (delta !== 0) {
    const span = delta > 0 ? Math.max(1, range.high - range.center) : Math.max(1, range.center - range.low);
    // Round the magnitude so left and right move with the same sensitivity.
    const scaled = Math.round((Math.abs(delta) * 63) / span);
    delta = delta > 0 ? scaled : -scaled;
    delta = Math.max(-63, Math.min(63, delta));
    if (range.invert) delta = -delta;
  }
  const raw = Math.max(0, Math.min(127, 64 + delta));
  return { raw, delta, value: Math.max(0, Math.min(1, Math.abs(delta) / 63)) };
}

/** Which calibration category applies to a MIDI action. */
export function calibrationKindForAction(action: string): CalibrationKind {
  const kind = action.split(':')[0];
  if (kind === 'jog') return 'jog';
  if (kind === 'fader' || kind === 'cross' || kind === 'pitch') return 'fader';
  return 'knob';
}

/** Actions whose CC value is mapped through absolute calibration. */
export function isCalibratedAbsoluteAction(action: string): boolean {
  const kind = action.split(':')[0];
  return ['pitch', 'trim', 'eqhi', 'eqmid', 'eqlow', 'fader', 'filter', 'cross', 'mastergain', 'fxwet', 'mic', 'cuemix', 'cuelevel'].includes(kind);
}

/** Visible summary for the calibration UI. */
export function formatCalibrationValue(kind: CalibrationKind, rawValue: number, rangeInput: CalibrationRange): string {
  const range = clampCalibrationRange(rangeInput);
  if (kind === 'jog') {
    const jog = applyJogCalibration(rawValue, range);
    return `raw ${Math.max(0, Math.min(127, Math.round(rawValue)))} · delta ${jog.delta > 0 ? '+' : ''}${jog.delta} · mapped ${Math.round(jog.value * 100)}%`;
  }
  const abs = applyAbsoluteCalibration(rawValue, range);
  return `raw ${Math.max(0, Math.min(127, Math.round(rawValue)))} · mapped ${Math.round(abs.value * 100)}%`;
}
