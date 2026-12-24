import {
  connectStatus,
  detectGearDevices,
  driverIsLive,
  driversFromLines,
  visibleGearNames,
  type DjDriver,
  type GearDevice,
} from '../../../shared/gearConnect.ts';
import { writeGearNames } from '../sound/board';
import { CONNECT_RESCAN_EVENT, connectMics, connectMidi, type AudioInput } from './access';

export const GEAR_SCAN_EVENT = 'freq-gear-scanned';

export type GearScan = {
  midi: string[];
  devices: string[];
  drivers: DjDriver[];
  profiles: string[];
  inputs: AudioInput[];
  micError: string;
  error: string;
  status: string;
};

type DeviceSnap = Awaited<ReturnType<Window['freqStream']['getDevices']>>;

function systemNames(snap: DeviceSnap | null): { devices: string[]; profiles: string[] } {
  if (!snap) return { devices: [], profiles: [] };
  const devices = visibleGearNames([
    ...snap.midiPorts.map((port) => port.name),
    ...snap.audioDevices.map((device) => device.name),
    ...(snap.audioOutputs ?? []).map((device) => device.name),
    ...snap.detected.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices, ...(item.matchedAudioOutputs ?? [])]),
  ]);
  const profiles = visibleGearNames(
    snap.detected
      .filter((item) => visibleGearNames([...item.matchedMidiPorts, ...item.matchedAudioDevices, ...(item.matchedAudioOutputs ?? [])]).length > 0)
      .map((item) => item.profile.name),
  );
  return { devices, profiles };
}

export type ControllerScan = {
  devices: GearDevice[];
  rawMidi: string[];
  midi: string[];
  drivers: DjDriver[];
  midiError: string;
  at: number;
};

/**
 * Controller-only scan for automatic connection. Does not ask for microphone access.
 * Safe to run on a timer and on USB or MIDI state changes.
 */
export async function scanControllers(options: { refresh?: boolean } = {}): Promise<ControllerScan> {
  const midi = await connectMidi();
  const snap = await (window.freqStream?.getDevices?.(Boolean(options.refresh)).catch(() => null) ?? Promise.resolve(null));
  const midiNames = visibleGearNames(midi.names);
  const { devices, profiles } = systemNames(snap);
  const drivers = driversFromLines(
    (snap?.drivers ?? []).map((driver) => [driver.label, driver.version, driver.publisher].join('\t')),
  );
  const gear = detectGearDevices({
    midi: midiNames,
    devices,
    drivers,
    profiles: snap?.detected?.map((item) => ({ id: item.profile.id, name: item.profile.name })) ?? [],
  });
  const names = visibleGearNames([
    ...midiNames,
    ...gear.filter((item) => item.live).flatMap((item) => item.names),
  ]);
  writeGearNames(names);
  const result: ControllerScan = {
    devices: gear,
    rawMidi: midiNames,
    midi: names,
    drivers,
    midiError: midi.error,
    at: Date.now(),
  };
  window.dispatchEvent(new CustomEvent<GearScan>(GEAR_SCAN_EVENT, {
    detail: {
      midi: names,
      devices: gear.map((item) => item.name),
      drivers,
      profiles,
      inputs: [],
      micError: '',
      error: midi.error,
      status: connectStatus({ midi: midiNames, devices, error: midi.error, drivers }),
    },
  }));
  return result;
}

let current: Promise<GearScan> | null = null;

/** The scan started by the latest Connect click, if that promise is still the current one. */
export function latestScan() {
  return current;
}

/** User-gesture scan: MIDI, microphones, and the desk's USB device list. Call from the click. */
export function scanGear(): Promise<GearScan> {
  const run = runScan();
  current = run;
  window.dispatchEvent(new Event(CONNECT_RESCAN_EVENT));
  return run;
}

async function runScan(): Promise<GearScan> {
  const [midi, mics, snap] = await Promise.all([
    connectMidi(),
    connectMics(),
    window.freqStream?.getDevices?.(true).catch(() => null) ?? Promise.resolve(null),
  ]);
  const midiNames = visibleGearNames(midi.names);
  const { devices, profiles } = systemNames(snap);
  const drivers = driversFromLines(
    (snap?.drivers ?? []).map((driver) => [driver.label, driver.version, driver.publisher].join('\t')),
  );
  const liveControllers = drivers
    .filter((driver) => driverIsLive(driver.controller, [...midiNames, ...devices]))
    .map((driver) => driver.controller);
  const gearDevices = visibleGearNames([...devices, ...liveControllers]);
  const names = visibleGearNames([...midiNames, ...gearDevices, ...profiles]);
  writeGearNames(names);
  const status = connectStatus({ midi: midiNames, devices: gearDevices, error: midi.error, drivers });
  const result: GearScan = {
    midi: midiNames,
    devices: gearDevices,
    drivers,
    profiles,
    inputs: mics.inputs,
    micError: mics.error,
    error: midi.error,
    status,
  };
  window.dispatchEvent(new CustomEvent(GEAR_SCAN_EVENT, { detail: result }));
  return result;
}
