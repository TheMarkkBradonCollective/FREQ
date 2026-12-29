import React, { useEffect, useRef, useState } from 'react';
import { BarChart2, Bell, Clock, History, List, Radio, Search, User, X } from './FreqIcons';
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
  viewTitle?: string;
  onMenu?: () => void;
  onCharts?: () => void;
  onHistory?: () => void;
  onQuery: (value: string) => void;
  onTab: (tab: Tab) => void;
  onAlerts: () => void;
  onProfile: () => void;
  onSignIn: () => void;
  onSignUp: () => void;
}

const TopNav: React.FC<TopNavProps> = ({
  user,
  tab,
  inHome,
  query,
  unread,
  viewTitle = '',
  onMenu,
  onCharts,
  onHistory,
  onQuery,
  onTab,
  onAlerts,
  onProfile,
  onSignIn,
  onSignUp,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const mobileSearch = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuPanel = useRef<HTMLDivElement>(null);

  const toggleMenu = () => {
    if (menuOpen) {
      setMenuOpen(false);
      return;
    }
    const rect = menuButton.current?.getBoundingClientRect();
    const panel = menuPanel.current;
    const root = document.documentElement;
    if (rect) {
      root.style.setProperty('--menu-origin-x', `${Math.round(rect.left + rect.width / 2)}px`);
      root.style.setProperty('--menu-origin-y', `${Math.round(rect.bottom)}px`);
    }
    void panel;
    setMenuOpen(true);
  };

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuPanel.current?.contains(target) || menuButton.current?.contains(target))) return;
      setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  // The header shrinks a little after the page scrolls down, and expands at the top.
  useEffect(() => {
    const main = document.querySelector<HTMLElement>('main.tw-scroll');
    if (!main) return undefined;
    const onScroll = () => setScrolled(main.scrollTop > 24);
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (searchOpen) mobileSearch.current?.focus();
  }, [searchOpen]);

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

  const searchBox = (inputRef?: React.RefObject<HTMLInputElement | null>) => (
    <form
      className="freq-search-form flex w-full max-w-[400px] items-stretch md:min-w-0 xl:max-w-[520px]"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        onTab('SEARCH');
      }}
    >
      <input
        ref={inputRef}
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
    <header
      className={`safe-top sticky top-0 z-40 border-b border-white/10 bg-[#0b0d0b]/95 shadow-none ${scrolled ? 'freq-header-shrunk' : ''}`}
      data-scrolled={scrolled ? 'true' : 'false'}
    >
      <div
        className={`flex items-center gap-1 px-3 transition-[height] duration-200 sm:px-4 md:gap-1.5 md:px-4 lg:gap-2 lg:px-6 ${
          scrolled ? 'h-12 md:h-[52px] lg:h-14' : 'h-[54px] md:h-[60px] lg:h-16'
        }`}
      >
        {onMenu && (
          <button type="button" onClick={onMenu} className="mr-1 rounded-md p-2 text-tw-text hover:bg-tw-hover lg:hidden" aria-label="Open navigation menu" aria-haspopup="dialog">
            <List className="h-5 w-5" />
          </button>
        )}
        <button type="button" onClick={() => onTab('HOME')} className="mr-2 flex items-center gap-2 rounded-xl px-1 py-1 hover:bg-tw-hover md:mr-2 md:shrink-0 lg:mr-5 lg:gap-2.5" aria-label="FREQ home">
          <span className={`freq-nav-icon ${scrolled ? 'lg:h-8 lg:w-8' : 'lg:h-9 lg:w-9 lg:rounded-xl'}`}>
            <Radio className={`h-[18px] w-[18px] ${scrolled ? 'lg:h-[18px] lg:w-[18px]' : 'lg:h-5 lg:w-5'}`} />
          </span>
          <span className={`text-lg font-black tracking-tighter text-white ${scrolled ? 'lg:text-lg' : 'lg:text-xl'}`}>FREQ</span>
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

        <span className={`freq-collapsed-title ${scrolled && viewTitle ? 'is-in' : ''}`} aria-hidden={!scrolled}>{viewTitle}</span>
        <div className="mx-3 hidden min-w-0 flex-1 justify-center md:flex lg:mx-7">{searchBox()}</div>
        <div className="flex-1 md:hidden" />

        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          className="rounded-md p-2 text-tw-text hover:bg-tw-hover md:hidden"
          aria-label="Search"
          aria-expanded={searchOpen}
        >
          {searchOpen
            ? <X key="close" className="freq-icon-swap h-5 w-5" />
            : <Search key="open" className="freq-icon-swap h-5 w-5" />}
        </button>
        <button
          ref={menuButton}
          type="button"
          onClick={toggleMenu}
          className="rounded-md p-2 text-tw-text hover:bg-tw-hover md:hidden"
          aria-label="More pages"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <List className="h-5 w-5" />
        </button>
        <button type="button" onClick={onAlerts} className="relative rounded-md p-2 text-tw-text hover:bg-tw-hover md:shrink-0" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span key={unread} className="freq-badge-pop absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-tw-live px-1 text-[10px] font-bold text-white">{unread}</span>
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
      {searchOpen && (
        <div className="freq-search-drop border-t border-tw-border p-2 md:hidden">
          {searchBox(mobileSearch)}
        </div>
      )}
      {menuOpen && (
        <div ref={menuPanel} role="menu" aria-label="All FREQ pages" className="freq-more-menu md:hidden">
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onTab('HOME'); }}><Radio className="h-4 w-4" /> Home</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onTab('SEARCH'); }}><Search className="h-4 w-4" /> Search stations</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onTab('FOLLOWING'); }}><Bell className="h-4 w-4" /> Following</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onCharts?.(); }}><BarChart2 className="h-4 w-4" /> Charts</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onHistory?.(); }}><History className="h-4 w-4" /> History</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onAlerts(); }}><Clock className="h-4 w-4" /> Alerts</button>
          <button type="button" role="menuitem" className="freq-more-item" onClick={() => { setMenuOpen(false); onProfile(); }}><User className="h-4 w-4" /> Profile</button>
        </div>
      )}
    </header>
  );
};

export default TopNav;
