import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudioEngine } from './studioEngine';
import HostShowPanel from './HostShowPanel';
import { DeckBoard, LibraryView, useDesk, type Track } from './ui/Desk';
import { Dock, DockTabs, Switch } from './ui/Dock';
import { Meter } from './ui/Meter';

type LiveSource = 'studio' | 'device';

function timer(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export default function App() {
  const engine = useMemo(() => new StudioEngine(), []);
  const cameraRef = useRef<HTMLVideoElement>(null);
  const [separateDj, setSeparateDj] = useState(false);
  const desk = useDesk(engine, !separateDj);
  const [playlist, setPlaylist] = useState<{ id: string; title: string }[]>([]);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [controllers, setControllers] = useState<string[]>([]);
  const [audioDevice, setAudioDevice] = useState('');
  const [source, setSource] = useState<LiveSource>('studio');
  const [live, setLive] = useState(false);
  const [liveSince, setLiveSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [status, setStatus] = useState('idle');
  const [wifiUrls, setWifiUrls] = useState<string[]>([]);
  const [copied, setCopied] = useState('');
  const [premiumHost, setPremiumHost] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [stationTitle, setStationTitle] = useState('My Station');
  const [accent, setAccent] = useState('#00ff41');
  const [error, setError] = useState('');
  const [captureId, setCaptureId] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [djMaster, setDjMaster] = useState(1);
  const [channelTitles, setChannelTitles] = useState(['', '', '', '']);
  const [channelOn, setChannelOn] = useState([false, false, false, false]);
  const [titleDraft, setTitleDraft] = useState('');

  useEffect(() => {
    if (!window.freqStream) return;
    window.freqStream.getDevices().then((snap) => {
      setDevices(snap.audioDevices);
      setControllers(snap.detected.map((item) => item.profile.name));
      if (snap.suggestedAudioDevice) setAudioDevice(snap.suggestedAudioDevice);
    });
    window.freqStream.startWifiShare?.().then((share) => setWifiUrls(share.urls));
    return window.freqStream.subscribeStreamStatus?.((next) => {
      setStatus(next.state);
      const on = next.state === 'live' || next.state === 'starting';
      setLive(on);
      setLiveSince((since) => (on ? since ?? Date.now() : null));
      if (next.error) setError(next.error);
    });
  }, []);

  useEffect(() => {
    if (!live) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [live]);

  useEffect(() => {
    return window.freqStream?.onCallerPcm?.((payload) => {
      engine.pushCallerPcm(payload.pcm, payload.rate);
    });
  }, [engine]);

  useEffect(() => {
    if (!premiumHost || !cameraOn) {
      const current = cameraRef.current?.srcObject;
      if (current instanceof MediaStream) current.getTracks().forEach((track) => track.stop());
      if (cameraRef.current) cameraRef.current.srcObject = null;
      return;
    }
    let stream: MediaStream | null = null;
    navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then((next) => {
      stream = next;
      if (cameraRef.current) {
        cameraRef.current.srcObject = next;
        void cameraRef.current.play();
      }
    });
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [premiumHost, cameraOn]);

  const queueTrack = (track: Track) => {
    setPlaylist((current) => [...current, { id: `${track.id}-${Date.now()}`, title: track.name.replace(/\.[a-z0-9]{2,5}$/i, '') }]);
  };

  const moveTrack = (index: number, direction: -1 | 1) => {
    setPlaylist((current) => {
      const next = current.slice();
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const { library, channels } = desk;
  useEffect(() => {
    const push = () => {
      void window.freqStream?.liveAction?.({
        type: 'syncShow',
        library: separateDj ? [] : library.map((track) => ({ id: track.id, title: track.name })),
        channels: separateDj
          ? [1, 2, 3, 4].map((index) => ({
              index,
              title: channelTitles[index - 1].trim() || 'Empty',
              playing: channelOn[index - 1],
            }))
          : channels(),
        playlist,
      });
    };
    push();
    const tick = setInterval(push, 1000);
    return () => clearInterval(tick);
  }, [channelOn, channelTitles, channels, library, playlist, separateDj]);

  const goLive = async () => {
    setError('');
    if (live) {
      engine.setStreaming(false);
      await window.freqStream.stopStream();
      setLive(false);
      setLiveSince(null);
      return;
    }
    const liveSource = separateDj ? 'studio' : source;
    if (liveSource === 'device' && !audioDevice) {
      setError('Pick the controller audio device first (Stream tab).');
      return;
    }
    await engine.resume();
    await window.freqStream.startStream({
      source: liveSource,
      audioDeviceName: audioDevice,
      icecastHost: 'ingest.freq.radio',
      icecastPort: 8000,
      mount: '/live.mp3',
      username: 'source',
      password: '',
      bitrateKbps: 192,
      sampleRate: 44100,
    });
    engine.setStreaming(liveSource === 'studio');
  };

  const refreshInputs = async () => {
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      probe.getTracks().forEach((track) => track.stop());
    } catch {
      /* labels stay empty until the host allows audio */
    }
    const listed = await navigator.mediaDevices.enumerateDevices();
    setInputs(listed.filter((device) => device.kind === 'audioinput'));
  };

  useEffect(() => {
    engine.setDjMaster(separateDj ? djMaster : 0);
  }, [djMaster, engine, separateDj]);

  useEffect(() => {
    if (!separateDj || !captureId) {
      engine.detachDjInput();
      return;
    }
    let cancelled = false;
    engine.attachDjInput(captureId).catch(() => {
      if (!cancelled) setError('Could not open that capture card. Pick the input that matches it.');
    });
    return () => {
      cancelled = true;
    };
  }, [captureId, engine, separateDj]);

  const addTitle = () => {
    const title = titleDraft.trim();
    if (!title) return;
    setPlaylist((current) => [...current, { id: `title-${Date.now()}`, title }]);
    setTitleDraft('');
  };

  const streamTab = (
    <div className="stack">
      <div className="notice">
        No sign-in or FREQ account is required. <strong>GO LIVE</strong> puts your mix on this WiFi only — phones use the link in the top bar
        or the FREQ Listener app. Internet relay stays off until you add an Icecast password in a future build.
      </div>
      {separateDj ? (
        <div className="notice">Separate DJ is on. The on-air mix is the DJ capture plus your mic.</div>
      ) : (
        <>
          <label className="field">
            <span>Program source</span>
            <select className="input select" value={source} onChange={(event) => setSource(event.target.value as LiveSource)}>
              <option value="studio">Studio mix (decks, crossfader, mic)</option>
              <option value="device">Controller / sound card master</option>
            </select>
          </label>
          {source === 'device' && (
            <label className="field">
              <span>Audio input device</span>
              <select className="input select" value={audioDevice} onChange={(event) => setAudioDevice(event.target.value)}>
                <option value="">Select audio input…</option>
                {devices.map((device) => (
                  <option key={device.id} value={device.name}>{device.name}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <div className="kv">
        <span>Controller</span>
        <b>{controllers.length ? controllers.join(', ') : 'None detected'}</b>
        <span>Encoder</span>
        <b>MP3 192 kbps · 44.1 kHz</b>
        <span>Listeners</span>
        <b>{wifiUrls.length ? `${wifiUrls.length} WiFi link${wifiUrls.length > 1 ? 's' : ''} open` : 'WiFi share starting'}</b>
      </div>
    </div>
  );

  const setListTab = (
    <div className="stack">
      <div className="row">
        <input className="input grow" value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addTitle()} placeholder="Add a song title to the set list" />
        <button type="button" className="btn" onClick={addTitle}>Add</button>
      </div>
      <ol className="rows numbered">
        {playlist.length === 0 && <li className="row-empty">Use + SET in the collection, or type titles above. Listeners see this order.</li>}
        {playlist.map((track, index) => (
          <li key={track.id} className="row-item">
            <span className="num mono">{index + 1}</span>
            <span className="grow">{track.title}</span>
            <button type="button" className="icon-btn" onClick={() => moveTrack(index, -1)} title="Move up">↑</button>
            <button type="button" className="icon-btn" onClick={() => moveTrack(index, 1)} title="Move down">↓</button>
            <button type="button" className="icon-btn danger" onClick={() => setPlaylist((current) => current.filter((item) => item.id !== track.id))} title="Remove">✕</button>
          </li>
        ))}
      </ol>
    </div>
  );

  const premiumTab = (
    <div className="stack">
      <div className="notice">Camera and station design are for premium hosts. Every listener still hears the audio; only premium members see the video.</div>
      <Switch checked={premiumHost} onChange={setPremiumHost} label="Premium host tools" />
      {premiumHost && (
        <div className="premium">
          <div className="stack">
            <label className="field">
              <span>Station title</span>
              <input className="input" value={stationTitle} onChange={(event) => setStationTitle(event.target.value)} />
            </label>
            <label className="field">
              <span>Accent color</span>
              <input className="input color" type="color" value={accent} onChange={(event) => setAccent(event.target.value)} />
            </label>
            <button type="button" className="btn" onClick={() => setCameraOn((on) => !on)}>{cameraOn ? 'Camera on' : 'Add camera'}</button>
          </div>
          <div className="station-preview" style={{ borderColor: accent }}>
            <video ref={cameraRef} muted playsInline />
            <strong style={{ color: accent }}>{stationTitle}</strong>
          </div>
        </div>
      )}
    </div>
  );

  const errorText = error || (status === 'error' ? 'Stream error' : '');

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>Broadcast desk</small>
          </div>
        </div>
        <Switch checked={separateDj} onChange={setSeparateDj} label="Separate DJ" />
        <span className="hint hidden xl:inline">WiFi broadcast · no account</span>
        <div className="spacer" />
        <div className="wifi">
          {wifiUrls.length === 0 && <span className="dim">WiFi share starting…</span>}
          {wifiUrls.slice(0, 2).map((url) => (
            <button
              key={url}
              type="button"
              className="chip"
              title="Copy the listener link"
              onClick={() => {
                void navigator.clipboard?.writeText(url);
                setCopied(url);
                setTimeout(() => setCopied(''), 1500);
              }}
            >
              <i className="chip-dot" />
              {copied === url ? 'Copied' : url.replace('http://', '')}
            </button>
          ))}
        </div>
        <div className="master-h">
          <span>OUT</span>
          <Meter horizontal read={() => engine.level('MASTER')} />
        </div>
        <div className={`onair ${live ? 'onair-on' : ''}`}>
          <i />
          <b>{live ? 'ON AIR' : 'OFFLINE'}</b>
          <span className="mono">{live && liveSince ? timer(now - liveSince) : '00:00:00'}</span>
        </div>
        <button type="button" className={live ? 'btn btn-stop btn-lg' : 'btn btn-go btn-lg'} onClick={goLive}>
          {live ? 'STOP STREAM' : status === 'starting' ? 'STARTING…' : 'GO LIVE'}
        </button>
      </header>

      <main className="workspace">
        {!separateDj ? (
          <DeckBoard engine={engine} desk={desk} />
        ) : (
          <div className="sepdesk">
            <Dock title="DJ capture">
              <div className="stack">
                <div className="notice">Plug the DJ master into a capture card. FREQ DJ Studio, Serato, and Rekordbox all work the same way: their master plays, this desk takes it in.</div>
                <div className="row">
                  <select className="input select grow" value={captureId} onChange={(event) => { setError(''); setCaptureId(event.target.value); }}>
                    <option value="">Select the capture card…</option>
                    {inputs.map((device) => (
                      <option key={device.deviceId} value={device.deviceId}>{device.label || 'Audio input'}</option>
                    ))}
                  </select>
                  <button type="button" className="btn" onClick={() => void refreshInputs()}>Find inputs</button>
                </div>
                <label className="field">
                  <span>DJ master {Math.round(djMaster * 100)}%</span>
                  <input className="hslider" type="range" min={0} max={1.5} step={0.01} value={djMaster} onChange={(event) => setDjMaster(Number(event.target.value))} />
                </label>
                <label className="field">
                  <span>Mic level {Math.round(desk.micGain * 100)}%</span>
                  <div className="row">
                    <button type="button" className={`btn ${desk.micOn ? 'btn-on' : ''}`} onClick={() => void desk.armMic()}>{desk.micOn ? 'Mic armed' : 'Arm mic'}</button>
                    <input className="hslider grow" type="range" min={0} max={1.5} step={0.01} value={desk.micGain} onChange={(event) => { const value = Number(event.target.value); desk.setMicGain(value); engine.setMicGain(value); }} />
                  </div>
                </label>
                <div className="meter-row">
                  <span>MASTER</span>
                  <Meter horizontal read={() => engine.level('MASTER')} />
                </div>
              </div>
            </Dock>
            <Dock title="On the air · what listeners see">
              <div className="chan-grid">
                {channelTitles.map((title, index) => (
                  <div key={index} className="chan">
                    <div className="chan-head">
                      <b>CH {index + 1}</b>
                      <Switch checked={channelOn[index]} onChange={(on) => setChannelOn((current) => current.map((item, i) => (i === index ? on : item)))} label="Playing" />
                    </div>
                    <input
                      className="input"
                      value={title}
                      placeholder="Track title"
                      onChange={(event) => setChannelTitles((current) => current.map((item, i) => (i === index ? event.target.value : item)))}
                    />
                  </div>
                ))}
              </div>
            </Dock>
          </div>
        )}

        <div className={`lower ${separateDj ? 'lower-single' : ''}`}>
          {!separateDj && (
            <Dock title="Collection" className="lower-lib">
              <LibraryView desk={desk} onQueue={queueTrack} />
            </Dock>
          )}
          <DockTabs
            tabs={[
              { id: 'show', label: 'Show controls', content: <HostShowPanel /> },
              { id: 'set', label: 'Set list', badge: playlist.length, content: setListTab },
              { id: 'stream', label: 'Stream & input', content: streamTab },
              { id: 'premium', label: 'Premium host', content: premiumTab },
            ]}
          />
        </div>
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : errorText ? 'sb-err' : ''}`} />
        <span>{errorText || (live ? 'Streaming' : 'Ready')}</span>
        <span className="sb-sep" />
        <span>Controller: {controllers.length ? controllers.join(', ') : 'none'}</span>
        <div className="spacer" />
        <span>Listeners connect over WiFi to this PC</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}
