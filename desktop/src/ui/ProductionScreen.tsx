import React, { useEffect, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import type { StudioEngine } from '../studioEngine';
import { readAppRole } from '../appRole';
import { Dock, Switch } from './Dock';
import { MicRack } from './MicRack';
import { Meter } from './Meter';
import { SoundBoard } from './SoundBoard';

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
  videoMaster: number;
  setVideoMaster: (value: number) => void;
  streamMaster: number;
  setStreamMaster: (value: number) => void;
  micGain: number;
  setMicGain: (value: number) => void;
  micOn: boolean;
  armMic: () => void;
  channelTitles: string[];
  setChannelTitle: (index: number, value: string) => void;
  channelOn: boolean[];
  setChannelOn: (index: number, value: boolean) => void;
  source: 'studio' | 'device';
  setSource: (value: 'studio' | 'device') => void;
  audioDevice: string;
  setAudioDevice: (value: string) => void;
  devices: { id: string; name: string }[];
  controllers: string[];
  wifiUrls: string[];
  mirror?: boolean;
};

function readLevel(engine: StudioEngine | undefined, levels: StudioSnapshot['levels'] | undefined, id: keyof StudioSnapshot['levels']) {
  return () => (engine ? engine.level(id) : levels?.[id] ?? 0);
}

export function ProductionScreen(props: Props) {
  const streamTab = (
    <div className="stack">
      <div className="notice">
        Production is the mix people hear. DJ audio, video audio, and every microphone meet here. The DJ desk plays the records. The video desk chooses the picture. A capture card is only a fallback.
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

  return (
    <div className="prod">
      <div className="prod-side">
        {props.separateDj ? (
          <Dock title="DJ capture">
            <div className="stack">
              <div className="notice">Plug the DJ master into a capture card. The DJ desk in FREQ Studio, Serato, and Rekordbox all feed this the same way.</div>
              <div className="row">
                <select className="input select grow" value={props.captureId} onChange={(event) => props.setCaptureId(event.target.value)}>
                  <option value="">Select the capture card…</option>
                  {props.inputs.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>{device.label || 'Audio input'}</option>
                  ))}
                </select>
                <button type="button" className="btn" onClick={props.refreshInputs}>Find inputs</button>
              </div>
              <p className="hint">The DJ level sits on the stream mix, with video and the master.</p>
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
        <Dock title="Stream mix">
          <div className="stack">
            <label className="field">
              <span>DJ {Math.round(props.djMaster * 100)}%</span>
              <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={props.djMaster} onChange={(event) => props.setDjMaster(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Video {Math.round(props.videoMaster * 100)}%</span>
              <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={props.videoMaster} onChange={(event) => props.setVideoMaster(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Master {Math.round(props.streamMaster * 100)}%</span>
              <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={props.streamMaster} onChange={(event) => props.setStreamMaster(Number(event.target.value))} />
            </label>
            <p className="hint">DJ is the records and the DJ microphones. Video is the picture audio and the video microphones. Master is everything listeners hear.</p>
          </div>
        </Dock>
        <Dock title="Microphones">
          <div className="stack">
            <MicRack desk={readAppRole() === 'production' ? 'production' : 'host'} teams={['production']} control />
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
        <SoundBoard
          inputs={props.inputs}
          level={(id) => {
            if (id === 'A' || id === 'B' || id === 'C' || id === 'D' || id === 'MIC' || id === 'MASTER') {
              return readLevel(props.engine, props.levels, id)();
            }
            return readLevel(props.engine, props.levels, 'MASTER')();
          }}
          onDjMaster={props.setDjMaster}
          onVideoMaster={props.setVideoMaster}
          onMixMaster={props.setStreamMaster}
        />
        <Dock title="Path to the encoder">
          {streamTab}
        </Dock>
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
        <header className="topbar"><b>FREQ SOUND STUDIO</b></header>
        <main className="workspace"><div className="notice">Waiting for the main window. Leave FREQ Studio open on the DJ screen.</div></main>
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
            <small>Sound desk</small>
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
          <b>{live ? BROADCAST.onAir : BROADCAST.preStream}</b>
          <span className="mono">{live && snap.liveSince ? timer(now - snap.liveSince) : '00:00:00'}</span>
        </div>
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
          videoMaster={snap.videoMaster}
          setVideoMaster={(value) => publishCommand({ type: 'setVideoMaster', value })}
          streamMaster={snap.streamMaster}
          setStreamMaster={(value) => publishCommand({ type: 'setStreamMaster', value })}
          micGain={snap.micGain}
          setMicGain={(value) => publishCommand({ type: 'setMicGain', value })}
          micOn={snap.micOn}
          armMic={() => publishCommand({ type: 'armMic' })}
          channelTitles={snap.channelTitles}
          setChannelTitle={(index, value) => publishCommand({ type: 'setChannelTitle', index, value })}
          channelOn={snap.channelOn}
          setChannelOn={(index, value) => publishCommand({ type: 'setChannelOn', index, value })}
          source={snap.source}
          setSource={(value) => publishCommand({ type: 'setSource', value })}
          audioDevice={snap.audioDevice}
          setAudioDevice={(value) => publishCommand({ type: 'setAudioDevice', value })}
          devices={snap.devices}
          controllers={snap.controllers}
          wifiUrls={snap.wifiUrls}
        />
      </main>
      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : ''}`} />
        <span>{snap.error || (live ? BROADCAST.onAir : 'Production')}</span>
        <div className="spacer" />
        <span>Audio is playing in the main Studio window</span>
      </footer>
    </div>
  );
}
