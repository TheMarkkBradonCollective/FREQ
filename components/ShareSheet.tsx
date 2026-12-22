import React, { useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2, X } from 'lucide-react';

interface ShareSheetProps {
  stationId?: string;
  title: string;
  text?: string;
  className?: string;
  compact?: boolean;
}

/** Builds a shareable station link that always works from the public site. */
export function stationShareUrl(stationId?: string): string {
  if (typeof window === 'undefined') return 'https://freq.themarkkbrandoncollective.workers.dev';
  const base = window.location.origin + window.location.pathname;
  const url = new URL(base);
  if (stationId) url.searchParams.set('station', stationId);
  return url.toString();
}

const ShareSheet: React.FC<ShareSheetProps> = ({ stationId, title, text, className = '', compact = false }) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const link = stationShareUrl(stationId);
  const shareText = text || `Listen to ${title} live on FREQ`;
  const encoded = encodeURIComponent(link);
  const encodedText = encodeURIComponent(`${shareText} ${link}`);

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

  const copy = () => {
    void navigator.clipboard?.writeText(link).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const nativeShare = () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      void navigator.share({ title: title || 'FREQ', text: shareText, url: link }).catch(() => undefined);
      return;
    }
    setOpen(true);
  };

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          if (typeof navigator !== 'undefined' && navigator.share) nativeShare();
          else setOpen((value) => !value);
        }}
        aria-label={`Share ${title}`}
        title="Share"
        className={`grid place-items-center rounded-full border border-white/15 bg-white/5 text-tw-text transition hover:border-freq-neon hover:bg-freq-neon/10 ${compact ? 'h-8 w-8' : 'h-9 w-9'}`}
      >
        {copied ? <Check className="h-4 w-4 text-freq-neon" /> : <Share2 className="h-4 w-4" />}
      </button>
      {open && (
        <div className="freq-share-pop" onClick={(event) => event.stopPropagation()}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-freq-neon">Share station</span>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close share" className="rounded-md p-1 text-tw-muted hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mb-2 truncate font-mono text-[11px] text-tw-muted">{link}</p>
          <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-3 lg:gap-2">
            <button type="button" onClick={copy} className="freq-share-chip col-span-2 lg:col-span-3">
              {copied ? <Check className="h-3.5 w-3.5 text-freq-neon" /> : <Link2 className="h-3.5 w-3.5" />}
              {copied ? 'Link copied' : 'Copy link'}
            </button>
            <a className="freq-share-chip" href={`https://twitter.com/intent/tweet?text=${encodedText}`} target="_blank" rel="noreferrer">X</a>
            <a className="freq-share-chip" href={`https://wa.me/?text=${encodedText}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className="freq-share-chip" href={`https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Telegram</a>
            <a className="freq-share-chip" href={`https://www.facebook.com/sharer/sharer.php?u=${encoded}`} target="_blank" rel="noreferrer">Facebook</a>
            <a className="freq-share-chip col-span-2 lg:col-span-3" href={`https://www.reddit.com/submit?url=${encoded}&title=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Reddit</a>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShareSheet;
