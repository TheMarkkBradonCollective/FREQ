import React, { useEffect, useRef, useState } from 'react';
import { BROADCAST } from '../shared/broadcastLanguage';
import { Station } from '../types';
import { stationThumb } from '../lib/stationArt';
import { viewers } from '../lib/format';
import { prefetchStationPage } from '../lib/prefetch';
import { publicStationShareUrl } from '../shared/publicLinks';
import { showToast } from '../lib/toast';
import { useLongPress } from '../lib/useLongPress';
import { markStationOrigin } from '../lib/viewTransition';

interface StationCardProps {
  station: Station;
  onClick: () => void;
}

const StationCard: React.FC<StationCardProps> = ({ station, onClick }) => {
  const tags = station.genre.split('/').map((tag) => tag.trim()).filter(Boolean);
  const ref = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const longPress = useLongPress(() => setMenuOpen(true));

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = () => setMenuOpen(false);
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const copyLink = async () => {
    const url = publicStationShareUrl(station.id, window.location.origin);
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok && typeof navigator.share === 'function') {
      try { await navigator.share({ title: station.name, text: `Listen to ${station.name} on FREQ`, url }); ok = true; } catch { ok = false; }
    }
    setMenuOpen(false);
    showToast(ok ? 'Station link copied.' : 'Could not copy the link. Open the station and use Share.');
  };

  const tilt = (event: React.MouseEvent<HTMLButtonElement>) => {
    const node = ref.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = node.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    node.style.transform = `perspective(900px) rotateX(${(-py * 6).toFixed(2)}deg) rotateY(${(px * 9).toFixed(2)}deg) translateY(-4px)`;
    node.style.setProperty('--spot-x', `${((px + 0.5) * 100).toFixed(1)}%`);
    node.style.setProperty('--spot-y', `${((py + 0.5) * 100).toFixed(1)}%`);
  };
  const resetTilt = () => {
    if (ref.current) {
      ref.current.style.transform = '';
      ref.current.style.setProperty('--spot-x', '50%');
      ref.current.style.setProperty('--spot-y', '50%');
    }
  };

  return (
    <div className="relative">
      <button
        ref={ref}
        type="button"
        onClick={(event) => {
          if (longPress.consumeClick()) {
            event.preventDefault();
            return;
          }
          markStationOrigin(ref.current);
          onClick();
        }}
        onMouseMove={tilt}
        onMouseLeave={resetTilt}
        onPointerEnter={() => prefetchStationPage(station.id)}
        onFocus={() => prefetchStationPage(station.id)}
        aria-haspopup="menu"
        title="Tap to listen. Press and hold for quick actions."
        className="freq-tilt group block w-full text-left"
        {...longPress.bind}
      >
        <div className="freq-glass overflow-hidden rounded-2xl">
          <div className="relative aspect-video overflow-hidden bg-tw-card">
            <img
              src={station.artworkUrl || stationThumb(station.name)}
              alt=""
              loading="lazy"
              decoding="async"
              data-vt-art
              className={`h-full w-full object-cover transition duration-500 group-hover:scale-105 ${station.isLive ? '' : 'opacity-45 grayscale'}`}
              draggable={false}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
            {station.isLive ? (
              <span className="freq-live-badge absolute left-3 top-3">
                <i className="h-1.5 w-1.5 rounded-full bg-white" /> {BROADCAST.onAir}
              </span>
            ) : station.phase === 'pre-stream' ? (
              <span className="absolute left-3 top-3 rounded-full bg-freq-electric px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-black">
                {BROADCAST.preStream}
              </span>
            ) : (
              <span className="absolute left-3 top-3 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-tw-muted">
                {BROADCAST.offAirChannel}
              </span>
            )}
            {station.isLive && (
              <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
                <i className="freq-live-dot" />
                {viewers(station.listeners)}
              </span>
            )}
            <span className="absolute bottom-3 right-3 grid h-9 w-9 place-items-center rounded-full freq-orb text-black transition duration-300 group-hover:scale-110" aria-hidden="true">
              <svg viewBox="0 0 24 24" className="ml-0.5 h-4 w-4 fill-current"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </div>
          <div className="flex gap-3 p-3.5">
            <img src={station.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-freq-neon/60" draggable={false} />
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-sm font-bold leading-5 text-white group-hover:text-freq-neon">
                {station.name}
              </h3>
              <p className="truncate text-[12.5px] leading-5 text-tw-muted">
                @{station.host}{station.isLive && station.currentTrack ? ` · ${station.currentTrack}` : station.description ? ` · ${station.description}` : ''}
              </p>
              {tags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10.5px] font-semibold text-tw-muted">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </button>
      {menuOpen && (
        <div
          role="menu"
          aria-label={`Quick actions for ${station.name}`}
          className="freq-quick-menu"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="freq-quick-item"
            onClick={() => { setMenuOpen(false); markStationOrigin(ref.current); onClick(); }}
          >
            Listen now
          </button>
          <button type="button" role="menuitem" className="freq-quick-item" onClick={() => void copyLink()}>
            Copy station link
          </button>
        </div>
      )}
    </div>
  );
};

export default StationCard;
