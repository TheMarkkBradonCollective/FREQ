import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onConnectRescan } from '../gear/access';
import { latestScan, scanGear, type GearScan } from '../gear/scan';
import { addShowMic, type MicOwner, type MicTeam } from '../mics';
import { driverIsLive, looksLikeController, type DjDriver } from '../../../shared/gearConnect.ts';

type Props = {
  onMidi: (names: string[]) => void;
  onDevices: (names: string[]) => void;
  onClose: () => void;
  micDesk: MicOwner;
  micTeam: MicTeam;
};

function portList(scan: GearScan | null): string[] {
  if (!scan) return [];
  const addedForDeckCount = new Set(
    scan.drivers
      .map((driver) => driver.controller.toLowerCase())
      .filter((controller) => !scan.midi.some((name) => name.toLowerCase() === controller)),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of [...scan.midi, ...scan.devices]) {
    const key = name.toLowerCase();
    if (seen.has(key) || addedForDeckCount.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function ConnectGear(props: Props) {
  const onMidiRef = useRef(props.onMidi);
  const onDevicesRef = useRef(props.onDevices);
  onMidiRef.current = props.onMidi;
  onDevicesRef.current = props.onDevices;
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState<GearScan | null>(null);
  const [chosen, setChosen] = useState('');
  const [note, setNote] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [micName, setMicName] = useState('');
  const [micNote, setMicNote] = useState('');

  const apply = useCallback((next: GearScan) => {
    setScan(next);
    onMidiRef.current(next.midi);
    onDevicesRef.current(next.devices);
    setChosen('');
    setNote('');
    setBusy(false);
  }, []);

  const run = useCallback(() => {
    setBusy(true);
    setMicNote('');
    void scanGear().then(apply);
  }, [apply]);

  useEffect(() => {
    const pending = latestScan();
    if (pending) {
      setBusy(true);
      void pending.then(apply);
    } else {
      setBusy(true);
      void scanGear().then(apply);
    }
    return onConnectRescan(() => {
      const again = latestScan();
      if (!again) return;
      setBusy(true);
      void again.then(apply);
    });
  }, [apply]);

  const usePort = (name: string) => {
    const live = scan?.midi.some((item) => item.toLowerCase() === name.toLowerCase()) ?? false;
    setChosen(live ? name : '');
    setNote(live ? `${name} connected.` : '');
    onMidiRef.current(live ? [name] : scan?.midi ?? []);
    onDevicesRef.current([name]);
  };

  const useDriver = (driver: DjDriver) => {
    const names = [...(scan?.midi ?? []), ...(scan?.devices ?? [])];
    if (!driverIsLive(driver.controller, names)) return;
    setChosen(driver.controller);
    setNote(`${driver.controller} connected through the ${driver.label}.`);
    onMidiRef.current(scan?.midi ?? []);
    onDevicesRef.current([driver.controller, ...(scan?.devices ?? [])]);
  };

  const connectMic = () => {
    const inputs = scan?.inputs ?? [];
    if (scan?.micError && !inputs.length) {
      setMicNote(scan.micError);
      return;
    }
    const device = inputs.find((item) => item.deviceId === deviceId);
    addShowMic({
      name: micName.trim() || device?.label || 'Microphone',
      team: props.micTeam,
      desk: props.micDesk,
      deviceId,
      deviceLabel: device?.label || 'Default microphone',
    });
    setMicName('');
    setMicNote('Microphone connected.');
  };

  const ports = portList(scan);
  const drivers = scan?.drivers ?? [];
  const status = note || scan?.status || (busy ? 'Looking for controllers and mics…' : '');

  return (
    <div className="connect-panel">
      <div className="connect-row">
        <b>Connect</b>
        <span className="dim grow">{status}</span>
        <button type="button" className="btn btn-sm" onClick={run} disabled={busy}>{busy ? 'Connecting…' : 'Connect again'}</button>
        <button type="button" className="btn btn-sm" onClick={props.onClose}>Close</button>
      </div>
      <div className="connect-list">
        {ports.length === 0 && drivers.length === 0 && !busy && <div className="row-empty">No controller yet. Plug in any MIDI controller, interface, or CDJ, then Connect again. Open MIDI and Learn to map a knob or pad to a deck.</div>}
        {drivers.map((driver) => {
          const names = [...(scan?.midi ?? []), ...(scan?.devices ?? [])];
          const live = driverIsLive(driver.controller, names);
          const on = chosen ? chosen === driver.controller || driverIsLive(driver.controller, [chosen]) : live;
          const detail = [driver.version, driver.publisher].filter(Boolean).join(' · ');
          return (
            <div key={driver.label} className={`connect-hit ${on ? 'on' : ''}`}>
              <span className="grow">{driver.label}{detail ? <span className="dim"> {detail}</span> : null}</span>
              <span className="dim">{live ? 'Connected' : 'Installed'}</span>
              <button type="button" className={`btn btn-sm ${on ? 'btn-on' : ''}`} onClick={() => useDriver(driver)}>{live ? 'Connected' : 'Installed'}</button>
            </div>
          );
        })}
        {ports.map((name) => {
          const throughDriver = drivers.some((driver) => driverIsLive(driver.controller, [name]));
          const on = chosen
            ? chosen === name || drivers.some((driver) => (chosen === driver.controller || driverIsLive(driver.controller, [chosen])) && driverIsLive(driver.controller, [name]))
            : (scan?.midi.includes(name) ?? false) || throughDriver;
          return (
            <div key={name} className={`connect-hit ${on ? 'on' : ''}`}>
              <span className="grow">{name}</span>
              <span className="dim">{looksLikeController(name) ? 'Controller' : 'MIDI'}</span>
              <button type="button" className={`btn btn-sm ${on ? 'btn-on' : ''}`} onClick={() => usePort(name)}>{on ? 'Connected' : 'Use'}</button>
            </div>
          );
        })}
      </div>
      <div className="connect-row">
        <select className="input select grow" value={deviceId} aria-label="Microphone" onChange={(event) => setDeviceId(event.target.value)}>
          <option value="">Default microphone</option>
          {(scan?.inputs ?? []).map((device) => (
            <option key={device.deviceId || device.label} value={device.deviceId}>{device.label}</option>
          ))}
        </select>
        <input className="input" value={micName} placeholder="Mic name" aria-label="Mic name" onChange={(event) => setMicName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && connectMic()} />
        <button type="button" className="btn btn-sm" onClick={connectMic}>Connect mic</button>
      </div>
      <p className="hint">Any MIDI input can drive the decks. Connect the port, then use MIDI Learn: click a control and move the matching knob, fader, or pad on the hardware.</p>
      {micNote && <p className="hint">{micNote}</p>}
      {scan?.micError && !micNote && <p className="hint">{scan.micError}</p>}
    </div>
  );
}
