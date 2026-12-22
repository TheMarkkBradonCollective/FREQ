import React, { useEffect, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, readHostBase, type LinkedDesk } from '../deskLink';
import { useOnline } from '../offline';
import { copyText } from '../clipboard';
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

function statusLine(status: string, live: boolean) {
  if (live) return 'The stream is live. Listeners can hear you now.';
  if (status === 'starting') return 'The stream is starting. Give it a moment.';
  if (status === 'stopping') return 'The stream is stopping.';
  if (status === 'error') return 'The stream stopped with an error. Check the message below.';
  if (status === 'idle') return 'Everything is ready. Press Go on air on the On air tab.';
  return 'Waiting for the producer to go on air.';
}

export function BroadcastScreen(props: Props) {
  const [desk, update] = useCrewDesk();
  const [linked, setLinked] = useState<LinkedDesk[]>([]);
  const [hostLive, setHostLive] = useState<boolean | null>(null);
  const [hostPhase, setHostPhase] = useState('');
  const [copied, setCopied] = useState('');
  const online = useOnline();
  const base = readHostBase();

  useEffect(() => {
    const tick = () => {
      void fetchHost(base)
        .then((snap) => setLinked(snap.desks))
        .catch(() => setLinked([]));
      void fetch(`${base}/api/studio`, { cache: 'no-store' })
        .then((response) => response.json() as Promise<{ live?: boolean; phase?: string }>)
        .then((info) => {
          setHostLive(Boolean(info.live));
          setHostPhase(info.phase || '');
        })
        .catch(() => setHostLive(null));
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, [base]);

  const onAir = props.onHost ? props.live : Boolean(hostLive);
  const link = props.wifiUrls[0] || '';
  const message = props.onHost
    ? (props.error || statusLine(props.status, props.live))
    : (hostLive === null
        ? 'Waiting for FREQ Studio on the producer computer. Keep this desk open and it will connect on its own.'
        : hostLive
          ? 'The station is on air. Listeners hear the show now.'
          : hostPhase === 'day-closed'
            ? 'The station is closed for the day.'
            : 'The station is in pre-stream. The producer has not gone on air yet.');

  const copyLink = (url: string) => {
    void copyText(url).then((ok) => {
      setCopied(ok ? url : '');
      window.setTimeout(() => setCopied(''), 1800);
    });
  };

  return (
    <div className="prod host-layout broadcast-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Broadcast</p>
            <h1>{onAir ? 'You are on air' : 'Standing by'}</h1>
            <p className="page-lede">
              {props.onHost
                ? 'Start and stop the show from On air. This tab watches the stream and keeps your listener link in one place.'
                : 'This tab watches the show the producer runs on this computer. It updates on its own.'}
            </p>
          </div>
        </div>
        <section className={`bcast-card ${onAir ? 'bcast-card-live' : ''}`}>
          <span className="bcast-state"><i /> {onAir ? BROADCAST.onAir : BROADCAST.preStream}</span>
          <p role={props.error ? 'alert' : undefined}>{message}</p>
          {link && <ShareLinks url={link} title="FREQ station" />}
          {!link && props.onHost && <span className="hint">Listener link is starting up. It shows here in a moment.</span>}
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
                  <b>{props.controllers.length ? props.controllers.join(', ') : 'None detected'}</b>
                </div>
                {props.onHost && (
                  <div className="row">
                    <label className="field grow">
                      <span>Program source</span>
                      <select className="input select" value={props.source} onChange={(event) => props.setSource(event.target.value === 'device' ? 'device' : 'studio')}>
                        <option value="studio">Studio mix (decks, mic, crossfader)</option>
                        <option value="device">Audio device (controller or sound card)</option>
                      </select>
                    </label>
                    <label className="field grow">
                      <span>Audio input device</span>
                      <select className="input select" value={props.audioDevice} onChange={(event) => props.setAudioDevice(event.target.value)}>
                        <option value="">Select an input…</option>
                        {props.devices.map((device) => (
                          <option key={device.id} value={device.name}>{device.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                {props.onHost && props.source === 'device' && !props.audioDevice && (
                  <p className="hint">Pick the controller or sound card input in this list before going on air.</p>
                )}
                <div className="stack">
                  <b className="crew-label">Listener links</b>
                  {props.wifiUrls.length === 0 && <p className="hint">{props.onHost ? 'Listener link is still starting.' : 'Listener links are on the producer computer.'}</p>}
                  {props.wifiUrls.map((url) => (
                    <button key={url} type="button" className="input mono" style={{ textAlign: 'left' }} title="Click to copy" onClick={() => copyLink(url)}>
                      {copied === url ? 'Copied' : url}
                    </button>
                  ))}
                </div>
              </div>
            </Dock>
            <Dock title="Joined desks">
              <ul className="rows">
                {linked.length === 0 && <li className="row-empty">No helper desks connected yet. The producer can go on air solo.</li>}
                {linked.map((item) => (
                  <li key={item.id} className="row-item">
                    <b>{item.role}</b>
                    <span className="grow">{item.name}{item.note ? ` · ${item.note}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Dock>
            <Dock title="Technical notes">
              <div className="stack">
                <p className="hint">Saved on this computer for the broadcast desk. Use it for encoder notes, backup paths, or what changed before a show.</p>
                <textarea
                  className="input"
                  rows={6}
                  value={desk.broadcastLog}
                  placeholder="Encoder notes, backup path, what changed before this show."
                  onChange={(event) => update({ ...desk, broadcastLog: event.target.value })}
                />
              </div>
            </Dock>
          </div>
        </details>
      </div>
    </div>
  );
}
