import React, { useEffect, useState } from 'react';
import {
  addShowMic,
  removeShowMic,
  setMicLevel,
  setMicMaster,
  useMics,
  type MicMasters,
  type MicOwner,
  type MicTeam,
} from '../mics';

const TEAM_LABEL: Record<MicTeam, string> = {
  host: 'Host',
  cohost: 'Co-host',
  dj: 'DJ',
  video: 'Video',
  production: 'Production',
};

type InputDevice = { deviceId: string; label: string };

async function listInputs(): Promise<InputDevice[]> {
  try {
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    probe.getTracks().forEach((track) => track.stop());
  } catch {
    /* labels stay blank until the desk allows the microphone */
  }
  const listed = await navigator.mediaDevices.enumerateDevices();
  return listed
    .filter((device) => device.kind === 'audioinput')
    .map((device) => ({ deviceId: device.deviceId, label: device.label || 'Microphone' }));
}

type Props = {
  /** App that should capture microphones added here. */
  desk: MicOwner;
  /** Teams this desk is allowed to add. Production's control view lists every team. */
  teams?: MicTeam[];
  pickTeam?: boolean;
  /** Production rides every microphone and the host, co-host, and production masters. */
  control?: boolean;
};

export function MicRack(props: Props) {
  const state = useMics();
  const teams = props.teams ?? (props.control ? (['production'] as MicTeam[]) : (['host'] as MicTeam[]));
  const [inputs, setInputs] = useState<InputDevice[]>([]);
  const [deviceId, setDeviceId] = useState('');
  const [name, setName] = useState('');
  const [team, setTeam] = useState<MicTeam>(teams[0] ?? 'host');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => {
      void listInputs().then(setInputs).catch(() => setInputs([]));
    };
    load();
    navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', load);
  }, []);

  const visible = props.control ? state.mics : state.mics.filter((mic) => teams.includes(mic.team));

  const add = () => {
    const device = inputs.find((item) => item.deviceId === deviceId);
    const label = name.trim() || device?.label || 'Microphone';
    addShowMic({
      name: label,
      team: props.pickTeam ? team : teams[0],
      desk: props.desk,
      deviceId,
      deviceLabel: device?.label || 'Default microphone',
    });
    setName('');
    setError('');
  };

  const master = (key: keyof MicMasters, label: string) => (
    <label key={key} className="field">
      <span>{label} {Math.round(state.masters[key] * 100)}%</span>
      <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={state.masters[key]} onChange={(event) => setMicMaster(key, Number(event.target.value))} />
    </label>
  );

  return (
    <div className="mic-rack stack">
      {props.control && (
        <>
          <p className="hint">Each microphone has its own level. Host, co-host, and production each have a master over their microphones. The DJ and Video faders in the stream mix cover those teams, microphones included.</p>
          {master('host', 'Host master')}
          {master('cohost', 'Co-host master')}
          {master('production', 'Production master')}
        </>
      )}
      {!props.control && (
        <p className="hint">
          {teams.includes('video')
            ? 'Add the video microphone if this desk needs one. Production has the master level.'
            : 'Connect a microphone on this desk. Production sets how loud it is on the stream, and can still be moved from here.'}
        </p>
      )}
      <div className="row">
        {props.pickTeam && (
          <select className="input select" value={team} onChange={(event) => setTeam(event.target.value as MicTeam)} aria-label="Who this microphone is for">
            {teams.map((item) => <option key={item} value={item}>{TEAM_LABEL[item]}</option>)}
          </select>
        )}
        <select className="input select grow" value={deviceId} onChange={(event) => setDeviceId(event.target.value)} aria-label="Microphone">
          <option value="">Default microphone</option>
          {inputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
        </select>
      </div>
      <div className="row">
        <input className="input grow" value={name} placeholder={props.pickTeam && team === 'cohost' ? 'Co-host name' : 'Microphone name'} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && add()} />
        <button type="button" className="btn" onClick={add}>Connect</button>
      </div>
      {error && <div className="notice notice-error">{error}</div>}
      <ul className="rows">
        {visible.length === 0 && <li className="row-empty">{props.control ? 'No microphones on the show yet.' : 'No microphone connected.'}</li>}
        {visible.map((mic) => (
          <li key={mic.id} className="row-item mic-line">
            <span className="grow">
              <b>{mic.name}</b>
              <span className="dim"> {TEAM_LABEL[mic.team]} · {mic.deviceLabel}{mic.team === 'video' && !mic.inScene ? ' · off scene' : ''}</span>
            </span>
            {props.control || mic.desk === props.desk ? (
              <label className="field mic-level">
                <span>{Math.round(mic.gain * 100)}%</span>
                <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={mic.gain} aria-label={`${mic.name} level`} onChange={(event) => setMicLevel(mic.id, Number(event.target.value))} />
              </label>
            ) : (
              <span className="dim mono">{Math.round(mic.gain * 100)}%</span>
            )}
            {(props.control || mic.desk === props.desk) && (
              <button type="button" className="icon-btn danger" title="Disconnect microphone" onClick={() => removeShowMic(mic.id)}>✕</button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
