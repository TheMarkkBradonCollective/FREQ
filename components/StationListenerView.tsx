import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart2, Calendar, DollarSign, Heart, Pause, Play, Share2, Users, Volume2, VolumeX } from 'lucide-react';
import type { ChatMessage, Station } from '../types';
import AudioVisualizer from './AudioVisualizer';
import ChatPanel from './ChatPanel';
import LiveShow from './LiveShow';
import { useAuth } from '../context/AuthContext';
import { gateInteraction } from '../lib/interactionGate';
import { LOCAL_NETWORK_STATION_ID } from '../lib/localStation';
import { stationThumb } from '../lib/stationArt';
import { compact } from '../lib/format';
import { getStoredHost, hostAvailable, isLocalStudioSession, saveHost, servedByStudioWifi } from '../lib/hostBase';
import { isBundledListener } from '../lib/clientMode';
import {
  currentNativePlayback,
  listenToNativePlayback,
  nativePlaybackAvailable,
  onNativePlayback,
  pauseInNative,
  playInNative,
} from '../lib/nativePlayback';
import {
  freshLocalBetaPoll,
  isLocalBetaTestMode,
  localBetaWelcomeChat,
  resetEphemeralGuest,
} from '../lib/localBetaSession';
import { BROADCAST, CATALOG, SHOW_TERMS } from '../shared/broadcastLanguage';

const bundled = isBundledListener();

interface StationListenerViewProps {
  station: Station;
  onNeedSignIn: () => void;
}

type Tab = 'CHAT' | 'LIVE' | 'SCHEDULE' | 'VIDEOS' | 'ABOUT';

const SCHEDULE = [
  { day: 'Today', time: '10:00 PM', title: 'Late Night Lo-Fi', active: true },
  { day: 'Wed', time: '9:00 PM', title: 'Guest Mix: DJ Sol', active: false },
  { day: 'Fri', time: '11:00 PM', title: 'Weekend Warmup', active: false },
];

const VIDEOS = [
  { id: 1, title: 'Midnight City Vibes Vol. 4', when: '2 days ago', length: '1:45:00', views: 1240 },
  { id: 2, title: 'Interview with Gunship', when: '5 days ago', length: '55:12', views: 3500 },
  { id: 3, title: 'Analog Dreams Sunday', when: '1 week ago', length: '2:10:41', views: 980 },
  { id: 4, title: 'The Drop that Changed Everything', when: '2 weeks ago', length: '2:30', views: 540 },
];

const USER_COLORS = ['#9147ff', '#00b2ff', '#ff7a1a', '#19d36b', '#ff2f6d', '#ffb800'];

const INITIAL_POLL = {
  question: '',
  options: [] as { label: string; votes: number }[],
};

