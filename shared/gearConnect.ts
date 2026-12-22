const DEV = /\(dev\)/i;

/** Controllers a DJ or a digital board would plug in. Microphones are separate. */
const CONTROLLER = /ddj|xdj|cdj|pioneer|denon|numark|traktor|hercules|rane|xone|dj[\s-]?controller|djcontrol|alphatheta|reloop|mixtrack|kontrol|prime\s*[24]|opus|vestax|gemini|virtual\s*dj|vdj|serato|sc\s*\d|beatmix|mixon|ddj\s*rev/i;

const DRIVER_MODEL = /\b(DDJ|CDJ|XDJ|XONE|TRAKTOR|KONTROL|DENON|NUMARK|RANE|HERCULES|OPUS|SC)[-\s_]?([A-Za-z0-9]+)\b/i;

export type DjDriver = {
  label: string;
  version: string;
  publisher: string;
  controller: string;
};

export function visibleGearNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name || DEV.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function looksLikeController(name: string): boolean {
  return CONTROLLER.test(name);
}

function driverModelLabel(head: string, tail: string): string {
  const h = head.toUpperCase();
  const t = tail.toUpperCase();
  if (h === 'KONTROL' || h === 'TRAKTOR') return `${h} ${t}`.trim();
  if (h === 'SC') return `SC ${t}`.trim();
  return `${h}-${t}`;
}

/** Parse an installed driver package name into a controller label for deck detection. */
export function controllerFromDriver(label: string): string {
  const match = label.match(DRIVER_MODEL);
  if (match) return driverModelLabel(match[1], match[2]);
  const trimmed = label
    .replace(/\b(driver|software|control|setup|package)\b/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (trimmed && looksLikeController(trimmed)) return trimmed;
  return '';
}

/** Tab-separated uninstall rows: label, version, publisher. Rows without a model are dropped. */
export function driversFromLines(lines: string[]): DjDriver[] {
  const seen = new Set<string>();
  const out: DjDriver[] = [];
  for (const line of lines) {
    const [labelRaw = '', versionRaw = '', publisherRaw = ''] = line.split('\t');
    const label = labelRaw.trim();
    const controller = controllerFromDriver(label);
    if (!label || !controller) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      label,
      version: versionRaw.trim(),
      publisher: publisherRaw.trim(),
      controller,
    });
  }
  return out;
}

function compactName(name: string) {
  return name.toLowerCase().replace(/[-\s_]/g, '');
}

/** True when a live MIDI or audio name contains this driver model. The uninstall entry alone is not live. */
export function driverIsLive(controller: string, names: string[]): boolean {
  const needle = compactName(controller);
  if (!needle) return false;
  return names.some((name) => {
    const hay = compactName(name);
    return hay.includes(needle) || (needle.length >= 4 && hay.includes(needle.slice(0, Math.max(4, needle.length - 2))));
  });
}

