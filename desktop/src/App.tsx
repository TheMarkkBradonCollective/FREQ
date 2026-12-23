import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock } from './dj/theory';
import { publishPopout, publishSnapshot, subscribeStudio, type StudioSnapshot } from './studioBus';
import type { StudioEngine } from './studioEngine';
import { useDesk, type Track } from './ui/Desk';

// Lazy: the DJ desk (waveforms, controller layer, library) loads only when the DJ tab opens.
const DjWorkspace = React.lazy(() => import('./ui/DjScreen').then((module) => ({ default: module.DjWorkspace })));
const DjFallback = <div className="dj-boot">Loading DJ desk…</div>;
import { Meter } from './ui/Meter';
import { captureAirSnapshot } from './airSnapshot';
import { currentCatalog, readBoard, reconcileBoard, writeBoard, writeGearNames } from './sound/board';
import { requestConnectPanel } from './gear/access';
import { GEAR_SCAN_EVENT, type GearScan } from './gear/scan';
import { BROADCAST } from '../../shared/broadcastLanguage';
import { normalizeHandle, readyBlock } from '../../shared/broadcastSession';
import { relayIngestUrl, relayStreamUrl } from '../../shared/listenState';
import { onStudioRoleChange, readAppRole, studioRoleChosen } from './appRole';
import { markOffAir, markOnAir, openProducerLobby, patchBroadcast, readBroadcast, writeBroadcast } from './broadcastSession';
import { publicSiteBase, publishStudioAir, publishStudioLive, readStudioAccount } from './liveCatalog';
import { currentAirPublish } from './airPublish';
import { currentControllerActivity } from './controllerActivity';
import { useOnline } from './offline';
import { attachMixToHost, fetchHost, fetchMix, postMix, readHostBase } from './deskLink';
import { readExtended, writeExtended } from './license/extended';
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
import { Landing } from './ui/Landing';
import { ShareLinks } from './ui/ShareLinks';
import { Popout } from './ui/Popout';
import { ProductionScreen } from './ui/ProductionScreen';
import { useUpdater } from './updater';

type LiveSource = 'studio' | 'device';
type ScreenId = 'station' | 'host' | 'dj' | 'production' | 'moderation' | 'broadcast' | 'digital' | 'producer' | 'settings';

