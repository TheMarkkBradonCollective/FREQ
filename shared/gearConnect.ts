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
