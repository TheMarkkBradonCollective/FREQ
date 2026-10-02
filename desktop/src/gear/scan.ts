import {
  connectStatus,
  driverIsLive,
  driversFromLines,
  looksLikeController,
  visibleGearNames,
  type DjDriver,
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
    ...snap.audioDevices.map((device) => device.name).filter(looksLikeController),
    ...snap.detected.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices]),
  ]);
  const profiles = visibleGearNames(
    snap.detected
      .filter((item) => visibleGearNames([...item.matchedMidiPorts, ...item.matchedAudioDevices]).length > 0)
      .map((item) => item.profile.name),
  );
  return { devices, profiles };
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
    window.freqStream?.getDevices?.().catch(() => null) ?? Promise.resolve(null),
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
