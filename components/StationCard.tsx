import React from 'react';
import { BROADCAST } from '../shared/broadcastLanguage';
import { Station } from '../types';
import { stationThumb } from '../lib/stationArt';
import { viewers } from '../lib/format';

interface StationCardProps {
  station: Station;
  onClick: () => void;
}

const StationCard: React.FC<StationCardProps> = ({ station, onClick }) => {
  const tags = station.genre.split('/').map((tag) => tag.trim());

  return (
    <button type="button" onClick={onClick} className="group block w-full text-left focus:outline-none">
      <div className="rounded-md bg-transparent transition-colors group-hover:bg-tw-purple group-focus-visible:bg-tw-purple">
        <div className="relative aspect-video overflow-hidden rounded-md bg-tw-card transition-transform duration-150 group-hover:-translate-x-1 group-hover:-translate-y-1 group-focus-visible:-translate-x-1 group-focus-visible:-translate-y-1">
          <img
            src={stationThumb(station.name)}
            alt=""
            className={`h-full w-full object-cover ${station.isLive ? '' : 'opacity-50 grayscale'}`}
            draggable={false}
          />
          {station.isLive ? (
            <span className="absolute left-2 top-2 rounded bg-tw-live px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none tracking-wide text-white">
              {BROADCAST.onAir}
            </span>
          ) : station.phase === 'pre-stream' ? (
            <span className="absolute left-2 top-2 rounded bg-tw-purple px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none tracking-wide text-white">
              {BROADCAST.preStream}
            </span>
          ) : (
            <span className="absolute left-2 top-2 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none tracking-wide text-tw-muted">
              {BROADCAST.offAirChannel}
            </span>
          )}
          {station.isLive && (
            <span className="absolute bottom-2 left-2 rounded bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white">
              {viewers(station.listeners)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-2.5 flex gap-3">
        <img src={station.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" draggable={false} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold leading-5 text-tw-text group-hover:text-tw-purple-l">
            {station.isLive && station.currentTrack ? station.currentTrack : station.description}
          </h3>
          <p className="truncate text-[13px] leading-5 text-tw-muted">{station.name}</p>
          <p className="truncate text-[13px] leading-5 text-tw-muted">@{station.host}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {tags.map((tag) => (
              <span key={tag} className="rounded-full bg-tw-border px-2 py-0.5 text-[11px] font-semibold text-tw-muted">
                {tag}
              </span>
            ))}
          </div>
        </div>
      </div>
    </button>
  );
};

export default StationCard;