const StationListenerView: React.FC<StationListenerViewProps> = ({ station, onNeedSignIn }) => {
  const { user } = useAuth();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [host, setHost] = useState(getStoredHost);
  const localStudio = isLocalStudioSession() || Boolean(host);
  const localBeta = isLocalBetaTestMode() || Boolean(host);
  const interact = () => gateInteraction(user, onNeedSignIn, { localStudio });
  const [hostDraft, setHostDraft] = useState('');
  const [editingHost, setEditingHost] = useState(false);
  const streamUrl = station.listenUrl || (host ? `${host}/live.mp3` : hostAvailable() ? `${window.location.origin}/live.mp3` : '');
  const preStream = station.phase === 'pre-stream';
  const closed = station.phase === 'day-closed';
  const listenerOnAir = station.isLive || station.phase === 'on-air';
  const canHear = listenerOnAir || preStream;
  const nativePlayer = useMemo(() => nativePlaybackAvailable(), []);
  const [nativeState, setNativeState] = useState(currentNativePlayback);
  const [isPlaying, setIsPlaying] = useState(false);
  const [listenError, setListenError] = useState('');
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [studioShow, setStudioShow] = useState(false);
  const [tab, setTab] = useState<Tab>(() =>
    typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches ? 'ABOUT' : 'CHAT',
  );
  const [following, setFollowing] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [poll, setPoll] = useState(() => (localBeta ? freshLocalBetaPoll() : INITIAL_POLL));
  const [voted, setVoted] = useState<number | null>(null);
  const [shared, setShared] = useState(false);
  const [betaToast, setBetaToast] = useState('');
  const [liveResetKey, setLiveResetKey] = useState(0);
  const [pollOpen, setPollOpen] = useState(() => typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches);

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
  }, [volume, muted]);

  // Native playback (APK) is the source of truth for play/pause and errors.
  useEffect(() => {
    if (!nativePlayer) return;
    listenToNativePlayback();
    return onNativePlayback(setNativeState);
  }, [nativePlayer]);

  useEffect(() => {
    if (!nativePlayer) return;
    const ownsStation = !nativeState.stationId || nativeState.stationId === station.id;
    setIsPlaying(nativeState.playing && ownsStation);
    if (nativeState.error) setListenError(nativeState.error);
  }, [nativeState, nativePlayer, station.id]);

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

  const togglePlayback = () => {
    if (closed) {
      setListenError(CATALOG.closedForDay);
      return;
    }
    if (preStream) {
      setListenError('');
      setIsPlaying((playing) => !playing);
      return;
    }
    if (nativePlayer) {
      setListenError('');
      if (isPlaying) {
        pauseInNative();
      } else if (!playInNative(station, streamUrl)) {
        setListenError(CATALOG.noAudioProducerMustGoOnAir);
      }
      return;
    }
    const audio = audioRef.current;
    if (!audio || !streamUrl || !listenerOnAir) {
      setListenError('No audio yet.');
      return;
    }
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }
    setListenError('');
    void audio
      .play()
      .then(() => setIsPlaying(true))
      .catch(() => {
        setIsPlaying(false);
        setListenError(CATALOG.noAudioProducerMustGoOnAir);
      });
  };

  const flashBetaToast = (text: string) => {
    setBetaToast(text);
    window.setTimeout(() => setBetaToast(''), 2200);
  };

  const send = (text: string, isRequest: boolean) => {
    if (!user) return;
    const label = user.displayName || user.email || 'Listener';
    const color = USER_COLORS[label.length % USER_COLORS.length];
    const message: ChatMessage = {
      id: `u-${Date.now()}`,
      user: label,
      text,
      timestamp: new Date(),
      color,
      isRequest,
      badges: user.billing.planId === 'pro' ? ['sub'] : undefined,
    };
    setMessages((current) => [...current, message]);
    const root = host || (servedByStudioWifi() ? window.location.origin : '');
    if (!root) return;
    void fetch(`${root}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: label, text, from: 'listener' }),
    }).catch(() => undefined);
  };

  useEffect(() => {
    const root = host || (servedByStudioWifi() ? window.location.origin : '');
    if (!root) return;
    const tick = () => {
      void fetch(`${root}/api/chat`)
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { messages?: { id: string; user: string; text: string; from?: string }[] } | null) => {
          if (!body?.messages) return;
          setMessages(body.messages.map((line) => ({
            id: line.id,
            user: line.user,
            text: line.text,
            timestamp: new Date(),
            isHost: line.from === 'producer',
            color: line.from === 'producer' ? '#ff4ecd' : '#adadb8',
          })));
        })
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, [host]);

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

  const share = () => {
    void navigator.clipboard?.writeText(window.location.href);
    setShared(true);
    setTimeout(() => setShared(false), 1500);
  };

  const showTab = (id: Tab) => {
    const shown = station.shown;
    if (!shown) return true;
    if (id === 'CHAT') return shown.chat;
    if (id === 'ABOUT') return shown.about;
    if (id === 'SCHEDULE') return shown.schedule;
    if (id === 'VIDEOS') return shown.videos;
    return true;
  };

  const allTabs: { id: Tab; label: string; hideOnDesktop?: boolean; dot?: boolean }[] = [
    { id: 'CHAT', label: 'Chat', hideOnDesktop: true },
    { id: 'LIVE', label: SHOW_TERMS.show, dot: studioShow },
    { id: 'ABOUT', label: 'About' },
    { id: 'SCHEDULE', label: 'Schedule' },
    { id: 'VIDEOS', label: 'Videos' },
  ];
  const tabs = allTabs.filter((item) => showTab(item.id));

  const activeTab = tabs.some((item) => item.id === tab) ? tab : (tabs[0]?.id ?? 'LIVE');

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-tw-bg lg:flex-row">
      <div className="tw-scroll flex min-h-0 min-w-0 flex-1 flex-col lg:overflow-y-auto">
        <div className="shrink-0 bg-black">
          <div className="group relative aspect-video w-full overflow-hidden bg-black lg:max-h-[66vh]">
            {streamUrl && listenerOnAir && !nativePlayer && <audio ref={audioRef} src={streamUrl} preload="none" />}
            <img src={stationThumb(station.name)} alt="" className={`absolute inset-0 h-full w-full object-cover ${preStream && station.videoEnabled ? 'freq-preview-fuzz' : ''}`} draggable={false} />
            {preStream && station.videoEnabled && <div className="freq-preview-static" aria-hidden />}
            {closed && <div className="absolute inset-0 grid place-items-center bg-black/75 text-sm font-bold uppercase tracking-wide text-white">{BROADCAST.closedForDay}</div>}
            <div className="absolute inset-0 bg-black/35" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 opacity-70">
              <AudioVisualizer isActive={isPlaying} barCount={48} color="#bf94ff" />
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />

            <div className="absolute left-3 top-3 flex items-center gap-2">
              <span
                className={`rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white ${listenerOnAir ? 'bg-tw-live' : preStream ? 'bg-tw-purple' : 'bg-black/70 text-tw-muted'}`}
              >
                {listenerOnAir ? BROADCAST.onAir : preStream ? BROADCAST.preStream : BROADCAST.offAirChannel}
              </span>
              <span className="flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-xs font-medium text-white">
                <i className="h-2 w-2 rounded-full bg-tw-live" />
                {compact(station.listeners)}
              </span>
            </div>
            {station.premiumStream && (
              <span className="absolute right-3 top-3 rounded bg-tw-purple px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-white">On-air video</span>
            )}

            <button
              type="button"
              onClick={togglePlayback}
              aria-label={isPlaying ? 'Pause' : nativeState.buffering ? 'Loading' : 'Play'}
              className={`absolute inset-0 m-auto grid h-16 w-16 place-items-center rounded-full bg-tw-purple/95 text-white shadow-xl transition hover:scale-105 hover:bg-tw-purple-hover ${isPlaying ? 'opacity-0 group-hover:opacity-100' : ''}`}
            >
              {isPlaying ? (
                <Pause className="h-7 w-7 fill-current" />
              ) : nativePlayer && nativeState.buffering ? (
                <span className="h-7 w-7 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <Play className="ml-1 h-7 w-7 fill-current" />
              )}
            </button>

            <div className="absolute inset-x-0 bottom-0 flex items-center gap-3 px-3 pb-2.5 pt-8">
              <button type="button" onClick={togglePlayback} className="rounded p-1.5 text-white hover:bg-white/15" aria-label={isPlaying ? 'Pause' : 'Play'}>
                {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
              </button>
              <button type="button" onClick={() => setMuted((m) => !m)} className="rounded p-1.5 text-white hover:bg-white/15" aria-label={muted ? 'Unmute' : 'Mute'}>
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
              <span className="ml-auto flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-white">
                {listenerOnAir ? (
                  <>
                    <i className="h-2 w-2 animate-pulse rounded-full bg-tw-live" /> {BROADCAST.onAir}
                  </>
                ) : (
                  preStream ? BROADCAST.preStream : BROADCAST.offAirChannel
                )}
              </span>
            </div>
          </div>
          {bundled && !servedByStudioWifi() && (
            <div className="flex flex-wrap items-center gap-2 bg-tw-card px-3 py-2 text-xs text-tw-muted">
              {host && !editingHost ? (
                <>
                  <i className="h-2 w-2 rounded-full bg-[#19d36b]" />
                  <span>Connected to station <b className="text-tw-text">{host.replace(/^https?:\/\//, '')}</b></span>
                  <button type="button" onClick={() => { setEditingHost(true); setHostDraft(host.replace(/^https?:\/\//, '')); }} className="font-semibold text-tw-purple-l hover:underline">
                    Change
                  </button>
                </>
              ) : (
                <form
                  className="flex w-full items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setHost(saveHost(hostDraft));
                    setEditingHost(false);
                    setListenError('');
                  }}
                >
                  <span className="shrink-0">Station link</span>
                  <input
                    value={hostDraft}
                    onChange={(event) => setHostDraft(event.target.value)}
                    placeholder="192.168.1.10:8787"
                    inputMode="url"
                    autoCapitalize="none"
                    className="h-8 min-w-0 flex-1 rounded border border-tw-border bg-tw-bg px-2 text-tw-text placeholder:text-tw-muted focus:border-tw-purple focus:outline-none"
                  />
                  <button type="submit" className="h-8 shrink-0 rounded bg-tw-purple px-3 font-semibold text-white hover:bg-tw-purple-hover">Connect</button>
                </form>
              )}
            </div>
          )}
          {(listenError || (nativePlayer && nativeState.buffering) || (streamUrl && !isPlaying)) && (
            <p className={`px-3 py-1.5 text-xs ${listenError ? 'bg-tw-live/15 text-[#ff8f8f]' : 'bg-tw-card text-tw-muted'}`}>
              {listenError ||
                (nativePlayer && nativeState.buffering
                  ? 'Tuning in…'
                  : preStream
                    ? CATALOG.noAudioUntilOnAir
                    : 'Press play to hear this station.')}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 px-3 pb-2 pt-3 sm:px-4 sm:pb-3 sm:pt-4">
          <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
            <img src={station.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-tw-live ring-offset-2 ring-offset-tw-bg sm:h-14 sm:w-14" />
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold leading-6 text-tw-text">{station.name}</h1>
              <p className="truncate text-sm font-semibold leading-5 text-tw-text">{station.currentTrack ? `Now playing: ${station.currentTrack}` : station.description}</p>
              <p className="hidden truncate text-[13px] leading-5 text-tw-muted sm:block">@{station.host}</p>
              {station.crew && <p className="hidden truncate text-[13px] leading-5 text-tw-muted sm:block">{station.crew}</p>}
              <div className="mt-1.5 hidden flex-wrap gap-1.5 sm:flex">
                {station.genre.split('/').map((tag) => (
                  <span key={tag} className="rounded-full bg-tw-border px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{tag.trim()}</span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!interact()) return;
                setFollowing((f) => {
                  if (localBeta) flashBetaToast(!f ? 'Following (test only — not saved).' : 'Unfollowed (test only — not saved).');
                  return !f;
                });
              }}
              className={`flex h-9 items-center gap-1.5 rounded-md px-3.5 text-sm font-semibold ${following ? 'bg-tw-border text-tw-text hover:bg-tw-hover' : 'bg-tw-purple text-white hover:bg-tw-purple-hover'}`}
            >
              <Heart className={`h-4 w-4 ${following ? 'fill-current text-tw-live' : ''}`} />
              {following ? 'Following' : 'Follow'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!interact()) return;
                if (localBeta) flashBetaToast('Tip sent (test only — no payment, not saved).');
              }}
              className="flex h-9 items-center gap-1.5 rounded-md bg-tw-border px-2.5 text-sm font-semibold text-tw-text hover:bg-tw-hover sm:px-3"
            >
              <DollarSign className="h-4 w-4" /> <span className="hidden sm:inline">Tip</span>
            </button>
            <button type="button" onClick={share} className="grid h-9 w-9 place-items-center rounded-md bg-tw-border text-tw-text hover:bg-tw-hover" aria-label="Share">
              {shared ? <span className="text-[10px] font-bold">Copied</span> : <Share2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="tw-scroll flex shrink-0 overflow-x-auto border-b border-tw-border px-2">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative whitespace-nowrap px-4 py-3 text-sm font-semibold ${item.hideOnDesktop ? 'lg:hidden' : ''} ${
                activeTab === item.id ? 'text-tw-purple-l' : 'text-tw-muted hover:text-tw-text'
              }`}
            >
              {item.label}
              {item.dot && <i className="absolute right-2 top-2.5 h-2 w-2 rounded-full bg-tw-live" />}
              {activeTab === item.id && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded bg-tw-purple" />}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto lg:flex-none lg:overflow-visible lg:pb-8">
          {activeTab === 'CHAT' && (
            <div className="h-full lg:hidden">
              <ChatPanel messages={messages} user={user} onSend={send} onNeedSignIn={onNeedSignIn} pinned={pollCard} className="h-full" compact guestChat={localStudio} />
            </div>
          )}

          <div className={activeTab === 'LIVE' ? '' : 'hidden'}>
            <LiveShow key={liveResetKey} onAvailability={setStudioShow} onNeedSignIn={onNeedSignIn} signedIn={Boolean(user) || localStudio} />
            {!studioShow && (
              <div className="mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center">
                <span className="mb-3 grid h-14 w-14 place-items-center rounded-full bg-tw-side">
                  <Users className="h-7 w-7 text-tw-purple-l" />
                </span>
                <h3 className="text-lg font-bold text-tw-text">{CATALOG.preStreamStandby}</h3>
              </div>
            )}
          </div>

          {activeTab === 'ABOUT' && (
            <div className="space-y-5 p-4">
              <div className="rounded-lg bg-tw-card p-4">
                <h2 className="text-base font-bold text-tw-text">About {station.name}</h2>
                <p className="mt-1 text-sm text-tw-muted">{compact(station.listeners)} listeners tuned in</p>
                <p className="mt-3 text-sm leading-relaxed text-tw-text">{station.description}</p>
                {station.crew && <p className="mt-3 text-sm leading-relaxed text-tw-muted">{station.crew}</p>}
              </div>
            </div>
          )}

          {activeTab === 'SCHEDULE' && (
            <ul className="space-y-2 p-4">
              {SCHEDULE.map((slot) => (
                <li key={slot.title} className={`flex items-center gap-3 rounded-lg border p-3 ${slot.active ? 'border-tw-purple bg-tw-purple/10' : 'border-tw-border bg-tw-card'}`}>
                  <span className={`grid h-11 w-11 place-items-center rounded-md ${slot.active ? 'bg-tw-purple text-white' : 'bg-tw-border text-tw-muted'}`}>
                    <Calendar className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-tw-text">{slot.title}</p>
                    <p className="text-xs text-tw-muted">{slot.day} · {slot.time}</p>
                  </div>
                  {slot.active && <span className="rounded bg-tw-purple px-2 py-0.5 text-[11px] font-bold uppercase text-white">Next</span>}
                </li>
              ))}
            </ul>
          )}

          {activeTab === 'VIDEOS' && station.clips && (
            <div className="space-y-3 p-4">
              {station.clips.length === 0 && <p className="text-sm text-tw-muted">No clips published for this show yet.</p>}
              {station.clips.map((clip) => (
                <div key={clip.id} className="rounded-lg border border-tw-border bg-tw-card p-4">
                  <p className="font-semibold text-tw-text">{clip.title}</p>
                  {clip.note && <p className="mt-1 text-sm text-tw-muted">{clip.note}</p>}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'VIDEOS' && !station.clips && (
            <div className="grid grid-cols-1 gap-x-4 gap-y-6 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {VIDEOS.map((video) => (
                <button key={video.id} type="button" className="group text-left" onClick={() => interact()}>
                  <div className="relative aspect-video overflow-hidden rounded-md bg-tw-card">
                    <img src={stationThumb(video.title)} alt="" className="h-full w-full object-cover transition group-hover:scale-105" draggable={false} />
                    <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-medium text-white">{video.length}</span>
                  </div>
                  <p className="mt-2 truncate text-sm font-semibold text-tw-text group-hover:text-tw-purple-l">{video.title}</p>
                  <p className="text-xs text-tw-muted">{compact(video.views)} views · {video.when}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {station.shown?.chat !== false && (
      <aside className="hidden h-full w-[340px] shrink-0 border-l border-black lg:flex">
        <ChatPanel messages={messages} user={user} onSend={send} onNeedSignIn={onNeedSignIn} pinned={pollCard} className="w-full" />
      </aside>
      )}
    </div>
  );
};

export default StationListenerView;
