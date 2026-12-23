/**
 * FREQ Studio 1.4.12 — colour pads for the DJ desk.
 * Vivid cue colours and one clear colour per pad mode.
 * The rest of the app keeps the black, charcoal and faded green style.
 */

export type PadModeId = 'cue' | 'loop' | 'jump' | 'fx' | 'sample' | 'roller' | 'key';

/** Cue colours for pads 1 to 8. Bright, easy to tell apart on a dark pad deck. */
export const PAD_CUE_COLORS = [
  '#ff5c7a', // rose
  '#ffb44d', // amber
  '#ffe45e', // yellow
  '#5dffa8', // mint
  '#4fd8ff', // sky
  '#7c8cff', // blue
  '#c07dff', // violet
  '#ff6ad5', // pink
] as const;

/** One colour for each pad mode button. */
export const PAD_MODE_COLORS: Record<PadModeId, string> = {
  cue: '#ff5c7a',
  loop: '#5dffa8',
  jump: '#4fd8ff',
  fx: '#c07dff',
  sample: '#ffc857',
  roller: '#ff6ad5',
  key: '#7c8cff',
};

/** FX that the audio engine can really run, in pad order. */
export const PAD_FX_KINDS = ['echo', 'delay', 'reverb', 'flanger', 'phaser', 'crush', 'filter'] as const;

/** Short pad labels for the same order. */
export const PAD_FX_LABELS = ['ECHO', 'DELAY', 'REVERB', 'FLANGE', 'PHASE', 'CRUSH', 'FILTER'] as const;

/** Pad 8 keeps the selected FX on after you let go. */
export const PAD_FX_HOLD_LABEL = 'HOLD';

/** One colour for each FX pad, plus hold. */
export const PAD_FX_COLORS = ['#4fd8ff', '#7c8cff', '#c07dff', '#ff6ad5', '#5dffa8', '#ffe45e', '#ffb44d', '#e7ece4'] as const;

export function padModeColor(mode: PadModeId): string {
  return PAD_MODE_COLORS[mode] || PAD_MODE_COLORS.cue;
}

/** Colour for one pad in the current mode. A saved hot cue keeps its own colour. */
export function padColor(mode: PadModeId, index: number, cueColor?: string | null): string {
  const slot = Math.max(0, Math.min(7, Math.trunc(index)));
  if (mode === 'cue') return cueColor || PAD_CUE_COLORS[slot];
  if (mode === 'fx') return PAD_FX_COLORS[slot];
  return padModeColor(mode);
}

/** Pad label for the current mode. */
export function padLabel(mode: PadModeId, index: number, fxLabels: readonly string[] = PAD_FX_LABELS): string {
  const slot = Math.max(0, Math.min(7, Math.trunc(index)));
  if (mode === 'fx') return slot < fxLabels.length ? fxLabels[slot] : PAD_FX_HOLD_LABEL;
  if (mode === 'key') {
    const keys = [-3, -2, -1, 0, 1, 2, 3, 4];
    return keys[slot] > 0 ? `+${keys[slot]}` : String(keys[slot]);
  }
  return String(slot + 1);
}

/** True when the FX pad at this index is the hold pad. */
export function isFxHoldPad(index: number): boolean {
  return Math.trunc(index) === PAD_FX_KINDS.length;
}
