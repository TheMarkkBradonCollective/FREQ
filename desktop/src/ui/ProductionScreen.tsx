import React, { useEffect, useState } from 'react';
import HostShowPanel from '../HostShowPanel';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import type { StudioEngine } from '../studioEngine';
import { Dock, DockTabs, Switch } from './Dock';
import { Meter } from './Meter';

export type AirChannel = { id: string; title: string; playing: boolean; bpm: string; key: string; elapsed: string };

type Props = {
  engine?: StudioEngine;
  levels?: StudioSnapshot['levels'];
  separateDj: boolean;
  channels: AirChannel[];
  captureId: string;
  setCaptureId: (id: string) => void;
  inputs: { deviceId: string; label: string }[];
  refreshInputs: () => void;
  djMaster: number;
  setDjMaster: (value: number) => void;
  micGain: number;
  setMicGain: (value: number) => void;
  micOn: boolean;
  armMic: () => void;
  channelTitles: string[];
  setChannelTitle: (index: number, value: string) => void;
  channelOn: boolean[];
  setChannelOn: (index: number, value: boolean) => void;
  playlist: { id: string; title: string }[];
  addTitle: (title: string) => void;
  moveTrack: (index: number, direction: -1 | 1) => void;
  removeTrack: (id: string) => void;
  source: 'studio' | 'device';
  setSource: (value: 'studio' | 'device') => void;
  audioDevice: string;
  setAudioDevice: (value: string) => void;
  devices: { id: string; name: string }[];
  controllers: string[];
  wifiUrls: string[];
  premiumHost: boolean;
  setPremiumHost: (value: boolean) => void;
  cameraOn: boolean;
  setCameraOn: (value: boolean) => void;
  stationTitle: string;
  setStationTitle: (value: string) => void;
  accent: string;
  setAccent: (value: string) => void;
  cameraRef?: React.RefObject<HTMLVideoElement | null>;
  mirror?: boolean;
};

function readLevel(engine: StudioEngine | undefined, levels: StudioSnapshot['levels'] | undefined, id: keyof StudioSnapshot['levels']) {
  return () => (engine ? engine.level(id) : levels?.[id] ?? 0);
}

