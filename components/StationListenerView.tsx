import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart2, Calendar, ChevronLeft, DollarSign, Headphones, Heart, Maximize2, Pause, Play, RefreshCw, Users, Volume2, VolumeX } from './FreqIcons';
import type { ChatMessage, Station } from '../types';
import AudioVisualizer from './AudioVisualizer';
import ChatPanel from './ChatPanel';
import LiveShow from './LiveShow';
import ShareSheet from './ShareSheet';
import LiveReactions from './LiveReactions';
import StationStatsPanel from './StationStatsPanel';
import StudioBreakdownPanel from './StudioBreakdownPanel';
import { followStation, fetchStationStats, rateStation, type StationStats } from '../services/socialService';
import { fetchStationChat, postStationChat } from '../services/cohostService';
import StationOwnerCohosts from './StationOwnerCohosts';
import ChannelTeamPanel from './ChannelTeamPanel';
import SongRequestsPanel from './SongRequestsPanel';
import HostSongRequests from './HostSongRequests';
import SongRequestBoard from './SongRequestBoard';
import { roleLabel as cohostRoleLabel, type StationChatMessage } from '../shared/cohost';
import {
  CHAT_SEND_FAILED_TEXT,
  CHAT_SIGN_IN_TEXT,
  chatAuthorName,
  sendStationChat,
  type ChatSendPrompt,
} from '../shared/stationChat';
import { useAuth } from '../context/AuthContext';
import { gateInteraction } from '../lib/interactionGate';
import { readFollows, toggleFollow, writeFollows } from '../lib/follows';
import { LOCAL_NETWORK_STATION_ID } from '../lib/localStation';
import { stationThumb } from '../lib/stationArt';
import { STATION_HERO_VT } from '../lib/viewTransition';
import { compact } from '../lib/format';
import { useListenerPresence, withListenerParam } from '../services/presence';
import { getStoredHost, hostAvailable, isLocalStudioSession, servedByStudioWifi } from '../lib/hostBase';
import {
  currentNativePlayback,
  listenToNativePlayback,
  nativePlaybackAvailable,
  onNativePlayback,
  pauseInNative,
  playInNative,
  retryInNative,
  setVolumeInNative,
  updateNowPlayingInNative,
} from '../lib/nativePlayback';
import {
  clearLockScreenMediaSession,
  configureAudioSessionForPlayback,
  audioSessionState,
  hideLockScreenMediaSession,
  registerLockScreenActions,
  setLockScreenMetadata,
  setLockScreenPlaybackState,
  watchAudioInterruptions,
} from '../lib/mediaSession';
import {
  freshLocalBetaPoll,
  isLocalBetaTestMode,
  localBetaWelcomeChat,
  resetEphemeralGuest,
} from '../lib/localBetaSession';
import { BROADCAST, CATALOG, SHOW_TERMS } from '../shared/broadcastLanguage';
import {
  LISTEN_IDLE,
  connectionLabel,
  describePlayError,
  listenFromNative,
  listenStatusText,
  localStreamUrl,
  nextListenState,
  reconnectDelayMs,
  relayStreamUrl,
  resolveStreamUrl,
  wantsAudioPhase,
  type ListenState,
} from '../shared/listenState';
import { publicStreamUrl } from '../shared/publicLinks';
import { apiBase } from '../services/apiClient';
import { isBundledListener } from '../lib/clientMode';
import NowPlayingScreen from './NowPlayingScreen';
import RollingNumber from './RollingNumber';
import GlideDetails from './GlideDetails';
import AvatarFan from './AvatarFan';
import { showToast } from '../lib/toast';
import { useGlide } from '../lib/useGlide';

interface StationListenerViewProps {
  station: Station;
  onNeedSignIn: () => void;
  onOpenDj?: (station: Station) => void;
  onBack?: () => void;
}

type Tab = 'CHAT' | 'LIVE' | 'SCHEDULE' | 'ABOUT' | 'COHOSTS';

