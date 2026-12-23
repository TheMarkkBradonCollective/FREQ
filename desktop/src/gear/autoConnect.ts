import { useCallback, useEffect, useRef, useState } from 'react';
import { gearKindLabel, sameController, type GearDevice } from '../../../shared/gearConnect';
import { subscribeMidi } from './access';
import { scanControllers, type ControllerScan } from './scan';
import type { Desk } from '../ui/Desk';

const LAST_ID_KEY = 'freq.dj.controller.id';
const LAST_NAME_KEY = 'freq.dj.controller.name';
const POLL_MS = 3500;

export type ControllerLinkState = 'searching' | 'connected' | 'not-found' | 'needs-port' | 'choose';

export type ControllerLink = {
  devices: GearDevice[];
  selected: GearDevice | null;
  remembered: string;
  state: ControllerLinkState;
  title: string;
  detail: string;
  midiError: string;
  drivers: string[];
  busy: boolean;
  scan: () => void;
  select: (device: GearDevice) => void;
};

function readLast(): { id: string; name: string } {
  try {
    return {
      id: localStorage.getItem(LAST_ID_KEY) || '',
      name: localStorage.getItem(LAST_NAME_KEY) || '',
    };
  } catch {
    return { id: '', name: '' };
  }
}

function writeLast(device: GearDevice) {
  try {
    localStorage.setItem(LAST_ID_KEY, device.id);
    localStorage.setItem(LAST_NAME_KEY, device.name);
  } catch {
    /* private mode */
  }
}

function describe(device: GearDevice): string {
  const parts = [gearKindLabel(device.kind)];
  if (device.decks && device.decks > 0) parts.push(`${device.decks} ${device.decks === 1 ? 'deck' : 'decks'}`);
  if (device.driver) parts.push(device.driver);
  return parts.join(' · ');
}

/** A device is really connected only when Web MIDI has a live input port for it. */
function isReceiving(device: GearDevice): boolean {
  return device.midiLive === true;
}

/**
 * Seamless controller link for the DJ desk.
 * Finds controllers on launch, remembers the last one, reconnects when it is replugged,
 * and always connects straight away when only one controller is plugged in.
 */
