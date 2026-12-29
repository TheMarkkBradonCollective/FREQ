import React from 'react';
import { BarChart2, Clock, Heart, Home, Search, User } from './FreqIcons';
import { AppView } from '../types';
import { isBundledListener } from '../lib/clientMode';

type HomeTab = 'HOME' | 'BROWSE' | 'FOLLOWING' | 'SEARCH';

const bundledShell = isBundledListener();

interface BottomNavigationProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  homeTab: HomeTab;
  onHomeTab: (tab: HomeTab) => void;
  unread: number;
  alwaysVisible: boolean;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ currentView, onNavigate, homeTab, onHomeTab, unread, alwaysVisible }) => {
  const Item = ({ icon: Icon, label, active, onClick, badge }: { icon: React.ElementType; label: string; active: boolean; onClick: () => void; badge?: number }) => (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      className={`freq-tab relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 transition-colors ${active ? 'text-white' : bundledShell ? 'text-[#9aa394]' : 'text-tw-muted'}`}
    >
      <span className={`relative grid h-8 w-12 place-items-center rounded-full transition-colors ${active ? (bundledShell ? 'bg-freq-neon/15' : 'bg-tw-purple/30') : ''}`}>
        <Icon key={active ? 'on' : 'off'} className={`freq-icon-swap h-[22px] w-[22px] ${active ? (bundledShell ? 'text-freq-neon' : 'text-tw-purple-l') : ''}`} />
        {badge ? (
          <span className="absolute right-2 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-tw-live px-1 text-[10px] font-bold text-white">{badge}</span>
        ) : null}
      </span>
      <span className={`text-[11px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
    </button>
  );

  // Listener tabs live in the phone bottom bar only. Tablets and desktops use top tabs.
  const shell = `freq-tabbar safe-bottom fixed inset-x-0 bottom-0 z-50 border-t ${bundledShell ? 'border-[#1e251d] bg-[#0b0d0b]' : 'border-black bg-tw-card'} ${alwaysVisible ? '' : 'md:hidden'}`;
  const inHome = currentView === AppView.HOME;

  return (
    <nav className={shell} aria-label="Primary">
      <div className="mx-auto flex h-14 max-w-xl items-stretch">
        <Item icon={Home} label="Home" active={inHome && homeTab === 'HOME'} onClick={() => onHomeTab('HOME')} />
        <Item icon={Search} label="Search" active={inHome && homeTab === 'SEARCH'} onClick={() => onHomeTab('SEARCH')} />
        <Item icon={BarChart2} label="Charts" active={currentView === AppView.CHARTS} onClick={() => onNavigate(AppView.CHARTS)} />
        <Item icon={Clock} label="History" active={currentView === AppView.HISTORY} onClick={() => onNavigate(AppView.HISTORY)} />
        <Item icon={Heart} label="Following" active={currentView === AppView.FOLLOWING || (inHome && homeTab === 'FOLLOWING')} onClick={() => onNavigate(AppView.FOLLOWING)} />
        <Item icon={User} label="You" active={currentView === AppView.PROFILE} onClick={() => onNavigate(AppView.PROFILE)} />
      </div>
    </nav>
  );
};

export default BottomNavigation;