const USER_COLORS = ['#adc899', '#8fae7b', '#adc899', '#9aa394', '#9aa394', '#9aa394'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cloudChatToMessage(line: StationChatMessage): ChatMessage {
  const isStaff = line.kind !== 'listener';
  return {
    id: line.id,
    user: line.authorName,
    text: line.body,
    timestamp: new Date(line.createdAt),
    isHost: line.kind === 'host' || line.kind === 'cohost',
    color: isStaff ? '#adc899' : '#9aa394',
    badges: line.kind === 'producer' ? ['mod'] : undefined,
  };
}

const INITIAL_POLL = {
  question: '',
  options: [] as { label: string; votes: number }[],
};

const StationListenerView: React.FC<StationListenerViewProps> = ({ station, onNeedSignIn, onOpenDj, onBack }) => {
  const { user } = useAuth();
  const bundled = useMemo(() => isBundledListener(), []);
  const audioRef = useRef<HTMLAudioElement>(null);
  // True while the listener wants web audio (including while iOS interrupts it
  // for a call). System pauses keep this true; user pauses and stops clear it.
  const webWantPlayRef = useRef(false);
  const webInterruptedRef = useRef(false);
  const [host] = useState(getStoredHost);
  const localStudio = isLocalStudioSession() || Boolean(host);
  // A real cloud station always uses the cloud chat, even if this browser has an old
  // local Studio host saved. Local WiFi stations use their own local chat.
  const cloudChat = UUID_RE.test(station.id) && !servedByStudioWifi();
  const isOwner = Boolean(user && station.ownerId && user.id === station.ownerId);
  const localBeta = (isLocalBetaTestMode() || Boolean(host)) && !cloudChat;
  const interact = () => gateInteraction(user, onNeedSignIn, { localStudio });
  const streamContext = {
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    localSession: localStudio,
    localHost: host,
  };
  const preStream = station.phase === 'pre-stream';
  const closed = station.phase === 'day-closed';
  const listenerOnAir = station.isLive || station.phase === 'on-air';
  // Never use an http or LAN link on the public HTTPS site or the APK: the browser would block it
  // or ask the listener for local network access. The public relay link is HTTPS and lives on
  // our own domain, built from the API base (not the bundled appassets host).
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const streamBase = apiBase() || origin;
  const relayKey = station.relayKey || station.host;
  const sanitizedListen = localStudio ? station.listenUrl : publicStreamUrl(station.listenUrl, streamBase, relayKey);
  const relayFallback = listenerOnAir && !localStudio && streamBase ? relayStreamUrl(streamBase, relayKey || '') : '';
  const streamUrl = withListenerParam(
    resolveStreamUrl(sanitizedListen, streamContext) ||
      resolveStreamUrl(relayFallback, streamContext) ||
      resolveStreamUrl(localStreamUrl(streamContext), streamContext),
  );
  const canHear = listenerOnAir || preStream;
  const nativePlayer = useMemo(() => nativePlaybackAvailable(), []);
  const [nativeState, setNativeState] = useState(currentNativePlayback);
  const [listen, setListen] = useState<ListenState>(LISTEN_IDLE);
  const [visualBroken, setVisualBroken] = useState(false);
  useEffect(() => {
    setVisualBroken(false);
  }, [station.visualUrl]);
  const isPlaying = listen.phase === 'live' || listen.phase === 'buffering';
  // Sound is wanted while connecting, live or reconnecting; used for the play/pause button.
  const isActive = wantsAudioPhase(listen.phase);
  // A station counts as listening only after the player actually starts audio.
  useListenerPresence(station, listenerOnAir && !preStream && isPlaying);
  const listenError = listen.phase === 'error' ? listen.error || 'The stream could not play.' : '';
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const webRetryRef = useRef(0);
  const webRetryTimer = useRef<number | null>(null);
  const [studioShow, setStudioShow] = useState(false);
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches ? 'ABOUT' : 'CHAT',
  );
  const [following, setFollowing] = useState(() => readFollows().includes(station.id));
  const [heartPop, setHeartPop] = useState(0);
  const [stats, setStats] = useState<StationStats | null>(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [optimisticChats, setOptimisticChats] = useState<StationChatMessage[]>([]);
  const [chatError, setChatError] = useState<ChatSendPrompt | null>(null);
  const [poll, setPoll] = useState(() => (localBeta ? freshLocalBetaPoll() : INITIAL_POLL));
  const [voted, setVoted] = useState<number | null>(null);
  const [liveResetKey, setLiveResetKey] = useState(0);
  const [pollOpen, setPollOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 768px)').matches);

  const resetLocalListenerUi = () => {
    setMessages(localBetaWelcomeChat());
    setPoll(freshLocalBetaPoll());
    setVoted(null);
    setFollowing(false);
    resetEphemeralGuest();
    setLiveResetKey((key) => key + 1);
  };

  useEffect(() => {
    if (!localBeta) return;
    return () => resetLocalListenerUi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localBeta]);

  useEffect(() => {
    if (!localBeta || studioShow) return;
    resetLocalListenerUi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studioShow, localBeta]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
      audioRef.current.muted = muted;
    }
    if (nativePlayer) setVolumeInNative(muted ? 0 : volume);
  }, [volume, muted, nativePlayer]);

  // Live Studio breakdown, last songs, rating, followers: refresh every 4 seconds on About.
  const stationId = station.id;
  const signedIn = Boolean(user);
  useEffect(() => {
    if (tab !== 'ABOUT') return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(stationId)) return;
    let alive = true;
    const load = () => {
      void fetchStationStats(stationId, signedIn)
        .then((next) => {
          if (!alive) return;
          setStats(next);
          if (signedIn && typeof next.following === 'boolean') {
            const saved = new Set(readFollows());
            if (next.following) saved.add(stationId);
            else saved.delete(stationId);
            writeFollows([...saved]);
            setFollowing(next.following);
          }
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [stationId, signedIn, tab]);

  useEffect(() => {
    setFollowing(readFollows().includes(stationId));
    setStats(null);
    setOptimisticChats([]);
    setChatError(null);
    setVoted(null);
    setPoll(localBeta ? freshLocalBetaPoll() : INITIAL_POLL);
    setMessages(localBeta ? localBetaWelcomeChat() : []);
  }, [stationId, localBeta, cloudChat]);

  // Never spin on Buffering forever: if the stream does not start in time, stop and say why.
  // The native player runs its own reconnect schedule, so this guard is web-only.
  useEffect(() => {
    if (nativePlayer) return;
    if (listen.phase !== 'connecting' && listen.phase !== 'buffering') return;
    const timer = window.setTimeout(() => {
      webWantPlayRef.current = false;
      webInterruptedRef.current = false;
      if (audioRef.current) audioRef.current.pause();
      setListen({
        phase: 'error',
        error: 'The stream did not start. The host may be off air, or your connection is slow. Tap Play to try again.',
      });
    }, 12000);
    return () => window.clearTimeout(timer);
  }, [listen.phase, nativePlayer]);

  // The show ended: stop audio and clear the player state.
  useEffect(() => {
    if (listenerOnAir) return;
    webWantPlayRef.current = false;
    webInterruptedRef.current = false;
    if (audioRef.current) audioRef.current.pause();
    setListen((s) => (s.phase === 'idle' ? s : LISTEN_IDLE));
  }, [listenerOnAir]);

  // Native playback (APK) is the source of truth for play/pause and errors.
  useEffect(() => {
    if (!nativePlayer) return;
    listenToNativePlayback();
    return onNativePlayback(setNativeState);
  }, [nativePlayer]);

  useEffect(() => {
    if (!nativePlayer) return;
    const ownsStation = !nativeState.stationId || nativeState.stationId === station.id;
    setListen(listenFromNative(nativeState, ownsStation));
  }, [nativeState, nativePlayer, station.id]);

  // Android hardware back closes the full-screen now playing before the station page closes.
  useEffect(() => {
    if (!bundled) return;
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { freq?: string } | null;
      if (state?.freq !== 'nowplaying') setNowPlayingOpen(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [bundled]);

  useEffect(() => () => {
    if (webRetryTimer.current) window.clearTimeout(webRetryTimer.current);
  }, []);

  useEffect(() => {
    if (!preStream || !isPlaying || muted) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = (volume / 100) * 0.18;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
    return () => {
      source.stop();
      void ctx.close();
    };
  }, [isPlaying, muted, preStream, volume]);

  // Start or resume the browser audio element. The same element is used for
  // lock-screen actions, so playback survives screen lock and backgrounding.
  const clearWebRetry = () => {
    if (webRetryTimer.current) {
      window.clearTimeout(webRetryTimer.current);
      webRetryTimer.current = null;
    }
  };

  // Auto-reconnect on a dropped browser stream: backoff 1, 2, 4, 8, 15 seconds.
  const scheduleWebReconnect = () => {
    clearWebRetry();
    if (!webWantPlayRef.current) return;
    const attempt = webRetryRef.current + 1;
    webRetryRef.current = attempt;
    if (attempt > 6) {
      webWantPlayRef.current = false;
      setListen({ phase: 'error', error: 'The stream dropped and did not come back. Check your connection and tap Play to try again.' });
      return;
    }
    setListen({ phase: 'reconnecting' });
    webRetryTimer.current = window.setTimeout(() => {
      const audio = audioRef.current;
      if (!audio || !webWantPlayRef.current) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      setListen({ phase: 'connecting' });
      if (audio.error) audio.load();
      void audio.play().then(() => {
        webRetryRef.current = 0;
        setListen({ phase: 'live' });
        setLockScreenPlaybackState('playing');
      }).catch(() => {
        if (webWantPlayRef.current) scheduleWebReconnect();
      });
    }, reconnectDelayMs(attempt));
  };

  // Browser audio: when the phone loses the network, say so and reconnect when it returns.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream || closed) return;
    const onOffline = () => {
      if (webWantPlayRef.current) setListen({ phase: 'offline' });
    };
    const onOnline = () => {
      if (!webWantPlayRef.current) return;
      webRetryRef.current = 0;
      setListen({ phase: 'connecting' });
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.error) audio.load();
      void audio.play().then(() => setListen({ phase: 'live' })).catch(() => scheduleWebReconnect());
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativePlayer, listenerOnAir, preStream, closed, station.id, streamUrl]);

  const openNowPlaying = () => {
    if (bundled && typeof window !== 'undefined') {
      try {
        if (window.history.state?.freq !== 'nowplaying') window.history.pushState({ freq: 'nowplaying' }, '');
      } catch { /* history unavailable */ }
    }
    setNowPlayingOpen(true);
  };

  const closeNowPlaying = () => {
    if (bundled && typeof window !== 'undefined') {
      try {
        if (window.history.state?.freq === 'nowplaying') {
          window.history.back();
          return;
        }
      } catch { /* history unavailable */ }
    }
    setNowPlayingOpen(false);
  };

  // Main play button: Retry when the stream is stalled, otherwise play/pause.
  const handlePrimaryPlay = () => {
    if (listen.phase === 'reconnecting' || listen.phase === 'offline' || listen.phase === 'error') {
      retryPlayback();
      return;
    }
    togglePlayback();
  };

  const retryPlayback = () => {
    if (closed) return;
    if (nativePlayer) {
      setListen({ phase: 'connecting' });
      if (nativeState.stationId === station.id) retryInNative();
      else if (!playInNative(station, streamUrl)) setListen({ phase: 'error', error: CATALOG.noAudioProducerMustGoOnAir });
      return;
    }
    webRetryRef.current = 0;
    setListen({ phase: 'connecting' });
    playWebAudio(false);
  };

  const playWebAudio = (resumeFromInterruption = false) => {
    const audio = audioRef.current;
    if (!audio || !streamUrl || !listenerOnAir || preStream || closed) return;
    configureAudioSessionForPlayback();
    webWantPlayRef.current = true;
    if (!resumeFromInterruption) webInterruptedRef.current = false;
    setListen((s) => {
      if (s.phase === 'live') return s;
      if (resumeFromInterruption) return s.phase === 'interrupted' ? { phase: 'connecting' } : s;
      return { phase: 'connecting' };
    });
    if (audio.error) audio.load();
    void audio
      .play()
      .then(() => {
        webWantPlayRef.current = true;
        webInterruptedRef.current = false;
        setListen((s) => nextListenState(s, { type: 'playing' }));
      })
      .catch((error: { name?: string; message?: string }) => {
        if (error?.name === 'AbortError' && webWantPlayRef.current) {
          // iOS rejects play() while a call is still active. Stay ready to resume.
          webInterruptedRef.current = true;
          setListen({ phase: 'interrupted' });
          return;
        }
        webWantPlayRef.current = false;
        webInterruptedRef.current = false;
        setListen({ phase: 'error', error: describePlayError(error) });
      });
  };

  const pauseWebAudio = () => {
    webWantPlayRef.current = false;
    webInterruptedRef.current = false;
    setListen(LISTEN_IDLE);
    audioRef.current?.pause();
    if (!nativePlayer) setLockScreenPlaybackState('paused');
  };

  const stopWebAudio = () => {
    pauseWebAudio();
    if (!nativePlayer) hideLockScreenMediaSession();
  };

  // A system pause (call, another app, headphones pulled) arrives as a pause
  // event while the listener still wants sound. Check the iOS audio session to
  // tell an interruption apart from a route change, then act accordingly.
  const handleWebAudioPause = () => {
    if (webWantPlayRef.current) {
      window.setTimeout(() => {
        const currentAudio = audioRef.current;
        if (!currentAudio || !currentAudio.paused || !webWantPlayRef.current) return;
        if (audioSessionState() === 'interrupted') {
          webInterruptedRef.current = true;
          setListen((s) => (s.phase === 'error' ? s : { phase: 'interrupted' }));
          setLockScreenPlaybackState('paused');
        } else {
          // Headphones pulled or the browser stopped audio without an interruption.
          webWantPlayRef.current = false;
          webInterruptedRef.current = false;
          setListen((s) => (s.phase === 'error' ? s : LISTEN_IDLE));
          setLockScreenPlaybackState('paused');
        }
      }, 150);
      return;
    }
    setListen((s) => (s.phase === 'error' || s.phase === 'interrupted' ? s : nextListenState(s, { type: 'pause' })));
  };

  const togglePlayback = () => {
    if (closed) {
      setListen({ phase: 'error', error: CATALOG.closedForDay });
      return;
    }
    if (preStream) {
      setListen((s) => (s.phase === 'live' ? LISTEN_IDLE : { phase: 'live' }));
      return;
    }
    if (nativePlayer) {
      if (isActive) {
        setListen(LISTEN_IDLE);
        pauseInNative();
      } else {
        if (!playInNative(station, streamUrl)) {
          setListen({ phase: 'error', error: CATALOG.noAudioProducerMustGoOnAir });
        } else {
          setListen({ phase: 'connecting' });
          if (bundled && typeof window !== 'undefined' && window.innerWidth < 768) openNowPlaying();
        }
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio || !streamUrl || !listenerOnAir) {
      setListen({
        phase: 'error',
        error: listenerOnAir ? 'No stream link yet. The host has not published a stream link.' : CATALOG.noAudioProducerMustGoOnAir,
      });
      return;
    }
    if (isActive) {
      clearWebRetry();
      pauseWebAudio();
      return;
    }
    playWebAudio(false);
    if (bundled && typeof window !== 'undefined' && window.innerWidth < 768) openNowPlaying();
  };

  // Android APK: keep the native card title/artist in step with the track
  // shown on the page, without restarting the stream.
  useEffect(() => {
    if (!nativePlayer) return;
    if (nativeState.stationId === station.id) updateNowPlayingInNative(station);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativePlayer, nativeState.stationId, station.id, station.name, station.currentTrack, station.showTitle, station.host]);

  // Mobile site and installed web app: Media Session metadata plus play/pause/stop
  // from the lock screen, notification and headset buttons.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream || closed || !streamUrl) return;
    configureAudioSessionForPlayback();
    return registerLockScreenActions({
      play: () => {
        const audio = audioRef.current;
        if (audio && !audio.paused && !audio.ended) {
          setLockScreenPlaybackState('playing');
          return;
        }
        playWebAudio(webInterruptedRef.current);
      },
      pause: () => pauseWebAudio(),
      stop: () => stopWebAudio(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativePlayer, listenerOnAir, preStream, closed, streamUrl, station.id]);

  // Safari: pause for a call or another app, then resume when audio is free.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream || closed || !streamUrl) return;
    configureAudioSessionForPlayback();
    return watchAudioInterruptions(
      () => {
        if (!webWantPlayRef.current) return;
        webInterruptedRef.current = true;
        setListen((s) => (s.phase === 'idle' || s.phase === 'error' ? s : { phase: 'interrupted' }));
        setLockScreenPlaybackState('paused');
      },
      () => {
        if (!webWantPlayRef.current || !webInterruptedRef.current) return;
        const audio = audioRef.current;
        if (audio && !audio.paused && !audio.ended) {
          webInterruptedRef.current = false;
          setListen((s) => nextListenState(s, { type: 'playing' }));
          return;
        }
        playWebAudio(true);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativePlayer, listenerOnAir, preStream, closed, streamUrl, station.id]);

  // iOS can miss the resume event when a call ends while the app is in the
  // background; retry when the page is visible/focused and audio is free again.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream || !streamUrl) return;
    const retryResume = () => {
      if (document.visibilityState !== 'visible') return;
      if (!webWantPlayRef.current || !webInterruptedRef.current) return;
      if (audioSessionState() === 'interrupted') return;
      const audio = audioRef.current;
      if (!audio || !audio.paused) return;
      playWebAudio(true);
    };
    window.addEventListener('focus', retryResume);
    window.addEventListener('pageshow', retryResume);
    window.addEventListener('online', retryResume);
    document.addEventListener('visibilitychange', retryResume);
    return () => {
      window.removeEventListener('focus', retryResume);
      window.removeEventListener('pageshow', retryResume);
      window.removeEventListener('online', retryResume);
      document.removeEventListener('visibilitychange', retryResume);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nativePlayer, listenerOnAir, preStream, streamUrl, station.id]);

  // Update the card when the show starts, the track changes or playback resumes.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream) return;
    if (listen.phase !== 'live' && listen.phase !== 'buffering') return;
    setLockScreenMetadata({
      stationName: station.name,
      trackTitle: station.currentTrack,
      showTitle: station.showTitle,
    });
    setLockScreenPlaybackState('playing');
  }, [nativePlayer, listenerOnAir, preStream, station.id, station.name, station.currentTrack, station.showTitle, listen.phase]);

  // Leaving the station or going off air removes the browser media card.
  useEffect(() => {
    if (nativePlayer || !listenerOnAir || preStream) return;
    return () => {
      clearLockScreenMediaSession();
      webWantPlayRef.current = false;
      webInterruptedRef.current = false;
    };
  }, [nativePlayer, listenerOnAir, preStream, station.id]);

  const flashBetaToast = (text: string) => {
    showToast(text);
  };

  useEffect(() => {
    if (user) setChatError(null);
  }, [user]);

  const displayMessages = useMemo(
    () => [...messages, ...optimisticChats.map(cloudChatToMessage)],
    [messages, optimisticChats],
  );

  const send = async (text: string, isRequest: boolean): Promise<boolean> => {
    const clean = text.trim();
    if (!clean) return false;
    // Public station page: chat goes through the FREQ station chat API so co-hosts
    // and the owner can read and moderate it from anywhere.
    if (cloudChat) {
      if (!user) {
        setChatError({ text: CHAT_SIGN_IN_TEXT, signIn: true });
        onNeedSignIn();
        return false;
      }
      setChatError(null);
      const result = await sendStationChat({
        signedIn: true,
        stationId: station.id,
        text: clean,
        authorName: chatAuthorName(user),
        post: postStationChat,
        onOptimistic: (line) => setOptimisticChats((current) => (current.some((item) => item.id === line.id) ? current : [...current, line])),
        onConfirm: (pendingId, line) => {
          setOptimisticChats((current) => current.filter((item) => item.id !== pendingId));
          setMessages((current) => (current.some((item) => item.id === line.id) ? current : [...current, cloudChatToMessage(line)]));
        },
        onRollback: (pendingId) => setOptimisticChats((current) => current.filter((item) => item.id !== pendingId)),
      });
      if (!result.ok) {
        setChatError(result.error);
        if (result.error.signIn) onNeedSignIn();
        return false;
      }
      return true;
    }
    if (!user && !localStudio) {
      setChatError({ text: CHAT_SIGN_IN_TEXT, signIn: true });
      onNeedSignIn();
      return false;
    }
    setChatError(null);
    const label = user ? chatAuthorName(user) : 'Guest';
    const messageId = `u-${Date.now()}`;
    const color = USER_COLORS[label.length % USER_COLORS.length];
    const message: ChatMessage = {
      id: messageId,
      user: label,
      text: clean,
      timestamp: new Date(),
      color,
      isRequest,
      badges: user?.billing.planId === 'pro' ? ['sub'] : undefined,
    };
    setMessages((current) => [...current, message]);
    const root = host || (servedByStudioWifi() ? window.location.origin : '');
    if (!root) return true;
    try {
      const response = await fetch(`${root}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: label, text: clean, from: 'listener' }),
      });
      if (!response.ok) throw new Error(`Chat request failed (${response.status})`);
      return true;
    } catch {
      setMessages((current) => current.filter((item) => item.id !== messageId));
      setChatError({ text: CHAT_SEND_FAILED_TEXT, signIn: false });
      return false;
    }
  };

  useEffect(() => {
    const root = host || (servedByStudioWifi() ? window.location.origin : '');
    let dead = false;
    let cloudTimer = 0;
    let localTimer = 0;
    if (cloudChat) {
      const tickCloud = () => {
        void fetchStationChat(station.id)
          .then((lines) => {
            if (dead) return;
            setMessages(lines.filter((line) => !line.deleted).map(cloudChatToMessage));
          })
          .catch(() => undefined);
      };
      tickCloud();
      cloudTimer = window.setInterval(tickCloud, 2000);
    } else if (root) {
      const tick = () => {
        void fetch(`${root}/api/chat`)
          .then((response) => (response.ok ? response.json() : null))
          .then((body: { messages?: { id: string; user: string; text: string; from?: string }[] } | null) => {
            if (dead || !body?.messages) return;
            setMessages(body.messages.map((line) => ({
              id: line.id,
              user: line.user,
              text: line.text,
              timestamp: new Date(),
              isHost: line.from === 'producer',
              color: line.from === 'producer' ? '#adc899' : '#9aa394',
            })));
          })
          .catch(() => undefined);
      };
      tick();
      localTimer = window.setInterval(tick, 2000);
    }
    return () => {
      dead = true;
      if (cloudTimer) window.clearInterval(cloudTimer);
      if (localTimer) window.clearInterval(localTimer);
    };
  }, [host, cloudChat, station.id]);

  const vote = (index: number) => {
    if (!interact() || voted !== null) return;
    setVoted(index);
    setPoll((current) => ({
      ...current,
      options: current.options.map((option, i) => (i === index ? { ...option, votes: option.votes + 1 } : option)),
    }));
  };

  const total = poll.options.reduce((sum, option) => sum + option.votes, 0);
  const pollCard = useMemo(
    () =>
      studioShow || !poll.question || poll.options.length === 0 ? null : (
        <div className="rounded-md border border-tw-border bg-tw-side p-3">
          <button type="button" onClick={() => setPollOpen((open) => !open)} className="flex w-full items-center justify-between text-xs font-bold uppercase tracking-wide text-tw-purple-l">
            <span className="flex items-center gap-1.5"><BarChart2 className="h-3.5 w-3.5" /> Poll</span>
            <span className="flex items-center gap-2 font-medium normal-case text-tw-muted">
              {!pollOpen && <span className="max-w-[160px] truncate text-tw-text">{poll.question}</span>}
              {total} votes
            </span>
          </button>
          {pollOpen && <p className="mb-2 mt-2 text-sm font-semibold text-tw-text">{poll.question}</p>}
          <div className={`space-y-1.5 ${pollOpen ? '' : 'hidden'}`}>
            {poll.options.map((option, index) => {
              const percent = Math.round((option.votes / total) * 100);
              return (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => vote(index)}
                  className={`relative h-8 w-full overflow-hidden rounded border text-left ${voted === index ? 'border-tw-purple' : 'border-tw-border hover:border-tw-muted'}`}
                >
                  <span className="absolute inset-y-0 left-0 bg-tw-purple/30 transition-all duration-500" style={{ width: `${percent}%` }} />
                  <span className="relative flex items-center justify-between px-2.5 text-xs font-semibold text-tw-text">
                    <span>{option.label}</span>
                    <span className="text-tw-muted">{percent}%</span>
                  </span>
                </button>
              );
            })}
          </div>
          {!user && !localStudio && <p className="mt-2 text-[11px] text-tw-muted">Log in to vote.</p>}
        </div>
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [poll, voted, studioShow, user, localStudio, total, pollOpen],
  );

  const saveLocalFollow = (id: string, follow: boolean) => {
    const saved = new Set(readFollows());
    if (follow) saved.add(id);
    else saved.delete(id);
    writeFollows([...saved]);
  };

  const onToggleFollow = async () => {
    const before = following;
    const next = !before;
    const applyLocal = (value: boolean) => {
      const saved = new Set(readFollows());
      if (value) saved.add(station.id);
      else saved.delete(station.id);
      writeFollows([...saved]);
      setFollowing(value);
      setStats((current) => (current ? { ...current, following: value } : current));
    };
    if (!user) {
      if (!interact()) return;
      toggleFollow(station.id);
      setFollowing(next);
      setStats((current) => (current ? { ...current, following: next } : current));
      showToast(next ? 'Following. You will see this station in Following.' : 'Unfollowed.', {
        action: { label: 'Undo', run: () => applyLocal(before) },
      });
      return;
    }
    setFollowing(next);
    saveLocalFollow(station.id, next);
    const undo = () => {
      setFollowing(before);
      saveLocalFollow(station.id, before);
      showToast(before ? 'Following again.' : 'Unfollowed.');
      void followStation(station.id, before)
        .then((result) => {
          setFollowing(result.following);
          saveLocalFollow(station.id, result.following);
          setStats((current) => (current ? { ...current, followers: result.followers, following: result.following } : current));
        })
        .catch(() => undefined);
    };
    showToast(next ? 'Following. You will see this station in Following.' : 'Unfollowed.', {
      action: { label: 'Undo', run: undo },
    });
    try {
      const result = await followStation(station.id, next);
      setFollowing(result.following);
      saveLocalFollow(station.id, result.following);
      setStats((current) => (current ? { ...current, followers: result.followers, following: result.following } : current));
    } catch (e) {
      setFollowing(before);
      saveLocalFollow(station.id, before);
      showToast(e instanceof Error ? e.message : 'Could not save follow. Try again.', { tone: 'error' });
    }
  };

  const onRateShow = async (rating: number) => {
    if (!user) {
      onNeedSignIn();
      return;
    }
    if (ratingBusy) return;
    setRatingBusy(true);
    try {
      const result = await rateStation(station.id, rating);
      setStats((current) => (current ? { ...current, rating: result.rating } : current));
      flashBetaToast(`Rated ${rating} out of 5. Thanks!`);
    } catch (e) {
      flashBetaToast(e instanceof Error ? e.message : 'Could not save your rating. Try again.');
    } finally {
      setRatingBusy(false);
    }
  };

  const sendTip = () => {
    if (!interact()) return;
    flashBetaToast(localBeta ? 'Tip sent (test only, no payment, not saved).' : 'Tips are not turned on for this station yet. Try sharing it instead.');
  };

  const showTab = (id: Tab) => {
    if (id === 'COHOSTS') return isOwner;
    const shown = station.shown;
    if (!shown) return true;
    if (id === 'CHAT') return shown.chat;
    if (id === 'ABOUT') return shown.about;
    if (id === 'SCHEDULE') return shown.schedule;
    return true;
  };

  const allTabs: { id: Tab; label: string; hideOnDesktop?: boolean; dot?: boolean }[] = [
    { id: 'CHAT', label: 'Chat', hideOnDesktop: true },
    { id: 'LIVE', label: SHOW_TERMS.show, dot: studioShow },
    { id: 'ABOUT', label: 'About' },
    { id: 'SCHEDULE', label: 'Schedule' },
    ...(isOwner ? [{ id: 'COHOSTS' as Tab, label: 'Team' }] : []),
  ];
  // Chat lives in the right rail on tablets and desktops; phones use the Chat tab.
  const tabs = allTabs.filter((item) => showTab(item.id));

  const activeTab = tabs.some((item) => item.id === tab) ? tab : (tabs[0]?.id ?? 'LIVE');
  const tabGlide = useGlide<HTMLDivElement>(activeTab, 'underline');
  const crewPeople = [
    { id: 'host', name: station.onAirName || station.driverName || station.host || station.name, role: station.driverRole || 'Host' },
    ...(station.deckAHolderName ? [{ id: 'deck-a', name: station.deckAHolderName, role: 'Deck A' }] : []),
    ...(station.deckBHolderName ? [{ id: 'deck-b', name: station.deckBHolderName, role: 'Deck B' }] : []),
    ...(station.onAirName && station.host && station.onAirName !== station.host
      ? [{ id: 'owner', name: station.host, role: 'Owner' }]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-tw-bg md:flex-row">
      <div className="tw-scroll flex min-h-0 min-w-0 flex-1 flex-col md:overflow-y-auto">
        <div className="shrink-0 bg-black">
          <div className="group relative aspect-video w-full overflow-hidden bg-black lg:max-h-[66vh]">
            {streamUrl && listenerOnAir && !nativePlayer && (
              <audio
                ref={audioRef}
                src={streamUrl}
                preload="none"
                playsInline
                onPlaying={() => {
                  webWantPlayRef.current = true;
                  webInterruptedRef.current = false;
                  webRetryRef.current = 0;
                  clearWebRetry();
                  setListen((s) => nextListenState(s, { type: 'playing' }));
                  setLockScreenPlaybackState('playing');
                }}
                onWaiting={() => setListen((s) => nextListenState(s, { type: 'waiting' }))}
                onStalled={() => setListen((s) => nextListenState(s, { type: 'waiting' }))}
                onEnded={() => {
                  if (webWantPlayRef.current) {
                    scheduleWebReconnect();
                    return;
                  }
                  webInterruptedRef.current = false;
                  setListen((s) => nextListenState(s, { type: 'ended' }));
                  setLockScreenPlaybackState('paused');
                }}
                onPause={handleWebAudioPause}
                onError={() => {
                  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                    setListen({ phase: 'offline' });
                    if (webWantPlayRef.current) scheduleWebReconnect();
                    return;
                  }
                  if (webWantPlayRef.current && listenerOnAir) {
                    scheduleWebReconnect();
                    return;
                  }
                  webInterruptedRef.current = false;
                  const mediaError = audioRef.current?.error;
                  setListen((s) => nextListenState(s, { type: 'error', code: mediaError?.code ?? null, message: mediaError?.message }));
                  setLockScreenPlaybackState('paused');
                }}
              />
            )}
            {listenerOnAir && station.visualUrl && !visualBroken && (station.visualType || '').startsWith('video/') ? (
              <video
                key={station.visualUrl}
                src={station.visualUrl}
                className="absolute inset-0 h-full w-full object-cover"
                style={{ viewTransitionName: STATION_HERO_VT }}
                autoPlay
                loop
                muted
                playsInline
                onError={() => setVisualBroken(true)}
              />
            ) : listenerOnAir && station.visualUrl && !visualBroken ? (
              <img
                key={station.visualUrl}
                src={station.visualUrl}
                alt={`${station.name} live visual`}
                className="absolute inset-0 h-full w-full object-contain bg-black"
                style={{ viewTransitionName: STATION_HERO_VT }}
                draggable={false}
                onError={() => setVisualBroken(true)}
              />
            ) : (
              <img src={station.artworkUrl || stationThumb(station.name)} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ viewTransitionName: STATION_HERO_VT }} draggable={false} />
            )}
            {closed && <div className="absolute inset-0 grid place-items-center bg-black/75 text-sm font-bold uppercase tracking-wide text-white">{BROADCAST.closedForDay}</div>}
            <div className="absolute inset-0 bg-black/35" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 opacity-80">
              <AudioVisualizer isActive={isPlaying} barCount={48} color="#8fae7b" />
            </div>
            <LiveReactions
              signedIn={Boolean(user) || localStudio}
              onNeedSignIn={onNeedSignIn}
              onReact={(emoji) => send(emoji, false)}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />

            <div className="absolute left-3 top-3 flex flex-wrap items-center gap-2">
              <span
                key={listenerOnAir ? 'live' : preStream ? 'pre' : 'off'}
                className={`freq-badge-pop rounded-full px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${listenerOnAir ? 'freq-live-badge' : preStream ? 'bg-freq-electric text-black' : 'bg-black/70 text-tw-muted'}`}
              >
                {listenerOnAir ? BROADCAST.onAir : preStream ? BROADCAST.preStream : BROADCAST.offAirChannel}
              </span>
              <span className="flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                {listenerOnAir ? <i className="freq-live-dot" /> : <Headphones className="h-3.5 w-3.5" aria-hidden="true" />}
                <RollingNumber value={compact(station.listeners)} ariaLabel={`${compact(station.listeners)} listening`} /> listening
              </span>
              {(listenerOnAir || station.teamLive) && (
                <span className="max-w-[70vw] truncate rounded-full border border-freq-neon/40 bg-black/75 px-2.5 py-1 text-xs font-bold text-[#dbe6d3] backdrop-blur" title="Who is on air right now">
                  On air: {station.onAirName || station.driverName || station.name}
                </span>
              )}
              {listenerOnAir && (station.deckAHolderName || station.deckBHolderName) && (
                <span className="rounded-full border border-tw-border bg-black/75 px-2.5 py-1 text-[11px] font-bold text-tw-text backdrop-blur">
                  {station.deckAHolderName ? `Deck A: ${station.deckAHolderName}` : 'Deck A: open'}
                  {' · '}
                  {station.deckBHolderName ? `Deck B: ${station.deckBHolderName}` : 'Deck B: open'}
                </span>
              )}
              {listenerOnAir && (() => {
                const driverName = (station.driverName || station.host || station.onAirName || station.name || '').trim();
                const driverRole = station.driverRole === 'cohost' || station.driverRole === 'producer' ? station.driverRole : 'owner';
                return (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-freq-neon/40 bg-black/75 px-2.5 py-1 text-xs font-bold text-[#dbe6d3] backdrop-blur" title="Who is currently driving the station">
                    Driving: {driverName}
                    <span className="rounded border border-tw-border/70 px-1 text-[9px] font-semibold uppercase tracking-wide text-tw-muted">{cohostRoleLabel(driverRole)}</span>
                  </span>
                );
              })()}
            </div>
            <button
              type="button"
              onClick={handlePrimaryPlay}
              aria-label={listen.phase === 'reconnecting' || listen.phase === 'offline' || listen.phase === 'error' ? 'Retry' : isActive ? 'Pause' : listen.phase === 'connecting' || listen.phase === 'buffering' ? 'Loading' : 'Play'}
              className={`freq-orb absolute inset-0 m-auto grid h-16 w-16 place-items-center rounded-full shadow-xl transition hover:scale-105 ${isPlaying ? 'opacity-0 group-hover:opacity-100' : ''}`}
            >
              {isActive && !isPlaying && listen.phase !== 'reconnecting' && listen.phase !== 'offline' ? (
                <span className="h-7 w-7 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : isActive ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : (nativePlayer && nativeState.buffering) || listen.phase === 'connecting' || listen.phase === 'buffering' ? (
                <span className="h-7 w-7 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <Play className="ml-1 h-7 w-7 fill-current" />
              )}
            </button>

            <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-3 pb-2.5 pt-8">
              <button type="button" onClick={handlePrimaryPlay} className="grid h-11 w-11 place-items-center rounded-full text-white hover:bg-white/15" aria-label={listen.phase === 'reconnecting' || listen.phase === 'offline' || listen.phase === 'error' ? 'Retry' : isActive ? 'Pause' : 'Play'}>
                {isActive ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
              </button>
              <button type="button" onClick={() => setMuted((m) => !m)} className="grid h-11 w-11 place-items-center rounded-full text-white hover:bg-white/15" aria-label={muted ? 'Unmute' : 'Mute'}>
                {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={muted ? 0 : volume}
                onChange={(event) => {
                  setMuted(false);
                  setVolume(Number(event.target.value));
                }}
                aria-label="Volume"
                className="hidden h-1 w-24 cursor-pointer appearance-none rounded-full bg-white/30 accent-white sm:block"
              />
              {bundled && (
                <button
                  type="button"
                  onClick={openNowPlaying}
                  className="ml-auto grid h-11 w-11 place-items-center rounded-full text-white hover:bg-white/15"
                  aria-label="Open full screen now playing"
                >
                  <Maximize2 className="h-5 w-5" />
                </button>
              )}
              <span className="ml-auto flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white">
                {listenerOnAir ? (
                  <>
                    <i className="h-2 w-2 rounded-full bg-tw-live" /> {BROADCAST.onAir}
                  </>
                ) : (
                  preStream ? BROADCAST.preStream : BROADCAST.offAirChannel
                )}
              </span>
            </div>
          </div>
          {(listen.phase !== 'idle' || (nativePlayer && nativeState.buffering) || (streamUrl && !isPlaying)) && (
            <div
              className={`flex items-center gap-2 px-3 py-1.5 text-xs ${
                listen.phase === 'error' ? 'bg-tw-live/15 text-[#d6bcbc]' : listen.phase === 'live' ? 'bg-tw-card text-[#6e8a5e]' : 'bg-tw-card text-tw-muted'
              }`}
            >
              <p role={listen.phase === 'error' ? 'alert' : 'status'} className="min-w-0 flex-1 truncate">
                {listen.phase !== 'idle'
                  ? `${connectionLabel(listen.phase)}: ${listenStatusText(listen)}`
                  : nativePlayer && nativeState.buffering
                    ? listenStatusText({ phase: 'connecting' })
                    : preStream
                      ? CATALOG.noAudioUntilOnAir
                      : streamUrl
                        ? 'Press play to hear this station.'
                        : listenerOnAir
                          ? 'The stream link is not ready yet. Try again in a moment.'
                          : CATALOG.noAudioProducerMustGoOnAir}
              </p>
              {bundled && (listen.phase === 'reconnecting' || listen.phase === 'offline' || listen.phase === 'error') && (
                <button
                  type="button"
                  onClick={retryPlayback}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full border border-freq-neon/50 bg-freq-neon/10 px-3 text-[11px] font-bold text-freq-neon"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Retry
                </button>
              )}
            </div>
          )}
          {listenerOnAir && station.studioWindowClosed && station.studioOnline && (
            <div className="border-t border-freq-neon/25 bg-freq-neon/10 px-3 py-1.5 text-xs font-semibold text-freq-neon">
              Owner Studio window is closed. The show is still on air in the background while a co-host runs it.
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 pb-2 pt-3 sm:px-4 sm:pb-3 sm:pt-4 md:gap-x-5 md:px-5 md:py-4 lg:items-center lg:gap-6 lg:px-7 lg:py-5">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3 md:items-center md:gap-4">
            {bundled && onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back"
                className="grid h-11 w-11 shrink-0 place-items-center self-center rounded-full border border-white/10 bg-black/40 text-white active:bg-white/10"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <img src={station.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-tw-live ring-offset-2 ring-offset-tw-bg sm:h-14 sm:w-14 lg:h-16 lg:w-16" />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-6 text-tw-text md:text-xl lg:text-2xl lg:font-black lg:tracking-tight">{station.name}</h1>
              <p className="truncate text-sm font-semibold leading-5 text-tw-text lg:text-[15px]">{station.currentTrack ? `Now playing: ${station.currentTrack}` : station.description || (station.showTitle ? `On air: ${station.showTitle}` : 'Live radio station on FREQ.')}</p>
              {station.showTitle && station.currentTrack && (
                <p className="truncate text-xs font-semibold leading-5 text-freq-neon">On air: {station.showTitle}</p>
              )}
              {station.controllerActivity && (
                <p className="truncate text-xs font-bold leading-5 text-freq-neon">Studio live: {station.controllerActivity}</p>
              )}
              <p className="hidden truncate text-[13px] leading-5 text-tw-muted sm:block">
                {onOpenDj && station.host ? (
                  <button type="button" onClick={() => onOpenDj(station)} className="font-semibold text-freq-neon hover:underline">@{station.host}</button>
                ) : `@${station.host}`}
              </p>
              {station.crew && <p className="hidden truncate text-[13px] leading-5 text-tw-muted sm:block">{station.crew}</p>}
              {(listenerOnAir || station.teamLive) && (
                <AvatarFan className="mt-2" label="On air crew" people={crewPeople} max={4} />
              )}
              <div className="mt-1.5 hidden flex-wrap gap-1.5 sm:flex">
                {station.genre.split('/').map((tag) => (
                  <span key={tag} className="rounded-full bg-tw-border px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{tag.trim()}</span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={following}
              onClick={() => {
                setHeartPop((value) => value + 1);
                void onToggleFollow();
              }}
              className={`flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition ${following ? 'border border-freq-neon/60 bg-freq-neon/10 text-freq-neon' : 'bg-tw-purple text-black hover:bg-tw-purple-hover'}`}
            >
              <Heart key={heartPop} className={`freq-heart-pop h-4 w-4 ${following ? 'fill-current text-freq-live' : ''}`} />
              {following ? 'Following' : 'Follow'}
              {typeof stats?.followers === 'number' && <span className="font-mono text-xs opacity-80">{stats.followers}</span>}
            </button>
            <button
              type="button"
              onClick={sendTip}
              aria-label="Send a tip"
              title="Send a tip"
              className="flex h-11 items-center gap-1.5 rounded-md bg-tw-border px-2.5 text-sm font-semibold text-tw-text hover:bg-tw-hover sm:px-3"
            >
              <DollarSign className="h-4 w-4" /> <span className="hidden sm:inline">Tip</span>
            </button>
            <ShareSheet stationId={station.id} title={`${station.name} on FREQ`} text={`Listen to ${station.name} live on FREQ`} />
          </div>
        </div>

        {UUID_RE.test(station.id) && (
          <SongRequestsPanel
            stationId={station.id}
            live={listenerOnAir}
            signedIn={Boolean(user)}
            onNeedSignIn={onNeedSignIn}
          />
        )}

        <div
          ref={tabGlide.ref}
          className="tw-scroll relative flex shrink-0 overflow-x-auto border-b border-tw-border px-2 md:gap-1 md:px-4 lg:gap-1 lg:px-6"
          role="tablist"
          aria-label="Station sections"
        >
          <span aria-hidden="true" className="freq-glide freq-glide-underline" style={tabGlide.style} data-ready={tabGlide.ready} />
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              data-glide-active={activeTab === item.id}
              onClick={() => setTab(item.id)}
              className={`relative z-10 whitespace-nowrap px-4 py-3 text-sm font-semibold ${item.hideOnDesktop ? 'md:hidden' : ''} ${
                activeTab === item.id ? 'text-tw-purple-l' : 'text-tw-muted hover:text-tw-text'
              }`}
            >
              {item.label}
              {item.dot && <i className="absolute right-2 top-2.5 h-2 w-2 rounded-full bg-tw-live" />}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto md:flex-none md:overflow-visible md:pb-8">
          {activeTab === 'CHAT' && (
            <div className="h-full md:hidden">
              <ChatPanel messages={displayMessages} user={user} onSend={send} onNeedSignIn={onNeedSignIn} pinned={pollCard} className="h-full" compact guestChat={localStudio && !cloudChat} error={chatError} />
            </div>
          )}

          <div className={activeTab === 'LIVE' ? '' : 'hidden'}>
            {listenerOnAir && (station.currentTrack || station.controllerActivity) && (
              <div className="mx-auto max-w-2xl px-6 pt-6">
                <div className="freq-glass rounded-2xl p-4">
                  <p className="text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Studio live</p>
                  {station.currentTrack && <p className="mt-1 text-base font-bold text-white">Now playing: {station.currentTrack}</p>}
                  {station.controllerActivity && <p className="mt-1 text-sm text-tw-text">On the decks: {station.controllerActivity}</p>}
                </div>
              </div>
            )}
            <LiveShow key={liveResetKey} onAvailability={setStudioShow} onNeedSignIn={onNeedSignIn} signedIn={Boolean(user) || localStudio} />
            {(listenerOnAir || station.teamLive) && (
              <div className="mx-auto max-w-2xl px-4 pt-4 md:px-6">
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-freq-neon/35 bg-tw-card px-4 py-3">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">On air</span>
                  <span className="text-sm font-bold text-white">{station.onAirName || station.driverName || station.name}</span>
                  {station.deckAHolderName && (
                    <span className="rounded-full border border-tw-border px-2 py-0.5 text-[11px] text-tw-text">Deck A: {station.deckAHolderName}</span>
                  )}
                  {station.deckBHolderName && (
                    <span className="rounded-full border border-tw-border px-2 py-0.5 text-[11px] text-tw-text">Deck B: {station.deckBHolderName}</span>
                  )}
                </div>
              </div>
            )}
            <div className="mx-auto max-w-2xl px-4 pb-6 pt-4 md:px-6">
              <SongRequestBoard
                stationId={station.id}
                signedIn={Boolean(user)}
                onNeedSignIn={onNeedSignIn}
                hideWhenOff
              />
            </div>
            {!studioShow && (station.showTitle || station.showDescription) && (
              <div className="mx-auto max-w-2xl px-6 py-8">
                <p className="text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">On air</p>
                <h3 className="mt-1 text-xl font-black text-white">{station.showTitle || station.name}</h3>
                {station.showDescription && <p className="mt-2 text-sm leading-relaxed text-tw-text">{station.showDescription}</p>}
                <p className="mt-3 text-sm text-tw-muted">
                  {listenerOnAir ? 'Press play above to listen.' : 'This show is not on air right now.'}
                </p>
              </div>
            )}
            {!studioShow && !station.showTitle && !station.showDescription && (
              <div className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
                <span className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-tw-side">
                  <Users className="h-7 w-7 text-tw-purple-l" />
                </span>
                <h3 className="text-lg font-bold text-tw-text">
                  {listenerOnAir ? 'No show notes yet' : preStream ? 'The host is getting ready' : 'This station is off air'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-tw-muted">
                  {listenerOnAir
                    ? 'The station is live. Press play above to listen, then join the chat.'
                    : preStream
                      ? CATALOG.noAudioUntilOnAir
                      : 'Check back later, or follow this station to see it first in Following.'}
                </p>
              </div>
            )}
          </div>

          {activeTab === 'ABOUT' && (
            <div className="space-y-5 p-4 md:space-y-5 md:p-5 lg:space-y-6 lg:p-7">
              <div className="freq-glass rounded-2xl p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-8 lg:rounded-3xl lg:p-7">
                <div>
                  <p className="mb-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">Station</p>
                  <h2 className="text-base font-black text-white md:text-lg lg:text-2xl lg:tracking-tight">About {station.name}</h2>
                  <p className="mt-1 text-sm text-tw-muted">{compact(station.listeners)} listeners tuned in</p>
                </div>
                <div>
                  <p className="mt-3 text-sm leading-relaxed text-tw-text lg:mt-0 lg:text-[15px]">
                    {station.description || 'This station has not added a description yet.'}
                  </p>
                  {station.crew && <p className="mt-3 text-sm leading-relaxed text-tw-muted">{station.crew}</p>}
                </div>
              </div>
              <StudioBreakdownPanel
                station={station}
                stats={stats}
                listenerOnAir={listenerOnAir}
                following={following}
                ratingBusy={ratingBusy}
                onRate={(rating) => void onRateShow(rating)}
                onToggleFollow={() => void onToggleFollow()}
              />
            </div>
          )}

          {activeTab === 'ABOUT' && (
            <div className="mx-auto max-w-6xl px-4 pb-8 md:px-6">
              <StationStatsPanel stationId={station.id} title={`${station.name} listening stats`} />
            </div>
          )}

          {activeTab === 'COHOSTS' && isOwner && (
            <div className="mx-auto max-w-6xl space-y-4 px-4 pb-8 pt-4 md:px-6">
              <ChannelTeamPanel stationId={station.id} channelName={station.name} />
              <HostSongRequests stationId={station.id} />
              <GlideDetails className="rounded-lg border border-tw-border bg-tw-card px-3 py-2" summary="Co-host invite links (older flow)">
                <div className="mt-3">
                  <StationOwnerCohosts stationId={station.id} />
                </div>
              </GlideDetails>
            </div>
          )}

          {activeTab === 'SCHEDULE' && (
            <div className="mx-auto flex max-w-md flex-col items-center px-6 py-12 text-center">
              <span className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-tw-side">
                <Calendar className="h-7 w-7 text-tw-purple-l" />
              </span>
              <h3 className="text-lg font-bold text-tw-text">No schedule posted yet</h3>
              <p className="mt-2 text-sm leading-relaxed text-tw-muted">
                Follow this station and it will show up first in Following when it goes on air.
              </p>
              <button
                type="button"
                onClick={() => {
                  setHeartPop((value) => value + 1);
                  void onToggleFollow();
                }}
                aria-pressed={following}
                className={`mt-4 flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition ${following ? 'border border-freq-neon/60 bg-freq-neon/10 text-freq-neon' : 'bg-tw-purple text-black hover:bg-tw-purple-hover'}`}
              >
                <Heart key={heartPop} className={`freq-heart-pop h-4 w-4 ${following ? 'fill-current text-freq-live' : ''}`} />
                {following ? 'Following' : 'Follow station'}
              </button>
            </div>
          )}
        </div>
      </div>

      {station.shown?.chat !== false && (
      <aside className="hidden h-full w-[250px] shrink-0 border-l border-black md:flex lg:w-[300px] xl:w-[340px]">
        <ChatPanel messages={displayMessages} user={user} onSend={send} onNeedSignIn={onNeedSignIn} pinned={pollCard} className="w-full" guestChat={localStudio && !cloudChat} error={chatError} />
      </aside>
      )}
      {nowPlayingOpen && (
        <NowPlayingScreen
          station={station}
          listen={listen}
          isPlaying={isPlaying}
          volume={volume}
          muted={muted}
          following={following}
          onClose={closeNowPlaying}
          onOpenStation={closeNowPlaying}
          onTogglePlay={handlePrimaryPlay}
          onRetry={retryPlayback}
          onVolume={(value) => {
            setMuted(false);
            setVolume(value);
          }}
          onToggleMute={() => setMuted((value) => !value)}
          onToggleFollow={() => void onToggleFollow()}
          onSendToChat={() => {
            closeNowPlaying();
            if (typeof window !== 'undefined' && window.innerWidth < 768) setTab('CHAT');
          }}
        />
      )}
    </div>
  );
};

export default StationListenerView;
