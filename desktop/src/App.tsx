import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StudioEngine } from './studioEngine';
import HostShowPanel from './HostShowPanel';

type Track = { id: string; name: string; url: string };
type LiveSource = 'studio' | 'device';

export default function App() {
  const engine = useMemo(() => new StudioEngine(), []);
  const cameraRef = useRef<HTMLVideoElement>(null);
  const [library, setLibrary] = useState<Track[]>([]);
  const [deckAName, setDeckAName] = useState('Empty');
  const [deckBName, setDeckBName] = useState('Empty');
  const [deckCName, setDeckCName] = useState('Empty');
  const [deckDName, setDeckDName] = useState('Empty');
  const [playlist, setPlaylist] = useState<{ id: string; title: string }[]>([]);
  const [cross, setCross] = useState(0.5);
  const [pitchA, setPitchA] = useState(1);
  const [pitchB, setPitchB] = useState(1);
  const [pitchC, setPitchC] = useState(1);
  const [pitchD, setPitchD] = useState(1);
  const [gainC, setGainC] = useState(0);
  const [gainD, setGainD] = useState(0);
  const [playing, setPlaying] = useState({ A: false, B: false, C: false, D: false });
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
  const [separateDj, setSeparateDj] = useState(false);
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
      setLive(next.state === 'live' || next.state === 'starting');
      if (next.error) setError(next.error);
    });
  }, []);

  useEffect(() => {
    if (separateDj) engine.muteDecks();
    else {
      engine.enableDecks();
      engine.setCrossfader(cross);
      engine.setChannelGain('C', gainC);
      engine.setChannelGain('D', gainD);
    }
  }, [separateDj, cross, gainC, gainD, engine]);

  useEffect(() => {
    engine.setPitch('A', pitchA);
    engine.setPitch('B', pitchB);
    engine.setPitch('C', pitchC);
    engine.setPitch('D', pitchD);
  }, [engine, pitchA, pitchB, pitchC, pitchD]);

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

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files)
      .filter((file) => file.type.startsWith('audio/'))
      .map((file) => ({ id: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file) }));
    setLibrary((current) => [...current, ...next]);
  };

  const loadDeck = (deck: 'A' | 'B' | 'C' | 'D', track: Track) => {
    engine.load(deck, track.url);
    if (deck === 'C') {
      setGainC(0.85);
      engine.setChannelGain('C', 0.85);
    }
    if (deck === 'D') {
      setGainD(0.85);
      engine.setChannelGain('D', 0.85);
    }
    const names = { A: setDeckAName, B: setDeckBName, C: setDeckCName, D: setDeckDName };
    names[deck](track.name);
  };

  const queueTrack = (track: Track) => {
    setPlaylist((current) => [...current, { id: `${track.id}-${Date.now()}`, title: track.name }]);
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

  const toggleDeck = async (deck: 'A' | 'B' | 'C' | 'D') => {
    await engine.toggle(deck);
    setPlaying((current) => ({ ...current, [deck]: !engine.decks[deck].paused }));
  };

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
          : [
              { index: 1, title: deckAName, playing: !engine.decks.A.paused && Boolean(engine.decks.A.src) },
              { index: 2, title: deckBName, playing: !engine.decks.B.paused && Boolean(engine.decks.B.src) },
              { index: 3, title: deckCName, playing: !engine.decks.C.paused && Boolean(engine.decks.C.src) },
              { index: 4, title: deckDName, playing: !engine.decks.D.paused && Boolean(engine.decks.D.src) },
            ],
        playlist,
      });
    };
    push();
    const timer = setInterval(push, 1000);
    return () => clearInterval(timer);
  }, [channelOn, channelTitles, deckAName, deckBName, deckCName, deckDName, engine, library, playlist, separateDj]);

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
    const liveSource = separateDj ? 'studio' : source;
    if (liveSource === 'device' && !audioDevice) {
      setError('Pick the controller audio device first.');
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

  const playlistEditor = (
    <>
      <h2>Show playlist</h2>
      <p>This is the set list listeners see, in order, for the show.</p>
      {separateDj && (
        <div className="row">
          <input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} placeholder="Song title" />
          <button type="button" className="btn btn-ghost" onClick={addTitle}>Add</button>
        </div>
      )}
      <ol className="list">
        {playlist.length === 0 && <li>Queue tracks when the show has a planned set.</li>}
        {playlist.map((track, index) => (
          <li key={track.id}>
            {track.title}{' '}
            <button type="button" className="btn btn-ghost" onClick={() => moveTrack(index, -1)}>Up</button>{' '}
            <button type="button" className="btn btn-ghost" onClick={() => moveTrack(index, 1)}>Down</button>{' '}
            <button type="button" className="btn btn-ghost" onClick={() => setPlaylist((current) => current.filter((item) => item.id !== track.id))}>Remove</button>
          </li>
        ))}
      </ol>
    </>
  );

  return (
    <div className="app">
      <header>
        <h1>FREQ Studio</h1>
        <p>
          {separateDj
            ? 'Station desk. The DJ mixes in FREQ DJ Studio, Serato, or Rekordbox. You run the show and ride their master.'
            : 'Play music, talk on the mic, and mix with your controller. This app is the studio, not the public website.'}
        </p>
        <label className="check">
          <input type="checkbox" checked={separateDj} onChange={(event) => setSeparateDj(event.target.checked)} />
          Separate DJ
        </label>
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

      {!separateDj && <div className="grid two" style={{ marginTop: 16 }}>
        <section className="panel">
          <h2>Music library</h2>
          <input type="file" accept="audio/*" multiple onChange={(event) => addFiles(event.target.files)} />
          <ul className="list">
            {library.length === 0 && <li>Add tracks from this computer.</li>}
            {library.map((track) => (
              <li key={track.id}>
                {track.name}{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('A', track)}>A</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('B', track)}>B</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('C', track)}>C</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('D', track)}>D</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => queueTrack(track)}>Queue</button>
              </li>
            ))}
          </ul>
          {playlistEditor}
        </section>

        <section className="panel">
          <h2>Decks</h2>
          <p>A and B ride the crossfader. C and D are the extra channels on a 4-channel controller.</p>
          <div className="grid four">
            <div>
              <strong>Deck A {playing.A ? '· playing' : ''}</strong>
              <div className="mono">{deckAName}</div>
              <button type="button" className="btn btn-primary" onClick={() => toggleDeck('A')}>Play / Pause</button>
              <label>Pitch {pitchA.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchA} onChange={(event) => setPitchA(Number(event.target.value))} />
            </div>
            <div>
              <strong>Deck B {playing.B ? '· playing' : ''}</strong>
              <div className="mono">{deckBName}</div>
              <button type="button" className="btn btn-primary" onClick={() => toggleDeck('B')}>Play / Pause</button>
              <label>Pitch {pitchB.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchB} onChange={(event) => setPitchB(Number(event.target.value))} />
            </div>
            <div>
              <strong>Deck C {playing.C ? '· playing' : ''}</strong>
              <div className="mono">{deckCName}</div>
              <button type="button" className="btn btn-primary" onClick={() => toggleDeck('C')}>Play / Pause</button>
              <label>Pitch {pitchC.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchC} onChange={(event) => setPitchC(Number(event.target.value))} />
              <label>Level {gainC.toFixed(2)}</label>
              <input type="range" min={0} max={1} step={0.01} value={gainC} onChange={(event) => { const value = Number(event.target.value); setGainC(value); engine.setChannelGain('C', value); }} />
            </div>
            <div>
              <strong>Deck D {playing.D ? '· playing' : ''}</strong>
              <div className="mono">{deckDName}</div>
              <button type="button" className="btn btn-primary" onClick={() => toggleDeck('D')}>Play / Pause</button>
              <label>Pitch {pitchD.toFixed(2)}</label>
              <input type="range" min={0.92} max={1.08} step={0.001} value={pitchD} onChange={(event) => setPitchD(Number(event.target.value))} />
              <label>Level {gainD.toFixed(2)}</label>
              <input type="range" min={0} max={1} step={0.01} value={gainD} onChange={(event) => { const value = Number(event.target.value); setGainD(value); engine.setChannelGain('D', value); }} />
            </div>
          </div>
          <label>Crossfader A — B</label>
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
      </div>}

      {!separateDj && <section className="panel" style={{ marginTop: 16 }}>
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
      </section>}

      {separateDj && (
        <section className="panel" style={{ marginTop: 16 }}>
          <h2>DJ capture</h2>
          <p>Plug the DJ master into a capture card. Pick that input here. FREQ DJ Studio, Serato, and Rekordbox all work the same way: their master plays, this desk takes it in.</p>
          <button type="button" className="btn btn-ghost" onClick={() => void refreshInputs()}>Find capture cards</button>
          <label>Capture card</label>
          <select value={captureId} onChange={(event) => { setError(''); setCaptureId(event.target.value); }}>
            <option value="">Select the capture card…</option>
            {inputs.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>{device.label || 'Audio input'}</option>
            ))}
          </select>
          {devices.length > 0 && <p className="mono">Also on this PC: {devices.map((device) => device.name).join(', ')}</p>}
          <label>DJ master {Math.round(djMaster * 100)}%</label>
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={djMaster}
            onChange={(event) => setDjMaster(Number(event.target.value))}
          />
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
          <div className="row">
            <button type="button" className={live ? 'btn btn-danger' : 'btn btn-primary'} onClick={goLive}>
              {live ? 'Stop stream' : 'Go live'}
            </button>
            <span className="mono">{status}</span>
          </div>
          {error && <p className="status-error">{error}</p>}
          <h2>On the air</h2>
          <p>Type what the DJ is playing so listeners can see each channel.</p>
          <div className="grid four">
            {channelTitles.map((title, index) => (
              <div key={index}>
                <label>Channel {index + 1}</label>
                <input
                  value={title}
                  onChange={(event) => setChannelTitles((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
                />
                <label className="check">
                  <input
                    type="checkbox"
                    checked={channelOn[index]}
                    onChange={(event) => setChannelOn((current) => current.map((item, itemIndex) => (itemIndex === index ? event.target.checked : item)))}
                  />
                  Playing
                </label>
              </div>
            ))}
          </div>
          {playlistEditor}
        </section>
      )}

      <HostShowPanel />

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
