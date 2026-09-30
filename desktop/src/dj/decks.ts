import type { DeckId } from '../studioEngine';

export const DECK_ORDER: DeckId[] = ['A', 'B', 'C', 'D'];
export const DEFAULT_DECK_COUNT = 2;
export const MAX_DECK_COUNT = DECK_ORDER.length;

const STORAGE_KEY = 'freq.deckCount';

/** Models that perform on four decks. Longer names are listed first inside each pattern. */
const FOUR_DECK = [
  /ddj[-\s_]?(1000srt|1000|flx10|flx6|sz2|sz|sx3|sx2|sx|rzx|rz|xz|800)\b/i,
  /xdj[-\s_]?(xz|az)\b/i,
  /opus[-\s_]?quad/i,
  /prime\s*4|sc\s*live\s*4/i,
  /mcx?\s*8000|mc\s*7000|mc\s*6000/i,
  /kontrol\s*s(?:8|5|4|3)\b|traktor\s*s(?:8|5|4|3)\b/i,
  /\bns6(?:ii)?\b|\bnvii\b|numark\s*nv\b/i,
  /\bdj[-\s]?80[78]\b|\bdj[-\s]?707\b/i,
  /mixon\s*[48]|terminal\s*mix\s*[48]/i,
  /rane\s*(?:four|performer)/i,
];

/** Two-deck controllers and battle mixers. */
const TWO_DECK = [
  /ddj[-\s_]?(rb|sb3|sb2|sb|400|200|wego4|wego3|wego2|wego|flx4|flx2|rev7|rev5|rev1|rr)\b/i,
  /xdj[-\s_]?(rx3|rx2|rx|rr)\b/i,
  /prime\s*2|prime\s*go|sc\s*live\s*2/i,
  /mixtrack|party\s*mix|mixstream/i,
  /\bns7(?:iii)?\b/i,
  /kontrol\s*s2\b|traktor\s*s2\b/i,
  /\bdj[-\s]?505\b|\bdj[-\s]?202\b/i,
  /inpulse|djcontrol|hercules/i,
  /rane\s*(?:one|seventy)/i,
  /reloop\s*ready|beatpad|beatmix/i,
];

export function clampDeckCount(count: number) {
  if (!Number.isFinite(count)) return DEFAULT_DECK_COUNT;
  return Math.max(DEFAULT_DECK_COUNT, Math.min(MAX_DECK_COUNT, Math.round(count)));
}

export function readSavedDeckCount() {
  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY));
    if (saved === 2 || saved === 3 || saved === 4) return saved;
  } catch {
    /* private mode */
  }
  return DEFAULT_DECK_COUNT;
}

export function writeSavedDeckCount(count: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(clampDeckCount(count)));
  } catch {
    /* private mode */
  }
}

export function decksForCount(count: number): DeckId[] {
  return DECK_ORDER.slice(0, clampDeckCount(count));
}

function realNames(names: string[]) {
  return names.map((name) => name.trim()).filter((name) => name && !/\(dev\)/i.test(name));
}

function matchedDecks(name: string): number | null {
  if (FOUR_DECK.some((pattern) => pattern.test(name))) return 4;
  if (TWO_DECK.some((pattern) => pattern.test(name))) return 2;
  return null;
}

export function cleanHardwareLabel(name: string) {
  return name
    .replace(/\(dev\)/ig, '')
    .replace(/\b(midi|port|input|output|usb|audio|device)\b/ig, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deck count implied by plugged-in hardware.
 * Returns null when nothing is plugged in, or the gear is a mixer with no deck count.
 */
export function describeHardware(names: string[]): { decks: number | null; label: string } {
  const real = realNames(names);
  if (!real.length) return { decks: null, label: '' };

  let decks: number | null = null;
  let label = '';
  for (const name of real) {
    const found = matchedDecks(name);
    if (found == null) continue;
    if (decks == null || found > decks) {
      decks = found;
      label = cleanHardwareLabel(name);
    }
  }

  const players = new Set(
    real.filter((name) => /\bcdj[-\s]?\d/i.test(name) || /\bsc\s*\d{4}\b/i.test(name)).map((name) => name.toLowerCase()),
  );
  if (players.size >= 2) {
    const playerDecks = Math.min(MAX_DECK_COUNT, players.size);
    if (decks == null || playerDecks > decks) {
      decks = playerDecks;
      label = `${players.size} players`;
    }
  }

  if (!label) label = cleanHardwareLabel(real[0]);
  return { decks, label };
}
