import React, { useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2, Smartphone, X } from 'lucide-react';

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
  if (typeof window === 'undefined') return 'https://freq.themarkkbrandoncollective.workers.dev';
  const base = window.location.origin + window.location.pathname;
  const url = new URL(base);
  if (stationId) url.searchParams.set('station', stationId);
  return url.toString();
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
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const wrap = useRef<HTMLDivElement>(null);
  const link = stationShareUrl(stationId);
  const shareText = text || `Listen to ${title} live on FREQ`;
  const encoded = encodeURIComponent(link);
  const encodedText = encodeURIComponent(`${shareText} ${link}`);
  const heading = kind === 'clip' ? 'Share this clip' : 'Share station';
  const canUseDeviceShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    setCopyState('idle');
    setOpen((value) => !value);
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
    window.setTimeout(() => setCopyState('idle'), ok ? 1600 : 4000);
  };

  const nativeShare = () => {
    if (!canUseDeviceShare) return;
    void navigator.share({ title: title || 'FREQ', text: shareText, url: link }).catch(() => undefined);
  };

  return (
    <>
      {open && <div className="freq-share-backdrop" aria-hidden="true" onClick={() => setOpen(false)} />}
      <div ref={wrap} className={`relative ${className}`}>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          aria-label={`Share ${title}`}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="Share"
          className={`grid place-items-center rounded-full border border-white/15 bg-white/5 text-tw-text transition hover:border-freq-neon hover:bg-freq-neon/10 ${compact ? 'h-8 w-8' : 'h-9 w-9'}`}
        >
          <Share2 className="h-4 w-4" />
        </button>
        {open && (
          <div
            className="freq-share-pop"
            role="dialog"
            aria-label={heading}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-freq-neon">{heading}</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close share sheet" className="rounded-md p-1 text-tw-muted hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mb-2 select-all truncate font-mono text-[11px] text-tw-muted" title={link}>{link}</p>
            <div className="grid grid-cols-2 gap-1.5 md:grid-cols-3 md:gap-2">
              <button type="button" onClick={() => void copy()} className="freq-share-chip col-span-2 md:col-span-3">
                {copyState === 'copied' ? <Check className="h-3.5 w-3.5 text-freq-neon" /> : <Link2 className="h-3.5 w-3.5" />}
                {copyState === 'copied' ? 'Link copied' : copyState === 'failed' ? 'Copy failed — select the link above' : 'Copy link'}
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
