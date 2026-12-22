import React, { useEffect, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { useOnline } from '../offline';
import { Dock } from './Dock';
import { ShareLinks } from './ShareLinks';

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
  const online = useOnline();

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
  const link = props.wifiUrls[0] || '';

  return (
    <div className="prod host-layout broadcast-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Broadcast</p>
            <h1>{onAir ? 'You are on air' : 'Standing by'}</h1>
            <p className="page-lede">The producer starts the show from On air. This screen watches the path and keeps the share link handy.</p>
          </div>
        </div>
        <section className={`bcast-card ${onAir ? 'bcast-card-live' : ''}`}>
          <span className="bcast-state"><i /> {onAir ? BROADCAST.onAir : BROADCAST.preStream}</span>
          <p>{props.onHost ? (props.error || props.status) : (hostLive === null ? 'Waiting for FREQ Studio on the producer computer.' : onAir ? 'The station is on air.' : 'The station is in pre-stream.')}</p>
          {link && <ShareLinks url={link} title="FREQ station" />}
          {!online && <p className="hint">Offline mode. The station can still play on this WiFi network.</p>}
        </section>
        <details className="advanced-drawer">
          <summary>
            <span>Technical details</span>
            <small>Audio source, helper desks and encoder notes</small>
          </summary>
          <div className="advanced-body">
            <Dock title="Broadcast path">
              <div className="stack">
                <div className="kv">
                  <span>Encoder</span>
                  <b>{onAir ? BROADCAST.onAir : BROADCAST.preStream}</b>
                  <span>Source</span>
                  <b>{props.source === 'device' ? 'Audio device' : 'Studio mix'}</b>
                  <span>Controllers</span>
                  <b>{props.controllers.length ? props.controllers.join(', ') : 'None'}</b>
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
        </details>
      </div>
    </div>
  );
}
