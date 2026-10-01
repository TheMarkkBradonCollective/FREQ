import React from 'react';
import { BROADCAST } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import { compact } from '../lib/format';

interface SideRailProps {
  stations: Station[];
  activeId?: string;
  onSelect: (station: Station) => void;
}

const SideRail: React.FC<SideRailProps> = ({ stations, activeId, onSelect }) => (
  stations.length === 0 ? null : (
  <aside className="tw-scroll sticky top-[50px] hidden h-[calc(100vh-50px)] w-60 shrink-0 overflow-y-auto border-r border-black bg-tw-side lg:block">
    <h2 className="px-4 pb-2 pt-4 text-[13px] font-bold uppercase tracking-wide text-tw-text">Recommended stations</h2>
    <ul>
      {stations.map((station) => (
        <li key={station.id}>
          <button
            type="button"
            onClick={() => onSelect(station)}
            className={`flex w-full items-center gap-2.5 px-4 py-1.5 text-left hover:bg-tw-hover ${activeId === station.id ? 'bg-tw-hover' : ''}`}
          >
            <img src={station.avatarUrl} alt="" className={`h-[30px] w-[30px] rounded-full object-cover ${station.isLive ? '' : 'opacity-40 grayscale'}`} />
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-sm font-semibold leading-4 ${station.isLive ? 'text-tw-text' : 'text-tw-muted'}`}>{station.name}</span>
              <span className="block truncate text-xs leading-4 text-tw-muted">{station.genre}</span>
            </span>
            {station.isLive ? (
              <span className="flex items-center gap-1.5 text-xs text-tw-text">
                <i className="h-2 w-2 rounded-full bg-tw-live" />
                {compact(station.listeners)}
              </span>
            ) : station.phase === 'pre-stream' ? (
              <span className="text-xs text-tw-muted">{BROADCAST.preStream}</span>
            ) : (
              <span className="text-xs text-tw-muted">{BROADCAST.offAirChannel}</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  </aside>
  )
);

export default SideRail;
