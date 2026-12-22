import React, { useState } from 'react';
import { Bell, Mic, Radio, Search, X } from 'lucide-react';
import type { UserAccount } from '../types/user';
import { isBundledListener } from '../lib/clientMode';

const bundledShell = isBundledListener();

type Tab = 'HOME' | 'BROWSE' | 'FOLLOWING' | 'SEARCH';

interface TopNavProps {
  user: UserAccount | null;
  tab: Tab;
  inHome: boolean;
  query: string;
  unread: number;
  onQuery: (value: string) => void;
  onTab: (tab: Tab) => void;
  onAlerts: () => void;
  onProfile: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
  onHostWifi?: () => void;
}

const TopNav: React.FC<TopNavProps> = ({
  user,
  tab,
  inHome,
  query,
  unread,
  onQuery,
  onTab,
  onAlerts,
  onProfile,
  onSignIn,
  onSignUp,
  onHostWifi,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);

  const link = (id: Tab, label: string) => (
    <button
      type="button"
      onClick={() => onTab(id)}
        className={`hidden h-full items-center px-3 text-sm font-bold uppercase tracking-wide sm:flex md:mx-0.5 md:h-10 md:shrink-0 md:whitespace-nowrap md:rounded-full md:px-3.5 md:text-[12px] md:tracking-[0.08em] lg:px-4 lg:text-[12.5px] ${
        inHome && tab === id ? 'text-freq-neon md:bg-freq-neon/10' : 'text-tw-text hover:text-freq-neon md:hover:bg-white/5'
      }`}
    >
      {label}
    </button>
  );

  const searchBox = (
    <form
      className="flex w-full max-w-[400px] items-stretch md:min-w-0 xl:max-w-[520px]"
      onSubmit={(event) => {
        event.preventDefault();
        onTab('SEARCH');
      }}
    >
      <input
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Search stations"
        aria-label="Search stations"
        className="h-9 min-w-0 flex-1 rounded-l-md border-2 border-tw-border bg-tw-bg px-3 text-sm text-tw-text placeholder:text-tw-muted focus:border-tw-purple focus:outline-none"
      />
      {query && (
        <button
          type="button"
          onClick={() => onQuery('')}
          aria-label="Clear search"
          className="grid h-9 w-8 place-items-center border-y-2 border-tw-border bg-tw-bg text-tw-muted hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      <button type="submit" aria-label="Search" className="flex h-9 w-10 items-center justify-center rounded-r-md bg-tw-border text-tw-text hover:bg-tw-hover">
        <Search className="h-4 w-4" />
      </button>
    </form>
  );

  return (
    <header className="safe-top sticky top-0 z-40 border-b border-white/10 bg-[#070b13]/85 backdrop-blur-xl shadow-[0_10px_30px_rgba(0,0,0,0.35)]">
      <div className="flex h-[54px] items-center gap-1 px-3 sm:px-4 md:h-[60px] md:gap-1.5 md:px-4 lg:h-16 lg:gap-2 lg:px-6">
        <button type="button" onClick={() => onTab('HOME')} className="mr-2 flex items-center gap-2 rounded-xl px-1 py-1 hover:bg-tw-hover md:mr-2 md:shrink-0 lg:mr-5 lg:gap-2.5" aria-label="FREQ home">
          <span className="freq-nav-icon lg:h-9 lg:w-9 lg:rounded-xl">
            <Radio className="h-[18px] w-[18px] lg:h-5 lg:w-5" />
          </span>
          <span className="text-lg font-black tracking-tighter text-white lg:text-xl">FREQ</span>
        </button>
        <button
          type="button"
          onClick={() => onTab('HOME')}
          className={`hidden h-10 items-center rounded-full px-3.5 text-[12px] font-bold uppercase tracking-[0.08em] transition md:mx-0.5 md:flex md:shrink-0 md:whitespace-nowrap lg:px-4 lg:text-[12.5px] ${
            inHome && tab === 'HOME' ? 'bg-freq-neon/10 text-freq-neon' : 'text-tw-text hover:bg-white/5 hover:text-freq-neon'
          }`}
        >
          Home
        </button>
        {link('FOLLOWING', 'Following')}
        {link('BROWSE', 'Browse')}

        <div className="mx-3 hidden min-w-0 flex-1 justify-center md:flex lg:mx-7">{searchBox}</div>
        <div className="flex-1 md:hidden" />

        <button type="button" onClick={() => setSearchOpen((open) => !open)} className="rounded-md p-2 text-tw-text hover:bg-tw-hover md:hidden" aria-label="Search">
          {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
        </button>
        {onHostWifi && (
          <button
            type="button"
            onClick={onHostWifi}
            className="freq-orb mr-1 hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-black lg:inline-flex"
          >
            <Mic className="h-3.5 w-3.5" /> Go on air
          </button>
        )}
        <button type="button" onClick={onAlerts}             className="relative rounded-md p-2 text-tw-text hover:bg-tw-hover md:shrink-0" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-tw-live px-1 text-[10px] font-bold text-white">{unread}</span>
          )}
        </button>
        {user ? (
          <button type="button" onClick={onProfile} className="ml-1 flex items-center gap-2 rounded-md p-1 hover:bg-tw-hover md:shrink-0" aria-label="Profile">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-tw-purple text-sm font-bold text-white">
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
          </button>
        ) : (
          <div className="ml-1 flex items-center gap-2 md:shrink-0">
            <button type="button" onClick={onSignIn} className="h-9 rounded-full border border-white/15 bg-white/5 px-4 text-sm font-bold text-tw-text hover:border-freq-neon hover:bg-freq-neon/10 md:whitespace-nowrap lg:px-5">
              Log in
            </button>
            <button type="button" onClick={onSignUp} className="hidden h-9 rounded-full bg-tw-purple px-4 text-sm font-black text-black hover:bg-tw-purple-hover sm:block md:hidden lg:block lg:whitespace-nowrap lg:px-5">
              Sign up
            </button>
          </div>
        )}
      </div>
      {searchOpen && <div className="flex border-t border-tw-border p-2 md:hidden">{searchBox}</div>}
    </header>
  );
};

export default TopNav;
