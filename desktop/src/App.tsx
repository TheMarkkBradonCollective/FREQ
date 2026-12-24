import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock } from './dj/theory';
import { publishPopout, publishSnapshot, subscribeStudio, type StudioSnapshot } from './studioBus';
import type { DeckId, StudioEngine, XfAssign } from './studioEngine';
import { DECKS, useDesk, type Track } from './ui/Desk';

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
import { flushPendingAir, publicSiteBase, publishStudioAir, publishStudioBreakdown, publishStudioLive, readStudioAccount } from './liveCatalog';
import { createChannel, currentChannel, refreshChannels, useChannels } from './channels';
import { markTeamLiveQuiet, useTeamLive, useTeamOnAirName, useTeamSession } from './team/teamStore';
import { onAirDisplay } from './team/teamLogic';
import { buildStudioBreakdown } from './liveBreakdown';
import type { LiveBreakdown } from '../../shared/liveBreakdown';
import { currentAirPublish } from './airPublish';
import { currentControllerActivity } from './controllerActivity';
import { isOnline, useOnline } from './offline';
import { attachMixToHost, fetchHost, fetchMix, postMix, readHostBase } from './deskLink';
import { readExtended, writeExtended } from './license/extended';
import { readStationDetails, STATION_EVENT, useRemoteStation } from './stationDetails';
import { currentStation, LIBRARY_EVENT, notePlaylist, prepareStations, readActiveId, readActivePlaylist, saveLastSession } from './stationLibrary';
import { useEngineMics } from './mics';
import { bindAudioRoutingEngine, setRoutingSettings } from './audioRoutingStore';
import { readRoutingSettings, type AudioRoutingSettings } from './audioRouting';
import { applyLights, LIGHTS_EVENT } from './dj/lights';
import { readPerfSetting, setPerfSetting, type PerfSetting } from './perf';
import { MAPPING_EVENT } from '../../shared/midiMappings';
import {
  GO_LIVE_OFFLINE_LINE,
  PRACTICE_LABEL,
  isShowStatus,
  planReconnect,
  practiceMode,
  showStateFromStatus,
} from '../../shared/offlinePractice';
import {
  PRACTICE_SESSION_ID,
  PRACTICE_SESSION_NAME,
  activeSession,
  findSession,
  type SessionLibrary,
  type SessionSnapshot,
} from '../../shared/sessionState';
import {
  activeSessionName,
  autosaveActiveSession,
  captureSessionItems,
  createSessionAutosaver,
  deskCaptureFromItems,
  prefsFromSession,
  readLocalSessionLibrary,
  removeNamedSession,
  restoreLibraryActive,
  saveNamedSession,
  sessionItemValue,
  sessionNames,
  sessionStatusLine,
  syncSessionLibrary,
  writeLocalSessionLibrary,
  writeSessionPrefs,
} from './sessionStore';
import { useBroadcastState } from './ui/StationScreen';
import { LiveScreen } from './ui/LiveScreen';
import { AudiencePage, SoundPage, StationPage } from './ui/MergedScreens';
import { Landing } from './ui/Landing';
import { ShareLinks } from './ui/ShareLinks';
import { Popout } from './ui/Popout';
import { useUpdater } from './updater';
import { useMidi } from './dj/midi';
import { useMidiFeedback } from './dj/midiFeedback';
import { useCohostStudioBridge, type ApplyResult } from './cohostBridge';
import { describeDriver } from '../../shared/cohost';

type LiveSource = 'studio' | 'device';
type ScreenId = 'live' | 'dj' | 'sound' | 'audience' | 'crew' | 'settings';

function parseScreenId(value: string | null): ScreenId | null {
  if (value === 'live' || value === 'dj' || value === 'sound' || value === 'audience' || value === 'crew' || value === 'settings') return value;
  if (value === 'station' || value === 'host' || value === 'show' || value === 'onair') return 'live';
  if (value === 'production' || value === 'broadcast') return 'sound';
  if (value === 'moderation' || value === 'digital') return 'audience';
  if (value === 'producer') return 'crew';
  return null;
}

