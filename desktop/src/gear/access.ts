export type AudioInput = { deviceId: string; label: string };

type MidiListener = (event: MIDIMessageEvent, port: string) => void;
type StateListener = (names: string[], error: string) => void;

const OPEN_EVENT = 'freq-open-connect';
export const CONNECT_RESCAN_EVENT = 'freq-rescan-connect';

let access: MIDIAccess | null = null;
let lastError = '';
let pendingOpen = false;
const listeners = new Set<MidiListener>();
const stateListeners = new Set<StateListener>();

function midiNames(): string[] {
  const names: string[] = [];
  access?.inputs.forEach((input) => {
    if (input.state === 'disconnected') return;
    names.push(input.name || 'MIDI input');
  });
  return names;
}

function publish() {
  const names = midiNames();
  stateListeners.forEach((listener) => listener(names, lastError));
}

function wireInputs() {
  if (!access) return;
  access.inputs.forEach((input) => {
    if (input.state === 'disconnected') return;
    const port = input.name || 'MIDI input';
    input.onmidimessage = (event) => {
      listeners.forEach((listener) => listener(event, port));
    };
    // Assigning onmidimessage opens the port in Web MIDI. Open explicitly too so a
    // port that arrived on hot-plug starts receiving before the next control moves.
    try {
      void input.open?.().catch(() => undefined);
    } catch {
      /* no open method or already open */
    }
  });
}

export function subscribeMidi(onChange: StateListener) {
  stateListeners.add(onChange);
  onChange(midiNames(), lastError);
  return () => {
    stateListeners.delete(onChange);
  };
}

export function listenMidi(handler: MidiListener) {
  listeners.add(handler);
  wireInputs();
  return () => {
    listeners.delete(handler);
  };
}

export function midiReady(): boolean {
  return access !== null;
}

/** Current MIDI port names without asking for access again. */
export function midiSnapshot(): { names: string[]; error: string } {
  return { names: midiNames(), error: lastError };
}

/** Opens Web MIDI. FREQ Studio allows it at launch; a browser may ask on the first click. */
export async function connectMidi(): Promise<{ names: string[]; error: string }> {
  if (access) return { names: midiNames(), error: lastError };
  if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
    lastError = 'This build has no MIDI access.';
    publish();
    return { names: [], error: lastError };
  }
  try {
    const midi = await navigator.requestMIDIAccess({ sysex: false });
    access = midi;
    lastError = '';
    midi.onstatechange = () => {
      wireInputs();
      publish();
    };
    wireInputs();
    publish();
  } catch {
    lastError = 'MIDI is waiting for permission. Click anywhere or press Rescan.';
    publish();
  }
  return { names: midiNames(), error: lastError };
}

export async function listAudioInputs(): Promise<AudioInput[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const listed = await navigator.mediaDevices.enumerateDevices();
    return listed
      .filter((device) => device.kind === 'audioinput')
      .map((device) => ({ deviceId: device.deviceId, label: device.label || 'Microphone' }));
  } catch {
    return [];
  }
}

/** Asks for the microphone from a click, then returns the labeled inputs. */
export async function connectMics(): Promise<{ inputs: AudioInput[]; error: string }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { inputs: [], error: 'This build has no microphone access.' };
  }
  let blocked = '';
  if (navigator.mediaDevices.getUserMedia) {
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      probe.getTracks().forEach((track) => track.stop());
    } catch {
      blocked = 'Microphone permission was blocked. Press Connect again.';
    }
  }
  const inputs = await listAudioInputs();
  if (blocked && !inputs.some((item) => item.label && item.label !== 'Microphone')) {
    return { inputs, error: blocked };
  }
  return { inputs, error: '' };
}

export function takeConnectRequest() {
  const open = pendingOpen;
  pendingOpen = false;
  return open;
}

/** Ask the DJ screen to open Connect. Safe to call before that screen is mounted. */
export function requestConnectPanel() {
  pendingOpen = true;
  window.dispatchEvent(new Event(OPEN_EVENT));
  window.dispatchEvent(new Event(CONNECT_RESCAN_EVENT));
}

export function onConnectOpen(handler: () => void) {
  const wrapped = () => {
    pendingOpen = false;
    handler();
  };
  window.addEventListener(OPEN_EVENT, wrapped);
  return () => window.removeEventListener(OPEN_EVENT, wrapped);
}

export function onConnectRescan(handler: () => void) {
  window.addEventListener(CONNECT_RESCAN_EVENT, handler);
  return () => window.removeEventListener(CONNECT_RESCAN_EVENT, handler);
}
