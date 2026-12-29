import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  Heart,
  MessageCircle,
  Pause,
  Play,
  RefreshCw,
  Volume2,
  VolumeX,
} from './FreqIcons';
import type { Station } from '../types';
import {
  connectionLabel,
  listenStatusText,
  type ListenState,
} from '../shared/listenState';
import { compact } from '../lib/format';
import ShareSheet from './ShareSheet';
import RollingNumber from './RollingNumber';
import { useFocusStage } from '../lib/focusStage';

interface NowPlayingScreenProps {
  station: Station;
  listen: ListenState;
  isPlaying: boolean;
  volume: number;
  muted: boolean;
  following: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onRetry: () => void;
  onVolume: (value: number) => void;
  onToggleMute: () => void;
  onToggleFollow: () => void;
  onSendToChat: () => void;
  onOpenStation: () => void;
}

const LEVEL_BARS = 14;

const NowPlayingScreen: React.FC<NowPlayingScreenProps> = ({
  station,
  listen,
  isPlaying,
  volume,
  muted,
  following,
  onClose,
  onTogglePlay,
  onRetry,
  onVolume,
  onToggleMute,
  onToggleFollow,
  onSendToChat,
  onOpenStation,
}) => {
  useFocusStage(true);
  const [artBroken, setArtBroken] = useState(false);
  const [heartPop, setHeartPop] = useState(0);
  useEffect(() => setArtBroken(false), [station.artworkUrl, station.id]);

  const track = (station.currentTrack || '').trim();
  const showTitle = (station.showTitle || '').trim();
  const onAir = (station.onAirName || station.host || '').trim();
  const longTrack = track.length > 26;
  const label = connectionLabel(listen.phase);
  const isLive = listen.phase === 'live';
  const isBusy = listen.phase === 'connecting' || listen.phase === 'buffering';
  const isStalled = listen.phase === 'reconnecting' || listen.phase === 'offline' || listen.phase === 'error';
  const canRetry = isStalled || isBusy;
  const initial = (station.name || 'F').trim().slice(0, 1).toUpperCase();
  const listeners = Math.max(0, Number(station.listeners) || 0);
  const art = !artBroken && station.artworkUrl ? station.artworkUrl : '';
  const marqueeDuration = useMemo(() => `${Math.max(9, Math.min(22, track.length * 0.42))}s`, [track]);

  // Android hardware back closes the full-screen player before leaving the station.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="freq-nowplaying fixed inset-0 z-[95] flex flex-col overflow-hidden bg-[#070907] text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Now playing ${station.name}`}
    >
      <div className="np-aura" aria-hidden="true" />
      <header className="np-safe-top relative z-10 flex items-center justify-between px-4 pb-2 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="np-icon-btn"
          aria-label="Close now playing"
        >
          <ChevronDown className="h-6 w-6" />
        </button>
        <div className="flex flex-col items-center">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.28em] text-freq-neon">Now playing</span>
          {listeners > 0 && (
            <span className="mt-0.5 text-[11px] font-semibold text-[#9aa394]">
              <RollingNumber value={compact(listeners)} ariaLabel={`${compact(listeners)} ${listeners === 1 ? 'listener' : 'listeners'}`} /> {listeners === 1 ? 'listener' : 'listeners'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenStation}
          className="np-text-btn"
          aria-label="Open station page"
        >
          Station
        </button>
      </header>

      <div className="np-scroll relative z-10 flex-1 overflow-y-auto px-5 pb-5">
        <div className="mx-auto flex w-full max-w-md flex-col items-center">
          <div className="np-art-wrap mt-3">
            {art ? (
              <img
                src={art}
                alt={`${station.name} artwork`}
                className="np-art"
                draggable={false}
                onError={() => setArtBroken(true)}
              />
            ) : (
              <div className="np-art np-art-fallback" aria-label={`${station.name} artwork`}>
                <span>{initial}</span>
              </div>
            )}
            <div className="np-art-glow" aria-hidden="true" />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {isLive ? (
              <span className="np-badge-live"><i className="freq-live-dot" /> {label}</span>
            ) : canRetry ? (
              <button type="button" onClick={onRetry} className="np-badge-retry" aria-label={`${label}. Tap to retry`}>
                {isBusy ? <span className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {label}
                {!isBusy && <span className="opacity-70">· Tap to retry</span>}
              </button>
            ) : (
              <span className="np-badge-idle">{label}</span>
            )}
            {station.genre && <span className="np-badge-soft">{station.genre.split('/')[0].trim()}</span>}
          </div>

          <h1 className="mt-3 max-w-full truncate text-center text-2xl font-black tracking-tight text-white">
            {station.name}
          </h1>
          {showTitle ? (
            <p className="mt-1 max-w-full truncate text-center text-sm font-semibold text-[#adc899]">
              On air: {showTitle}
            </p>
          ) : onAir ? (
            <p className="mt-1 max-w-full truncate text-center text-sm font-semibold text-[#9aa394]">
              {onAir.startsWith('@') ? onAir : `@${station.host}`}
            </p>
          ) : null}

          <div className="np-level mt-4" aria-hidden="true">
            {Array.from({ length: LEVEL_BARS }).map((_, index) => (
              <span
                key={index}
                className={isPlaying ? 'np-bar is-on' : 'np-bar'}
                style={{ animationDelay: `${(index % 5) * 0.11}s`, animationDuration: `${0.75 + (index % 4) * 0.14}s` }}
              />
            ))}
          </div>

          <div className="mt-4 w-full">
            <p className="text-center text-[10px] font-extrabold uppercase tracking-[0.24em] text-[#6e8a5e]">Now playing</p>
            {track ? (
              longTrack ? (
                <div className="np-marquee mt-1.5" aria-label={`Now playing ${track}`}>
                  <div
                    className={`np-marquee-track ${isPlaying ? 'is-moving' : ''}`}
                    style={{ animationDuration: marqueeDuration }}
                  >
                    <span>{track}</span>
                    <span aria-hidden="true">{track}</span>
                    <span aria-hidden="true">{track}</span>
                    <span aria-hidden="true">{track}</span>
                  </div>
                </div>
              ) : (
                <p className="mt-1.5 truncate text-center text-lg font-bold text-white">{track}</p>
              )
            ) : (
              <p className="mt-1.5 text-center text-base font-semibold text-[#9aa394]">
                {station.isLive ? 'Live stream. The host has not posted a track.' : 'No track posted.'}
              </p>
            )}
          </div>

          <p
            role={listen.phase === 'error' ? 'alert' : 'status'}
            className={`mt-3 min-h-[20px] text-center text-xs font-semibold ${
              listen.phase === 'error' ? 'text-[#e2b7b7]' : listen.phase === 'live' ? 'text-[#9aa394]' : 'text-[#adc899]'
            }`}
          >
            {listen.phase === 'idle' ? 'Press play to hear this station.' : listenStatusText(listen)}
          </p>

          <div className="mt-4 flex w-full items-center justify-center gap-5">
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setHeartPop((value) => value + 1);
                  onToggleFollow();
                }}
                aria-pressed={following}
                aria-label={following ? `Following ${station.name}` : `Like ${station.name}`}
                className={`np-round-btn ${following ? 'is-on' : ''}`}
              >
                <Heart key={heartPop} className={`freq-heart-pop h-5 w-5 ${following ? 'fill-current' : ''}`} />
              </button>
              <span className="text-[11px] font-bold text-[#9aa394]">{following ? 'Liked' : 'Like'}</span>
            </div>
            <button
              type="button"
              onClick={isStalled ? onRetry : onTogglePlay}
              aria-label={isStalled ? 'Retry' : isPlaying ? 'Pause' : isBusy ? 'Connecting' : 'Play'}
              className="np-play-btn"
            >
              {isStalled ? (
                <RefreshCw key="retry" className="freq-icon-swap h-8 w-8" />
              ) : isPlaying ? (
                <Pause key="pause" className="freq-icon-swap h-8 w-8 fill-current" />
              ) : isBusy ? (
                <span key="busy" className="h-8 w-8 animate-spin rounded-full border-[3px] border-black/25 border-t-black" />
              ) : (
                <Play key="play" className="freq-icon-swap ml-1 h-8 w-8 fill-current" />
              )}
            </button>
            <div className="flex flex-col items-center gap-1">
              <button
                type="button"
                onClick={onSendToChat}
                aria-label="Send to chat"
                className="np-round-btn"
              >
                <MessageCircle className="h-5 w-5" />
              </button>
              <span className="text-[11px] font-bold text-[#9aa394]">Chat</span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-4">
            <div className="flex flex-col items-center gap-1">
              <ShareSheet stationId={station.id} title={`${station.name} on FREQ`} text={`Listen to ${station.name} live on FREQ`} />
              <span className="text-[11px] font-bold text-[#9aa394]">Share</span>
            </div>
            {canRetry && (
              <button type="button" onClick={onRetry} className="np-retry-row">
                <RefreshCw className="h-4 w-4" /> Retry now
              </button>
            )}
          </div>

          <div className="np-volume mt-5 w-full">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute' : 'Mute'}
                className="np-icon-btn shrink-0"
              >
                {muted || volume === 0
                  ? <VolumeX key="muted" className="freq-icon-swap h-5 w-5" />
                  : <Volume2 key="sound" className="freq-icon-swap h-5 w-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={muted ? 0 : volume}
                onChange={(event) => onVolume(Number(event.target.value))}
                aria-label="Volume"
                aria-valuetext={`${muted ? 0 : volume} percent`}
                className="np-range flex-1"
              />
              <span className="w-9 shrink-0 text-right font-mono text-xs text-[#9aa394]">{muted ? 0 : volume}%</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default NowPlayingScreen;