function joinLabels(labels: string[]) {
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

export function connectStatus(input: {
  midi: string[];
  devices: string[];
  error: string;
  drivers?: DjDriver[];
}): string {
  const midi = visibleGearNames(input.midi);
  const devices = visibleGearNames(input.devices);
  const drivers = input.drivers ?? [];
  const liveNames = [...midi, ...devices];
  const live = drivers.filter((driver) => driverIsLive(driver.controller, liveNames));
  if (live.length) {
    return live.map((driver) => `${driver.controller} connected through the ${driver.label}.`).join(' ');
  }
  const midiGear = midi.filter(looksLikeController);
  if (midiGear.length) return `${midiGear.join(', ')} connected.`;
  const systemGear = devices.filter(looksLikeController);
  if (systemGear.length) {
    return `${systemGear.join(', ')} is plugged in. The MIDI port is not open yet. Close other DJ software if it is using the controller, then Connect again.`;
  }
  if (midi.length) return `${midi.join(', ')} connected.`;
  if (drivers.length === 1) {
    return `${drivers[0].label} is installed. Plug in the controller, then Connect again.`;
  }
  if (drivers.length > 1) {
    return `${joinLabels(drivers.map((driver) => driver.label))} are installed. Plug in the controller, then Connect again.`;
  }
  if (input.error) return input.error;
  return 'No controller found. Plug in your DJ controller, CDJ, or a mic, then Connect again.';
}

/** Common DJ controller families. Used for automatic detection, not for marketing copy. */
const KNOWN_GEAR = /ddj|xdj|cdj|pioneer|alphatheta|denon|prime\s*[24]|sc\s*(live|\d{4})|numark|mixtrack|party\s*mix|mixstream|\bns\d|traktor|kontrol|hercules|djcontrol|inpulse|rane|seventy|performer|xone|djm\b|reloop|beatpad|beatmix|roland\s*dj|\bdj-?\d{2,4}|mixon|omnis|terminal\s*mix|vestax|gemini|american\s*audio|stanton|vci|virtual\s*dj/i;

const MIXER_ONLY = /\b(djm[-\s]?\d|djm\b|xone|kone|dmg|mixon|omnis|terminal\s*mix|smx|rane\s*(seventy|performer|four)|club\s*mix)\b/i;
const PLAYER_GEAR = /\b(cdj|xdj|sc\s*\d{4})\b/i;

const FOUR_DECK_GEAR = [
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

const TWO_DECK_GEAR = [
  /ddj[-\s_]?(rb|sb3|sb2|sb|400|200|wego4|wego3|wego2|wego|flx4|flx2|rev7|rev5|rev1|rr)\b/i,
  /xdj[-\s_]?(rx3|rx2|rx|rr)\b/i,
  /prime\s*2|prime\s*go|sc\s*live\s*2/i,
  /mixtrack|party\s*mix|mixstream/i,
  /\bns7(?:iii)?\b/i,
  /kontrol\s*s2\b|traktor\s*s2\b/i,
  /\bdj[-\s]?505\b|\bdj[-\s_]?202\b/i,
  /inpulse|djcontrol|hercules/i,
  /rane\s*(?:one|seventy)/i,
  /reloop\s*ready|beatpad|beatmix/i,
];

export type GearDeviceKind = 'controller' | 'player' | 'mixer' | 'midi';

export type GearDevice = {
  /** Stable key for remembering the last used controller. */
  id: string;
  name: string;
  kind: GearDeviceKind;
  /** Decks implied by this device. 0 means a mixer with no decks, null means unknown. */
  decks: number | null;
  /** True when a live MIDI port or USB audio device is present for it. */
  live: boolean;
  /** True only when Web MIDI has a live input port for it. This is what actually receives controls. */
  midiLive?: boolean;
  /** Raw live names matched for deck detection and audio hints. */
  names: string[];
  /** Installed driver label when the device was found through a driver package. */
  driver?: string;
};

/** Compact name for matching platform spellings such as "DDJ-RB MIDI" and "DDJ RB". */
export function gearKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Two names that describe the same controller. */
export function sameController(a: string, b: string): boolean {
  const left = gearKey(a);
  const right = gearKey(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const short = left.length <= right.length ? left : right;
  const long = short === left ? right : left;
  if (short.length < 4) return false;
  return long.includes(short);
}

function cleanGearName(name: string): string {
  return name
    .replace(/\(dev\)/ig, '')
    .replace(/\b(midi\s*port|midi\s*input|midi\s*output|midi|usb\s*audio\s*device|audio\s*device|controller)\b/ig, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function kindOf(name: string): GearDeviceKind {
  if (PLAYER_GEAR.test(name)) return 'player';
  if (MIXER_ONLY.test(name) && !/ddj/i.test(name)) return 'mixer';
  if (looksLikeController(name)) return 'controller';
  return 'midi';
}

function decksOf(name: string, kind: GearDeviceKind): number | null {
  if (kind === 'player') return 1;
  if (kind === 'mixer') return 0;
  if (FOUR_DECK_GEAR.some((pattern) => pattern.test(name))) return 4;
  if (TWO_DECK_GEAR.some((pattern) => pattern.test(name))) return 2;
  if (kind === 'controller') return 2;
  return null;
}

/**
 * Turn raw scan results into a short list of DJ devices.
 * Driver packages, live MIDI ports, and USB device names that describe the same controller merge into one row.
 */
export function detectGearDevices(input: {
  midi: string[];
  devices: string[];
  drivers?: DjDriver[];
  profiles?: { id: string; name: string }[];
}): GearDevice[] {
  const out: GearDevice[] = [];
  const midi = visibleGearNames(input.midi);
  const devices = visibleGearNames(input.devices);
  const rawNames = [...midi, ...devices];

  const add = (name: string, opts: { live: boolean; driver?: string; extraName?: string; kindHint?: GearDeviceKind }) => {
    const display = cleanGearName(name) || name;
    if (!display) return;
    const existing = out.find((item) => sameController(item.name, display) || (opts.extraName ? sameController(item.name, opts.extraName) : false));
    if (existing) {
      if (opts.live) existing.live = true;
      if (opts.driver && !existing.driver) existing.driver = opts.driver;
      if (opts.extraName && rawNames.some((raw) => sameController(raw, opts.extraName!))) {
        for (const raw of rawNames) {
          if (sameController(raw, opts.extraName) && !existing.names.includes(raw)) existing.names.push(raw);
        }
      }
      return;
    }
    const kind = opts.kindHint ?? kindOf(display);
    const names = rawNames.filter((raw) => sameController(raw, display));
    if (opts.extraName) names.push(opts.extraName);
    out.push({
      id: gearKey(display) || gearKey(name),
      name: display,
      kind,
      decks: decksOf(display, kind),
      live: opts.live,
      midiLive: false,
      names: uniqueStrings(names.length ? names : [display]),
      driver: opts.driver,
    });
  };

  for (const driver of input.drivers ?? []) {
    const live = driverIsLive(driver.controller, rawNames);
    add(driver.controller, { live, driver: driver.label, extraName: driver.controller });
  }

  const genericPlaceholders = new Set<string>();
  for (const name of midi) {
    if (!KNOWN_GEAR.test(name) && !looksLikeController(name)) continue;
    if (/generic\s*midi/i.test(name)) continue;
    add(name, { live: true });
  }
  for (const name of devices) {
    if (!KNOWN_GEAR.test(name) && !looksLikeController(name)) continue;
    if (/^usb\s*(input|audio)?\s*device$/i.test(name)) continue;
    if (/^(pioneer|alphatheta|denon|numark|hercules|rane|allen\s*&\s*heath|reloop|roland|akai|korg|native\s*instruments)(\s*dj|\s*or\s*numark)?\s*(controller|mixer)$/i.test(name)) {
      genericPlaceholders.add(name);
      continue;
    }
    add(name, { live: midi.some((port) => sameController(port, name)) });
  }
  // A generic vendor USB row only describes the controller when no named model was found.
  if (out.length === 0) {
    for (const name of genericPlaceholders) add(name, { live: false, kindHint: /mixer/i.test(name) ? 'mixer' : 'controller' });
  }

  // A live MIDI port marks a device ready even when the USB row arrived first.
  // midiLive is separate: a USB audio device or driver alone does not mean Web MIDI can read controls.
  for (const device of out) {
    const hasMidi = midi.some((port) => sameController(port, device.name) || device.names.some((name) => sameController(port, name)));
    device.midiLive = hasMidi;
    if (!device.live && hasMidi) device.live = true;
  }

  out.sort((a, b) => {
    if (a.live !== b.live) return a.live ? -1 : 1;
    const rank = { controller: 0, player: 1, mixer: 2, midi: 3 };
    return rank[a.kind] - rank[b.kind];
  });
  return out;
}

function uniqueStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export function gearKindLabel(kind: GearDeviceKind): string {
  if (kind === 'player') return 'Player';
  if (kind === 'mixer') return 'Mixer';
  if (kind === 'midi') return 'MIDI device';
  return 'DJ controller';
}

