import React, { useState } from 'react';
import { Bell, Radio, Search, X } from 'lucide-react';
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
        className={`hidden h-full items-center px-3 text-base font-semibold sm:flex ${
        inHome && tab === id
          ? bundledShell
            ? 'text-freq-neon'
            : 'text-tw-purple-l'
          : bundledShell
            ? 'text-tw-text hover:text-freq-neon'
            : 'text-tw-text hover:text-tw-purple-l'
      }`}
    >
      {label}
    </button>
  );

  const searchBox = (
    <form
      className="flex w-full max-w-[400px] items-stretch"
      onSubmit={(event) => {
        event.preventDefault();
        if (query.trim()) onTab('SEARCH');
      }}
    >
      <input
        value={query}
        onChange={(event) => onQuery(event.target.value)}
        placeholder="Search"
        aria-label="Search channels"
        className="h-9 min-w-0 flex-1 rounded-l-md border-2 border-tw-border bg-tw-bg px-3 text-sm text-tw-text placeholder:text-tw-muted focus:border-tw-purple focus:outline-none"
      />
      <button type="submit" aria-label="Search" className="flex h-9 w-10 items-center justify-center rounded-r-md bg-tw-border text-tw-text hover:bg-tw-hover">
        <Search className="h-4 w-4" />
      </button>
    </form>
  );

  return (
    <header className="safe-top sticky top-0 z-40 border-b border-black bg-tw-card shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
      <div className="flex h-[50px] items-center gap-1 px-3 sm:px-4">
        <button type="button" onClick={() => onTab('HOME')} className="mr-2 flex items-center gap-2 rounded px-1 py-1 hover:bg-tw-hover" aria-label="FREQ home">
          <span
            className={`grid h-8 w-8 place-items-center rounded-lg ${bundledShell ? 'bg-freq-neon text-black' : 'bg-tw-purple'}`}
          >
            <Radio className={`h-[18px] w-[18px] ${bundledShell ? 'text-black' : 'text-white'}`} />
          </span>
          <span className="text-lg font-black tracking-tight text-white">FREQ</span>
        </button>
        {link('FOLLOWING', 'Following')}
        {link('BROWSE', 'Browse')}

        <div className="mx-4 hidden flex-1 justify-center md:flex">{searchBox}</div>
        <div className="flex-1 md:hidden" />

        <button type="button" onClick={() => setSearchOpen((open) => !open)} className="rounded-md p-2 text-tw-text hover:bg-tw-hover md:hidden" aria-label="Search">
          {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
        </button>
        <button type="button" onClick={onAlerts} className="relative rounded-md p-2 text-tw-text hover:bg-tw-hover" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-tw-live px-1 text-[10px] font-bold text-white">{unread}</span>
          )}
        </button>
        {user ? (
          <button type="button" onClick={onProfile} className="ml-1 flex items-center gap-2 rounded-md p-1 hover:bg-tw-hover" aria-label="Profile">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-tw-purple text-sm font-bold text-white">
              {user.displayName.slice(0, 1).toUpperCase()}
            </span>
          </button>
        ) : (
          <div className="ml-1 flex items-center gap-2">
            {!bundledShell && onHostWifi ? (
              <button
                type="button"
                onClick={onHostWifi}
                className="hidden h-8 rounded-md bg-freq-neon px-3 text-sm font-bold text-black hover:brightness-110 sm:block"
              >
                Host WiFi
              </button>
            ) : null}
            <button type="button" onClick={onSignIn} className="h-8 rounded-md bg-tw-border px-3 text-sm font-semibold text-tw-text hover:bg-tw-hover">
              Log in
            </button>
            <button type="button" onClick={onSignUp} className="hidden h-8 rounded-md bg-tw-purple px-3 text-sm font-semibold text-white hover:bg-tw-purple-hover sm:block">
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
