import React from 'react';
import { Bell, Calendar, Compass, Heart, Home, LayoutDashboard, Mic, BarChart2, User } from 'lucide-react';
import { AppView } from '../types';
import { isDesktopHost } from '../lib/desktopHost';
import { isBundledListener } from '../lib/clientMode';

type HomeTab = 'HOME' | 'BROWSE' | 'FOLLOWING' | 'SEARCH';

interface BottomNavigationProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  mode: 'LISTENER' | 'CREATOR';
  homeTab: HomeTab;
  onHomeTab: (tab: HomeTab) => void;
  unread: number;
  alwaysVisible: boolean;
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ currentView, onNavigate, mode, homeTab, onHomeTab, unread, alwaysVisible }) => {
  const Item = ({ icon: Icon, label, active, onClick, badge }: { icon: React.ElementType; label: string; active: boolean; onClick: () => void; badge?: number }) => (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-full flex-1 flex-col items-center justify-center gap-0.5 ${active ? 'text-white' : 'text-tw-muted'}`}
    >
      <span className={`relative grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? 'bg-tw-purple/30' : ''}`}>
        <Icon className={`h-[22px] w-[22px] ${active ? 'text-tw-purple-l' : ''}`} />
        {badge ? (
          <span className="absolute right-2 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-tw-live px-1 text-[10px] font-bold text-white">{badge}</span>
        ) : null}
      </span>
      <span className={`text-[11px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>{label}</span>
    </button>
  );

  const shell = `safe-bottom fixed inset-x-0 bottom-0 z-50 border-t border-black bg-tw-card ${alwaysVisible ? '' : 'lg:hidden'}`;
  const inHome = currentView === AppView.HOME;

  const showListenerHostTab = !isBundledListener() && !isDesktopHost();

  if (mode === 'LISTENER') {
    return (
      <nav className={shell} aria-label="Primary">
        <div className="mx-auto flex h-14 max-w-xl items-stretch">
          <Item icon={Home} label="Home" active={inHome && (homeTab === 'HOME' || homeTab === 'SEARCH')} onClick={() => onHomeTab('HOME')} />
          <Item icon={Compass} label="Browse" active={inHome && homeTab === 'BROWSE'} onClick={() => onHomeTab('BROWSE')} />
          {showListenerHostTab ? (
            <Item
              icon={Mic}
              label="Host"
              active={currentView === AppView.HOST_APPS}
              onClick={() => onNavigate(AppView.STUDIO)}
            />
          ) : (
            <Item icon={Heart} label="Following" active={inHome && homeTab === 'FOLLOWING'} onClick={() => onHomeTab('FOLLOWING')} />
          )}
          <Item icon={Bell} label="Alerts" badge={unread} active={currentView === AppView.NOTIFICATIONS} onClick={() => onNavigate(AppView.NOTIFICATIONS)} />
          <Item icon={User} label="You" active={currentView === AppView.PROFILE} onClick={() => onNavigate(AppView.PROFILE)} />
        </div>
      </nav>
    );
  }

  return (
    <nav className={shell} aria-label="Creator">
      <div className="mx-auto flex h-14 max-w-xl items-stretch">
        <Item icon={LayoutDashboard} label="Dash" active={currentView === AppView.DASHBOARD} onClick={() => onNavigate(AppView.DASHBOARD)} />
        <Item icon={Calendar} label="Plan" active={currentView === AppView.SCHEDULE} onClick={() => onNavigate(AppView.SCHEDULE)} />
        <Item icon={Mic} label="Studio" active={currentView === AppView.STUDIO || currentView === AppView.HOST_APPS} onClick={() => onNavigate(AppView.STUDIO)} />
        <Item icon={BarChart2} label="Stats" active={currentView === AppView.ANALYTICS} onClick={() => onNavigate(AppView.ANALYTICS)} />
        <Item icon={User} label="You" active={currentView === AppView.PROFILE} onClick={() => onNavigate(AppView.PROFILE)} />
      </div>
    </nav>
  );
};

export default BottomNavigation;
