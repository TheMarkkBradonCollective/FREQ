import React from 'react';
import { BarChart3, Clock, Compass, Heart, Home, Radio, User } from 'lucide-react';
import { BROADCAST } from '../shared/broadcastLanguage';
import { AppView, type Station } from '../types';
import { compact } from '../lib/format';
import FreqMark from './FreqMark';
import type { HomeTab } from './HomeFeed';

interface SideRailProps {
  stations: Station[];
  activeId?: string;
  onSelect: (station: Station) => void;
  currentView?: AppView;
  homeTab?: HomeTab;
  onNavigate?: (view: AppView) => void;
  onHomeTab?: (tab: HomeTab) => void;
}

/** Last.fm-style desktop sidebar: sections first, then live stations. */
const SideRail: React.FC<SideRailProps> = ({ stations, activeId, onSelect, currentView, homeTab, onNavigate, onHomeTab }) => {
  const section = (label: string, icon: React.ElementType, active: boolean, onClick: () => void) => {
    const Icon = icon;
    return (
      <li key={label}>
        <button
          type="button"
          onClick={onClick}
          className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13.5px] font-semibold transition-colors ${
            active ? 'bg-freq-neon/12 text-freq-neon' : 'text-tw-text hover:bg-tw-hover hover:text-white'
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
          {label}
        </button>
      </li>
    );
  };

  const go = (view: AppView, tab?: HomeTab) => {
    if (view === AppView.HOME && tab && onHomeTab) { onHomeTab(tab); return; }
    onNavigate?.(view);
  };

  return (
    <aside className="hidden h-full w-[228px] shrink-0 flex-col border-r border-tw-border bg-tw-side lg:flex xl:w-[244px]">
      <button type="button" onClick={() => go(AppView.HOME, 'HOME')} className="flex items-center gap-2.5 px-4 pb-4 pt-4 text-left" aria-label="FREQ home">
        <FreqMark size={32} />
        <span>
          <span className="block text-[19px] font-black leading-none tracking-tighter text-white">FREQ</span>
          <span className="block text-[9px] font-bold uppercase tracking-[0.2em] text-freq-neon">Own the air</span>
        </span>
      </button>

      <nav className="px-2.5 pb-3" aria-label="Sections">
        <p className="px-3 pb-1.5 pt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Listen</p>
        <ul className="space-y-0.5">
          {section('Home', Home, currentView === AppView.HOME && (homeTab === 'HOME' || homeTab === 'SEARCH'), () => go(AppView.HOME, 'HOME'))}
          {section('Browse', Compass, currentView === AppView.HOME && homeTab === 'BROWSE', () => go(AppView.HOME, 'BROWSE'))}
          {section('Charts', BarChart3, currentView === AppView.CHARTS, () => go(AppView.CHARTS))}
          {section('History', Clock, currentView === AppView.HISTORY, () => go(AppView.HISTORY))}
          {section('Following', Heart, currentView === AppView.FOLLOWING || (currentView === AppView.HOME && homeTab === 'FOLLOWING'), () => go(AppView.FOLLOWING))}
          {section('Profile', User, currentView === AppView.PROFILE, () => go(AppView.PROFILE))}
        </ul>
      </nav>

      <div className="flex items-center justify-between px-5 pb-2 pt-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Stations</p>
        <span className="flex items-center gap-1 text-[10px] font-bold text-freq-neon"><i className="freq-live-dot !h-1.5 !w-1.5" /> {stations.filter((s) => s.isLive).length}</span>
      </div>
      {stations.length === 0 ? (
        <div className="mx-3 rounded-md border border-dashed border-tw-border p-3 text-xs leading-relaxed text-tw-muted">
          <Radio className="mb-1.5 h-4 w-4 text-freq-neon" />
          No stations yet. Tune in when a host goes on air.
        </div>
      ) : (
        <ul className="tw-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {stations.map((station) => {
            const active = activeId === station.id;
            return (
              <li key={station.id} className="mb-0.5">
                <button
                  type="button"
                  onClick={() => onSelect(station)}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${
                    active ? 'bg-freq-neon/10 text-white' : 'hover:bg-tw-hover'
                  }`}
                >
                  <span className="relative shrink-0">
                    <img src={station.avatarUrl} alt="" className={`h-8 w-8 rounded-full object-cover ${station.isLive ? '' : 'opacity-45 grayscale'}`} />
                    {station.isLive && <i className="freq-live-dot absolute -bottom-0.5 -right-0.5 !h-2 !w-2 !border-2 !border-tw-side" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[12.5px] font-semibold leading-4 ${station.isLive ? 'text-tw-text' : 'text-tw-muted'}`}>{station.name}</span>
                    <span className="block truncate text-[10.5px] leading-4 text-tw-muted">{station.isLive ? `${compact(station.listeners)} listening` : station.genre || `@${station.host}`}</span>
                  </span>
                  {!station.isLive && <span className="text-[9px] font-bold uppercase tracking-wide text-tw-muted">{station.phase === 'pre-stream' ? BROADCAST.preStream : BROADCAST.offAirChannel}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="border-t border-tw-border px-4 py-3">
        <p className="text-[10.5px] leading-relaxed text-tw-muted">Live radio, listening history and charts. No video, no noise.</p>
        <nav aria-label="Legal" className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] font-bold text-tw-muted">
          <a href="/privacy" className="hover:text-freq-neon">Privacy</a>
          <a href="/terms" className="hover:text-freq-neon">Terms</a>
          <a href="/cookies" className="hover:text-freq-neon">Cookies</a>
        </nav>
      </div>
    </aside>
  );
};

export default SideRail;
