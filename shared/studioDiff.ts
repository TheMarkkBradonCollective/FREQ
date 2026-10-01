/** Red lines: sound board and video studio against the last go on air. */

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

export type SourceSnap = {
  id: string;
  scene: string;
  sceneIndex: number;
  order: number;
  name: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  crop: string;
  opacity: number;
  visible: boolean;
  locked: boolean;
  missing: boolean;
};

export type VideoSnap = {
  scenes: string[];
  program: string;
  sources: SourceSnap[];
  width: number;
  height: number;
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

export function videoLines(last: VideoSnap, current: VideoSnap): string[] {
  const lines: string[] = [];
  if (last.scenes.join('\n') !== current.scenes.join('\n')) {
    const lastSet = new Set(last.scenes);
    const currentSet = new Set(current.scenes);
    const missing = last.scenes.filter((name) => !currentSet.has(name));
    const added = current.scenes.filter((name) => !lastSet.has(name));
    if (missing.length) lines.push(`Scene ${missing.map(quote).join(', ')} is missing.`);
    if (added.length) lines.push(`Scene ${added.map(quote).join(', ')} showed up.`);
    const renamed = last.scenes.length === current.scenes.length && missing.length === last.scenes.length && added.length === current.scenes.length;
    if (!missing.length && !added.length) lines.push('Scenes were reordered.');
    if (renamed && missing.length) lines.push('A scene was renamed.');
  }
  if (last.program !== current.program) lines.push('Program scene changed.');
  const lastSources = new Map(last.sources.map((source) => [source.id, source]));
  const currentSources = new Map(current.sources.map((source) => [source.id, source]));
  for (const source of last.sources) {
    const now = currentSources.get(source.id);
    if (!now) {
      lines.push(`${source.name} is missing from ${quote(source.scene)}.`);
      continue;
    }
    if (now.scene !== source.scene) lines.push(`${source.name} is on the wrong scene.`);
    if (now.order !== source.order) lines.push(`${source.name} order changed.`);
    if (now.name !== source.name) lines.push(`${source.name} was renamed to ${quote(now.name)}.`);
    if (!near(now.x, source.x, 0.6) || !near(now.y, source.y, 0.6) || !near(now.w, source.w, 0.6) || !near(now.h, source.h, 0.6)) {
      lines.push(`${now.name} moved.`);
    }
    if (now.crop !== source.crop) lines.push(`${kindWord(now.kind)} crop on ${quote(now.name)} moved.`);
    if (now.opacity !== source.opacity) lines.push(`${now.name} opacity changed.`);
    if (now.visible !== source.visible) lines.push(`${now.name} visibility changed.`);
    if (now.locked !== source.locked) lines.push(`${now.name} lock changed.`);
    if (now.missing && !source.missing) lines.push(`${kindWord(now.kind)} ${quote(now.name)} is missing.`);
  }
  for (const source of current.sources) {
    if (!lastSources.has(source.id)) lines.push(`${source.name} showed up on ${quote(source.scene)}.`);
  }
  if (last.width !== current.width || last.height !== current.height) {
    lines.push(`Output changed from ${last.width}×${last.height} to ${current.width}×${current.height}.`);
  }
  return lines;
}

function kindWord(kind: string) {
  if (kind === 'camera') return 'Camera';
  if (kind === 'display') return 'Display';
  if (kind === 'window') return 'Window';
  return 'Source';
}

export function gearLines(last: string[], current: string[]): string[] {
  const now = new Set(current);
  return last.filter((name) => name && !now.has(name)).map((name) => `${name} is not connected.`);
}

export function deskLines(last: string[], current: string[]): string[] {
  const now = new Set(current);
  return last.filter((name) => name && !now.has(name)).map((name) => `${name} desk is not connected.`);
}
