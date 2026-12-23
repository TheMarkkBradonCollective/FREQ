import React, { useCallback, useEffect, useState } from 'react';
import { fetchSongRequests, setSongRequestsEnabled } from '../services/songRequestService';

interface Props {
  stationId: string;
  onEnabledChange?: (enabled: boolean) => void;
}

/** Plain on/off switch for song requests on one channel. Off by default. */
const SongRequestsSwitch: React.FC<Props> = ({ stationId, onEnabledChange }) => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    if (!stationId) return;
    setError('');
    void fetchSongRequests(stationId)
      .then((data) => {
        setEnabled(data.enabled);
      })
      .catch(() => {
        setEnabled(null);
        setError('Could not load the song requests setting.');
      });
  }, [stationId]);

  useEffect(() => {
    setEnabled(null);
    load();
  }, [load]);

  const toggle = async () => {
    if (saving || enabled === null) return;
    const next = !enabled;
    setSaving(true);
    setError('');
    try {
      const result = await setSongRequestsEnabled(stationId, next);
      setEnabled(result.enabled);
      onEnabledChange?.(result.enabled);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the song requests setting.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold text-white">Song requests</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-tw-muted">
            {enabled === null
              ? 'Checking this channel…'
              : enabled
                ? 'On. Listeners can see your music list on the live page and request a song.'
                : 'Off. Listeners cannot see your music list or request songs.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled === true}
          aria-label="Song requests"
          disabled={enabled === null || saving}
          onClick={() => void toggle()}
          className={`relative h-6 w-11 shrink-0 rounded-full border transition disabled:opacity-50 ${
            enabled ? 'border-freq-neon bg-freq-neon/80' : 'border-tw-border bg-tw-hover'
          }`}
        >
          <span
            className={`absolute top-[2px] h-5 w-5 rounded-full bg-white transition-all ${
              enabled ? 'left-[22px]' : 'left-[2px]'
            }`}
          />
        </button>
      </div>
      {error && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <p role="alert" className="text-[11px] text-freq-alert">{error}</p>
          <button type="button" onClick={load} className="text-[11px] font-bold text-freq-neon hover:underline">Try again</button>
        </div>
      )}
    </div>
  );
};

export default SongRequestsSwitch;
