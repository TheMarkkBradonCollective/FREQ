const DEV = /\(dev\)/i;

/** Controllers a DJ or a digital board would plug in. Microphones are separate. */
const CONTROLLER = /ddj|xdj|cdj|pioneer|denon|numark|traktor|hercules|rane|xone|dj[\s-]?controller|djcontrol|alphatheta|reloop|mixtrack|kontrol|prime\s*[24]|opus|vestax|gemini/i;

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

export function connectStatus(input: { midi: string[]; devices: string[]; error: string }): string {
  const midi = visibleGearNames(input.midi);
  const devices = visibleGearNames(input.devices);
  const midiGear = midi.filter(looksLikeController);
  if (midiGear.length) return `${midiGear.join(', ')} connected.`;
  const systemGear = devices.filter(looksLikeController);
  if (systemGear.length) {
    return `${systemGear.join(', ')} is plugged in. The MIDI port is not open yet. Close Rekordbox if it is using the controller, then Connect again.`;
  }
  if (midi.length) return `${midi.join(', ')} connected.`;
  if (input.error) return input.error;
  return 'No controller found. Plug in the DDJ-RB, a CDJ, or a mic, then Connect again.';
}
