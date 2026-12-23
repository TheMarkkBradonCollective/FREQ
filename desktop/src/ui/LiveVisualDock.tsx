import React, { useEffect, useRef, useState } from 'react';
import { currentStationHost } from '../airPublish';
import { liveVisualUrl, readLiveVisualState, removeLiveVisual, uploadLiveVisual } from '../liveCatalog';
import { Dock } from './Dock';

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm';

/** Producer sets a picture, GIF or short video that listeners see during the show. */
export function LiveVisualDock({ compact = false }: { compact?: boolean }) {
  const [host, setHost] = useState(currentStationHost);
  const [version, setVersion] = useState(0);
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const nextHost = currentStationHost();
    setHost(nextHost);
    const state = await readLiveVisualState(nextHost);
    setVersion(state.version);
    setType(state.type);
  };

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      const nextHost = currentStationHost();
      setHost((current) => (current === nextHost ? current : nextHost));
    }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const url = liveVisualUrl(host, version);
  const isVideo = type.startsWith('video/');

  const upload = async (file: File) => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await uploadLiveVisual(host, file);
      if (!result.ok) {
        setError(result.error || 'Could not upload the live visual.');
        return;
      }
      const state = await readLiveVisualState(host);
      setVersion(state.version || result.version || 0);
      setType(state.type || file.type);
      setNotice('Live visual saved. Listeners see it on your station page while you are on air.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await removeLiveVisual(host);
      if (!result.ok) {
        setError(result.error || 'Could not remove the live visual.');
        return;
      }
      await refresh();
      setNotice('Live visual removed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dock title="Live visual" className={compact ? 'ld-visual-dock' : ''}>
      <div className={`stack ${compact ? 'ld-visual-body' : ''}`}>
        {!compact && (
          <p className="hint">
            Show listeners a picture, GIF or short video on your station page during the show. PNG, JPG, GIF, WebP, MP4 or WebM, up to 12 MB.
          </p>
        )}
        {version > 0 && url ? (
          <div className="row ld-visual-row">
            {isVideo ? (
              <video key={url} src={url} muted loop autoPlay playsInline style={{ maxHeight: compact ? 74 : 120, borderRadius: compact ? 8 : 10 }} />
            ) : (
              <img key={url} src={url} alt="Live visual" style={{ maxHeight: compact ? 74 : 120, borderRadius: compact ? 8 : 10 }} />
            )}
            <span className="grow hint">{isVideo ? 'Short video' : type === 'image/gif' ? 'GIF' : 'Picture'} on the station page{host ? ` · @${host}` : ''}.</span>
          </div>
        ) : (
          <p className="hint">{compact ? `No live visual yet${host ? ` for @${host}` : ''}.` : `No live visual yet${host ? ` for @${host}` : ''}. Pick a file to show listeners.`}</p>
        )}
        <div className="row">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void upload(file);
            }}
          />
          <button type="button" className="btn btn-sm btn-on" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Working…' : version > 0 ? 'Change visual' : 'Choose visual'}
          </button>
          {version > 0 && (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void remove()}>
              Remove visual
            </button>
          )}
        </div>
        {notice && <p className="hint" role="status">{notice}</p>}
        {error && <p className="hint" role="alert">{error}</p>}
      </div>
    </Dock>
  );
}
