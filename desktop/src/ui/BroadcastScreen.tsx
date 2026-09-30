import React, { useEffect, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { Dock } from './Dock';

type Props = {
  onHost: boolean;
  live: boolean;
  status: string;
  error: string;
  wifiUrls: string[];
  devices: { id: string; name: string }[];
  controllers: string[];
  audioDevice: string;
  setAudioDevice: (value: string) => void;
  source: 'studio' | 'device';
  setSource: (value: 'studio' | 'device') => void;
};

export function BroadcastScreen(props: Props) {
  const [desk, update] = useCrewDesk();
  const [linked, setLinked] = useState<LinkedDesk[]>([]);
  const [hostLive, setHostLive] = useState<boolean | null>(null);

  useEffect(() => {
    const tick = () => {
      void fetchHost(props.onHost ? 'http://127.0.0.1:8787' : undefined)
        .then((snap) => setLinked(snap.desks))
        .catch(() => undefined);
      if (!props.onHost) {
        void fetch('http://127.0.0.1:8787/api/studio', { cache: 'no-store' })
          .then((response) => response.json() as Promise<{ live?: boolean }>)
          .then((info) => setHostLive(Boolean(info.live)))
          .catch(() => setHostLive(null));
      }
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, [props.onHost]);

  const onAir = props.onHost ? props.live : Boolean(hostLive);

  return (
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title="Broadcast path">
          <div className="stack">
            <p className="hint">Broadcast operations owns the public feed: encoder, listener links, and desks on the host. The host still presses {BROADCAST.goOnAir}.</p>
            <div className="kv">
              <span>Encoder</span>
              <b>{onAir ? BROADCAST.onAir : BROADCAST.greenRoom}</b>
              <span>Status</span>
              <b>{props.onHost ? (props.error || props.status) : (hostLive === null ? 'Waiting for host' : onAir ? `Host is ${BROADCAST.onAir.toLowerCase()}` : `Host is in the ${BROADCAST.greenRoom.toLowerCase()}`)}</b>
              <span>Source</span>
              <b>{props.source === 'device' ? 'Audio device' : 'Studio mix'}</b>
            </div>
            {props.onHost && (
              <div className="row">
                <label className="field grow">
                  <span>Program source</span>
                  <select className="input select" value={props.source} onChange={(event) => props.setSource(event.target.value === 'device' ? 'device' : 'studio')}>
                    <option value="studio">Studio mix</option>
                    <option value="device">Audio device</option>
                  </select>
                </label>
                <label className="field grow">
                  <span>Audio device</span>
                  <select className="input select" value={props.audioDevice} onChange={(event) => props.setAudioDevice(event.target.value)}>
                    <option value="">None selected</option>
                    {props.devices.map((device) => (
                      <option key={device.id} value={device.id}>{device.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div className="stack">
              <b className="crew-label">Listener links</b>
              {props.wifiUrls.length === 0 && <p className="hint">{props.onHost ? 'WiFi share is still starting.' : 'Listener links are on the host machine.'}</p>}
              {props.wifiUrls.map((url) => <span key={url} className="mono">{url}</span>)}
            </div>
            <p className="hint">{props.controllers.length ? `Controllers: ${props.controllers.join(', ')}` : 'No controller reported on this computer.'}</p>
          </div>
        </Dock>
        <Dock title="Joined desks">
          <ul className="rows">
            {linked.length === 0 && <li className="row-empty">No desk is linked to the host yet.</li>}
            {linked.map((item) => (
              <li key={item.id} className="row-item">
                <b>{item.role}</b>
                <span className="grow">{item.name}{item.note ? ` · ${item.note}` : ''}</span>
              </li>
            ))}
          </ul>
        </Dock>
        <Dock title="Technical log">
          <textarea
            className="input"
            rows={6}
            value={desk.broadcastLog}
            placeholder="Encoder notes, backup path, what changed before this show."
            onChange={(event) => update({ ...desk, broadcastLog: event.target.value })}
          />
        </Dock>
      </div>
    </div>
  );
}
