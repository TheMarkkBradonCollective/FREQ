import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock } from './dj/theory';
import { publishSnapshot, subscribeStudio, type StudioSnapshot } from './studioBus';
import { StudioEngine } from './studioEngine';
import { useDesk, type Track } from './ui/Desk';
import { DjWorkspace } from './ui/DjScreen';
import { Dock, Switch } from './ui/Dock';
import { Meter } from './ui/Meter';
import { useVideoStudio } from './video/useVideoStudio';
import { MirrorProduction, ProductionScreen } from './ui/ProductionScreen';
import { MirrorVideo, VideoScreen } from './ui/VideoScreen';

type LiveSource = 'studio' | 'device';
type ScreenId = 'dj' | 'production' | 'video';

function parseScreenId(value: string | null): ScreenId | null {
  if (value === 'dj' || value === 'production' || value === 'video') return value;
  return null;
}

function timer(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function StudioApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  const video = useVideoStudio();
  const [separateDj, setSeparateDj] = useState(false);
  const desk = useDesk(engine, !separateDj);
  const [screen, setScreen] = useState<ScreenId>(() => {
    const requested = parseScreenId(new URLSearchParams(window.location.search).get('screen'));
    if (requested) return requested;
    const saved = parseScreenId(localStorage.getItem('freq.screen'));
    return saved ?? 'dj';
  });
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
  const [stationTitle, setStationTitle] = useState('My Station');
  const [accent, setAccent] = useState('#00ff41');
  const [error, setError] = useState('');
  const [captureId, setCaptureId] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [djMaster, setDjMaster] = useState(1);
  const [channelTitles, setChannelTitles] = useState(['', '', '', '']);
  const [channelOn, setChannelOn] = useState([false, false, false, false]);

  useEffect(() => {
    localStorage.setItem('freq.screen', screen);
  }, [screen]);

  useEffect(() => {
    if (!window.freqStream) return;
    window.freqStream.getDevices().then((snap) => {
      setDevices(snap.audioDevices);
      const plugged = snap.detected.filter((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices].some((name) => !/\(dev\)/i.test(name)));
      setControllers(plugged.map((item) => item.profile.name));
      desk.noteHardware('devices', plugged.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices]));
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
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey) return;
      if (event.code === 'Digit1') setScreen('dj');
      if (event.code === 'Digit2') setScreen('production');
      if (event.code === 'Digit3') setScreen('video');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const queueTrack = (track: Track) => {
    setPlaylist((current) => [...current, { id: `${track.id}-${Date.now()}`, title: track.title || track.name }]);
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
        library: separateDj ? [] : library.map((track) => ({ id: track.id, title: track.title || track.name })),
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
      setError('Pick the controller audio device first (Stream tab on the production screen).');
      setScreen('production');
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

  const goLiveRef = useRef(goLive);
  goLiveRef.current = goLive;
  const refreshRef = useRef(refreshInputs);
  refreshRef.current = refreshInputs;
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const videoRef = useRef(video);
  videoRef.current = video;

  const airChannels = (): StudioSnapshot['channels'] =>
    desk.activeDecks.map((id, index) => {
      const pos = engine.position(id);
      const deck = desk.decks[id];
      return {
        id,
        index: index + 1,
        title: separateDj ? channelTitles[index].trim() || 'Empty' : deck.title,
        playing: separateDj ? channelOn[index] : pos.playing,
        bpm: deck.bpm ? (deck.bpm * engine.currentRate(id)).toFixed(1) : '—',
        key: deck.key || '—',
        elapsed: formatClock(pos.time),
      };
    });

  const snapRef = useRef<() => StudioSnapshot>(() => ({
    channels: [],
    levels: { A: 0, B: 0, C: 0, D: 0, MIC: 0, MASTER: 0 },
    playlist: [],
    separateDj: false,
    live: false,
    liveSince: null,
    status: 'idle',
    error: '',
    wifiUrls: [],
    controllers: [],
    source: 'studio',
    audioDevice: '',
    devices: [],
    djMaster: 1,
    micGain: 0.8,
    micOn: false,
    captureId: '',
    inputs: [],
    channelTitles: [],
    channelOn: [],
    premiumHost: false,
    cameraOn: false,
    stationTitle: '',
    accent: '#00ff41',
    videoSources: [],
    videoScenes: [],
    activeSceneId: '',
    activeSceneName: 'Scene',
    videoSourceCount: 0,
  }));
  snapRef.current = () => ({
    channels: airChannels(),
    levels: {
      A: engine.level('A'),
      B: engine.level('B'),
      C: engine.level('C'),
      D: engine.level('D'),
      MIC: engine.level('MIC'),
      MASTER: engine.level('MASTER'),
    },
    playlist,
    separateDj,
    live,
    liveSince,
    status,
    error,
    wifiUrls,
    controllers,
    source,
    audioDevice,
    devices,
    djMaster,
    micGain: desk.micGain,
    micOn: desk.micOn,
    captureId,
    inputs: inputs.map((device) => ({ deviceId: device.deviceId, label: device.label })),
    channelTitles,
    channelOn,
    premiumHost,
    cameraOn: video.hasLiveVideo(),
    stationTitle,
    accent,
    videoSources: video.sources,
    videoScenes: video.scenes,
    activeSceneId: video.activeSceneId,
    activeSceneName: video.activeSceneName,
    videoSourceCount: video.sources.length,
  });

  useEffect(() => {
    const tick = window.setInterval(() => publishSnapshot(snapRef.current()), 160);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => subscribeStudio((message) => {
    if (message.kind !== 'command') return;
    const command = message.command;
    switch (command.type) {
      case 'goLive':
        void goLiveRef.current();
        break;
      case 'setSeparateDj':
        setSeparateDj(command.value);
        if (command.value) setScreen('production');
        break;
      case 'setSource':
        setSource(command.value);
        break;
      case 'setAudioDevice':
        setAudioDevice(command.value);
        break;
      case 'setDjMaster':
        setDjMaster(command.value);
        break;
      case 'setMicGain':
        deskRef.current.setMicGain(command.value);
        engine.setMicGain(command.value);
        break;
      case 'armMic':
        void deskRef.current.armMic();
        break;
      case 'setCapture':
        setError('');
        setCaptureId(command.value);
        break;
      case 'refreshInputs':
        void refreshRef.current();
        break;
      case 'setChannelTitle':
        setChannelTitles((current) => current.map((item, index) => (index === command.index ? command.value : item)));
        break;
      case 'setChannelOn':
        setChannelOn((current) => current.map((item, index) => (index === command.index ? command.value : item)));
        break;
      case 'addTitle':
        if (command.title.trim()) setPlaylist((current) => [...current, { id: `title-${Date.now()}`, title: command.title.trim() }]);
        break;
      case 'moveTrack':
        moveTrack(command.index, command.direction);
        break;
      case 'removeTrack':
        setPlaylist((current) => current.filter((item) => item.id !== command.id));
        break;
      case 'setPremiumHost':
        setPremiumHost(command.value);
        break;
      case 'setStationTitle':
        setStationTitle(command.value);
        break;
      case 'setAccent':
        setAccent(command.value);
        break;
      case 'setActiveSceneId':
        videoRef.current.setActiveSceneId(command.value);
        break;
      case 'videoAddSource':
        void videoRef.current.addSource(command.kind, command.deviceId);
        break;
      case 'videoRemoveSource':
        videoRef.current.removeSource(command.id);
        break;
      case 'videoRenameSource':
        videoRef.current.renameSource(command.id, command.name);
        break;
      case 'videoAddScene':
        videoRef.current.addScene();
        break;
      case 'videoRemoveScene':
        videoRef.current.removeScene(command.id);
        break;
      case 'videoRenameScene':
        videoRef.current.renameScene(command.id, command.name);
        break;
      case 'videoSetLayerVisible':
        videoRef.current.setLayerVisible(command.sceneId, command.sourceId, command.visible);
        break;
      case 'videoMoveLayer':
        videoRef.current.moveLayer(command.sceneId, command.sourceId, command.direction);
        break;
      case 'videoToggleSourceInScene':
        videoRef.current.toggleSourceInActiveScene(command.sourceId);
        break;
      default:
        break;
    }
  }), [engine]);

  const errorText = error || (status === 'error' ? 'Stream error' : '');

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>{screen === 'dj' ? 'DJ screen' : screen === 'production' ? 'Production screen' : 'Video screen'}</small>
          </div>
        </div>
        <div className="screens" role="tablist">
          <button type="button" className={`screen-tab ${screen === 'dj' ? 'screen-on' : ''}`} onClick={() => setScreen('dj')}>DJ</button>
          <button type="button" className={`screen-tab ${screen === 'production' ? 'screen-on' : ''}`} onClick={() => setScreen('production')}>Production</button>
          <button type="button" className={`screen-tab ${screen === 'video' ? 'screen-on' : ''}`} onClick={() => setScreen('video')}>Video</button>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void window.freqStream?.openView?.('production')}>Prod monitor</button>
        <button type="button" className="btn btn-sm" onClick={() => void window.freqStream?.openView?.('video')}>Video monitor</button>
        <Switch
          checked={separateDj}
          onChange={(on) => {
            setSeparateDj(on);
            if (on) setScreen('production');
          }}
          label="Separate DJ"
        />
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
        <button type="button" className={live ? 'btn btn-stop btn-lg' : 'btn btn-go btn-lg'} onClick={() => void goLive()}>
          {live ? 'STOP STREAM' : status === 'starting' ? 'STARTING…' : 'GO LIVE'}
        </button>
      </header>

      <main className="workspace">
        {screen === 'dj' && !separateDj && <DjWorkspace engine={engine} desk={desk} showMaster onQueue={queueTrack} />}
        {screen === 'dj' && separateDj && (
          <Dock title="DJ screen">
            <div className="stack">
              <div className="notice">
                Separate DJ is on, so the decks on this computer are muted. Mix in FREQ DJ Studio, Serato, or Rekordbox and send that master into the capture card. Production stays on its own screen.
              </div>
              <div className="row">
                <button type="button" className="btn btn-go" onClick={() => setScreen('production')}>Open production</button>
                <button type="button" className="btn" onClick={() => setSeparateDj(false)}>Mix on these decks</button>
              </div>
            </div>
          </Dock>
        )}
        {screen === 'production' && (
          <ProductionScreen
            engine={engine}
            separateDj={separateDj}
            channels={airChannels()}
            captureId={captureId}
            setCaptureId={(value) => { setError(''); setCaptureId(value); }}
            inputs={inputs.map((device) => ({ deviceId: device.deviceId, label: device.label }))}
            refreshInputs={() => void refreshInputs()}
            djMaster={djMaster}
            setDjMaster={setDjMaster}
            micGain={desk.micGain}
            setMicGain={(value) => { desk.setMicGain(value); engine.setMicGain(value); }}
            micOn={desk.micOn}
            armMic={() => void desk.armMic()}
            channelTitles={channelTitles.slice(0, desk.deckCount)}
            setChannelTitle={(index, value) => setChannelTitles((current) => current.map((item, i) => (i === index ? value : item)))}
            channelOn={channelOn.slice(0, desk.deckCount)}
            setChannelOn={(index, value) => setChannelOn((current) => current.map((item, i) => (i === index ? value : item)))}
            playlist={playlist}
            addTitle={(title) => setPlaylist((current) => [...current, { id: `title-${Date.now()}`, title }])}
            moveTrack={moveTrack}
            removeTrack={(id) => setPlaylist((current) => current.filter((item) => item.id !== id))}
            source={source}
            setSource={setSource}
            audioDevice={audioDevice}
            setAudioDevice={setAudioDevice}
            devices={devices}
            controllers={controllers}
            wifiUrls={wifiUrls}
          />
        )}
        {screen === 'video' && (
          <VideoScreen
            studio={video}
            premiumHost={premiumHost}
            setPremiumHost={setPremiumHost}
            stationTitle={stationTitle}
            setStationTitle={setStationTitle}
            accent={accent}
            setAccent={setAccent}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : errorText ? 'sb-err' : ''}`} />
        <span>{errorText || (live ? 'Streaming' : screen === 'dj' ? 'DJ screen' : screen === 'production' ? 'Production screen' : 'Video screen')}</span>
        <span className="sb-sep" />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</span>
        <div className="spacer" />
        <span>{screen === 'dj' ? 'Z/X deck A · N/M deck B · Alt+2 production · Alt+3 video' : screen === 'production' ? 'Alt+1 DJ · Alt+3 video' : 'Alt+1 DJ · Alt+2 production'}</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mirror') === '1') {
    if (params.get('view') === 'video') return <MirrorVideo />;
    return <MirrorProduction />;
  }
  return <StudioApp />;
}