export function useControllerLink(desk: Desk): ControllerLink {
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const [devices, setDevices] = useState<GearDevice[]>([]);
  const [selected, setSelected] = useState<GearDevice | null>(null);
  const [remembered, setRemembered] = useState(() => readLast().name);
  const [state, setState] = useState<ControllerLinkState>('searching');
  const [title, setTitle] = useState('Looking for your controller');
  const [detail, setDetail] = useState('Plug in a DDJ, CDJ, or other DJ controller. FREQ connects on its own.');
  const [midiError, setMidiError] = useState('');
  const [drivers, setDrivers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const selectedIdRef = useRef('');
  const midiErrorRef = useRef('');
  const lastCommit = useRef('');

  const reportHardware = useCallback((device: GearDevice | null, scan: ControllerScan) => {
    if (device) {
      deskRef.current.noteHardware('devices', device.names.length ? device.names : [device.name]);
      deskRef.current.noteHardware('midi', scan.rawMidi);
    } else {
      deskRef.current.noteHardware('devices', []);
      deskRef.current.noteHardware('midi', scan.rawMidi);
    }
  }, []);

  const commit = useCallback((scan: ControllerScan, forceId?: string) => {
    const list = scan.devices;
    const last = readLast();
    const live = list.filter((device) => isReceiving(device));
    const wantedId = forceId || selectedIdRef.current || last.id;
    const rememberedDevice = last.name ? list.find((device) => device.id === last.id || sameController(device.name, last.name)) : undefined;

    let target = wantedId ? list.find((device) => device.id === wantedId && isReceiving(device)) : undefined;
    if (!target && rememberedDevice && isReceiving(rememberedDevice)) target = rememberedDevice;
    if (!target && live.length > 0) target = live[0];
    const plugged = list.find((device) => device.id === wantedId) ?? rememberedDevice ?? list[0];
    // Skip React updates when nothing changed: the 3.5 s poll must not re-render the DJ desk.
    const signature = JSON.stringify([
      list.map((device) => [device.id, device.name, device.midiLive, device.kind, device.driver ?? '']),
      scan.drivers.map((driver) => driver.label),
      scan.midiError,
      target?.id ?? '',
      plugged?.id ?? '',
      last.name,
    ]);
    if (signature === lastCommit.current) return;
    lastCommit.current = signature;
    setDevices(list);
    setDrivers(scan.drivers.map((driver) => driver.label));
    setMidiError(scan.midiError);
    midiErrorRef.current = scan.midiError;
    if (last.name) setRemembered(last.name);

    if (target && isReceiving(target)) {
      selectedIdRef.current = target.id;
      setSelected(target);
      writeLast(target);
      if (last.name !== target.name) setRemembered(target.name);
      reportHardware(target, scan);
      setState('connected');
      setTitle(target.name);
      setDetail(`${describe(target)} · MIDI input open · Connected automatically.`);
      return;
    }

    // Nothing is receiving MIDI. A USB/driver match alone is not a connection.
    if (plugged) {
      selectedIdRef.current = plugged.id;
      setSelected(plugged);
      reportHardware(null, scan);
      setState('needs-port');
      setTitle(plugged.name);
      setDetail(scan.midiError || 'USB seen, but FREQ has no MIDI input from it. Close other DJ apps, try another USB port, then Rescan.');
      return;
    }

    selectedIdRef.current = '';
    setSelected(null);
    reportHardware(null, scan);
    if (last.name) {
      setState('not-found');
      setTitle(`${last.name} not found`);
      setDetail(scan.midiError || 'Plug it in and FREQ connects on its own.');
    } else if (scan.midiError) {
      setState('not-found');
      setTitle('No controller found');
      setDetail(scan.midiError);
    } else {
      setState('not-found');
      setTitle('No controller found');
      setDetail('Plug in a DDJ, CDJ, or other DJ controller. FREQ connects on its own.');
    }
  }, [reportHardware]);

  const run = useCallback(async (forceId?: string, manual = false) => {
    if (manual) setBusy(true);
    try {
      // Only a manual Rescan forces fresh Windows device enumeration.
      const scan = await scanControllers({ refresh: manual });
      commit(scan, forceId);
    } finally {
      if (manual) setBusy(false);
    }
  }, [commit]);

  const scan = useCallback(() => {
    void run(undefined, true);
  }, [run]);

  const select = useCallback((device: GearDevice) => {
    if (!isReceiving(device)) {
      selectedIdRef.current = device.id;
      setSelected(device);
      setState('needs-port');
      setTitle(device.name);
      setDetail('USB seen, but FREQ has no MIDI input from it. Close other DJ apps, try another USB port, then Rescan.');
      return;
    }
    selectedIdRef.current = device.id;
    writeLast(device);
    setRemembered(device.name);
    void run(device.id, true);
  }, [run]);

  useEffect(() => {
    let dead = false;
    const tick = (refresh = false) => {
      if (dead) return;
      void scanControllers({ refresh }).then((scan) => {
        if (!dead) commit(scan);
      }).catch(() => undefined);
    };
    // One real scan when the DJ desk opens; after that polls read the cached snapshot.
    const start = window.setTimeout(() => tick(true), 150);
    const timer = window.setInterval(() => tick(false), POLL_MS);
    let lastChangeRefresh = 0;
    const onChange = () => {
      const now = Date.now();
      if (now - lastChangeRefresh < 4000) return;
      lastChangeRefresh = now;
      tick(true);
    };
    const stopMidi = subscribeMidi(onChange);
    navigator.mediaDevices?.addEventListener?.('devicechange', onChange);
    const onFocus = () => tick(false);
    window.addEventListener('focus', onFocus);
    // Freq Studio opens MIDI at launch. A browser may only allow it after the first click.
    const onPointer = () => {
      if (midiErrorRef.current) tick(false);
    };
    window.addEventListener('pointerdown', onPointer);
    return () => {
      dead = true;
      window.clearTimeout(start);
      window.clearInterval(timer);
      stopMidi();
      navigator.mediaDevices?.removeEventListener?.('devicechange', onChange);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pointerdown', onPointer);
    };
    // commit and scanControllers are stable for the session; refs carry the changing state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    devices,
    selected,
    remembered,
    state,
    title,
    detail,
    midiError,
    drivers,
    busy,
    scan,
    select,
  };
}
