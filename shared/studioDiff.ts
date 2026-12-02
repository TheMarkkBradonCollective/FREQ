/** Red lines: sound board against the last go on air. */

export type StripSnap = {
  id: string;
  name: string;
  fader: number;
  mute: boolean;
  solo: boolean;
  pan: number;
  device: string;
};

export type SoundSnap = {
  strips: StripSnap[];
  master: number;
  sampleRate: number;
  bitrate: number;
  format: string;
  /** Digital boards that were mapped and plugged in. */
  controllers: string[];
};

function near(a: number, b: number, slop = 0.02) {
  return Math.abs(a - b) <= slop;
}

function quote(value: string) {
  return `“${value || 'Untitled'}”`;
}

export function soundLines(last: SoundSnap, current: SoundSnap): string[] {
  const lines: string[] = [];
  const lastStrips = new Map(last.strips.map((strip) => [strip.id, strip]));
  const currentStrips = new Map(current.strips.map((strip) => [strip.id, strip]));
  for (const strip of last.strips) {
    if (!currentStrips.has(strip.id)) lines.push(`${strip.name} is missing.`);
  }
  for (const strip of current.strips) {
    const before = lastStrips.get(strip.id);
    if (!before) {
      lines.push(`${strip.name} showed up.`);
      continue;
    }
    if (!near(before.fader, strip.fader)) lines.push(`${strip.name} fader is not where it was on air.`);
    if (before.mute !== strip.mute) lines.push(`${strip.name} mute is not where it was on air.`);
    if (before.solo !== strip.solo) lines.push(`${strip.name} solo is not where it was on air.`);
    if (!near(before.pan, strip.pan)) lines.push(`${strip.name} pan is not where it was on air.`);
    if ((before.device || '') !== (strip.device || '')) {
      if (before.device && !strip.device) lines.push(`Capture card or audio device for ${strip.name} is missing.`);
      else lines.push(`Device for ${strip.name} changed.`);
    }
  }
  if (!near(last.master, current.master)) lines.push('Mix master is not where it was on air.');
  if (last.sampleRate !== current.sampleRate) lines.push(`Sample rate changed from ${last.sampleRate} to ${current.sampleRate}.`);
  if (last.bitrate !== current.bitrate) lines.push(`Bitrate changed from ${last.bitrate} to ${current.bitrate}.`);
  if (last.format !== current.format) lines.push(`Stream format changed from ${last.format} to ${current.format}.`);
  const connected = new Set(current.controllers);
  for (const name of last.controllers) {
    if (!connected.has(name)) lines.push(`Digital board ${quote(name)} is not connected.`);
  }
  return lines;
}

export function gearLines(last: string[], current: string[]): string[] {
  const now = new Set(current);
  return last.filter((name) => name && !now.has(name)).map((name) => `${name} is not connected.`);
}

export function deskLines(last: string[], current: string[]): string[] {
  const now = new Set(current);
  return last.filter((name) => name && !now.has(name)).map((name) => `${name} desk is not connected.`);
}
