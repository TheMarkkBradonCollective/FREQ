import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock } from './dj/theory';
import { publishPopout, publishSnapshot, subscribeStudio, type StudioSnapshot } from './studioBus';
import { StudioEngine } from './studioEngine';
import { useDesk, type Track } from './ui/Desk';
import { DjWorkspace } from './ui/DjScreen';
import { Meter } from './ui/Meter';
import { useVideoStudio } from './video/useVideoStudio';
import { captureAirSnapshot, missingCaptureIds } from './airSnapshot';
import { currentCatalog, readBoard, reconcileBoard, writeBoard, writeGearNames } from './sound/board';
import { requestConnectPanel } from './gear/access';
import { GEAR_SCAN_EVENT, scanGear, type GearScan } from './gear/scan';
import { BROADCAST } from '../../shared/broadcastLanguage';
import { readyBlock } from '../../shared/broadcastSession';
import { onStudioRoleChange, readAppRole, studioRoleChosen } from './appRole';
import { markOffAir, markOnAir, openProducerLobby, readBroadcast, writeBroadcast } from './broadcastSession';
import { publishStudioAir, readStudioAccount } from './liveCatalog';
import { attachMixToHost, fetchHost, fetchMix, postMix, readHostBase } from './deskLink';
import { readExtended } from './license/extended';
import { readStationDetails, STATION_EVENT, useRemoteStation } from './stationDetails';
import { currentStation, LIBRARY_EVENT, notePlaylist, prepareStations, readActiveId, readActivePlaylist, saveLastSession } from './stationLibrary';
import { useEngineMics } from './mics';
import { BroadcastScreen } from './ui/BroadcastScreen';
import { DigitalScreen } from './ui/DigitalScreen';
import { HostScreen } from './ui/HostScreen';
import { ProducerScreen } from './ui/ProducerScreen';
import { ModerationScreen } from './ui/ModerationScreen';
import { SettingsScreen } from './ui/SettingsScreen';
import { StationScreen, useBroadcastState } from './ui/StationScreen';
import { Popout } from './ui/Popout';
import { ProductionScreen } from './ui/ProductionScreen';
import { VideoScreen } from './ui/VideoScreen';

type LiveSource = 'studio' | 'device';
type ScreenId = 'station' | 'host' | 'dj' | 'production' | 'video' | 'moderation' | 'broadcast' | 'digital' | 'producer' | 'settings';

function parseScreenId(value: string | null): ScreenId | null {
  if (value === 'station' || value === 'host' || value === 'dj' || value === 'production' || value === 'video' || value === 'moderation' || value === 'broadcast' || value === 'digital' || value === 'producer' || value === 'settings') return value;
  if (value === 'show') return 'host';
  return null;
}

function homeScreen(): ScreenId {
  return 'station';
}

