/** Lightweight log of outbound MIDI messages for the MIDI monitor (no React re-renders while closed). */

export type MidiOutRow = {
  id: number;
  at: number;
  port: string;
  raw: string;
  text: string;
  label: string;
};

const MAX_ROWS = 40;
let rows: MidiOutRow[] = [];
let total = 0;
let sequence = 0;
let snapshot: { rows: MidiOutRow[]; total: number } = { rows, total };
const listeners = new Set<() => void>();

function publish() {
  listeners.forEach((listener) => listener());
}

export function logMidiOut(bytes: ArrayLike<number>, port: string, label: string) {
  sequence += 1;
  total += 1;
  const raw = Array.from(bytes, (byte) => (Number(byte) & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');
  const status = Number(bytes[0]) & 0xff;
  const cmd = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  const text = cmd === 0xb0
    ? `CC ${Number(bytes[1]) & 0x7f} · ch ${channel} · value ${Number(bytes[2]) & 0x7f}`
    : cmd === 0x90
      ? `Note ${Number(bytes[1]) & 0x7f} · ch ${channel} · value ${Number(bytes[2]) & 0x7f}`
      : `0x${status.toString(16).toUpperCase()} · ch ${channel}`;
  rows = [{ id: sequence, at: Date.now(), port, raw, text, label }, ...rows].slice(0, MAX_ROWS);
  snapshot = { rows, total };
  publish();
}

export function midiOutSnapshot(): { rows: MidiOutRow[]; total: number } {
  return snapshot;
}

export function subscribeMidiOutLog(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearMidiOutLog() {
  rows = [];
  snapshot = { rows, total };
  publish();
}
