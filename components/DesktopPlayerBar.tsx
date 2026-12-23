import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import type { Station } from '../types';
import { stationThumb } from '../lib/stationArt';
import { compact } from '../lib/format';
import { getStoredHost, isLocalStudioSession } from '../lib/hostBase';
import { useListenerPresence, withListenerParam } from '../services/presence';
import { describePlayError, localStreamUrl, resolveStreamUrl } from '../shared/listenState';
import { BROADCAST } from '../shared/broadcastLanguage';
import ShareSheet from './ShareSheet';

interface DesktopPlayerBarProps {
  station: Station | null;
  onOpen: (station: Station) => void;
  onBrowse?: () => void;
}

/** Compact desktop player that sits at the bottom of the console while browsing. */
const DesktopPlayerBar: React.FC<DesktopPlayerBarProps> = ({ station, onOpen, onBrowse }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [error, setError] = useState('');

  const host = typeof window !== 'undefined' ? getStoredHost() : '';
  const streamContext = { origin: typeof window !== 'undefined' ? window.location.origin : '', localSession: isLocalStudioSession(), localHost: host };
  const streamUrl = withListenerParam(
    resolveStreamUrl(station?.listenUrl, streamContext) || resolveStreamUrl(localStreamUrl(streamContext), streamContext),
  );
  const onAir = Boolean(station && (station.isLive || station.phase === 'on-air'));
  useListenerPresence(station, playing && onAir);

  useEffect(() => {
    setPlaying(false);
    setError('');
    audioRef.current?.pause();
  }, [station?.id]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
      audioRef.current.muted = muted;
    }
  }, [volume, muted]);

  const toggle = () => {
    if (!station) return;
    if (station.phase === 'day-closed') {
      setError('This station is closed for the day.');
      return;
    }
    const audio = audioRef.current;
    if (playing) {
      audio?.pause();
      setPlaying(false);
      return;
    }
    if (!onAir || !streamUrl || !audio) {
      setError(onAir ? 'No stream link yet.' : 'This station is off air right now.');
      return;
    }
    setError('');
    void audio
      .play()
      .then(() => setPlaying(true))
      .catch((err: { name?: string; message?: string }) => {
        setPlaying(false);
        setError(describePlayError(err));
      });
  };

  if (!station) {
    return (
      <div className="desktop-player hidden lg:flex">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-freq-neon">
            <Play className="ml-0.5 h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-freq-neon">FREQ console</p>
            <p className="truncate text-sm font-bold text-white">No station on air yet. Find a station to listen.</p>
          </div>
          {onBrowse && (
            <button
              type="button"
              onClick={onBrowse}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-bold text-white transition hover:border-freq-neon"
            >
              Browse stations <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="desktop-player hidden lg:flex">
      {streamUrl && onAir && <audio ref={audioRef} src={streamUrl} preload="none" onEnded={() => setPlaying(false)} />}
      <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : `Play ${station.name}`} className="freq-orb grid h-12 w-12 shrink-0 place-items-center rounded-full">
        {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
      </button>
      <img src={stationThumb(station.name)} alt="" className="hidden h-11 w-[74px] shrink-0 rounded-lg object-cover xl:block" draggable={false} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-extrabold text-white">{station.name}</p>
          {onAir ? (
            <span className="freq-live-badge shrink-0"><i className="h-1.5 w-1.5 rounded-full bg-white" /> {BROADCAST.onAir}</span>
          ) : (
            <span className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-tw-muted">{BROADCAST.offAir}</span>
          )}
        </div>
        <p className="truncate text-xs text-tw-muted">
          {station.currentTrack ? `Now playing: ${station.currentTrack}` : `@${station.host}${station.genre ? ` · ${station.genre}` : ''}`}
          {onAir ? ` · ${compact(station.listeners)} listening` : ''}
          {error ? ` · ${error}` : ''}
        </p>
      </div>
      <div className="freq-eq hidden xl:flex" aria-hidden="true">
        {Array.from({ length: 12 }).map((_, index) => (
          <span key={index} style={{ animationDelay: `${(index % 6) * 0.12}s`, animationPlayState: playing ? 'running' : 'paused', opacity: playing ? 1 : 0.35 }} />
        ))}
      </div>
      <button type="button" onClick={() => setMuted((m) => !m)} className="rounded-lg p-2 text-tw-muted transition hover:bg-white/5 hover:text-white" aria-label={muted ? 'Unmute' : 'Mute'}>
        {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
      <input
        type="range"
        min={0}
        max={100}
        value={muted ? 0 : volume}
        onChange={(event) => { setMuted(false); setVolume(Number(event.target.value)); }}
        aria-label="Volume"
        className="hidden h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/25 accent-freq-neon xl:block"
      />
      <ShareSheet stationId={station.id} title={`${station.name} on FREQ`} text={`Listen to ${station.name} live on FREQ`} compact />
      <button
        type="button"
        onClick={() => onOpen(station)}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-tw-purple px-4 text-xs font-black text-black transition hover:bg-tw-purple-hover"
      >
        Open station <ArrowRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};

export default DesktopPlayerBar;
