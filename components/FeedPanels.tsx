import React from 'react';
import { Play, Radio } from 'lucide-react';
import type { Station } from '../types';
import { compact } from '../lib/format';

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
}

/** Centre column: what is playing across channels right now. */
const FeedPanels: React.FC<Props> = ({ stations, onTuneIn }) => {
  const live = stations.filter((station) => station.isLive).sort((a, b) => b.listeners - a.listeners).slice(0, 5);

  return (
    <div className="mx-auto w-full max-w-[900px] px-4 pt-5 sm:px-6 lg:px-8">
      <section className="freq-panel overflow-hidden">
        <div className="freq-panel-head">
          <h2 className="freq-panel-title flex items-center gap-2"><Radio className="h-4 w-4 text-freq-neon" /> Playing across channels</h2>
          <span className="freq-panel-note">{live.length} on air</span>
        </div>
        {live.length === 0 ? (
          <p className="p-5 text-sm text-tw-muted">No station is on air right now. Check back soon.</p>
        ) : (
          <ul className="divide-y divide-tw-border">
            {live.map((station) => (
              <li key={station.id} className="flex items-center gap-3 px-4 py-3 hover:bg-tw-hover">
                <button type="button" onClick={() => onTuneIn(station)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-freq-neon text-black hover:bg-freq-neon-hot" aria-label={`Play ${station.name}`}>
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </button>
                <span className="min-w-0 flex-1">
                  <button type="button" onClick={() => onTuneIn(station)} className="block max-w-full truncate text-left text-[13.5px] font-semibold text-white hover:text-freq-neon">
                    {station.name}
                  </button>
                  <span className="block truncate text-[11.5px] text-tw-muted">
                    {station.driverName || (station.host ? `@${station.host}` : '')}{station.genre ? ` · ${station.genre}` : ''}
                  </span>
                </span>
                <span className="hidden shrink-0 text-right text-[11px] text-freq-neon sm:block">{compact(station.listeners)}<span className="block text-[10px] font-bold uppercase tracking-wider text-tw-muted">listening</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default FeedPanels;
