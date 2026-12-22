export type AudioInput = { deviceId: string; label: string };

type MidiListener = (event: MIDIMessageEvent, port: string) => void;
type StateListener = (names: string[], error: string) => void;
type OutputListener = (names: string[]) => void;

const OPEN_EVENT = 'freq-open-connect';
export const CONNECT_RESCAN_EVENT = 'freq-rescan-connect';

let access: MIDIAccess | null = null;
let lastError = '';
let pendingOpen = false;
let connecting: Promise<{ names: string[]; error: string; outputs: string[] }> | null = null;
let failedAt = 0;
const RETRY_COOLDOWN_MS = 800;
const listeners = new Set<MidiListener>();
const stateListeners = new Set<StateListener>();
const outputListeners = new Set<OutputListener>();

function midiNames(): string[] {
  const names: string[] = [];
  access?.inputs.forEach((input) => {
    if (input.state === 'disconnected') return;
    names.push(input.name || 'MIDI input');
  });
  return names;
}

function outputNames(): string[] {
  const names: string[] = [];
  access?.outputs?.forEach((output) => {
    if (output.state === 'disconnected') return;
    names.push(output.name || 'MIDI output');
  });
  return names;
}

function publish() {
  const names = midiNames();
  stateListeners.forEach((listener) => listener(names, lastError));
  const outs = outputNames();
  outputListeners.forEach((listener) => listener(outs));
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

/** Open every output port so feedback can be sent right away, including after hot-plug. */
function wireOutputs() {
  if (!access?.outputs) return;
  access.outputs.forEach((output) => {
    if (output.state === 'disconnected') return;
    try {
      void output.open?.().catch(() => undefined);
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

/** Output port names (same devices as the inputs, in the same order). */
export function subscribeMidiOut(onChange: OutputListener) {
  outputListeners.add(onChange);
  onChange(outputNames());
  return () => {
    outputListeners.delete(onChange);
  };
}

export function midiOutputNames(): string[] {
  return outputNames();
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
export function midiSnapshot(): { names: string[]; error: string; outputs: string[] } {
  return { names: midiNames(), error: lastError, outputs: outputNames() };
}

function normalPort(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(midi|usb|port|out|in|output|input)\b/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

/** Pick the output port that belongs to the controller whose input we listen to. */
export function outputFor(preferPort = ''): MIDIOutput | null {
  if (!access?.outputs) return null;
  const outputs: MIDIOutput[] = [];
  access.outputs.forEach((output) => {
    if (output.state !== 'disconnected') outputs.push(output);
  });
  if (!outputs.length) return null;
  const want = preferPort ? normalPort(preferPort) : '';
  if (want) {
    const exact = outputs.find((output) => (output.name || '') === preferPort);
    if (exact) return exact;
    const close = outputs.find((output) => {
      const name = normalPort(output.name || '');
      return name && (name === want || name.includes(want) || want.includes(name));
    });
    if (close) return close;
  }
  const pioneer = outputs.find((output) => /ddj|xdj|cdj|pioneer|alphatheta/i.test(output.name || ''));
  return pioneer ?? outputs[0];
}

/**
 * Send one MIDI message to the controller output. Returns the port name on success.
 * Tries to reopen a port that the OS closed (replug) once.
 */
export function sendMidi(bytes: ArrayLike<number>, preferPort = ''): string | null {
  const output = outputFor(preferPort);
  if (!output) return null;
  const data = Array.from(bytes, (byte) => Number(byte) & 0xff);
  try {
    output.send(data);
    return output.name || 'MIDI output';
  } catch {
    try {
      void output.open?.().then(() => {
        try {
          output.send(data);
        } catch {
          /* port still busy */
        }
      }).catch(() => undefined);
    } catch {
      /* port closed */
    }
    return null;
  }
}

/**
 * Opens Web MIDI. FREQ Studio allows it at launch; a browser may ask on the first click.
 * Only one request runs at a time, and a failed request backs off so status listeners
 * cannot hammer the browser (which would stall the DJ screen).
 */
export async function connectMidi(): Promise<{ names: string[]; error: string; outputs: string[] }> {
  if (access) return { names: midiNames(), error: lastError, outputs: outputNames() };
  if (connecting) return connecting;
  if (lastError && Date.now() - failedAt < RETRY_COOLDOWN_MS) {
    return { names: midiNames(), error: lastError, outputs: outputNames() };
  }
  if (typeof navigator === 'undefined' || !navigator.requestMIDIAccess) {
    lastError = 'This build has no MIDI access.';
    failedAt = Date.now();
    publish();
    return { names: [], error: lastError, outputs: [] };
  }
  connecting = (async () => {
    try {
      const midi = await navigator.requestMIDIAccess({ sysex: false });
      access = midi;
      lastError = '';
      midi.onstatechange = () => {
        wireInputs();
        wireOutputs();
        publish();
      };
      wireInputs();
      wireOutputs();
      publish();
    } catch {
      lastError = 'MIDI is waiting for permission. Click anywhere or press Rescan.';
      failedAt = Date.now();
      publish();
    } finally {
      connecting = null;
    }
    return { names: midiNames(), error: lastError, outputs: outputNames() };
  })();
  return connecting;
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
