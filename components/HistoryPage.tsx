import React, { useEffect, useMemo, useState } from 'react';
import { History, Play, Radio } from 'lucide-react';
import { readChannelHistory } from '../services/socialService';
import { formatChannelVisit, normalizeChannelHistory, type ChannelVisit } from '../shared/channelHistory';
import type { Station } from '../types';

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
}

/** Listener history: channels visited, who was on air and when. No track rows. */
const HistoryPage: React.FC<Props> = ({ stations, onTuneIn }) => {
  const [visits, setVisits] = useState<ChannelVisit[]>(() => readChannelHistory());

  useEffect(() => {
    const refresh = () => setVisits(normalizeChannelHistory(readChannelHistory()));
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      window.clearInterval(timer);
    };
  }, []);

  const rows = useMemo(
    () =>
      visits.map((visit, index) => {
        const station =
          stations.find((item) => visit.stationId && item.id === visit.stationId) ||
          stations.find((item) => item.name === visit.stationName) ||
          null;
        return { visit, station, key: `${visit.stationId || visit.stationName}-${visit.at}-${index}` };
      }),
    [visits, stations],
  );

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-tw-border pb-5">
        <div>
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.2em] text-freq-neon">Listening history</p>
          <h1 className="text-[30px] font-extrabold leading-none tracking-tight text-white">Your channels</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-tw-muted">
            Channels you tuned in to, who was on air at the time and when. No songs are saved.
          </p>
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="freq-empty">
          <History className="h-8 w-8 text-freq-neon" />
          <h2 className="mt-3 text-lg font-bold text-white">No channel visits yet</h2>
          <p className="mt-1 max-w-md text-sm text-tw-muted">Tune in to a channel and it shows here with the DJ or host on air.</p>
        </div>
      ) : (
        <section className="freq-panel overflow-hidden">
          <div className="freq-panel-head">
            <h2 className="freq-panel-title">Channels you listened to</h2>
            <span className="freq-panel-note">{rows.length} {rows.length === 1 ? 'channel' : 'channels'}</span>
          </div>
          <ol className="divide-y divide-tw-border">
            {rows.map(({ visit, station, key }) => (
              <li key={key} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-tw-hover">
                <span className="grid h-8 w-8 place-items-center rounded bg-tw-side text-freq-neon"><Radio className="h-4 w-4" /></span>
                <span className="min-w-0 truncate text-[13px] font-semibold text-tw-text">{formatChannelVisit(visit)}</span>
                {station?.isLive && (
                  <button
                    type="button"
                    onClick={() => onTuneIn(station)}
                    className="flex h-7 items-center gap-1 rounded bg-freq-neon px-2.5 text-xs font-bold text-black hover:bg-freq-neon-hot"
                  >
                    <Play className="h-3 w-3 fill-current" /> Play
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
};

export default HistoryPage;
