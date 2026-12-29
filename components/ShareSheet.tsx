import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2, Smartphone, X } from './FreqIcons';
import { publicStationShareUrl } from '../shared/publicLinks';
import { useFocusStage } from '../lib/focusStage';

interface ShareSheetProps {
  stationId?: string;
  title: string;
  text?: string;
  className?: string;
  compact?: boolean;
  /** Plain-words heading inside the sheet. */
  kind?: 'station' | 'clip';
}

/** Builds a shareable station link that always works from the public site. */
export function stationShareUrl(stationId?: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : null;
  return publicStationShareUrl(stationId, origin);
}

function legacyCopy(text: string): boolean {
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

const ShareSheet: React.FC<ShareSheetProps> = ({ stationId, title, text, className = '', compact = false, kind = 'station' }) => {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useFocusStage(open);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | null>(null);
  const copyTimer = useRef<number | null>(null);
  const drag = useRef({ active: false, startY: 0, dy: 0 });
  const link = stationShareUrl(stationId);
  const shareText = text || `Listen to ${title} live on FREQ`;
  const encoded = encodeURIComponent(link);
  const encodedText = encodeURIComponent(`${shareText} ${link}`);
  const heading = kind === 'clip' ? 'Share this clip' : 'Share station';
  const canUseDeviceShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const closeSheet = useCallback(() => {
    if (!open) return;
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      trigger.current?.focus();
    }, 140);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) closeSheet();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSheet();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    const focusTimer = window.setTimeout(() => copyButton.current?.focus(), 40);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(focusTimer);
    };
  }, [open, closeSheet]);

  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
  }, []);

  const toggle = () => {
    if (open) {
      closeSheet();
      return;
    }
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setCopyState('idle');
    setClosing(false);
    setOpen(true);
  };

  const copy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) ok = legacyCopy(link);
    setCopyState(ok ? 'copied' : 'failed');
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopyState('idle'), ok ? 1800 : 4000);
  };

  const nativeShare = () => {
    if (!canUseDeviceShare) return;
    void navigator.share({ title: title || 'FREQ', text: shareText, url: link }).catch(() => undefined);
  };

  const onDragStart = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pop.current || event.pointerType === 'mouse' && event.button !== 0) return;
    drag.current = { active: true, startY: event.clientY, dy: 0 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onDragMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current.active || !pop.current) return;
    const dy = Math.max(0, event.clientY - drag.current.startY);
    drag.current.dy = dy;
    pop.current.style.setProperty('--sheet-drag', `${dy.toFixed(1)}px`);
  };
  const onDragEnd = () => {
    if (!drag.current.active || !pop.current) return;
    const dy = drag.current.dy;
    drag.current.active = false;
    pop.current.style.setProperty('--sheet-drag', '0px');
    if (dy > 84) closeSheet();
  };

  return (
    <>
      {open && <div className={`freq-share-backdrop freq-stage-scrim ${closing ? 'is-closing' : ''}`} aria-hidden="true" onClick={closeSheet} />}
      <div ref={wrap} className={`relative ${className}`}>
        <button
          ref={trigger}
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          aria-label={`Share ${title}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="Share"
          className={`freq-share-trigger grid place-items-center rounded-full border border-white/15 bg-white/5 text-tw-text transition hover:border-freq-neon hover:bg-freq-neon/10 ${compact ? 'h-8 w-8' : 'h-9 w-9'}`}
        >
          <Share2 className="h-4 w-4" />
        </button>
        {open && (
          <div
            ref={pop}
            className={`freq-share-pop ${closing ? 'is-closing' : ''}`}
            role="dialog"
            aria-label={heading}
            aria-modal="true"
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className="freq-sheet-head"
              onPointerDown={onDragStart}
              onPointerMove={onDragMove}
              onPointerUp={onDragEnd}
              onPointerCancel={onDragEnd}
            >
              <div className="freq-sheet-grab" aria-hidden="true" />
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-freq-neon">{heading}</span>
                <button type="button" onClick={closeSheet} aria-label="Close share sheet" className="rounded-md p-1 text-tw-muted hover:text-white">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="mb-2 select-all truncate font-mono text-[11px] text-tw-muted" title={link}>{link}</p>
            <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3 md:gap-2">
              <button ref={copyButton} type="button" onClick={() => void copy()} className="freq-share-chip col-span-2 md:col-span-3">
                {copyState === 'copied'
                  ? <Check className="freq-check-draw h-3.5 w-3.5 text-freq-neon" />
                  : <Link2 className="h-3.5 w-3.5" />}
                {copyState === 'copied' ? 'Link copied' : copyState === 'failed' ? 'Copy failed. Select the link above.' : 'Copy link'}
              </button>
              <a className="freq-share-chip" href={`https://twitter.com/intent/tweet?text=${encodedText}`} target="_blank" rel="noreferrer">X</a>
              <a className="freq-share-chip" href={`https://wa.me/?text=${encodedText}`} target="_blank" rel="noreferrer">WhatsApp</a>
              <a className="freq-share-chip" href={`https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Telegram</a>
              <a className="freq-share-chip" href={`https://www.facebook.com/sharer/sharer.php?u=${encoded}`} target="_blank" rel="noreferrer">Facebook</a>
              <a className="freq-share-chip" href={`https://www.reddit.com/submit?url=${encoded}&title=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Reddit</a>
              <a className="freq-share-chip" href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodedText}`}>Email</a>
              {canUseDeviceShare && (
                <button type="button" onClick={nativeShare} className="freq-share-chip col-span-2 md:col-span-3">
                  <Smartphone className="h-3.5 w-3.5" /> More apps
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ShareSheet;