function timer(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function StudioApp() {
  const [role, setRole] = useState(readAppRole);
  const [signedIn, setSignedIn] = useState(studioRoleChosen);
  const engine = useMemo(() => new StudioEngine(), []);
  useEngineMics(engine, role === 'dj' ? 'dj' : role === 'video' ? 'video' : role === 'production' ? 'production' : 'host');

  useEffect(() => onStudioRoleChange(() => {
    setRole(readAppRole());
    setSignedIn(studioRoleChosen());
  }), []);
  const video = useVideoStudio();
  const [separateDj, setSeparateDj] = useState(false);
  const [linkedRoles, setLinkedRoles] = useState<ReadonlySet<string>>(() => new Set());
  const desk = useDesk(engine, !separateDj);
  const [extended, setExtended] = useState(readExtended);
  const [teamHost, setTeamHost] = useState(() => localStorage.getItem('freq.team.host') !== '0');
  const [teamDj, setTeamDj] = useState(() => localStorage.getItem('freq.team.dj') !== '0');
  const [teamVideo, setTeamVideo] = useState(() => localStorage.getItem('freq.team.video') !== '0');
  const [teamProduction, setTeamProduction] = useState(() => localStorage.getItem('freq.team.production') !== '0');
  const [teamModeration, setTeamModeration] = useState(() => localStorage.getItem('freq.team.moderation') !== '0');
  const [teamBroadcast, setTeamBroadcast] = useState(() => localStorage.getItem('freq.team.broadcast') !== '0');
  const [teamDigital, setTeamDigital] = useState(() => localStorage.getItem('freq.team.digital') !== '0');
  const [stationOpen, setStationOpen] = useState(() => prepareStations());
  const [stationName, setStationName] = useState(() => currentStation()?.details.name.trim() || readStationDetails().name.trim());
  useRemoteStation(role === 'host' || role === 'producer');
  const air = useBroadcastState();
  const [screen, setScreen] = useState<ScreenId>(() => {
    const requested = parseScreenId(new URLSearchParams(window.location.search).get('screen'));
    return requested ?? 'station';
  });
  const [playlist, setPlaylist] = useState<{ id: string; title: string }[]>(readActivePlaylist);
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [controllers, setControllers] = useState<string[]>([]);
  const [audioDevice, setAudioDevice] = useState('');
  const [source, setSource] = useState<LiveSource>('studio');
  const [live, setLive] = useState(false);
  const [liveSince, setLiveSince] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [status, setStatus] = useState('idle');
  const [wifiUrls, setWifiUrls] = useState<string[]>([]);
  const wifiUrlsRef = useRef(wifiUrls);
  wifiUrlsRef.current = wifiUrls;
  const [copied, setCopied] = useState('');
  const [stationTitle, setStationTitle] = useState('My Station');
  const [accent, setAccent] = useState('#00ff41');
  const [error, setError] = useState('');
  const [captureId, setCaptureId] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [djMaster, setDjMaster] = useState(1);
  const [videoMaster, setVideoMaster] = useState(1);
  const [streamMaster, setStreamMaster] = useState(1);
  const [productionLinked, setProductionLinked] = useState(false);
  const [channelTitles, setChannelTitles] = useState(['', '', '', '']);
  const [channelOn, setChannelOn] = useState([false, false, false, false]);
  const [popoutDj, setPopoutDj] = useState(false);

  useEffect(() => {
    writeBroadcast(readBroadcast());
  }, []);

  useEffect(() => {
    notePlaylist(playlist);
  }, [playlist]);

  useEffect(() => {
    const syncName = () => {
      setStationOpen(Boolean(readActiveId()));
      const station = currentStation();
      setStationName(station?.details.name.trim() || readStationDetails().name.trim());
    };
    const syncOpen = () => {
      syncName();
      const station = currentStation();
      if (!station) return;
      setPlaylist((current) => (JSON.stringify(current) === JSON.stringify(station.playlist) ? current : station.playlist));
    };
    window.addEventListener(LIBRARY_EVENT, syncOpen);
    window.addEventListener(STATION_EVENT, syncName);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.station.active' || event.key === 'freq.stations') syncOpen();
      else if (event.key === 'freq.station') syncName();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LIBRARY_EVENT, syncOpen);
      window.removeEventListener(STATION_EVENT, syncName);
      window.removeEventListener('storage', onStorage);
    };
  }, [role]);

  useEffect(() => {
    const apply = () => {
      const modes = readStationDetails().modes;
      setTeamHost(modes.host !== 'someone');
      setTeamDj(modes.dj !== 'someone');
      setTeamVideo(modes.video !== 'someone');
      setTeamProduction(modes.production !== 'someone');
      setTeamModeration(modes.moderation !== 'someone');
      setTeamBroadcast(modes.broadcast !== 'someone');
      setTeamDigital(modes.digital !== 'someone');
    };
    apply();
    window.addEventListener(STATION_EVENT, apply);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.station' || event.key?.startsWith('freq.team.')) apply();
      if (event.key === 'freq.extended') setExtended(event.newValue === '1');
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STATION_EVENT, apply);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    if (role === 'producer') openProducerLobby();
    const onGear = (event: Event) => {
      const detail = (event as CustomEvent<GearScan>).detail;
      if (detail.profiles.length) setControllers(detail.profiles);
      else if (detail.midi.length) setControllers(detail.midi);
      else setControllers(detail.devices);
    };
    window.addEventListener(GEAR_SCAN_EVENT, onGear);
    if (!window.freqStream) return () => window.removeEventListener(GEAR_SCAN_EVENT, onGear);
    window.freqStream.getDevices().then((snap) => {
      setDevices(snap.audioDevices);
      const plugged = snap.detected.filter((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices].some((name) => !/\(dev\)/i.test(name)));
      const names = plugged.map((item) => item.profile.name);
      setControllers(names);
      writeGearNames(names);
      desk.noteHardware('devices', plugged.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices]));
      if (snap.suggestedAudioDevice) setAudioDevice(snap.suggestedAudioDevice);
    });
    if (role === 'producer') {
      window.freqStream.startWifiShare?.().then((share) => setWifiUrls(share.urls));
    }
    const stopStatus = window.freqStream.subscribeStreamStatus?.((next) => {
      setStatus(next.state);
      const on = next.state === 'live' || next.state === 'starting';
      setLive(on);
      setLiveSince((since) => (on ? since ?? Date.now() : null));
      if (next.state === 'live' && readBroadcast().phase !== 'on-air') {
        const snapshot = captureAirSnapshot({
          video: videoRef.current.snapshot(),
          playlistTitles: playlistRef.current.map((item) => item.title),
          missingVideoIds: missingCaptureIds(videoRef.current),
        });
        markOnAir(snapshot);
        saveLastSession(snapshot);
        const air = readBroadcast();
        const base = wifiUrlsRef.current[0];
        void publishStudioAir({
          name: air.stationName || 'Station',
          host: air.handle,
          isLive: true,
          listenUrl: base ? `${base}/live.mp3` : '',
        }).catch(() => {
          if (!readStudioAccount()) setError('Sign in with your FREQ account on Station.');
        });
      }
      if (next.state === 'idle' && readBroadcast().phase === 'on-air') {
        const air = readBroadcast();
        markOffAir();
        void publishStudioAir({
          name: air.stationName || 'Station',
          host: air.handle,
          isLive: false,
          listenUrl: '',
        }).catch(() => undefined);
      }
      if (next.error) setError(next.error);
    });
    return () => {
      window.removeEventListener(GEAR_SCAN_EVENT, onGear);
      stopStatus?.();
    };
  }, []);

  useEffect(() => {
    if (!live) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [live]);

  useEffect(() => {
    return window.freqStream?.onCallerPcm?.((payload) => {
      if (payload.bus === 'dj') engine.pushDjPcm(payload.pcm, payload.rate);
      else if (payload.bus === 'video') engine.pushVideoPcm(payload.pcm, payload.rate);
      else engine.pushCallerPcm(payload.pcm, payload.rate);
    });
  }, [engine]);

  const tabsRef = useRef({
    role,
    stationOpen,
    showHost: false,
    showDj: false,
    showProduction: false,
    showVideo: false,
    showModeration: false,
    showBroadcast: false,
    showDigital: false,
    showProducer: false,
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey) return;
      const tabs = tabsRef.current;
      if (event.code === 'Digit1' && tabs.showHost) setScreen('host');
      if (event.code === 'Digit2' && tabs.showDj) setScreen('dj');
      if (event.code === 'Digit3' && tabs.showProduction) setScreen('production');
      if (event.code === 'Digit4' && tabs.showVideo) setScreen('video');
      if (event.code === 'Digit5' && tabs.showModeration) setScreen('moderation');
      if (event.code === 'Digit6' && tabs.showBroadcast) setScreen('broadcast');
      if (event.code === 'Digit7' && tabs.showDigital) setScreen('digital');
      if (event.code === 'Digit8' && tabs.showProducer) setScreen('producer');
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

  const [stopping, setStopping] = useState(false);
  const playlistRef = useRef(playlist);
  playlistRef.current = playlist;

  const goLive = async () => {
    setError('');
    if (role !== 'producer') {
      setError('Go on air from the Producer desk on Station.');
      return;
    }
    if (live) {
      if (stopping) return;
      const seconds = readBroadcast().offAirCountdownSec;
      if (seconds > 0) {
        setStopping(true);
        setStatus('stopping');
        await new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));
        setStopping(false);
      }
      engine.setStreaming(false);
      await window.freqStream.stopStream();
      setLive(false);
      setLiveSince(null);
      markOffAir();
      return;
    }
    const session = readBroadcast();
    const linked = await fetchHost('http://127.0.0.1:8787').catch(() => ({ desks: [] as { id: string; name: string; role: string }[] }));
    const deskLabels: Record<string, string> = {};
    for (const desk of linked.desks) deskLabels[desk.id] = desk.name || desk.role;
    const reason = readyBlock(session, linked.desks.map((desk) => desk.id), deskLabels);
    if (reason) {
      setError(reason);
      setScreen('station');
      return;
    }
    const liveSource = separateDj ? 'studio' : source;
    if (liveSource === 'device' && !audioDevice) {
      setError('Pick the controller audio device on the Sound desk.');
      setScreen('production');
      return;
    }
    await engine.resume();
    const board = readBoard();
    await window.freqStream.startStream({
      source: liveSource,
      audioDeviceName: audioDevice,
      icecastHost: 'ingest.freq.radio',
      icecastPort: 8000,
      mount: '/live.mp3',
      username: 'source',
      password: '',
      bitrateKbps: board.bitrate,
      sampleRate: board.sampleRate,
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
    engine.setDjMaster(djMaster);
  }, [djMaster, engine]);

  useEffect(() => {
    engine.setVideoMaster(videoMaster);
  }, [engine, videoMaster]);

  useEffect(() => {
    const next = reconcileBoard(readBoard(), currentCatalog());
    if (JSON.stringify(next) !== JSON.stringify(readBoard())) writeBoard(next);
  }, [video.sources, video.scenes]);

  useEffect(() => {
    engine.setMaster(streamMaster);
  }, [engine, streamMaster]);

  useEffect(() => {
    const layers = video.liveScene?.layers ?? [];
    const streams = layers.flatMap((layer) => {
      if (!layer.visible) return [];
      const stream = video.getStream(layer.sourceId);
      return stream ? [stream] : [];
    });
    let cancel = false;
    void engine.resume().then(() => {
      if (!cancel) engine.setVideoProgram(streams);
    });
    return () => {
      cancel = true;
    };
  }, [engine, video.liveScene, video.getStream, video.streamRevision]);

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
    videoMaster: 1,
    streamMaster: 1,
    micGain: 0.8,
    micOn: false,
    captureId: '',
    inputs: [],
    channelTitles: [],
    channelOn: [],
    cameraOn: false,
    screen: 'host',
    extended: false,
    stationTitle: '',
    accent: '#00ff41',
    videoSources: [],
    videoScenes: [],
    activeSceneId: '',
    activeSceneName: 'Scene',
    liveSceneId: '',
    liveSceneName: 'Scene',
    programLayers: [],
    selectedSourceId: null,
    pendingSlots: {},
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
    videoMaster,
    streamMaster,
    micGain: desk.micGain,
    micOn: desk.micOn,
    captureId,
    inputs: inputs.map((device) => ({ deviceId: device.deviceId, label: device.label })),
    channelTitles,
    channelOn,
    cameraOn: video.hasLiveVideo(),
    screen,
    extended,
    stationTitle,
    accent,
    videoSources: video.sources,
    videoScenes: video.scenes,
    activeSceneId: video.activeSceneId,
    activeSceneName: video.activeSceneName,
    liveSceneId: video.liveSceneId,
    liveSceneName: video.liveSceneName,
    programLayers: video.liveScene?.layers ?? [],
    selectedSourceId: video.selectedSourceId,
    pendingSlots: video.pendingSlots,
    videoSourceCount: video.sources.length,
  });

  const levelsRef = useRef({ dj: djMaster, video: videoMaster, master: streamMaster });
  levelsRef.current = { dj: djMaster, video: videoMaster, master: streamMaster };
  const mixTouch = useRef(0);
  const pushLevelRef = useRef<(patch: { dj?: number; video?: number; master?: number }) => void>(() => undefined);
  pushLevelRef.current = (patch) => {
    mixTouch.current = Date.now();
    const next = { ...levelsRef.current, ...patch };
    levelsRef.current = next;
    if (patch.dj !== undefined) setDjMaster(patch.dj);
    if (patch.video !== undefined) setVideoMaster(patch.video);
    if (patch.master !== undefined) setStreamMaster(patch.master);
    if (role === 'production' || productionLinked) void postMix(next).catch(() => undefined);
  };

  useEffect(() => {
    const tick = window.setInterval(() => publishSnapshot(snapRef.current()), 160);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => subscribeStudio((message) => {
    if (message.kind === 'popout') {
      if (message.screen === 'dj') setPopoutDj(message.open);
      return;
    }
    if (message.kind !== 'command') return;
    const command = message.command;
    switch (command.type) {
      case 'goLive':
        void goLiveRef.current();
        break;
      case 'setSeparateDj':
        setSeparateDj(command.value);
        if (command.value) setScreen('host');
        break;
      case 'setSource':
        setSource(command.value);
        break;
      case 'setAudioDevice':
        setAudioDevice(command.value);
        break;
      case 'setDjMaster':
        pushLevelRef.current({ dj: command.value });
        break;
      case 'setVideoMaster':
        pushLevelRef.current({ video: command.value });
        break;
      case 'setStreamMaster':
        pushLevelRef.current({ master: command.value });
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
      case 'videoAddText':
        videoRef.current.addText(command.text);
        break;
      case 'videoAddColor':
        videoRef.current.addColor(command.color);
        break;
      case 'videoAddBrowser':
        videoRef.current.addBrowser(command.url);
        break;
      case 'videoUpdateSource':
        videoRef.current.updateSource(command.id, command.patch);
        break;
      case 'videoSelectSource':
        videoRef.current.setSelectedSourceId(command.id);
        break;
      case 'videoClearSlot':
        videoRef.current.clearSlot(command.kind);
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
      case 'videoTransition':
        videoRef.current.transition();
        break;
      case 'videoDuplicateScene':
        videoRef.current.duplicateScene(command.id);
        break;
      case 'videoReorderScene':
        videoRef.current.reorderScene(command.id, command.direction);
        break;
      case 'videoTransitionMode':
        videoRef.current.setTransitionMode(command.mode);
        break;
      case 'videoOutput':
        videoRef.current.setOutputWidth(command.width);
        break;
      default:
        break;
    }
  }), [engine]);

  const errorText = error || (status === 'error' ? 'Stream error' : '');
  const isHost = role === 'host';
  const producerHere = role === 'producer';
  const showHost = producerHere || role === 'host';
  const showDj = producerHere || role === 'dj';
  const showVideo = producerHere || role === 'video';
  const showProduction = producerHere || role === 'production';
  const showBroadcast = producerHere || role === 'broadcast';
  const showDigital = producerHere || role === 'digital';
  const showModeration = producerHere || role === 'moderator';
  const showProducer = producerHere;
  tabsRef.current = {
    role,
    stationOpen,
    showHost,
    showDj,
    showProduction,
    showVideo,
    showModeration,
    showBroadcast,
    showDigital,
    showProducer,
  };
  const brand = 'FREQ STUDIO';
  const deskTabs = signedIn;
  const screenLabel = screen === 'station' ? 'Station' : screen === 'settings' ? 'Settings' : screen === 'moderation' ? 'Moderation' : screen === 'host' ? 'Host' : screen === 'dj' ? 'DJ' : screen === 'production' ? 'Sound' : screen === 'video' ? 'Video' : screen === 'broadcast' ? 'Broadcast' : screen === 'digital' ? 'Digital' : screen === 'producer' ? 'Producer' : 'Host';

  const linkStop = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (role !== 'producer') return;
    const tick = () => {
      void fetchHost('http://127.0.0.1:8787')
        .then((snap) => {
          const next = new Set(snap.desks.map((desk) => desk.role));
          setLinkedRoles((current) => (current.size === next.size && [...next].every((item) => current.has(item)) ? current : next));
          setSeparateDj(extended && !teamDj && next.has('dj'));
        })
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 700);
    return () => window.clearInterval(timer);
  }, [extended, role, teamDj]);

  useEffect(() => {
    if (role !== 'host') return;
    const timer = window.setInterval(() => {
      void fetchHost('http://127.0.0.1:8787')
        .then(async (snap) => {
          setSeparateDj(snap.desks.some((desk) => desk.role === 'dj'));
          const linked = snap.desks.some((desk) => desk.role === 'production');
          setProductionLinked(linked);
          if (!linked) return;
          const mix = await fetchMix('http://127.0.0.1:8787');
          if (Date.now() - mix.at > 4000 || Date.now() - mixTouch.current < 800) return;
          setDjMaster(mix.dj);
          setVideoMaster(mix.video);
          setStreamMaster(mix.master);
        })
        .catch(() => undefined);
    }, 700);
    return () => window.clearInterval(timer);
  }, [role]);

  useEffect(() => {
    if (role !== 'production') return;
    const timer = window.setInterval(() => {
      void fetchMix()
        .then((mix) => {
          if (Date.now() - mix.at > 4000 || Date.now() - mixTouch.current < 800) return;
          setDjMaster(mix.dj);
          setVideoMaster(mix.video);
          setStreamMaster(mix.master);
        })
        .catch(() => undefined);
    }, 700);
    return () => window.clearInterval(timer);
  }, [role]);

  useEffect(() => {
    localStorage.setItem('freq.team.host', teamHost ? '1' : '0');
    localStorage.setItem('freq.team.dj', teamDj ? '1' : '0');
    localStorage.setItem('freq.team.video', teamVideo ? '1' : '0');
    localStorage.setItem('freq.team.production', teamProduction ? '1' : '0');
    localStorage.setItem('freq.team.moderation', teamModeration ? '1' : '0');
    localStorage.setItem('freq.team.broadcast', teamBroadcast ? '1' : '0');
    localStorage.setItem('freq.team.digital', teamDigital ? '1' : '0');
  }, [teamBroadcast, teamDigital, teamDj, teamHost, teamModeration, teamProduction, teamVideo]);

  useEffect(() => {
    if (!signedIn && screen !== 'station' && screen !== 'settings') setScreen('station');
  }, [signedIn, screen]);

  useEffect(() => {
    const fallback = homeScreen();
    if (screen === 'host' && !showHost) setScreen(fallback);
    else if (screen === 'dj' && !showDj) setScreen(fallback);
    else if (screen === 'video' && !showVideo) setScreen(fallback);
    else if (screen === 'production' && !showProduction) setScreen(fallback);
    else if (screen === 'broadcast' && !showBroadcast) setScreen(fallback);
    else if (screen === 'digital' && !showDigital) setScreen(fallback);
    else if (screen === 'producer' && !showProducer) setScreen(fallback);
    else if (screen === 'moderation' && !showModeration) setScreen(fallback);
  }, [role, screen, showBroadcast, showDigital, showDj, showHost, showModeration, showProducer, showProduction, showVideo]);

  return (
    <div className="shell" data-station="open">
      <header className="topbar">
        <div className="brand">
          <span className={`brand-mark ${role === 'video' ? 'brand-video' : role === 'production' ? 'brand-prod' : ''}`}>F</span>
          <div>
            <b>{brand}</b>
            <small>{[air.handle ? `@${air.handle}` : '', stationName, screenLabel].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <div className="screens" role="tablist">
          <button type="button" className={`screen-tab ${screen === 'station' ? 'screen-on' : ''}`} onClick={() => setScreen('station')}>Station</button>
          {deskTabs && showHost && <button type="button" className={`screen-tab ${screen === 'host' ? 'screen-on' : ''}`} onClick={() => setScreen('host')}>Host</button>}
          {deskTabs && showDj && <button type="button" className={`screen-tab ${screen === 'dj' ? 'screen-on' : ''}`} onClick={() => setScreen('dj')}>DJ</button>}
          {deskTabs && showProduction && <button type="button" className={`screen-tab ${screen === 'production' ? 'screen-on' : ''}`} onClick={() => setScreen('production')}>Sound</button>}
          {deskTabs && showVideo && <button type="button" className={`screen-tab ${screen === 'video' ? 'screen-on' : ''}`} onClick={() => setScreen('video')}>Video</button>}
          {deskTabs && showModeration && <button type="button" className={`screen-tab ${screen === 'moderation' ? 'screen-on' : ''}`} onClick={() => setScreen('moderation')}>Moderation</button>}
          {deskTabs && showBroadcast && <button type="button" className={`screen-tab ${screen === 'broadcast' ? 'screen-on' : ''}`} onClick={() => setScreen('broadcast')}>Broadcast</button>}
          {deskTabs && showDigital && <button type="button" className={`screen-tab ${screen === 'digital' ? 'screen-on' : ''}`} onClick={() => setScreen('digital')}>Digital</button>}
          {deskTabs && showProducer && <button type="button" className={`screen-tab ${screen === 'producer' ? 'screen-on' : ''}`} onClick={() => setScreen('producer')}>Producer</button>}
          <button type="button" className={`screen-tab ${screen === 'settings' ? 'screen-on' : ''}`} onClick={() => setScreen('settings')}>Settings</button>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => openPopout(screen)}>Pop out</button>
        <div className="spacer" />
        <div className="wifi">
          {producerHere && wifiUrls.length === 0 && <span className="dim">Station link starting…</span>}
          {producerHere && wifiUrls.slice(0, 2).map((url) => (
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
          <b>{live || air.phase === 'on-air' ? BROADCAST.onAir : air.phase === 'day-closed' ? BROADCAST.closedForDay : BROADCAST.preStream}</b>
          <span className="mono">{live && liveSince ? timer(now - liveSince) : '00:00:00'}</span>
        </div>
      </header>

      <main className="workspace">
        {screen === 'station' && (
          <StationScreen
            role={role}
            extended={extended}
            setExtended={setExtended}
            playlistTitles={playlist.map((item) => item.title)}
            sceneNames={video.scenes.map((scene) => scene.name)}
            videoPersist={video.snapshot()}
            missingVideoIds={missingCaptureIds(video)}
            live={live}
            stopping={stopping}
            onGoOnAir={() => void goLive()}
            onGoOffAir={() => void goLive()}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id && (role === 'dj' || role === 'video' || role === 'production' || role === 'host')) linkStop.current = attachMixToHost(engine, id, readHostBase());
              if (id && role === 'production') void postMix(levelsRef.current).catch(() => undefined);
            }}
          />
        )}
        {screen === 'host' && showHost && (
          <HostScreen
            channels={airChannels()}
            playlist={playlist}
            addTitle={(title) => setPlaylist((current) => [...current, { id: `title-${Date.now()}`, title }])}
            moveTrack={moveTrack}
            removeTrack={(id) => setPlaylist((current) => current.filter((item) => item.id !== id))}
            separateDj={separateDj}
            extended={extended}
          />
        )}
        {screen === 'dj' && showDj && (popoutDj ? (
          <div className="desk-popout-placeholder">
            <p>DJ is in the popped-out window. Close that window to mix here again.</p>
          </div>
        ) : (
          <DjWorkspace engine={engine} desk={desk} showMaster onQueue={queueTrack} />
        ))}
        {screen === 'production' && showProduction && (
          <ProductionScreen
            engine={engine}
            separateDj={separateDj}
            channels={airChannels()}
            captureId={captureId}
            setCaptureId={(value) => { setError(''); setCaptureId(value); }}
            inputs={inputs.map((device) => ({ deviceId: device.deviceId, label: device.label }))}
            refreshInputs={() => void refreshInputs()}
            djMaster={djMaster}
            setDjMaster={(value) => pushLevelRef.current({ dj: value })}
            videoMaster={videoMaster}
            setVideoMaster={(value) => pushLevelRef.current({ video: value })}
            streamMaster={streamMaster}
            setStreamMaster={(value) => pushLevelRef.current({ master: value })}
            micGain={desk.micGain}
            setMicGain={(value) => { desk.setMicGain(value); engine.setMicGain(value); }}
            micOn={desk.micOn}
            armMic={() => void desk.armMic()}
            channelTitles={channelTitles.slice(0, desk.deckCount)}
            setChannelTitle={(index, value) => setChannelTitles((current) => current.map((item, i) => (i === index ? value : item)))}
            channelOn={channelOn.slice(0, desk.deckCount)}
            setChannelOn={(index, value) => setChannelOn((current) => current.map((item, i) => (i === index ? value : item)))}
            source={source}
            setSource={setSource}
            audioDevice={audioDevice}
            setAudioDevice={setAudioDevice}
            devices={devices}
            controllers={controllers}
            wifiUrls={wifiUrls}
          />
        )}
        {screen === 'moderation' && showModeration && <ModerationScreen />}
        {screen === 'broadcast' && showBroadcast && (
          <BroadcastScreen
            onHost={isHost}
            live={live}
            status={status}
            error={errorText}
            wifiUrls={wifiUrls}
            devices={devices}
            controllers={controllers}
            audioDevice={audioDevice}
            setAudioDevice={setAudioDevice}
            source={source}
            setSource={setSource}
          />
        )}
        {screen === 'digital' && showDigital && <DigitalScreen />}
        {screen === 'producer' && showProducer && (
          <ProducerScreen extended={extended} />
        )}
        {screen === 'settings' && (
          <SettingsScreen
            role={role}
            extended={extended}
            setExtended={setExtended}
            note={role === 'video' ? video.activeSceneName : ''}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id && (role === 'dj' || role === 'video' || role === 'production')) linkStop.current = attachMixToHost(engine, id, readHostBase());
              if (id && role === 'production') void postMix(levelsRef.current).catch(() => undefined);
            }}
          />
        )}
        {screen === 'video' && showVideo && (
          <VideoScreen
            studio={video}
            stationTitle={stationTitle}
            setStationTitle={setStationTitle}
            accent={accent}
            setAccent={setAccent}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : errorText ? 'sb-err' : ''}`} />
        <span>{errorText || (live ? BROADCAST.onAir : screenLabel)}</span>
        <span className="sb-sep" />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</span>
        {showDj && <button type="button" className="btn btn-sm" onClick={() => { void scanGear(); setScreen('dj'); requestConnectPanel(); }}>Connect</button>}
        <div className="spacer" />
        <span>{showHost ? 'Alt+1 host' : ''}{showDj ? ' · Alt+2 DJ' : ''}{showProduction ? ' · Alt+3 sound' : ''}{showVideo ? ' · Alt+4 video' : ''}{showModeration ? ' · Alt+5 moderation' : ''}{showBroadcast ? ' · Alt+6 broadcast' : ''}{showDigital ? ' · Alt+7 digital' : ''}{showProducer ? ' · Alt+8 producer' : ''}</span>
        <span className="sb-sep" />
        <span>v{__APP_VERSION__}</span>
      </footer>
    </div>
  );
}

function openPopout(screen: ScreenId) {
  if (window.freqStream?.openView) {
    void window.freqStream.openView(screen);
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('mirror', '1');
  url.searchParams.set('screen', screen);
  url.searchParams.delete('view');
  window.open(url.toString(), `freq-popout-${screen}`, 'popup,width=1280,height=800');
}

function parsePopoutScreen(value: string | null): StudioSnapshot['screen'] | null {
  if (value === 'station' || value === 'host' || value === 'dj' || value === 'production' || value === 'video' || value === 'moderation' || value === 'broadcast' || value === 'digital' || value === 'producer' || value === 'settings') return value;
  return null;
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mirror') === '1') return <Popout initialScreen={parsePopoutScreen(params.get('screen'))} />;
  return <StudioApp />;
}