export function ProductionScreen(props: Props) {
  const [titleDraft, setTitleDraft] = useState('');
  const add = () => {
    const title = titleDraft.trim();
    if (!title) return;
    props.addTitle(title);
    setTitleDraft('');
  };

  const streamTab = (
    <div className="stack">
      <div className="notice">
        No sign-in or FREQ account is required. <strong>GO LIVE</strong> sends the laptop mix — decks, crossfader, and mic — on this WiFi. A controller is optional. Phones use the link in the top bar
        or the FREQ Listener app. Internet relay stays off until you add an Icecast password in a future build.
      </div>
      {props.separateDj ? (
        <div className="notice">Separate DJ is on. The on-air mix is the DJ capture plus your mic.</div>
      ) : (
        <>
          <label className="field">
            <span>Program source</span>
            <select className="input select" value={props.source} onChange={(event) => props.setSource(event.target.value as 'studio' | 'device')}>
              <option value="studio">Studio mix (decks, crossfader, mic)</option>
              <option value="device">Controller / sound card master</option>
            </select>
          </label>
          {props.source === 'device' && (
            <label className="field">
              <span>Audio input device</span>
              <select className="input select" value={props.audioDevice} onChange={(event) => props.setAudioDevice(event.target.value)}>
                <option value="">Select audio input…</option>
                {props.devices.map((device) => (
                  <option key={device.id} value={device.name}>{device.name}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <div className="kv">
        <span>Controller</span>
        <b>{props.controllers.length ? props.controllers.join(', ') : 'None detected'}</b>
        <span>Encoder</span>
        <b>MP3 192 kbps · 44.1 kHz</b>
        <span>Listeners</span>
        <b>{props.wifiUrls.length ? `${props.wifiUrls.length} WiFi link${props.wifiUrls.length > 1 ? 's' : ''} open` : 'WiFi share starting'}</b>
      </div>
    </div>
  );

  const setListTab = (
    <div className="stack">
      <div className="row">
        <input className="input grow" value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && add()} placeholder="Add a song title to the set list" />
        <button type="button" className="btn" onClick={add}>Add</button>
      </div>
      <ol className="rows numbered">
        {props.playlist.length === 0 && <li className="row-empty">Use + SET on the DJ screen, or type titles above. Listeners see this order.</li>}
        {props.playlist.map((track, index) => (
          <li key={track.id} className="row-item">
            <span className="num mono">{index + 1}</span>
            <span className="grow">{track.title}</span>
            <button type="button" className="icon-btn" onClick={() => props.moveTrack(index, -1)} title="Move up">↑</button>
            <button type="button" className="icon-btn" onClick={() => props.moveTrack(index, 1)} title="Move down">↓</button>
            <button type="button" className="icon-btn danger" onClick={() => props.removeTrack(track.id)} title="Remove">✕</button>
          </li>
        ))}
      </ol>
    </div>
  );

  const premiumTab = (
    <div className="stack">
      <div className="notice">Camera and station design are for premium hosts. Every listener still hears the audio; only premium members see the video.</div>
      {props.mirror && <div className="notice">The camera preview stays on the main Studio window. These switches still control it.</div>}
      <Switch checked={props.premiumHost} onChange={props.setPremiumHost} label="Premium host tools" />
      {props.premiumHost && (
        <div className="premium">
          <div className="stack">
            <label className="field">
              <span>Station title</span>
              <input className="input" value={props.stationTitle} onChange={(event) => props.setStationTitle(event.target.value)} />
            </label>
            <label className="field">
              <span>Accent color</span>
              <input className="input color" type="color" value={props.accent} onChange={(event) => props.setAccent(event.target.value)} />
            </label>
            <button type="button" className="btn" onClick={() => props.setCameraOn(!props.cameraOn)}>{props.cameraOn ? 'Camera on' : 'Add camera'}</button>
          </div>
          <div className="station-preview" style={{ borderColor: props.accent }}>
            {props.cameraRef ? <video ref={props.cameraRef} muted playsInline /> : <div className="dim">Preview is on the main window</div>}
            <strong style={{ color: props.accent }}>{props.stationTitle}</strong>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="prod">
      <div className="prod-side">
        {props.separateDj ? (
          <Dock title="DJ capture">
            <div className="stack">
              <div className="notice">Plug the DJ master into a capture card. FREQ DJ Studio, Serato, and Rekordbox all feed this the same way.</div>
              <div className="row">
                <select className="input select grow" value={props.captureId} onChange={(event) => props.setCaptureId(event.target.value)}>
                  <option value="">Select the capture card…</option>
                  {props.inputs.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>{device.label || 'Audio input'}</option>
                  ))}
                </select>
                <button type="button" className="btn" onClick={props.refreshInputs}>Find inputs</button>
              </div>
              <label className="field">
                <span>DJ master {Math.round(props.djMaster * 100)}%</span>
                <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={props.djMaster} onChange={(event) => props.setDjMaster(Number(event.target.value))} />
              </label>
            </div>
          </Dock>
        ) : (
          <Dock title="On the air · from the DJ screen">
            <div className="now-grid">
              {props.channels.map((channel) => (
                <div key={channel.id} className={`now-card ${channel.playing ? 'now-on' : ''}`} style={{ ['--deck' as string]: channel.id === 'A' ? '#2fa8ff' : channel.id === 'B' ? '#ff7a1a' : channel.id === 'C' ? '#3ddc84' : '#b26bff' }}>
                  <div className="now-top"><b>DECK {channel.id}</b><span>{channel.playing ? 'PLAYING' : 'STOPPED'}</span></div>
                  <strong>{channel.title}</strong>
                  <div className="now-meta">
                    <span className="mono">{channel.bpm}</span>
                    <span>{channel.key}</span>
                    <span className="mono">{channel.elapsed}</span>
                  </div>
                </div>
              ))}
            </div>
          </Dock>
        )}
        {props.separateDj && (
          <Dock title="What listeners see">
            <div className="chan-grid">
              {props.channelTitles.map((title, index) => (
                <div key={index} className="chan">
                  <div className="chan-head">
                    <b>CH {index + 1}</b>
                    <Switch checked={props.channelOn[index]} onChange={(on) => props.setChannelOn(index, on)} label="Playing" />
                  </div>
                  <input className="input" value={title} placeholder="Track title" onChange={(event) => props.setChannelTitle(index, event.target.value)} />
                </div>
              ))}
            </div>
          </Dock>
        )}
        <Dock title="Mic and master">
          <div className="stack">
            <div className="row">
              <button type="button" className={`btn ${props.micOn ? 'btn-on' : ''}`} onClick={props.armMic}>{props.micOn ? 'Mic armed' : 'Arm mic'}</button>
              <label className="field grow">
                <span>Mic {Math.round(props.micGain * 100)}%</span>
                <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={props.micGain} onChange={(event) => props.setMicGain(Number(event.target.value))} />
              </label>
            </div>
            <div className="meter-row">
              <span>MIC</span>
              <Meter horizontal read={readLevel(props.engine, props.levels, 'MIC')} />
            </div>
            <div className="meter-row">
              <span>MASTER</span>
              <Meter horizontal read={readLevel(props.engine, props.levels, 'MASTER')} />
            </div>
          </div>
        </Dock>
      </div>
      <div className="prod-main">
        <DockTabs
          tabs={[
            { id: 'show', label: 'Show controls', content: <HostShowPanel /> },
            { id: 'set', label: 'Set list', badge: props.playlist.length, content: setListTab },
            { id: 'stream', label: 'Stream & input', content: streamTab },
            { id: 'premium', label: 'Premium host', content: premiumTab },
          ]}
        />
      </div>
    </div>
  );
}

function timer(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/** Second window. Audio stays in the main Studio window; this screen drives the show. */
export function MirrorProduction() {
  const [snap, setSnap] = useState<StudioSnapshot | null>(null);
  const [seen, setSeen] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState('');

  useEffect(() => subscribeStudio((message) => {
    if (message.kind !== 'snapshot') return;
    setSnap(message.snapshot);
    setSeen(Date.now());
  }), []);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  if (!snap || now - seen > 2500) {
    return (
      <div className="shell">
        <header className="topbar"><b>FREQ STUDIO · PRODUCTION</b></header>
        <main className="workspace"><div className="notice">Waiting for the main Studio window. Leave FREQ Studio open on the DJ screen.</div></main>
      </div>
    );
  }

  const live = snap.live;
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>Production screen</small>
          </div>
        </div>
        <Switch checked={snap.separateDj} onChange={(value) => publishCommand({ type: 'setSeparateDj', value })} label="Separate DJ" />
        <div className="spacer" />
        <div className="wifi">
          {snap.wifiUrls.slice(0, 2).map((url) => (
            <button key={url} type="button" className="chip" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(url); setTimeout(() => setCopied(''), 1500); }}>
              {copied === url ? 'Copied' : url.replace('http://', '')}
            </button>
          ))}
        </div>
        <div className={`onair ${live ? 'onair-on' : ''}`}>
          <i />
          <b>{live ? 'ON AIR' : 'OFFLINE'}</b>
          <span className="mono">{live && snap.liveSince ? timer(now - snap.liveSince) : '00:00:00'}</span>
        </div>
        <button type="button" className={live ? 'btn btn-stop btn-lg' : 'btn btn-go btn-lg'} onClick={() => publishCommand({ type: 'goLive' })}>
          {live ? 'STOP STREAM' : snap.status === 'starting' ? 'STARTING…' : 'GO LIVE'}
        </button>
      </header>
      <main className="workspace">
        <ProductionScreen
          mirror
          levels={snap.levels}
          separateDj={snap.separateDj}
          channels={snap.channels}
          captureId={snap.captureId}
          setCaptureId={(value) => publishCommand({ type: 'setCapture', value })}
          inputs={snap.inputs}
          refreshInputs={() => publishCommand({ type: 'refreshInputs' })}
          djMaster={snap.djMaster}
          setDjMaster={(value) => publishCommand({ type: 'setDjMaster', value })}
          micGain={snap.micGain}
          setMicGain={(value) => publishCommand({ type: 'setMicGain', value })}
          micOn={snap.micOn}
          armMic={() => publishCommand({ type: 'armMic' })}
          channelTitles={snap.channelTitles}
          setChannelTitle={(index, value) => publishCommand({ type: 'setChannelTitle', index, value })}
          channelOn={snap.channelOn}
          setChannelOn={(index, value) => publishCommand({ type: 'setChannelOn', index, value })}
          playlist={snap.playlist}
          addTitle={(title) => publishCommand({ type: 'addTitle', title })}
          moveTrack={(index, direction) => publishCommand({ type: 'moveTrack', index, direction })}
          removeTrack={(id) => publishCommand({ type: 'removeTrack', id })}
          source={snap.source}
          setSource={(value) => publishCommand({ type: 'setSource', value })}
          audioDevice={snap.audioDevice}
          setAudioDevice={(value) => publishCommand({ type: 'setAudioDevice', value })}
          devices={snap.devices}
          controllers={snap.controllers}
          wifiUrls={snap.wifiUrls}
          premiumHost={snap.premiumHost}
          setPremiumHost={(value) => publishCommand({ type: 'setPremiumHost', value })}
          cameraOn={snap.cameraOn}
          setCameraOn={(value) => publishCommand({ type: 'setCameraOn', value })}
          stationTitle={snap.stationTitle}
          setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })}
          accent={snap.accent}
          setAccent={(value) => publishCommand({ type: 'setAccent', value })}
        />
      </main>
      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : ''}`} />
        <span>{snap.error || (live ? 'Streaming' : 'Production screen')}</span>
        <div className="spacer" />
        <span>Audio is playing in the main Studio window</span>
      </footer>
    </div>
  );
}
