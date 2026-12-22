/** Camelot and beat-grid helpers shared by analysis, the decks, and the library. */

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** Major keys in pitch-class order (C = 0). */
export const CAMELOT_MAJOR = ['8B', '3B', '10B', '5B', '12B', '7B', '2B', '9B', '4B', '11B', '6B', '1B'];
/** Minor keys in pitch-class order (C = 0). A minor is 8A. */
export const CAMELOT_MINOR = ['5A', '12A', '7A', '2A', '9A', '4A', '11A', '6A', '1A', '8A', '3A', '10A'];

export function formatClock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function splitName(filename: string) {
  const base = filename.replace(/\.[a-z0-9]{2,5}$/i, '');
  const clean = (text: string) => text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = base.split(/\s+-\s+|_-_/);
  if (parts.length >= 2) return { artist: clean(parts[0]), title: clean(parts.slice(1).join(' - ')) };
  return { artist: '', title: clean(base) };
}

export function keyLabel(camelot: string, name: string) {
  if (!camelot) return '—';
  return name ? `${camelot} ${name}` : camelot;
}

/** Same key, relative major/minor, and neighbors on the Camelot wheel. */
export function compatibleKeys(camelot: string) {
  const match = /^(\d{1,2})([AB])$/.exec(camelot);
  if (!match) return [];
  const n = Number(match[1]);
  const letter = match[2];
  const other = letter === 'A' ? 'B' : 'A';
  const prev = ((n + 10) % 12) + 1;
  const next = (n % 12) + 1;
  return [`${n}${letter}`, `${n}${other}`, `${prev}${letter}`, `${next}${letter}`];
}

export function quantizeTime(time: number, bpm: number, downbeat: number, on: boolean) {
  if (!on || !bpm || bpm < 1) return Math.max(0, time);
  const beat = 60 / bpm;
  const n = Math.round((time - downbeat) / beat);
  return Math.max(0, downbeat + n * beat);
}

export function jumpBeats(time: number, beats: number, bpm: number, downbeat: number, quantize: boolean) {
  const beat = 60 / Math.max(1, bpm || 120);
  const base = quantize ? quantizeTime(time, bpm || 120, downbeat, true) : time;
  return Math.max(0, base + beats * beat);
}

export function pitchClassName(index: number, minor: boolean) {
  const name = NAMES[((index % 12) + 12) % 12];
  return minor ? `${name}m` : name;
}
