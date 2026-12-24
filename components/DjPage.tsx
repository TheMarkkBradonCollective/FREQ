import React from 'react';
import { ArrowLeft, CalendarDays, Headphones, Mic2, Music2, Radio } from 'lucide-react';
import type { Station } from '../types';
import { compact } from '../lib/format';
import StationStatsPanel from './StationStatsPanel';

interface Props {
  station: Station | null;
  onBack: () => void;
  onOpenStation: (station: Station) => void;
}

/** DJ / host page: who is on the decks, their station and real listening stats. */
const DjPage: React.FC<Props> = ({ station, onBack, onOpenStation }) => {
  if (!station) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <div className="freq-empty">
          <Mic2 className="h-8 w-8 text-freq-neon" />
          <h1 className="mt-3 text-xl font-bold text-white">DJ page</h1>
          <p className="mt-1 max-w-md text-sm text-tw-muted">Open a live station and press the DJ name to see their page, stats and recent plays.</p>
          <button type="button" onClick={onBack} className="freq-btn mt-4"><ArrowLeft className="h-4 w-4" /> Back</button>
        </div>
      </div>
    );
  }
  const isUuid = /^[0-9a-f-]{36}$/i.test(station.id);
  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-xs font-bold text-tw-muted hover:text-freq-neon"><ArrowLeft className="h-4 w-4" /> Back</button>
      <header className="freq-panel mb-6 flex flex-wrap items-center gap-5 p-5">
        <img src={station.avatarUrl} alt="" className="h-24 w-24 rounded-full border border-freq-neon/40 object-cover" />
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.2em] text-freq-neon">DJ / Host</p>
          <h1 className="truncate text-[30px] font-extrabold leading-tight tracking-tight text-white">@{station.host || station.name}</h1>
          <p className="mt-1 text-sm text-tw-muted">{station.name}{station.genre ? ` · ${station.genre}` : ''}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {station.isLive ? (
              <span className="freq-chip freq-chip-on"><i className="freq-live-dot" /> Live now · {compact(station.listeners)} listening</span>
            ) : (
              <span className="freq-chip"><CalendarDays className="h-3.5 w-3.5" /> Off air</span>
            )}
            {station.currentTrack && <span className="freq-chip"><Music2 className="h-3.5 w-3.5 text-freq-neon" /> {station.currentTrack}</span>}
          </div>
        </div>
        <button type="button" onClick={() => onOpenStation(station)} className="freq-btn freq-btn-primary"><Radio className="h-4 w-4" /> Open station</button>
      </header>

      {station.showDescription && (
        <section className="freq-panel mb-6 p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Headphones className="h-4 w-4 text-freq-neon" /> About this show</h2>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-tw-muted">{station.showDescription}</p>
        </section>
      )}

      {isUuid ? (
        <StationStatsPanel stationId={station.id} title={`${station.host || station.name} listening stats`} />
      ) : (
        <section className="freq-panel p-5">
          <h2 className="freq-panel-title">Listening stats</h2>
          <p className="mt-2 text-sm text-tw-muted">This is a local network station. Cloud listening stats appear for FREQ stations with an account.</p>
        </section>
      )}
    </div>
  );
};

export default DjPage;
