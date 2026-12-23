/**
 * Pure desk logic for the browser DJ desk: mixer curves, EQ and filter maps,
 * tempo, loops, hot cues, waveform seek, capped frame timing and playlist
 * stepping. No DOM or Web Audio calls here so Node tests can cover it.
 */

export type DeskDeckId = 'A' | 'B';
export type CrossCurve = 'smooth' | 'linear' | 'cut';
export type XfAssign = 'A' | 'B' | 'THRU';
export type EqBand = 'low' | 'mid' | 'high';

export type Loop = { inn: number; out: number };

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

/** Crossfader law, same as the Studio engine: smooth, linear or cut. */
export function crossfadeGains(position: number, curve: CrossCurve = 'smooth'): { a: number; b: number } {
  const t = clamp(position, 0, 1);
  if (curve === 'linear') return { a: 1 - t, b: t };
  if (curve === 'cut') {
    const a = t < 0.47 ? 1 : t > 0.53 ? 0 : 1 - (t - 0.47) / 0.06;
    const b = t > 0.53 ? 1 : t < 0.47 ? 0 : (t - 0.47) / 0.06;
    return { a, b };
  }
  return { a: Math.cos((t * Math.PI) / 2), b: Math.sin((t * Math.PI) / 2) };
}

/** Channel gain for a deck: channel fader times the crossfader side. */
export function deckOutputGain(assign: XfAssign, channelFader: number, crossfader: number, curve: CrossCurve = 'smooth'): number {
  const fader = clamp(channelFader, 0, 1);
  if (assign === 'THRU') return fader;
  const sides = crossfadeGains(crossfader, curve);
  return fader * (assign === 'A' ? sides.a : sides.b);
}

/** EQ knob 0..1 to gain in dB: centre is flat, left cuts to -36 dB, right boosts to +12 dB. */
export function eqKnobToDb(knob: number): number {
  const k = clamp(knob, 0, 1);
  if (k <= 0.001) return -80;
  if (k < 0.5) return -36 * (1 - k / 0.5);
  return 12 * ((k - 0.5) / 0.5);
}

/** Filter knob -1..1 to lowpass / highpass settings, same map as the Studio engine. */
export function filterParams(value: number): { type: 'lowpass' | 'highpass'; frequency: number } {
  const v = clamp(value, -1, 1);
  if (Math.abs(v) < 0.03) return { type: 'lowpass', frequency: 20000 };
  if (v < 0) {
    const amount = Math.abs(v);
    const freq = 80 * 10 ** ((1 - amount) * 2.35);
    return { type: 'lowpass', frequency: Math.max(80, Math.min(18000, freq)) };
  }
  const freq = 80 * 10 ** (v * 2.15);
  return { type: 'highpass', frequency: Math.max(80, Math.min(12000, freq)) };
}

/** Trim slider in percent (0..150) to a linear gain. */
export function trimToGain(percent: number): number {
  return clamp(percent, 0, 150) / 100;
}

/** Tempo slider in percent (-50..50) to playback rate (0.5..1.5). */
export function tempoToRate(percent: number): number {
  return clamp(1 + percent / 100, 0.5, 1.5);
}

export const LOOP_LENGTHS = [1, 2, 4, 8];

/** Build a loop of fixed length starting at the playhead. Near the end it shifts back to fit. */
export function loopFromPosition(duration: number, position: number, length: number): Loop | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  if (!Number.isFinite(length) || length <= 0) return null;
  const len = Math.min(length, duration);
  const start = clamp(position, 0, Math.max(0, duration - len));
  const out = start + len;
  if (!(out > start + 0.01)) return null;
  return { inn: start, out };
}

/** Loop wrap check. Returns the time to jump to, or the same time when no wrap is needed. */
export function wrapLoopTime(time: number, loop: Loop | null): number {
  if (!loop || !Number.isFinite(time)) return time;
  if (time >= loop.out - 0.02) return loop.inn;
  return time;
}

/** Waveform click x to a 0..1 seek fraction. */
export function xToFraction(x: number, width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  return clamp(x / width, 0, 1);
}

/** Capped frame timing: true when enough time passed for the next frame. */
export function shouldDrawFrame(now: number, last: number, maxFps = 30): boolean {
  if (!Number.isFinite(now)) return false;
  const interval = 1000 / Math.max(1, maxFps);
  if (!Number.isFinite(last) || last <= 0) return true;
  return now - last >= interval;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/* ---------------- Metadata ---------------- */

export type FileTags = { title?: string; artist?: string; bpm?: number };

export function baseTrackName(fileName: string): string {
  const noExt = fileName.replace(/\.[a-z0-9]{1,6}$/i, '');
  const cleaned = noExt.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned || 'Untitled';
}

/** Title and artist from tags, with the file name as fallback. */
export function describeTrack(tags: FileTags, fileName: string): { title: string; artist: string; bpm: number | null } {
  const title = (tags.title || '').trim() || baseTrackName(fileName);
  const artist = (tags.artist || '').trim() || 'Unknown artist';
  const bpm = typeof tags.bpm === 'number' && Number.isFinite(tags.bpm) && tags.bpm > 0 ? tags.bpm : null;
  return { title, artist, bpm };
}

/** BPM label. Plain placeholder until analysis exists. */
export function bpmLabel(bpm: number | null | undefined): string {
  if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm > 0) {
    return `${Math.round(bpm * 10) / 10} BPM`;
  }
  return 'BPM — not analysed';
}

/* ---------------- Hot cues ---------------- */

export const HOT_CUE_COUNT = 4;

export function emptyHotCues(): (number | null)[] {
  return [null, null, null, null];
}

/** Press a hot cue: jump to a saved cue, or save the current position when the slot is empty. */
export function triggerHotCue(
  cues: (number | null)[],
  index: number,
  position: number,
): { cues: (number | null)[]; seekTo: number | null } {
  if (index < 0 || index >= HOT_CUE_COUNT) return { cues, seekTo: null };
  const saved = cues[index];
  if (typeof saved === 'number' && Number.isFinite(saved)) {
    return { cues, seekTo: saved };
  }
  const next = cues.slice();
  next[index] = Math.max(0, Number.isFinite(position) ? position : 0);
  return { cues: next, seekTo: null };
}

export function clearHotCue(cues: (number | null)[], index: number): (number | null)[] {
  if (index < 0 || index >= cues.length) return cues;
  const next = cues.slice();
  next[index] = null;
  return next;
}

/* ---------------- Playlist ---------------- */

export type PlaylistEntry = { id: string };

/** Append an entry unless its id is already in the list. */
export function addToPlaylist<T extends PlaylistEntry>(list: T[], entry: T): T[] {
  if (!entry || !entry.id) return list;
  if (list.some((item) => item.id === entry.id)) return list;
  return [...list, entry];
}

export function removeFromPlaylist<T extends PlaylistEntry>(list: T[], id: string): T[] {
  if (!list.some((item) => item.id === id)) return list;
  return list.filter((item) => item.id !== id);
}

/** Step to the next (+1) or previous (-1) entry, wrapping at both ends. */
export function stepPlaylist<T extends PlaylistEntry>(list: T[], currentId: string | null, direction: 1 | -1): T | null {
  if (!list.length) return null;
  const current = currentId == null ? -1 : list.findIndex((item) => item.id === currentId);
  if (current < 0) return direction > 0 ? list[0] : list[list.length - 1];
  const next = (current + direction + list.length) % list.length;
  return list[next];
}

export function playlistIndex<T extends PlaylistEntry>(list: T[], id: string | null): number {
  if (!id) return -1;
  return list.findIndex((item) => item.id === id);
}