function parseScreenId(value: string | null): ScreenId | null {
  if (value === 'station' || value === 'host' || value === 'dj' || value === 'production' || value === 'moderation' || value === 'broadcast' || value === 'digital' || value === 'producer' || value === 'settings') return value;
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

function session_handle(handle: string) {
  return handle.trim().replace(/[^a-z0-9_]/gi, '').length > 0;
}

function StudioApp({ engine }: { engine: StudioEngine }) {
  const [role, setRole] = useState(readAppRole);
  const [signedIn, setSignedIn] = useState(studioRoleChosen);
  const online = useOnline();
  useEngineMics(engine, role === 'dj' ? 'dj' : role === 'production' ? 'production' : 'host');

  useEffect(() => onStudioRoleChange(() => {
    setRole(readAppRole());
    setSignedIn(studioRoleChosen());
  }), []);
  const [separateDj, setSeparateDj] = useState(false);
  const [linkedRoles, setLinkedRoles] = useState<ReadonlySet<string>>(() => new Set());
  const desk = useDesk(engine, !separateDj);
  // Current song and controller activity for the public station page.
  const liveInfoRef = useRef({ currentTrack: '', activity: '' });
  {
    const active = desk.activeDecks.map((id) => ({ id, deck: desk.decks[id], pos: engine.position(id) }));
    const playing = active.find((item) => item.pos.playing && item.deck.trackId);
    const loaded = active.find((item) => item.deck.trackId) ?? active.find((item) => item.deck.title && item.deck.title !== 'Empty');
    const pick = playing ?? loaded;
    const title = pick ? pick.deck.title.trim() : '';
    let activity = currentControllerActivity();
    if (!activity) {
      if (playing) {
        const bpm = pick?.deck.bpm ? ` · ${pick.deck.bpm.toFixed(1)} BPM` : '';
        activity = `Deck ${playing.id} playing${bpm}`;
      } else if (loaded) {
        activity = `Deck ${loaded.id} ready`;
      }
    }
    liveInfoRef.current = { currentTrack: title && title !== 'Empty' ? title : '', activity };
  }
  const [extended, setExtended] = useState(readExtended);
  const [teamHost, setTeamHost] = useState(() => localStorage.getItem('freq.team.host') !== '0');
  const [teamDj, setTeamDj] = useState(() => localStorage.getItem('freq.team.dj') !== '0');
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
  const [streamMaster, setStreamMaster] = useState(1);
  const [productionLinked, setProductionLinked] = useState(false);
  const [channelTitles, setChannelTitles] = useState(['', '', '', '']);
  const [channelOn, setChannelOn] = useState([false, false, false, false]);
  const [popoutDj, setPopoutDj] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDown = (event: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) setMoreOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [moreOpen]);
  useEffect(() => { setMoreOpen(false); }, [screen]);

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

  // True after Studio published the show as live, until the off-air publish succeeds.
  const wasLiveRef = useRef(false);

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
    // Wait until the window is painted before asking for device lists. Windows
    // enumeration is slow and must never hold up the first usable screen.
    const deviceTimer = window.setTimeout(() => {
      void window.freqStream.getDevices(false).then((snap) => {
        setDevices(snap.audioDevices);
        const plugged = snap.detected.filter((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices].some((name) => !/\(dev\)/i.test(name)));
        const names = plugged.map((item) => item.profile.name);
        setControllers(names);
        writeGearNames(names);
        desk.noteHardware('devices', plugged.flatMap((item) => [...item.matchedMidiPorts, ...item.matchedAudioDevices]));
        if (snap.suggestedAudioDevice) setAudioDevice(snap.suggestedAudioDevice);
      }).catch(() => undefined);
    }, 1500);
    if (role === 'producer') {
      window.freqStream.startWifiShare?.().then((share) => setWifiUrls(share.urls));
    }
    // Publish the public HTTPS relay link, never a LAN address. A LAN link
    // makes the listener browser ask for local network access and fails off WiFi.
    const publishLive = () => {
      const payload = currentAirPublish();
      const base = publicSiteBase();
      const info = liveInfoRef.current;
      return publishStudioAir({
        ...payload,
        currentTrack: info.currentTrack || undefined,
        isLive: true,
        listenUrl: base ? relayStreamUrl(base, payload.host) : '',
      }).then(() => publishStudioLive(payload.host, info));
    };
    const stopStatus = window.freqStream.subscribeStreamStatus?.((next) => {
      setStatus(next.state);
      const on = next.state === 'live' || next.state === 'starting';
      setLive(on);
      setLiveSince((since) => (on ? since ?? Date.now() : null));
      if (next.state === 'live') {
        if (readBroadcast().phase !== 'on-air') {
          const snapshot = captureAirSnapshot({
            playlistTitles: playlistRef.current.map((item) => item.title),
          });
          markOnAir(snapshot);
          saveLastSession(snapshot);
        }
        wasLiveRef.current = true;
        void publishLive().catch(() => {
          if (!readStudioAccount()) setError('Sign in with your FREQ account on Station.');
        });
      }
      if (next.state === 'idle' || next.state === 'error') {
        if (readBroadcast().phase === 'on-air') markOffAir();
        // Publish off air even when Go off air already cleared the local phase.
        if (wasLiveRef.current) {
          wasLiveRef.current = false;
          void publishStudioAir({
            ...currentAirPublish(),
            isLive: false,
            listenUrl: '',
          }).catch(() => undefined);
        }
      }
      if (next.error) {
        console.error('[studio] Stream error:', next.error);
        setError(next.error);
      }
    });
    // Heartbeat while on air: keeps the station live and refreshes show info.
    const heartbeat = window.setInterval(() => {
      if (!wasLiveRef.current) return;
      void publishLive().catch(() => undefined);
    }, 15_000);
    // Faster show tick: current song and controller activity for listeners.
    const showTick = window.setInterval(() => {
      if (!wasLiveRef.current) return;
      const payload = currentAirPublish();
      void publishStudioLive(payload.host, liveInfoRef.current);
    }, 4000);
    return () => {
      window.removeEventListener(GEAR_SCAN_EVENT, onGear);
      window.clearInterval(heartbeat);
      window.clearInterval(showTick);
      window.clearTimeout(deviceTimer);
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
      else engine.pushCallerPcm(payload.pcm, payload.rate);
    });
  }, [engine]);

  const tabsRef = useRef({
    role,
    stationOpen,
    showHost: false,
    showDj: false,
    showProduction: false,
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
      if (event.code === 'Digit4' && tabs.showModeration) setScreen('moderation');
      if (event.code === 'Digit5' && tabs.showBroadcast) setScreen('broadcast');
      if (event.code === 'Digit6' && tabs.showDigital) setScreen('digital');
      if (event.code === 'Digit7' && tabs.showProducer) setScreen('producer');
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

  const goBusy = useRef(false);
  const goLive = async () => {
    if (goBusy.current) return;
    goBusy.current = true;
    try {
      setError('');
      if (role !== 'producer') {
        setError('Go on air from the Producer desk on Station.');
        return;
      }
      if (!window.freqStream?.startStream || !window.freqStream?.stopStream) {
        setError('Go on air works in the FREQ Studio desktop app. Your setup is saved here.');
        return;
      }
      const current = await window.freqStream.getStreamStatus?.().catch(() => ({ state: status }));
      const onAirNow = current?.state === 'starting' || current?.state === 'live' || status === 'starting' || status === 'live' || live;
      if (onAirNow) {
        if (stopping) return;
        const seconds = readBroadcast().offAirCountdownSec;
        if (seconds > 0) {
          setStopping(true);
          setStatus('stopping');
          await new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));
          setStopping(false);
        }
        // Stop the encoder first, then stop the PCM feed. This is a real stop, not an error.
        await window.freqStream.stopStream();
        engine.setStreaming(false);
        setLive(false);
        setLiveSince(null);
        setStatus('idle');
        markOffAir();
        // Clear the public live state at once; the stream idle event also confirms it.
        if (wasLiveRef.current) {
          wasLiveRef.current = false;
          void publishStudioAir({
            ...currentAirPublish(),
            isLive: false,
            listenUrl: '',
          }).catch(() => undefined);
        }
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
      const air = currentAirPublish();
      const stationKey = air.host;
      if (readBroadcast().handle !== stationKey || readBroadcast().stationName !== air.name) {
        patchBroadcast({ handle: stationKey, stationName: air.name });
      }
      const base = publicSiteBase();
      const account = readStudioAccount();
      const relayUrl = account && base ? relayIngestUrl(base, stationKey) : undefined;
      let started;
      try {
        started = await window.freqStream.startStream({
          source: liveSource,
          audioDeviceName: audioDevice,
          icecastHost: 'ingest.freq.radio',
          icecastPort: 8000,
          mount: '/live.mp3',
          username: 'source',
          password: '',
          bitrateKbps: board.bitrate,
          sampleRate: board.sampleRate,
          captureRate: engine.captureRate(),
          relayUrl,
          relayToken: account?.access_token,
        });
      } catch (err) {
        const detail = err instanceof Error ? err.message : String(err);
        setError(`Go Live failed: ${detail || 'FFmpeg did not start.'}`);
        setStatus('error');
        setLive(false);
        setLiveSince(null);
        engine.setStreaming(false);
        return;
      }
      if (started?.state === 'error') {
        setError(started.error || 'Go Live failed: FFmpeg did not start.');
        setStatus('error');
        setLive(false);
        setLiveSince(null);
        engine.setStreaming(false);
        return;
      }
      engine.setStreaming(liveSource === 'studio');
    } finally {
      goBusy.current = false;
    }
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
    const next = reconcileBoard(readBoard(), currentCatalog());
    if (JSON.stringify(next) !== JSON.stringify(readBoard())) writeBoard(next);
  }, []);

  useEffect(() => {
    engine.setMaster(streamMaster);
  }, [engine, streamMaster]);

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
    streamMaster: 1,
    micGain: 0.8,
    micOn: false,
    captureId: '',
    inputs: [],
    channelTitles: [],
    channelOn: [],
    screen: 'host',
    extended: false,
    stationTitle: '',
    accent: '#00ff41',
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
    streamMaster,
    micGain: desk.micGain,
    micOn: desk.micOn,
    captureId,
    inputs: inputs.map((device) => ({ deviceId: device.deviceId, label: device.label })),
    channelTitles,
    channelOn,
    screen,
    extended,
    stationTitle,
    accent,
  });

  const levelsRef = useRef({ dj: djMaster, master: streamMaster });
  levelsRef.current = { dj: djMaster, master: streamMaster };
  const mixTouch = useRef(0);
  const pushLevelRef = useRef<(patch: { dj?: number; master?: number }) => void>(() => undefined);
  pushLevelRef.current = (patch) => {
    mixTouch.current = Date.now();
    const next = { ...levelsRef.current, ...patch };
    levelsRef.current = next;
    if (patch.dj !== undefined) setDjMaster(patch.dj);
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
      default:
        break;
    }
  }), [engine]);

  const errorText = error || (status === 'error' ? 'Stream error' : '');
  const isHost = role === 'host';
  const producerHere = role === 'producer';
  const showHost = producerHere || role === 'host';
  const showDj = producerHere || role === 'dj';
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
    showModeration,
    showBroadcast,
    showDigital,
    showProducer,
  };
  const brand = 'FREQ STUDIO';
  const deskTabs = signedIn;
  const screenLabel = screen === 'station' ? 'Station' : screen === 'settings' ? 'Settings' : screen === 'moderation' ? 'Moderation' : screen === 'host' ? 'Host' : screen === 'dj' ? 'DJ' : screen === 'production' ? 'Sound' : screen === 'broadcast' ? 'Broadcast' : screen === 'digital' ? 'Digital' : screen === 'producer' ? 'Producer' : 'Host';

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
          setStreamMaster(mix.master);
        })
        .catch(() => undefined);
    }, 700);
    return () => window.clearInterval(timer);
  }, [role]);

  useEffect(() => {
    localStorage.setItem('freq.team.host', teamHost ? '1' : '0');
    localStorage.setItem('freq.team.dj', teamDj ? '1' : '0');
    localStorage.setItem('freq.team.production', teamProduction ? '1' : '0');
    localStorage.setItem('freq.team.moderation', teamModeration ? '1' : '0');
    localStorage.setItem('freq.team.broadcast', teamBroadcast ? '1' : '0');
    localStorage.setItem('freq.team.digital', teamDigital ? '1' : '0');
  }, [teamBroadcast, teamDigital, teamDj, teamHost, teamModeration, teamProduction]);

  useEffect(() => {
    if (!signedIn && screen !== 'station' && screen !== 'settings') setScreen('station');
  }, [signedIn, screen]);

  useEffect(() => {
    const fallback = homeScreen();
    if (screen === 'host' && !showHost) setScreen(fallback);
    else if (screen === 'dj' && !showDj) setScreen(fallback);
    else if (screen === 'production' && !showProduction) setScreen(fallback);
    else if (screen === 'broadcast' && !showBroadcast) setScreen(fallback);
    else if (screen === 'digital' && !showDigital) setScreen(fallback);
    else if (screen === 'producer' && !showProducer) setScreen(fallback);
    else if (screen === 'moderation' && !showModeration) setScreen(fallback);
  }, [role, screen, showBroadcast, showDigital, showDj, showHost, showModeration, showProducer, showProduction]);

  const updater = useUpdater();
  const onAir = live || air.phase === 'on-air';
  useEffect(() => {
    window.freqUpdater?.setOnAir(onAir);
  }, [onAir]);

  if (!signedIn) {
    return (
      <Landing
        onChosen={(nextRole) => {
          setRole(nextRole);
          setSignedIn(true);
        }}
      />
    );
  }

  const shareUrl = wifiUrls[0] || (session_handle(air.handle) ? `https://freq.themarkkbrandoncollective.workers.dev/?station=${air.handle}` : '');

  return (
    <div className="shell" data-station="open">
      <div className="app-aurora" aria-hidden="true" />
      <header className="topbar fq-top">
        <div className="fq-brand">
          <span className="fq-logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="#0b1526" stroke="#2f7dff" strokeWidth="1.5" />
              <rect x="7" y="13" width="3.4" height="10" rx="1.7" fill="#2f7dff" />
              <rect x="12.4" y="8" width="3.4" height="18" rx="1.7" fill="#6aaeff" />
              <rect x="17.8" y="11" width="3.4" height="13" rx="1.7" fill="#ff7a1a" />
              <rect x="23.2" y="15" width="3.4" height="7" rx="1.7" fill="#ffa34d" />
            </svg>
          </span>
          <div className="fq-brand-text">
            <b>FREQ<em>STUDIO</em></b>
            <small>{[air.handle ? `@${air.handle}` : '', stationName || 'Untitled station'].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <nav className="fq-nav" role="tablist" aria-label="Studio desks">
          <button type="button" className={`fq-tab fq-tab-lg ${screen === 'station' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'station'} onClick={() => setScreen('station')}>On air</button>
          {deskTabs && showDj && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'dj' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'dj'} onClick={() => setScreen('dj')}>DJ</button>}
          {deskTabs && showHost && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'host' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'host'} onClick={() => setScreen('host')}>Host</button>}
          {deskTabs && showProduction && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'production' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'production'} onClick={() => setScreen('production')}>Sound</button>}
          {(showBroadcast || showDigital || showModeration || showProducer) && (
            <div className="fq-more-wrap" ref={moreRef}>
              <button
                type="button"
                className={`fq-tab fq-tab-more ${['broadcast', 'digital', 'moderation', 'producer'].includes(screen) ? 'fq-tab-on has-on' : ''}`}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                onClick={() => setMoreOpen((open) => !open)}
              >
                More <span aria-hidden="true">▾</span>
              </button>
              {moreOpen && (
                <div className="fq-menu" role="menu" aria-label="More desks">
                  <span className="fq-menu-label">Station &amp; crew</span>
                  {deskTabs && showBroadcast && <button type="button" role="menuitem" className={screen === 'broadcast' ? 'on' : ''} onClick={() => setScreen('broadcast')}>Broadcast <kbd>Alt+5</kbd></button>}
                  {deskTabs && showDigital && <button type="button" role="menuitem" className={screen === 'digital' ? 'on' : ''} onClick={() => setScreen('digital')}>Digital <kbd>Alt+6</kbd></button>}
                  {deskTabs && showModeration && <button type="button" role="menuitem" className={screen === 'moderation' ? 'on' : ''} onClick={() => setScreen('moderation')}>Moderation <kbd>Alt+4</kbd></button>}
                  {deskTabs && showProducer && <button type="button" role="menuitem" className={screen === 'producer' ? 'on' : ''} onClick={() => setScreen('producer')}>Producer <kbd>Alt+7</kbd></button>}
                </div>
              )}
            </div>
          )}
        </nav>
        <div className="fq-top-status">
          <span className={`net-chip ${online ? '' : 'net-chip-off'}`} title={online ? 'Connected' : 'Offline: local playback and controllers still work'}><i className="fq-net-dot" />{online ? 'Online' : 'Offline'}</span>
          {shareUrl && <ShareLinks url={shareUrl} title={stationName || 'FREQ station'} compact />}
          {producerHere && wifiUrls.length === 0 && <span className="dim">Station link starting…</span>}
          <div className="master-h">
            <span>OUT</span>
            <Meter horizontal read={() => engine.level('MASTER')} />
          </div>
          <button type="button" className="fq-ico-btn" onClick={() => openPopout(screen)} title="Open this desk in its own window" aria-label="Pop out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6" /><path d="M20 4l-8 8" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></svg>
          </button>
          <button type="button" className={`fq-ico-btn ${screen === 'settings' ? 'on' : ''}`} onClick={() => setScreen('settings')} title="Settings" aria-label="Settings" aria-pressed={screen === 'settings'}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" /></svg>
          </button>
          <div className={`onair ${live ? 'onair-on' : ''}`}>
            <i />
            <b>{live || air.phase === 'on-air' ? BROADCAST.onAir : air.phase === 'day-closed' ? BROADCAST.closedForDay : BROADCAST.preStream}</b>
            <span className="mono">{live && liveSince ? timer(now - liveSince) : '00:00:00'}</span>
          </div>
        </div>
      </header>
      {!online && (
        <div className="offline-bar" role="status">
          <b>Offline mode.</b> Local playback, decks and controllers still work. The public station page and sign-in need the network.
        </div>
      )}
      {updater.notice && (
        <div className="upd-banner" role="status" aria-live="polite">
          <div className="upd-banner-text">
            <b>{updater.notice.title}</b>
            <span>{updater.notice.detail}</span>
            <small className="mono">Version {updater.notice.version}</small>
          </div>
          <div className="upd-banner-actions">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={!updater.notice.canRestart}
              title={updater.notice.canRestart ? 'Restart FREQ Studio and install the update' : 'You can update after you go off air'}
              onClick={() => void updater.install()}
            >
              Restart and update
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={updater.dismiss}>Later</button>
          </div>
        </div>
      )}
      {updater.failureNotice && (
        <div className="upd-banner upd-banner-quiet" role="status">
          <span>{updater.failureNotice}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={updater.dismissFailure}>Close</button>
        </div>
      )}

      <main className="workspace">
        {screen === 'station' && (
          <StationScreen
            role={role}
            extended={extended}
            setExtended={setExtended}
            playlistTitles={playlist.map((item) => item.title)}
            live={live}
            stopping={stopping}
            onGoOnAir={() => void goLive()}
            onGoOffAir={() => void goLive()}
            stationSince={liveSince}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id && (role === 'dj' || role === 'production' || role === 'host')) linkStop.current = attachMixToHost(engine, id, readHostBase());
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
          <React.Suspense fallback={DjFallback}>
            <DjWorkspace engine={engine} desk={desk} showMaster onQueue={queueTrack} />
          </React.Suspense>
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
            onHost={producerHere}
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
          <ProducerScreen
            extended={extended}
            onExtended={(on) => {
              writeExtended(on);
              setExtended(on);
            }}
          />
        )}
        {screen === 'settings' && (
          <SettingsScreen
            role={role}
            extended={extended}
            setExtended={setExtended}
            folder={desk.folder}
            onPickFolder={() => void desk.pickMusicFolder()}
            onRescanFolder={() => void desk.rescanMusicFolder()}
            canPickFolder={Boolean(window.freqStream?.freqLibrary?.pickFolder)}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id && (role === 'dj' || role === 'production')) linkStop.current = attachMixToHost(engine, id, readHostBase());
              if (id && role === 'production') void postMix(levelsRef.current).catch(() => undefined);
            }}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${live ? 'sb-live' : errorText ? 'sb-err' : ''}`} />
        <span>{errorText || (live ? BROADCAST.onAir : screenLabel)}</span>
        <span className="sb-sep" />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</span>
        {showDj && <button type="button" className="btn btn-sm" onClick={() => { setScreen('dj'); requestConnectPanel(); }}>Controllers</button>}
        <div className="spacer" />
        <span>{showHost ? 'Alt+1 host' : ''}{showDj ? ' · Alt+2 DJ' : ''}{showProduction ? ' · Alt+3 sound' : ''}{showModeration ? ' · Alt+4 moderation' : ''}{showBroadcast ? ' · Alt+5 broadcast' : ''}{showDigital ? ' · Alt+6 digital' : ''}{showProducer ? ' · Alt+7 producer' : ''}</span>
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
  if (value === 'station' || value === 'host' || value === 'dj' || value === 'production' || value === 'moderation' || value === 'broadcast' || value === 'digital' || value === 'producer' || value === 'settings') return value;
  return null;
}

/**
 * Loads the audio engine module and builds the engine after the first paint,
 * so the studio shell opens fast. A small splash shows while the module loads.
 */
function EngineHost() {
  const [engine, setEngine] = useState<StudioEngine | null>(null);
  useEffect(() => {
    let dead = false;
    void import('./studioEngine')
      .then((module) => {
        if (!dead) setEngine(new module.StudioEngine());
      })
      .catch(() => undefined);
    // Opening straight onto the DJ tab: fetch its chunk while the engine chunk loads.
    if (new URLSearchParams(window.location.search).get('screen') === 'dj') {
      void import('./ui/DjScreen').catch(() => undefined);
    }
    return () => {
      dead = true;
    };
  }, []);
  if (!engine) return <div className="boot-splash"><b>FREQ STUDIO</b><span>Starting audio engine…</span></div>;
  return <StudioApp engine={engine} />;
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mirror') === '1') return <Popout initialScreen={parsePopoutScreen(params.get('screen'))} />;
  return <EngineHost />;
}
