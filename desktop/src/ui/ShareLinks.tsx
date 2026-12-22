import React, { useState } from 'react';
import { copyText } from '../clipboard';

function cleanUrl(url: string) {
  return url.trim();
}

/** One-tap share links for a station. Works offline: copy still works, social links open when online. */
export function ShareLinks({ url, title, compact = false }: { url: string; title: string; compact?: boolean }) {
  const [copied, setCopied] = useState('');
  const link = cleanUrl(url);
  if (!link) return null;
  const text = `Listen to ${title} live on FREQ`;
  const encoded = encodeURIComponent(link);
  const encodedText = encodeURIComponent(`${text} ${link}`);
  const targets = compact ? [] : [
    { label: 'X', href: `https://twitter.com/intent/tweet?text=${encodedText}` },
    { label: 'WhatsApp', href: `https://wa.me/?text=${encodedText}` },
    { label: 'Telegram', href: `https://t.me/share/url?url=${encoded}&text=${encodeURIComponent(text)}` },
    { label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${encoded}` },
    { label: 'Reddit', href: `https://www.reddit.com/submit?url=${encoded}&title=${encodeURIComponent(text)}` },
  ];
  const copy = () => {
    void copyText(link).then((ok) => {
      setCopied(ok ? 'Link copied' : 'Select and copy the link');
      window.setTimeout(() => setCopied(''), 1800);
    });
  };
  const nativeShare = () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      void navigator.share({ title: title || 'FREQ', text, url: link }).catch(() => undefined);
    } else {
      copy();
    }
  };
  return (
    <div className={`share-links ${compact ? 'share-compact' : ''}`}>
      <button type="button" className="btn btn-share" onClick={nativeShare} title="Share this station link">Share</button>
      <div className="share-chips">
        <button type="button" className="share-chip" onClick={copy}>{copied || 'Copy link'}</button>
        {targets.map((target) => (
          <a key={target.label} className="share-chip" href={target.href} target="_blank" rel="noreferrer">Post to {target.label}</a>
        ))}
      </div>
    </div>
  );
}
