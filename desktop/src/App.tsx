import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudioEngine } from './studioEngine';

type Track = { id: string; name: string; url: string };
type LiveSource = 'studio' | 'device';

export default function App() {
  const engine = useMemo(() => new StudioEngine(), []);
  const cameraRef = useRef<HTMLVideoElement>(null);
  const [library, setLibrary] = useState<Track[]>([]);
  const [deckAName, setDeckAName] = useState('Empty');
  const [deckBName, setDeckBName] = useState('Empty');
  const [cross, setCross] = useState(0.5);
  const [pitchA, setPitchA] = useState(1);
  const [pitchB, setPitchB] = useState(1);
  const [micOn, setMicOn] = useState(false);
  const [micGain, setMicGain] = useState(0.8);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [controllers, setControllers] = useState<string[]>([]);
  const [audioDevice, setAudioDevice] = useState('');
  const [source, setSource] = useState<LiveSource>('studio');
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('idle');
  const [wifiUrls, setWifiUrls] = useState<string[]>([]);
  const [premiumHost, setPremiumHost] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [stationTitle, setStationTitle] = useState('My Station');
  const [accent, setAccent] = useState('#00ff41');
  const [error, setError] = useState('');

  useEffect(() => {
    window.freqStream.getDevices().then((snap) => {
      setDevices(snap.audioDevices);
      setControllers(snap.detected.map((item) => item.profile.name));
      if (snap.suggestedAudioDevice) setAudioDevice(snap.suggestedAudioDevice);
    });
    window.freqStream.startWifiShare?.().then((share) => setWifiUrls(share.urls));
    return window.freqStream.subscribeStreamStatus((next) => {
      setStatus(next.state);
      setLive(next.state === 'live' || next.state === 'starting');
      if (next.error) setError(next.error);
    });
  }, []);

  useEffect(() => {
    engine.setCrossfader(cross);
  }, [cross, engine]);

  useEffect(() => {
    engine.setPitch('A', pitchA);
    engine.setPitch('B', pitchB);
  }, [engine, pitchA, pitchB]);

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

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files)
      .filter((file) => file.type.startsWith('audio/'))
      .map((file) => ({ id: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file) }));
    setLibrary((current) => [...current, ...next]);
  };

  const loadDeck = (deck: 'A' | 'B', track: Track) => {
    engine.load(deck, track.url);
    if (deck === 'A') setDeckAName(track.name);
    else setDeckBName(track.name);
  };

  const armMic = async () => {
    await engine.enableMic();
    engine.setMicGain(micGain);
    setMicOn(true);
  };

  const goLive = async () => {
    setError('');
    if (live) {
      engine.setStreaming(false);
      await window.freqStream.stopStream();
      setLive(false);
      return;
    }
    if (source === 'device' && !audioDevice) {
      setError('Pick the controller audio device first.');
      return;
    }
    await engine.resume();
    await window.freqStream.startStream({
      source,
      audioDeviceName: audioDevice,
      icecastHost: 'ingest.freq.radio',
      icecastPort: 8000,
      mount: '/live.mp3',
      username: 'source',
      password: '',
      bitrateKbps: 192,
      sampleRate: 44100,
    });
    engine.setStreaming(source === 'studio');
  };

  return (
    <div className="app">
      <header>
        <h1>FREQ Studio</h1>
        <p>Play music, talk on the mic, and mix with your controller. This app is the studio, not the public website.</p>
      </header>

      {wifiUrls.length > 0 && (
        <section className="panel">
          <h2>Listeners on this WiFi</h2>
          <p>Everyone on the WiFi can hear you. They open this link, tune in, and press play.</p>
          {wifiUrls.map((url) => (
            <div key={url} className="mono">{url}</div>
          ))}
        </section>
      )}

      <div className="grid two" style={{ marginTop: 16 }}>
        <section className="panel">
          <h2>Music library</h2>
          <input type="file" accept="audio/*" multiple onChange={(event) => addFiles(event.target.files)} />
          <ul className="list">
            {library.length === 0 && <li>Add tracks from this computer.</li>}
            {library.map((track) => (
              <li key={track.id}>
                {track.name}{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('A', track)}>Deck A</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('B', track)}>Deck B</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Decks</h2>
          <div className="grid two">
            <div>
              <strong>Deck A</strong>
              <div className="mono">{deckAName}</div>
              <button type="button" className="btn btn-primary" onClick={() => engine.toggle('A')}>Play / Pause</button>
              <label>Pitch {pitchA.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchA} onChange={(event) => setPitchA(Number(event.target.value))} />
            </div>
            <div>
              <strong>Deck B</strong>
              <div className="mono">{deckBName}</div>
              <button type="button" className="btn btn-primary" onClick={() => engine.toggle('B')}>Play / Pause</button>
              <label>Pitch {pitchB.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchB} onChange={(event) => setPitchB(Number(event.target.value))} />
            </div>
          </div>
          <label>Crossfader</label>
          <input type="range" min={0} max={1} step={0.01} value={cross} onChange={(event) => setCross(Number(event.target.value))} />
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-ghost" onClick={armMic}>{micOn ? 'Mic armed' : 'Add mic'}</button>
            <label>Mic level</label>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={micGain}
              onChange={(event) => {
                const value = Number(event.target.value);
                setMicGain(value);
                engine.setMicGain(value);
              }}
            />
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Controller</h2>
        <p>{controllers.length ? `Connected: ${controllers.join(', ')}` : 'Plug in a controller such as the DDJ-RB, then reopen Studio if it is not listed.'}</p>
        <label>What goes on the air</label>
        <select value={source} onChange={(event) => setSource(event.target.value as LiveSource)}>
          <option value="studio">Studio mix (decks, crossfader, mic)</option>
          <option value="device">Controller / sound card master</option>
        </select>
        {source === 'device' && (
          <select value={audioDevice} onChange={(event) => setAudioDevice(event.target.value)} style={{ marginTop: 8 }}>
            <option value="">Select audio input…</option>
            {devices.map((device) => (
              <option key={device.id} value={device.name}>{device.name}</option>
            ))}
          </select>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button type="button" className={live ? 'btn btn-danger' : 'btn btn-primary'} onClick={goLive}>
            {live ? 'Stop stream' : 'Go live'}
          </button>
          <span className="mono">{status}</span>
        </div>
        {error && <p className="status-error">{error}</p>}
      </section>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Premium host</h2>
        <p>Cameras and station design are for premium hosts (podcasts, live video DJs). Every listener can still hear the audio. Only premium members can watch the video and the custom station.</p>
        <button type="button" className="btn btn-ghost" onClick={() => setPremiumHost((on) => !on)}>
          {premiumHost ? 'Premium host tools on' : 'Unlock premium host tools'}
        </button>
        {premiumHost && (
          <div className="grid two" style={{ marginTop: 12 }}>
            <div>
              <label>Station title</label>
              <input value={stationTitle} onChange={(event) => setStationTitle(event.target.value)} />
              <label>Accent</label>
              <input type="color" value={accent} onChange={(event) => setAccent(event.target.value)} />
              <div className="row">
                <button type="button" className="btn btn-ghost" onClick={() => setCameraOn((on) => !on)}>
                  {cameraOn ? 'Camera on' : 'Add camera'}
                </button>
              </div>
            </div>
            <div className="station-preview" style={{ borderColor: accent }}>
              <video ref={cameraRef} muted playsInline />
              <strong style={{ color: accent }}>{stationTitle}</strong>
              <div className="mono">Premium viewers see this. Everyone else only hears the mix.</div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