function homeScreen(): ScreenId {
  return 'live';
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
  const { selected: selectedChannel } = useChannels();
  const selectedChannelRef = useRef(selectedChannel);
  selectedChannelRef.current = selectedChannel;
  useTeamSession(selectedChannel?.id ?? null, signedIn);
  const teamOnAirName = useTeamOnAirName();
  const teamLive = useTeamLive();
  useEngineMics(engine, role === 'dj' ? 'dj' : role === 'production' ? 'production' : 'host');
  useEffect(() => bindAudioRoutingEngine(engine), [engine]);

  useEffect(() => onStudioRoleChange(() => {
    setRole(readAppRole());
    setSignedIn(studioRoleChosen());
  }), []);
  const [separateDj, setSeparateDj] = useState(false);
  const [linkedRoles, setLinkedRoles] = useState<ReadonlySet<string>>(() => new Set());
  const [popoutDj, setPopoutDj] = useState(false);
  const desk = useDesk(engine, !separateDj);
  // MIDI lives at the app level so the controller keeps working on every page,
  // and while the window is in the background with another app focused.
  // When the DJ desk is popped out, that window owns MIDI instead.
  const [midiMonitorOpen, setMidiMonitorOpen] = useState(false);
  const midi = useMidi((action, value, edge, raw) => {
    if (!popoutDj) desk.midi(action, value, edge, raw);
  }, midiMonitorOpen);
  const feedback = useMidiFeedback(desk, engine, midi.activePort || midi.inputs[0] || '', !popoutDj);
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
    return requested ?? homeScreen();
  });
  const [crewTab, setCrewTab] = useState<'crew' | 'settings'>('crew');

  useEffect(() => {
    if (screen !== 'dj' && midiMonitorOpen) setMidiMonitorOpen(false);
  }, [screen, midiMonitorOpen]);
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
  const [accent, setAccent] = useState('#8fae7b');
  const [error, setError] = useState('');
  const [captureId, setCaptureId] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [djMaster, setDjMaster] = useState(1);
  const [streamMaster, setStreamMaster] = useState(1);
  const [productionLinked, setProductionLinked] = useState(false);
  const [channelTitles, setChannelTitles] = useState(['', '', '', '']);
  const [channelOn, setChannelOn] = useState([false, false, false, false]);
  const peakListenersRef = useRef(0);
  const liveSinceRef = useRef<number | null>(null);
  // Real Studio breakdown used by every live tick. Rebuilt on each render with
  // the latest desk/controller state; engine positions are read when called.
  const liveBreakdownRef = useRef<() => { breakdown: LiveBreakdown; currentTrack: string; activity: string }>(() => ({
    breakdown: buildStudioBreakdown({
      decks: {
        A: { title: '', trackId: null, bpm: 0, key: '', keyName: '' },
        B: { title: '', trackId: null, bpm: 0, key: '', keyName: '' },
        C: { title: '', trackId: null, bpm: 0, key: '', keyName: '' },
        D: { title: '', trackId: null, bpm: 0, key: '', keyName: '' },
      },
      activeDecks: ['A', 'B'],
      position: () => ({ time: 0, duration: 0, playing: false }),
      trackArtist: () => '',
      fader: { A: 1, B: 1, C: 0, D: 0 },
      assign: { A: 'A', B: 'B', C: 'THRU', D: 'THRU' },
      cross: 0.5,
      micOn: false,
      controller: '',
      controllerConnected: false,
      djName: '',
      showStartedAt: null,
      peakListeners: 0,
    }).breakdown,
    currentTrack: '',
    activity: '',
  }));
  liveBreakdownRef.current = () => {
    const account = readStudioAccount();
    const details = readStationDetails();
    const airNow = readBroadcast();
    const djName = (details.host.trim() || account?.displayName?.trim() || account?.handle || airNow.handle || 'Host').slice(0, 80);
    const label = desk.hardwareLabel.trim();
    const port = (midi.activePort || '').trim();
    const controller = port || label || 'Keyboard and mouse';
    const controllerConnected = Boolean(port || label);
    const trackById = new Map(desk.library.map((track) => [track.id, track]));
    const deckInput = (id: DeckId) => {
      if (separateDj) {
        const index = DECKS.indexOf(id);
        return { title: channelTitles[index]?.trim() || 'Empty', trackId: null, bpm: 0, key: '', keyName: '' };
      }
      const deck = desk.decks[id];
      return { title: deck.title, trackId: deck.trackId, bpm: deck.bpm, key: deck.key, keyName: deck.keyName };
    };
    const activeDecks: DeckId[] = separateDj
      ? (DECKS.slice(0, Math.max(2, Math.min(4, channelTitles.filter((title) => title.trim()).length + 1))) as DeckId[])
      : desk.activeDecks;
    return buildStudioBreakdown({
      decks: { A: deckInput('A'), B: deckInput('B'), C: deckInput('C'), D: deckInput('D') },
      activeDecks,
      position: (id: DeckId) => {
        if (separateDj) {
          const index = DECKS.indexOf(id);
          return { time: 0, duration: 0, playing: Boolean(channelOn[index]) };
        }
        return engine.position(id);
      },
      trackArtist: (trackId) => (trackId ? trackById.get(trackId)?.artist || '' : ''),
      fader: separateDj ? ({ A: 1, B: 1, C: 1, D: 1 } as Record<DeckId, number>) : desk.fader,
      assign: separateDj ? ({ A: 'THRU', B: 'THRU', C: 'THRU', D: 'THRU' } as Record<DeckId, XfAssign>) : desk.assign,
      cross: separateDj ? 0.5 : desk.cross,
      micOn: separateDj ? false : desk.micOn,
      controller,
      controllerConnected,
      djName,
      showStartedAt: liveSinceRef.current,
      peakListeners: peakListenersRef.current,
    });
  };
  useEffect(() => {
    writeBroadcast(readBroadcast());
  }, []);

  // Keep Studio identity and the top bar in sync with the picked channel.
  useEffect(() => {
    if (!selectedChannel) return;
    const account = readStudioAccount();
    const owner = normalizeHandle(selectedChannel.host || account?.handle || readBroadcast().handle || '');
    const current = readBroadcast();
    if ((owner && current.handle !== owner) || current.stationName !== selectedChannel.name) {
      patchBroadcast({ ...(owner ? { handle: owner } : {}), stationName: selectedChannel.name });
    }
  }, [selectedChannel?.id, selectedChannel?.name, selectedChannel?.host]);

  // Refresh the channel list when the account signs in, out or changes on this computer.
  useEffect(() => {
    const tick = () => { void refreshChannels(); };
    window.addEventListener('storage', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.removeEventListener('storage', tick);
      window.removeEventListener('focus', tick);
    };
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
      const key = payload.relayKey || payload.host;
      const info = liveBreakdownRef.current();
      const channelId = payload.channelId || currentChannel()?.id;
      return publishStudioAir({
        ...payload,
        ...(channelId ? { channelId } : {}),
        relayKey: key,
        currentTrack: info.currentTrack || undefined,
        liveBreakdown: info.breakdown,
        isLive: true,
        listenUrl: base ? relayStreamUrl(base, key) : '',
      }).then(() => {
        if (!currentChannel()) void refreshChannels();
        return publishStudioLive(key, {
          currentTrack: info.currentTrack,
          activity: currentControllerActivity() || info.activity,
        });
      });
    };
    const stopStatus = window.freqStream.subscribeStreamStatus?.((next) => {
      setStatus(next.state);
      // Keep the show state and timer through a relay reconnect; local decks keep playing.
      const on = isShowStatus(next.state);
      setLive(on);
      if (on) {
        if (liveSinceRef.current === null) liveSinceRef.current = Date.now();
      } else {
        liveSinceRef.current = null;
      }
      setLiveSince(liveSinceRef.current);
      if (next.state === 'reconnecting') {
        setError('');
      }
      if (next.state === 'live') {
        if (!wasLiveRef.current) {
          peakListenersRef.current = 0;
          // Mark the channel team live session and host history through the existing API.
          const teamStationId = selectedChannelRef.current?.id || currentChannel()?.id;
          if (teamStationId) void markTeamLiveQuiet(teamStationId, true);
        }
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
          const teamStationId = selectedChannelRef.current?.id || currentChannel()?.id;
          if (teamStationId) void markTeamLiveQuiet(teamStationId, false);
        }
        peakListenersRef.current = 0;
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
    // Faster show tick: current song, controller activity and the full live
    // Studio breakdown for the station About tab.
    const showTick = window.setInterval(() => {
      if (!wasLiveRef.current) return;
      const payload = currentAirPublish();
      const key = payload.relayKey || payload.host;
      const info = liveBreakdownRef.current();
      const channelId = payload.channelId || currentChannel()?.id;
      if (channelId) void publishStudioBreakdown(channelId, info.currentTrack, info.breakdown).catch(() => undefined);
      void publishStudioLive(key, {
        currentTrack: info.currentTrack,
        activity: currentControllerActivity() || info.activity,
      });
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

  // Peak listeners this show: watch the selected channel on the public catalog.
  useEffect(() => {
    if (!live || !online) return;
    let dead = false;
    const load = () => {
      const base = publicSiteBase();
      if (!base) return;
      void fetch(`${base}/api/stations`, { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() as Promise<{ stations?: { id?: string; relay_key?: string; host_name?: string; listeners?: number }[] }> : null))
        .then((body) => {
          if (dead || !body || !Array.isArray(body.stations)) return;
          const channel = selectedChannelRef.current;
          const key = channel?.relayKey || '';
          const found = body.stations.find((item) =>
            (channel && item.id === channel.id) || (key && (item.relay_key === key || item.host_name === key)),
          );
          if (found) {
            peakListenersRef.current = Math.max(peakListenersRef.current, Number(found.listeners) || 0);
          }
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [live, online, selectedChannel?.id]);

  useEffect(() => {
    return window.freqStream?.onCallerPcm?.((payload) => {
      if (payload.bus === 'dj') engine.pushDjPcm(payload.pcm, payload.rate);
      else engine.pushCallerPcm(payload.pcm, payload.rate);
    });
  }, [engine]);

  const tabsRef = useRef({
    showLive: true,
    showDj: false,
    showSound: false,
    showAudience: false,
    showCrew: false,
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey) return;
      const tabs = tabsRef.current;
      if (event.code === 'Digit1' && tabs.showLive) setScreen('live');
      if (event.code === 'Digit2' && tabs.showDj) setScreen('dj');
      if (event.code === 'Digit3' && tabs.showSound) setScreen('sound');
      if (event.code === 'Digit4' && tabs.showAudience) setScreen('audience');
      if (event.code === 'Digit5' && tabs.showCrew) setScreen('crew');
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
  const lastShowPush = useRef('');
  useEffect(() => {
    const push = () => {
      const payload = {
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
      };
      // Only cross IPC when the show data really changed; idle screens stay silent.
      const key = JSON.stringify(payload);
      if (key === lastShowPush.current) return;
      lastShowPush.current = key;
      void window.freqStream?.liveAction?.(payload);
    };
    push();
    const tick = setInterval(push, 2000);
    return () => clearInterval(tick);
  }, [channelOn, channelTitles, channels, library, playlist, separateDj]);

  const [stopping, setStopping] = useState(false);
  const playlistRef = useRef(playlist);
  playlistRef.current = playlist;

  const goBusy = useRef(false);
  // local = the Studio Go on air button. remote = an authorised co-host command:
  // it drives the same real relay even when the owner is away from the desk.
  const runGoLive = async (remote = false, want?: 'start' | 'stop'): Promise<ApplyResult> => {
    if (goBusy.current) return { ok: false, error: 'Another Go Live action is finishing.' };
    goBusy.current = true;
    try {
      setError('');
      if (!isOnline()) {
        const msg = GO_LIVE_OFFLINE_LINE;
        setError(msg);
        return { ok: false, error: msg };
      }
      if (!remote && role !== 'producer') {
        const msg = 'Go on air from the Producer desk on Station.';
        setError(msg);
        setScreen('crew');
        return { ok: false, error: msg };
      }
      if (!window.freqStream?.startStream || !window.freqStream?.stopStream) {
        const msg = 'Go on air works in the FREQ Studio desktop app. Your setup is saved here.';
        setError(msg);
        return { ok: false, error: msg };
      }
      if (remote && !readStudioAccount()) {
        const msg = 'Owner Studio is not signed in to FREQ. Sign in on the Station tab.';
        setError(msg);
        return { ok: false, error: msg };
      }
      const current = await window.freqStream.getStreamStatus?.().catch(() => ({ state: status }));
      const onAirNow = current?.state === 'starting' || current?.state === 'live' || current?.state === 'reconnecting' || status === 'starting' || status === 'live' || status === 'reconnecting' || live;
      const shouldStop = want === 'stop' ? true : want === 'start' ? false : onAirNow;
      if (onAirNow && shouldStop) {
        if (!remote && stopping) return { ok: false, error: 'Already going off air.' };
        if (!remote) {
          const seconds = readBroadcast().offAirCountdownSec;
          if (seconds > 0) {
            setStopping(true);
            setStatus('stopping');
            await new Promise((resolve) => window.setTimeout(resolve, seconds * 1000));
            setStopping(false);
          }
        }
        // Stop the encoder first, then stop the PCM feed. This is a real stop, not an error.
        await window.freqStream.stopStream();
        engine.setStreaming(false);
        setLive(false);
        liveSinceRef.current = null;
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
        peakListenersRef.current = 0;
        return { ok: true };
      }
      if (!onAirNow && want === 'stop') return { ok: true };
      if (onAirNow) return { ok: true };
      if (!remote) {
        const session = readBroadcast();
        const linked = await fetchHost('http://127.0.0.1:8787').catch(() => ({ desks: [] as { id: string; name: string; role: string }[] }));
        const deskLabels: Record<string, string> = {};
        for (const desk of linked.desks) deskLabels[desk.id] = desk.name || desk.role;
        const reason = readyBlock(session, linked.desks.map((desk) => desk.id), deskLabels);
        if (reason) {
          setError(reason);
          setScreen('live');
          return { ok: false, error: reason };
        }
      }
      const liveSource = separateDj ? 'studio' : source;
      if (liveSource === 'device' && !audioDevice) {
        const msg = 'Pick the controller audio device on the Sound desk.';
        setError(msg);
        setScreen('sound');
        return { ok: false, error: msg };
      }
      await engine.resume();
      // Make sure there is a channel to go live on, even when Go Live was
      // pressed straight from Setup on a fresh account.
      if (!currentChannel()) {
        const owner = normalizeHandle(readBroadcast().handle || readStudioAccount()?.handle || '');
        if (readStudioAccount() && owner) {
          try {
            await refreshChannels();
            if (!currentChannel()) {
              await createChannel({ name: readStationDetails().name.trim() || `${owner}'s channel` });
            }
          } catch {
            /* offline or account trouble: local stream can still start */
          }
        }
      }
      const board = readBoard();
      const air = currentAirPublish();
      // The selected channel owns the relay key; the account handle stays the owner handle.
      const stationKey = air.relayKey || air.host;
      if (readBroadcast().handle !== air.host || readBroadcast().stationName !== air.name) {
        patchBroadcast({ handle: air.host, stationName: air.name });
      }
      peakListenersRef.current = 0;
      const base = publicSiteBase();
      const account = readStudioAccount();
      if (remote && (!account?.access_token || !base)) {
        const msg = 'Owner Studio is not signed in to FREQ. Sign in on the Station tab.';
        setError(msg);
        return { ok: false, error: msg };
      }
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
        const msg = `Go Live failed: ${detail || 'FFmpeg did not start.'}`;
        setError(msg);
        setStatus('error');
        setLive(false);
        liveSinceRef.current = null;
        setLiveSince(null);
        engine.setStreaming(false);
        return { ok: false, error: msg };
      }
      if (started?.state === 'error') {
        const msg = started.error || 'Go Live failed: FFmpeg did not start.';
        setError(msg);
        setStatus('error');
        setLive(false);
        liveSinceRef.current = null;
        setLiveSince(null);
        engine.setStreaming(false);
        return { ok: false, error: msg };
      }
      engine.setStreaming(liveSource === 'studio');
      return { ok: true };
    } finally {
      goBusy.current = false;
    }
  };
  const goLive = async () => { await runGoLive(false); };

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

  /* ---------------- FREQ 1.4.19: durable sessions + offline practice ---------------- */
  const [sessionLibrary, setSessionLibrary] = useState<SessionLibrary>(() => readLocalSessionLibrary());
  const [sessionOpen, setSessionOpen] = useState(false);
  const [sessionNameDraft, setSessionNameDraft] = useState('');
  const [sessionConflict, setSessionConflict] = useState('');
  const [sessionSyncing, setSessionSyncing] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [sessionSavedAt, setSessionSavedAt] = useState(() => readLocalSessionLibrary().updatedAt);
  const [reconnectedOffer, setReconnectedOffer] = useState(false);
  const syncInFlightRef = useRef(false);
  const lastSyncRef = useRef(0);
  const autosaverRef = useRef<{ flush: (at?: number) => boolean } | null>(null);
  const sessionLiveRef = useRef(false);
  sessionLiveRef.current = live && isShowStatus(status);
  const captureCtxRef = useRef<{
    playlist: { id: string; title: string }[];
    layout: {
      screen: string;
      separateDj: boolean;
      accent: string;
      extended: boolean;
      team: Record<string, boolean>;
      perf: string;
    };
  }>({ playlist: [], layout: { screen: 'live', separateDj: false, accent: '#8fae7b', extended: false, team: {}, perf: 'auto' } });
  captureCtxRef.current = {
    playlist,
    layout: {
      screen,
      separateDj,
      accent,
      extended,
      team: { host: teamHost, dj: teamDj, production: teamProduction, moderation: teamModeration, broadcast: teamBroadcast, digital: teamDigital },
      perf: readPerfSetting(),
    },
  };
  const captureNow = (): Record<string, unknown> =>
    captureSessionItems(deskRef.current.captureSession(), {
      playlist: captureCtxRef.current.playlist,
      layout: captureCtxRef.current.layout,
    });

  const applySessionSnapshot = (session: SessionSnapshot, options: { restoreScreen?: boolean } = {}) => {
    const prefs = prefsFromSession(session);
    writeSessionPrefs(prefs);
    if (prefs.routing) setRoutingSettings(prefs.routing as Partial<AudioRoutingSettings>);
    if (prefs.perf === 'auto' || prefs.perf === 'lite' || prefs.perf === 'full') setPerfSetting(prefs.perf as PerfSetting);
    window.dispatchEvent(new CustomEvent(MAPPING_EVENT));
    applyLights();
    window.dispatchEvent(new CustomEvent(LIGHTS_EVENT));
    deskRef.current.restoreSession(deskCaptureFromItems(session.items));
    const layout = sessionItemValue(session, 'layout') as Record<string, unknown> | null;
    if (layout && typeof layout === 'object') {
      if (typeof layout.accent === 'string') setAccent(layout.accent);
      if (typeof layout.separateDj === 'boolean') setSeparateDj(layout.separateDj);
      if (typeof layout.extended === 'boolean') setExtended(layout.extended);
      if (options.restoreScreen !== false && typeof layout.screen === 'string') {
        const nextScreen = parseScreenId(layout.screen);
        if (nextScreen) setScreen(nextScreen);
      }
      const team = layout.team as Record<string, unknown> | undefined;
      if (team && typeof team === 'object') {
        setTeamHost(team.host !== false);
        setTeamDj(team.dj !== false);
        setTeamProduction(team.production !== false);
        setTeamModeration(team.moderation !== false);
        setTeamBroadcast(team.broadcast !== false);
        setTeamDigital(team.digital !== false);
      }
    }
    const playlists = sessionItemValue(session, 'playlists') as { playlist?: unknown } | null;
    if (playlists && typeof playlists === 'object' && Array.isArray(playlists.playlist)) {
      const next = playlists.playlist.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return [];
        const item = entry as { id?: unknown; title?: unknown };
        return typeof item.title === 'string'
          ? [{ id: typeof item.id === 'string' ? item.id : `pl-${Date.now().toString(36)}`, title: item.title.slice(0, 200) }]
          : [];
      });
      setPlaylist(next);
      notePlaylist(next);
    }
    window.dispatchEvent(new CustomEvent(LIBRARY_EVENT));
    window.dispatchEvent(new CustomEvent(STATION_EVENT));
  };

  const syncSessions = async (manual = false): Promise<void> => {
    const account = readStudioAccount();
    if (!isOnline() || !account?.access_token) {
      if (manual) setSessionError('');
      return;
    }
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    // Save the newest live state first so this sync merges everything the DJ just did.
    autosaverRef.current?.flush();
    setSessionSyncing(true);
    try {
      const result = await syncSessionLibrary({
        baseUrl: publicSiteBase(),
        token: account.access_token,
        online: isOnline(),
      });
      if (result.library) setSessionLibrary(result.library);
      // If the account had newer edits for the active session, put them on the
      // desk now (never during a live show) so autosave cannot overwrite them.
      if (
        result.remoteItemsApplied?.some((entry) => entry.sessionId === result.library.activeId)
        && !sessionLiveRef.current
      ) {
        const mergedActive = findSession(result.library, result.library.activeId);
        if (mergedActive) applySessionSnapshot(mergedActive, { restoreScreen: false });
      }
      if (result.synced) {
        lastSyncRef.current = Date.now();
        setSessionError('');
        if (result.conflictLine) setSessionConflict(result.conflictLine);
      } else if (result.error) {
        setSessionError(result.error);
      }
    } catch (error) {
      setSessionError(error instanceof Error ? error.message : 'Account sync did not finish.');
    } finally {
      syncInFlightRef.current = false;
      setSessionSyncing(false);
    }
  };
  const syncRef = useRef(syncSessions);
  syncRef.current = syncSessions;

  const saveCurrentSession = (): void => {
    const lib = readLocalSessionLibrary();
    const active = findSession(lib, lib.activeId) ?? findSession(lib, PRACTICE_SESSION_ID);
    const name = active?.name || PRACTICE_SESSION_NAME;
    const now = Date.now();
    const saved = saveNamedSession(lib, name, captureNow(), now, true);
    writeLocalSessionLibrary(saved.library);
    setSessionLibrary(saved.library);
    setSessionSavedAt(now);
    if (isOnline() && readStudioAccount()) void syncRef.current(true);
  };

  const saveNamedNow = (): void => {
    const name = sessionNameDraft.trim();
    if (!name) return;
    const lib = readLocalSessionLibrary();
    const now = Date.now();
    const saved = saveNamedSession(lib, name, captureNow(), now, true);
    writeLocalSessionLibrary(saved.library);
    setSessionLibrary(saved.library);
    setSessionNameDraft('');
    setSessionSavedAt(now);
    setSessionConflict('');
    if (isOnline() && readStudioAccount()) void syncRef.current(true);
  };

  const restoreNamedSession = (id: string): void => {
    const lib = restoreLibraryActive(readLocalSessionLibrary(), id);
    const session = findSession(lib, id);
    if (!session) return;
    writeLocalSessionLibrary(lib);
    setSessionLibrary(lib);
    applySessionSnapshot(session, { restoreScreen: true });
    setSessionSavedAt(Date.now());
    setSessionConflict('');
    setSessionOpen(false);
  };

  const deleteNamed = (id: string): void => {
    if (id === PRACTICE_SESSION_ID) return;
    const lib = removeNamedSession(readLocalSessionLibrary(), id);
    writeLocalSessionLibrary(lib);
    setSessionLibrary(lib);
  };

  const liveRef = useRef(live);
  liveRef.current = live;
  const statusRef = useRef(status);
  statusRef.current = status;
  const restoredRef = useRef(false);

  // Restore the active local session at launch, before any network call. Works offline.
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const lib = readLocalSessionLibrary();
    setSessionLibrary(lib);
    const active = activeSession(lib);
    if (active && Object.keys(active.items).length) {
      applySessionSnapshot(active, { restoreScreen: !new URLSearchParams(window.location.search).get('screen') });
      setSessionSavedAt(active.updatedAt || Date.now());
    }
  }, []);

  // Autosave every 4 seconds and on close / page hide. localStorage is the local source of truth.
  useEffect(() => {
    const saver = createSessionAutosaver({
      everyMs: 4000,
      collect: () => captureNow(),
      save: (items, at) => {
        const current = readLocalSessionLibrary();
        const result = autosaveActiveSession(current, items, at);
        if (!result.changed) return;
        writeLocalSessionLibrary(result.library);
        setSessionLibrary(result.library);
        setSessionSavedAt(at);
        // Keep account sync light: at most every 12 seconds while online and signed in.
        if (isOnline() && readStudioAccount() && Date.now() - lastSyncRef.current > 12000) {
          void syncRef.current(false);
        }
      },
    });
    autosaverRef.current = saver;
    const stop = saver.start();
    return () => {
      autosaverRef.current = null;
      stop();
    };
  }, []);

  // Quiet initial sync when signed in and online.
  useEffect(() => {
    if (isOnline() && readStudioAccount()) void syncRef.current(false);
  }, []);

  // Coming back online: reconnect quietly, sync sessions/settings, offer Go Live or resume a dropped show.
  const prevOnlineRef = useRef(online);
  useEffect(() => {
    const was = prevOnlineRef.current;
    prevOnlineRef.current = online;
    if (!online) {
      setReconnectedOffer(false);
      if (liveRef.current && statusRef.current === 'live') setStatus('reconnecting');
      return;
    }
    if (was) return;
    const plan = planReconnect({
      online,
      wasOnline: was,
      broadcasting: liveRef.current,
      reconnecting: statusRef.current === 'reconnecting',
    });
    if (!plan) return;
    void flushPendingAir().catch(() => undefined);
    void refreshChannels().catch(() => undefined);
    void syncRef.current(false);
    if (plan.offerGoLive && !liveRef.current) setReconnectedOffer(true);
    if (plan.resumeStream) {
      // The encoder reconnects the relay itself. Read its real state quietly.
      void window.freqStream?.getStreamStatus?.().then((next) => {
        if (next.state === 'live' || next.state === 'reconnecting') {
          setStatus(next.state);
          setLive(true);
        }
      }).catch(() => undefined);
    }
  }, [online]);

  // FREQ 1.4.10: remote co-host bridge (state publisher + command executor).
  const cohostBridge = useCohostStudioBridge({
    engine,
    desk,
    channelId: selectedChannel?.id ?? null,
    live,
    status,
    showTitle: selectedChannel?.name || stationName,
    controllerNames: controllers,
    relay: (want) => runGoLive(true, want),
  });
  const [dismissedNotice, setDismissedNotice] = useState('');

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
    screen: 'live',
    extended: false,
    stationTitle: '',
    accent: '#8fae7b',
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
        if (command.value) setScreen('live');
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
  const showLive = true;
  const showHost = producerHere || role === 'host';
  const showDj = producerHere || role === 'dj';
  const showProduction = producerHere || role === 'production';
  const showBroadcast = producerHere || role === 'broadcast' || role === 'production';
  const showDigital = producerHere || role === 'digital';
  const showModeration = producerHere || role === 'moderator';
  const showCrew = producerHere;
  const showSound = showProduction || showBroadcast;
  const showAudience = showModeration || showDigital;
  tabsRef.current = { showLive, showDj, showSound, showAudience, showCrew };
  const brand = 'FREQ STUDIO';
  const deskTabs = signedIn;
  const screenLabel = screen === 'live' ? 'Live' : screen === 'settings' ? 'Settings' : screen === 'audience' ? 'Audience' : screen === 'dj' ? 'DJ' : screen === 'sound' ? 'Sound' : screen === 'crew' ? (showCrew ? 'Station' : 'Settings') : 'Live';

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
    const timer = window.setInterval(tick, 1500);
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
    }, 1200);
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
    }, 1200);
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
    if (!signedIn && screen !== 'live' && screen !== 'settings' && screen !== 'crew') setScreen('live');
  }, [signedIn, screen]);

  useEffect(() => {
    const fallback = homeScreen();
    if (screen === 'dj' && !showDj) setScreen(fallback);
    else if (screen === 'sound' && !showSound) setScreen(fallback);
    else if (screen === 'audience' && !showAudience) setScreen(fallback);
    else if (screen === 'crew' && !showCrew && crewTab !== 'settings') setCrewTab('settings');
  }, [role, screen, crewTab, showAudience, showDj, showCrew, showSound]);

  const updater = useUpdater();
  const showStatusActive = live && isShowStatus(status);
  const reconnectingNow = showStatusActive && (status === 'reconnecting' || (!online && status !== 'starting'));
  const practiceUi = practiceMode({
    online,
    broadcasting: showStatusActive,
    starting: status === 'starting',
    reconnecting: reconnectingNow,
    signedIn,
    reconnected: reconnectedOffer,
  });
  // Only a real broadcast is ON AIR. A cached public phase never turns it on.
  const onAir = practiceUi.showOnAir;
  const sessionOnAir = onAir;
  const netChipLabel = online ? 'Online' : reconnectingNow ? 'Offline' : PRACTICE_LABEL;
  const titleChannelName = selectedChannel?.name || stationName || air.stationName || 'FREQ channel';
  const onAirTitleName = onAirDisplay({ onAirName: teamOnAirName, channelName: titleChannelName, onAir: sessionOnAir });
  useEffect(() => {
    window.freqUpdater?.setOnAir(onAir);
  }, [onAir]);
  useEffect(() => {
    document.title = sessionOnAir ? `${onAirTitleName} · On air · FREQ Studio` : `${onAirTitleName} · FREQ Studio`;
  }, [sessionOnAir, onAirTitleName]);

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

  const shareUrl = selectedChannel?.id
    ? `https://freq.themarkkbrandoncollective.workers.dev/?station=${selectedChannel.id}`
    : wifiUrls[0] || (session_handle(air.handle) ? `https://freq.themarkkbrandoncollective.workers.dev/?station=${air.handle}` : '');
  const headerHandle = selectedChannel?.relayKey || air.handle;
  const headerStation = selectedChannel?.name || stationName || air.stationName || 'Untitled station';
  const activeCrewTab: 'crew' | 'settings' = screen === 'settings' ? 'settings' : crewTab;

  return (
    <div className="shell" data-station="open">
      <div className="app-aurora" aria-hidden="true" />
      <header className="topbar fq-top">
        <div className="fq-brand">
          <span className="fq-logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <rect x="1.5" y="1.5" width="29" height="29" rx="8" fill="#121612" stroke="#adc899" strokeWidth="1.5" />
              <rect x="7" y="13" width="3.4" height="10" rx="1.7" fill="#adc899" />
              <rect x="12.4" y="8" width="3.4" height="18" rx="1.7" fill="#dbe6d3" />
              <rect x="17.8" y="11" width="3.4" height="13" rx="1.7" fill="#8fae7b" />
              <rect x="23.2" y="15" width="3.4" height="7" rx="1.7" fill="#adc899" />
            </svg>
          </span>
          <div className="fq-brand-text">
            <b>FREQ<em>STUDIO</em></b>
            <small>{[headerHandle ? `@${headerHandle}` : '', headerStation].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <nav className="fq-nav" role="tablist" aria-label="Studio desks">
          <button type="button" className={`fq-tab fq-tab-lg ${screen === 'live' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'live'} onClick={() => setScreen('live')}>Live</button>
          {deskTabs && showDj && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'dj' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'dj'} onClick={() => setScreen('dj')}>DJ</button>}
          {deskTabs && showSound && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'sound' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'sound'} onClick={() => setScreen('sound')}>Sound</button>}
          {deskTabs && showAudience && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'audience' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'audience'} onClick={() => setScreen('audience')}>Audience</button>}
          {deskTabs && showCrew && <button type="button" className={`fq-tab fq-tab-lg ${screen === 'crew' ? 'fq-tab-on' : ''}`} role="tab" aria-selected={screen === 'crew'} onClick={() => setScreen('crew')}>Station</button>}
        </nav>
        <div className="fq-top-status">
          <span className={`net-chip ${online ? '' : 'net-chip-off'}`} title={online ? 'Connected' : 'Practice mode: local playback, recording, controllers and sessions work offline'}><i className="fq-net-dot" />{netChipLabel}</span>
          {online && (
            <span className={`cohost-driver-chip ${cohostBridge.activeCohosts > 0 ? 'on' : ''}`} title="Who is currently driving the station">
              On the controls: {describeDriver(cohostBridge.driver)}{cohostBridge.activeCohosts > 0 ? ` · ${cohostBridge.activeCohosts} co-host${cohostBridge.activeCohosts === 1 ? '' : 's'} on` : ''}
            </span>
          )}
          {online && shareUrl && <ShareLinks url={shareUrl} title={stationName || 'FREQ station'} compact />}
          {online && producerHere && wifiUrls.length === 0 && <span className="dim">Station link starting…</span>}
          <button type="button" className={`fq-session-btn ${sessionOpen ? 'on' : ''}`} onClick={() => setSessionOpen((open) => !open)} title="Saved DJ sessions" aria-pressed={sessionOpen}>Sessions</button>
          <div className="master-h">
            <span>OUT</span>
            <Meter horizontal read={() => engine.level('MASTER')} />
          </div>
          <button type="button" className="fq-ico-btn" onClick={() => openPopout(screen)} title="Open this desk in its own window" aria-label="Pop out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6" /><path d="M20 4l-8 8" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></svg>
          </button>
          <button type="button" className={`fq-ico-btn ${screen === 'settings' || (screen === 'crew' && crewTab === 'settings') ? 'on' : ''}`} onClick={() => { setCrewTab('settings'); setScreen('crew'); }} title="Settings" aria-label="Settings" aria-pressed={screen === 'settings' || (screen === 'crew' && crewTab === 'settings')}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.11 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.56V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.56 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" /></svg>
          </button>
          <div className={`onair ${practiceUi.showOnAir ? 'onair-on' : reconnectingNow ? 'onair-reconnect' : ''}`}>
            <i />
            <b>{practiceUi.onAirLabel}</b>
            <span className="mono">{practiceUi.headerTimer && liveSince ? timer(now - liveSince) : '00:00:00'}</span>
          </div>
        </div>
      </header>
      {!online && !reconnectingNow && (
        <div className="offline-bar" role="status">
          <b>{PRACTICE_LABEL}.</b> Decks, mixer, FX, loops, cues, recording, controllers and session saving all work with no internet. {GO_LIVE_OFFLINE_LINE}.
        </div>
      )}
      {reconnectingNow && (
        <div className="offline-bar reconnect-bar" role="status">
          <b>Reconnecting…</b> Your show state is kept and your mix keeps playing on this computer. The stream resumes when the relay is back.
        </div>
      )}
      {reconnectedOffer && online && !showStatusActive && (
        <div className="upd-banner reconnect-offer" role="status">
          <div className="upd-banner-text">
            <b>Back online.</b>
            <span>Sessions and settings are syncing. Go live when you are ready.</span>
          </div>
          <div className="upd-banner-actions">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => { setReconnectedOffer(false); setScreen('live'); void goLiveRef.current(); }}>Go live</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setReconnectedOffer(false)}>Not now</button>
          </div>
        </div>
      )}
      {sessionConflict && !sessionOpen && (
        <div className="upd-banner session-conflict" role="status">
          <div className="upd-banner-text"><b>Session conflict</b><span>{sessionConflict}</span></div>
          <div className="upd-banner-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSessionConflict('')}>OK</button>
          </div>
        </div>
      )}
      {sessionOpen && (
        <section className="session-panel" role="dialog" aria-label="DJ sessions">
          <div className="session-panel-head">
            <b>DJ sessions</b>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setSessionOpen(false)}>Close</button>
          </div>
          <p className="session-panel-status" role="status">
            {sessionStatusLine({
              online,
              signedIn: Boolean(readStudioAccount()),
              library: sessionLibrary,
              syncing: sessionSyncing,
              conflictLine: sessionConflict,
              lastError: sessionError,
            })}
          </p>
          <div className="session-panel-save">
            <input
              value={sessionNameDraft}
              onChange={(event) => setSessionNameDraft(event.target.value)}
              placeholder="Name a new session, e.g. Friday warm-up"
              aria-label="New session name"
              onKeyDown={(event) => { if (event.key === 'Enter') saveNamedNow(); }}
            />
            <button type="button" className="btn btn-sm btn-primary" disabled={!sessionNameDraft.trim()} onClick={saveNamedNow}>Save as new session</button>
            <button type="button" className="btn btn-sm" onClick={saveCurrentSession}>Save current</button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={!online || !readStudioAccount() || sessionSyncing}
              onClick={() => void syncRef.current(true)}
              title={online ? 'Sync sessions to your account now' : 'Syncing needs internet; sessions stay saved on this computer'}
            >{sessionSyncing ? 'Syncing…' : 'Sync now'}</button>
          </div>
          <ul className="session-list">
            {sessionNames(sessionLibrary).map((item) => (
              <li key={item.id} className={item.id === sessionLibrary.activeId ? 'active' : ''}>
                <span>
                  <b>{item.name}</b>
                  <small>{item.id === PRACTICE_SESSION_ID ? 'Autosaved practice session' : item.id === sessionLibrary.activeId ? 'Active session' : 'Saved session'}</small>
                </span>
                <span className="session-list-actions">
                  <button type="button" className="btn btn-sm" onClick={() => restoreNamedSession(item.id)}>Restore</button>
                  {item.id !== PRACTICE_SESSION_ID && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => deleteNamed(item.id)}>Delete</button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="session-panel-note">
            Autosaves every 4 seconds and when Studio closes. Saved on this computer first, then synced to your account when online.
            {sessionSavedAt > 0 ? ` Last saved ${new Date(sessionSavedAt).toLocaleTimeString()}.` : ''}
          </p>
        </section>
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

      {cohostBridge.notice && dismissedNotice !== cohostBridge.notice && (
        <div className="upd-banner cohost-studio-banner" role="status">
          <div className="upd-banner-text">
            <b>{cohostBridge.windowClosed ? 'Studio is running in the background' : 'Studio stayed on air'}</b>
            <span>{cohostBridge.notice}</span>
          </div>
          <div className="upd-banner-actions">
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDismissedNotice(cohostBridge.notice)}>OK</button>
          </div>
        </div>
      )}
      {cohostBridge.lastError && (
        <div className="upd-banner cohost-studio-banner cohost-studio-banner-err" role="alert">
          <div className="upd-banner-text"><b>Co-host control notice</b><span>{cohostBridge.lastError}</span></div>
        </div>
      )}
      {cohostBridge.lastApplied && (
        <div className="cohost-studio-toast" role="status">
          Last co-host action: {cohostBridge.lastApplied}
        </div>
      )}

      <main className="workspace">
        {screen === 'live' && (
          <LiveScreen
            role={role}
            extended={extended}
            setExtended={setExtended}
            playlist={playlist}
            addTitle={(title) => setPlaylist((current) => [...current, { id: `title-${Date.now()}`, title }])}
            moveTrack={moveTrack}
            removeTrack={(id) => setPlaylist((current) => current.filter((item) => item.id !== id))}
            channels={airChannels()}
            separateDj={separateDj}
            live={live}
            online={online}
            stopping={stopping}
            stationSince={liveSince}
            status={status}
            error={errorText}
            source={source}
            onGoOnAir={() => void goLive()}
            onGoOffAir={() => void goLive()}
            onLink={(id) => {
              linkStop.current?.();
              linkStop.current = null;
              if (id && (role === 'dj' || role === 'production' || role === 'host')) linkStop.current = attachMixToHost(engine, id, readHostBase());
              if (id && role === 'production') void postMix(levelsRef.current).catch(() => undefined);
            }}
          />
        )}
        {screen === 'dj' && showDj && (popoutDj ? (
          <div className="desk-popout-placeholder">
            <p>DJ is in the popped-out window. Close that window to mix here again.</p>
          </div>
        ) : (
          <React.Suspense fallback={DjFallback}>
            <DjWorkspace engine={engine} desk={desk} showMaster onQueue={queueTrack} midi={midi} feedback={feedback} midiOpen={midiMonitorOpen} onToggleMidi={() => setMidiMonitorOpen((open) => !open)} />
          </React.Suspense>
        ))}
        {screen === 'sound' && showSound && (
          <SoundPage
            showMix={showProduction}
            showStream={showBroadcast}
            mix={{
              engine,
              separateDj,
              channels: airChannels(),
              captureId,
              setCaptureId: (value) => { setError(''); setCaptureId(value); },
              inputs: inputs.map((device) => ({ deviceId: device.deviceId, label: device.label })),
              refreshInputs: () => void refreshInputs(),
              djMaster,
              setDjMaster: (value) => pushLevelRef.current({ dj: value }),
              streamMaster,
              setStreamMaster: (value) => pushLevelRef.current({ master: value }),
              micGain: desk.micGain,
              setMicGain: (value) => { desk.setMicGain(value); engine.setMicGain(value); },
              micOn: desk.micOn,
              armMic: () => void desk.armMic(),
              channelTitles: channelTitles.slice(0, desk.deckCount),
              setChannelTitle: (index, value) => setChannelTitles((current) => current.map((item, i) => (i === index ? value : item))),
              channelOn: channelOn.slice(0, desk.deckCount),
              setChannelOn: (index, value) => setChannelOn((current) => current.map((item, i) => (i === index ? value : item))),
              source,
              setSource,
              audioDevice,
              setAudioDevice,
              devices,
              controllers,
              wifiUrls,
            }}
            stream={{
              onHost: producerHere,
              live,
              status,
              error: errorText,
              wifiUrls,
              devices,
              controllers,
              audioDevice,
              setAudioDevice,
              source,
              setSource,
            }}
          />
        )}
        {screen === 'audience' && showAudience && <AudiencePage showModeration={showModeration} showDigital={showDigital} />}
        {(screen === 'crew' || screen === 'settings') && (
          <StationPage
            showCrew={showCrew}
            tab={activeCrewTab}
            setTab={(next) => {
              setCrewTab(next);
              if (screen === 'settings') setScreen('crew');
            }}
            crew={{
              extended,
              onExtended: (on) => {
                writeExtended(on);
                setExtended(on);
              },
            }}
            settings={{
              role,
              extended,
              setExtended,
              folder: desk.folder,
              onPickFolder: () => void desk.pickMusicFolder(),
              onRescanFolder: () => void desk.rescanMusicFolder(),
              canPickFolder: Boolean(window.freqStream?.freqLibrary?.pickFolder),
              onLink: (id) => {
                linkStop.current?.();
                linkStop.current = null;
                if (id && (role === 'dj' || role === 'production')) linkStop.current = attachMixToHost(engine, id, readHostBase());
                if (id && role === 'production') void postMix(levelsRef.current).catch(() => undefined);
              },
            }}
          />
        )}
      </main>

      <footer className="statusbar">
        <span className={`sb-dot ${practiceUi.showOnAir ? 'sb-live' : errorText ? 'sb-err' : ''}`} />
        <span>{errorText || (practiceUi.showOnAir ? BROADCAST.onAir : reconnectingNow ? 'Reconnecting…' : !online ? PRACTICE_LABEL : screenLabel)}</span>
        <span className="sb-sep" />
        <span>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</span>
        {showDj && <button type="button" className="btn btn-sm" onClick={() => { setScreen('dj'); requestConnectPanel(); }}>Controllers</button>}
        <div className="spacer" />
        <span>Alt+1 live{showDj ? ' · Alt+2 DJ' : ''}{showSound ? ' · Alt+3 sound' : ''}{showAudience ? ' · Alt+4 audience' : ''}{showCrew ? ' · Alt+5 station' : ''}</span>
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
  return parseScreenId(value);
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
        if (!dead) setEngine(new module.StudioEngine(readRoutingSettings()));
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
