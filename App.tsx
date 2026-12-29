import React, { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { AppView, Station, AppNotification } from './types';
import { getStationById, loadLiveStations, readCachedStations } from './services/catalogService';
import BottomNavigation from './components/BottomNavigation';
import ProfileView from './components/ProfileView';
import NotificationsView from './components/NotificationsView';
import AuthView from './components/AuthView';
const AccountSettingsView = lazy(() => import('./components/AccountSettingsView'));
const BillingView = lazy(() => import('./components/BillingView'));
const StaffConsoleView = lazy(() => import('./components/StaffConsoleView'));
import WifiShareBar from './components/WifiShareBar';
import HomeFeed, { type HomeTab } from './components/HomeFeed';
import TopNav from './components/TopNav';
import SideRail from './components/SideRail';
const ChartsPage = lazy(() => import('./components/ChartsPage'));
const HistoryPage = lazy(() => import('./components/HistoryPage'));
const FollowingPage = lazy(() => import('./components/FollowingPage'));
const DjPage = lazy(() => import('./components/DjPage'));
const StationListenerView = lazy(() => import('./components/StationListenerView'));
import SiteLanding from './components/SiteLanding';
import FreqMark from './components/FreqMark';
import { recordChannelVisit } from './services/socialService';
import { visitHostName } from './shared/channelHistory';
import DesktopPlayerBar from './components/DesktopPlayerBar';
import TabletPlayerBar from './components/TabletPlayerBar';
import { useLayout } from './lib/useLayout';
import { BarChart2, Compass, Heart, History as HistoryIcon, Home as HomeIcon, Radio, RefreshCw, User as UserIcon, X } from './components/FreqIcons';
import OfflineScreen from './components/OfflineScreen';
import ListenerSkeleton from './components/ListenerSkeleton';
import { usePullToRefresh } from './lib/usePullToRefresh';
import { dedupeStations } from './shared/stationList';
import { useAuth } from './context/AuthContext';
import { isBundledListener } from './lib/clientMode';
import { isBackendConfigured } from './services/apiClient';
import { syncNativeListenerUrl } from './lib/nativeHostSync';
import { useLocalNetworkStation } from './lib/useLocalNetworkStation';
import { buildListenerHomeCatalog, isLocalNetworkStation } from './lib/listenerCatalog';
import { servedByStudioWifi } from './lib/hostBase';
import { useOnline } from './lib/useOnline';
const CohostConsole = lazy(() => import('./components/CohostConsole'));
import { showToast } from './lib/toast';
import { useFocusStage } from './lib/focusStage';
import { useSwipeNavigation } from './lib/touchGestures';
import { runViewTransition } from './lib/viewTransition';
import {
  claimCohostInvite,
  peekInvite,
  readCohostSession,
  type CohostSession,
  type InviteInfo,
} from './services/cohostService';

const bundledListener = isBundledListener();

const SplashScreen: React.FC = () => {
  const bundled = bundledListener;
  return (
    <div className="fixed inset-0 bg-freq-black flex flex-col items-center justify-center z-50">
      <div className="mb-5 grid h-20 w-20 place-items-center rounded-2xl border border-tw-border bg-tw-card">
        <FreqMark size={60} />
      </div>
      <h1 className="text-6xl font-black tracking-tighter text-white">FREQ</h1>
      <p className="mt-2 text-[11px] font-bold tracking-[0.4em] uppercase text-freq-neon">
        Own the air
      </p>
      <div className="mt-6 h-0.5 w-24 overflow-hidden rounded bg-tw-border">
        <div className="h-full w-1/2 animate-pulse-fast bg-freq-neon" />
      </div>
    </div>
  );
};

const App: React.FC = () => {
  const { user, requireAuth, isLoading: authLoading } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [showLanding, setShowLanding] = useState(() => {
    if (bundledListener) return false;
    const params = new URLSearchParams(window.location.search);
    if (params.has('station') || params.has('app')) return false;
    try { return window.localStorage.getItem('freq.entered') !== '1'; } catch { return true; }
  });
  const [djStation, setDjStation] = useState<Station | null>(null);
  const [currentView, setCurrentView] = useState<AppView>(AppView.HOME);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [activeStation, setActiveStation] = useState<Station | null>(null);
  const [activeHomeTab, setActiveHomeTab] = useState<HomeTab>('HOME');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [liveStations, setLiveStations] = useState<Station[]>(() => (bundledListener ? readCachedStations() : []));
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>(() =>
    bundledListener && readCachedStations().length > 0 ? 'ready' : 'loading',
  );
  const [catalogError, setCatalogError] = useState('');
  const [catalogRefreshing, setCatalogRefreshing] = useState(false);
  const catalogBusy = useRef(false);
  const [mountedTabs, setMountedTabs] = useState<Set<AppView>>(() => new Set(bundledListener ? [AppView.HOME] : []));
  const listenBackView = useRef<AppView>(AppView.HOME);
  const currentViewRef = useRef(currentView);
  currentViewRef.current = currentView;
  const mainRef = useRef<HTMLElement>(null);
  const scrollMemory = useRef<Partial<Record<AppView, number>>>({});
  const lastViewRef = useRef<AppView>(currentView);
  const prevCatalogRef = useRef(catalogState);
  const [handoff, setHandoff] = useState(false);

  // Skeleton handoff: when the first catalog lands, fade the real home in.
  useEffect(() => {
    if (prevCatalogRef.current === 'loading' && catalogState === 'ready') {
      setHandoff(true);
      const timer = window.setTimeout(() => setHandoff(false), 420);
      prevCatalogRef.current = catalogState;
      return () => window.clearTimeout(timer);
    }
    prevCatalogRef.current = catalogState;
    return undefined;
  }, [catalogState]);

  // Preserve the scroll position of each page when moving back and forward.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const previousView = lastViewRef.current;
    if (previousView === currentView) return;
    scrollMemory.current[previousView] = main.scrollTop;
    lastViewRef.current = currentView;
    const saved = scrollMemory.current[currentView] ?? 0;
    window.requestAnimationFrame(() => {
      if (mainRef.current) mainRef.current.scrollTop = saved;
    });
  }, [currentView]);

  useEffect(() => {
    if (currentView === AppView.LISTEN && mainRef.current) mainRef.current.scrollTop = 0;
  }, [activeStation?.id, currentView]);

  // FREQ co-host invite links (?station=<id>&cohost=<token>) open the co-host console that controls the desk.
  const initialParamsRef = useRef(new URLSearchParams(window.location.search));
  const forceListenRef = useRef(initialParamsRef.current.get('listen') === '1');
  const [cohostInviteToken, setCohostInviteToken] = useState(() => (initialParamsRef.current.get('cohost') || '').trim());
  const [cohostStationId, setCohostStationId] = useState(() => (initialParamsRef.current.get('station') || '').trim());
  const [inviteInfo, setInviteInfo] = useState<InviteInfo | null>(null);
  const [inviteError, setInviteError] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [cohostSession, setCohostSession] = useState<CohostSession | null>(() => {
    const sid = (initialParamsRef.current.get('station') || '').trim();
    if (!sid || initialParamsRef.current.get('listen') === '1') return null;
    return readCohostSession(sid);
  });
  const [consoleClosed, setConsoleClosed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const viewStack = useRef<AppView[]>([]);
  useFocusStage(Boolean(cohostInviteToken));
  const inviteClaimAttempt = useRef('');
  const inviteAuthOpened = useRef('');

  const online = useOnline();
  const layout = useLayout();
  const hasStation = user?.hasStation ?? false;
  const localNetworkStation = useLocalNetworkStation(bundledListener);
  const listenerStations = buildListenerHomeCatalog(localNetworkStation, liveStations);

  // Shareable station links: /?station=<id> opens that station straight away,
  // including an offline station that is not in the live catalog.
  const deepLinkDone = useRef(false);
  const deepLinkRequested = useRef(false);
  useEffect(() => {
    if (deepLinkDone.current) return;
    const wanted = (new URLSearchParams(window.location.search).get('station') || '').trim();
    if (!wanted) return;
    const match = listenerStations.find((station) => station.id === wanted || station.host === wanted || station.relayKey === wanted);
    if (match) {
      deepLinkDone.current = true;
      setActiveStation(match);
      setCurrentView(AppView.LISTEN);
      return;
    }
    if (deepLinkRequested.current) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(wanted)) {
      // Host/relay links need the live catalog loaded before we can say they are dead.
      if (listenerStations.length > 0) deepLinkDone.current = true;
      return;
    }
    deepLinkRequested.current = true;
    void getStationById(wanted).then((station) => {
      deepLinkDone.current = true;
      if (!station) return;
      setActiveStation(station);
      setCurrentView(AppView.LISTEN);
    });
  }, [listenerStations]);

  const refreshCatalog = useCallback(async (silent = false) => {
    if (catalogBusy.current) return;
    catalogBusy.current = true;
    if (!silent) setCatalogRefreshing(true);
    try {
      const result = await loadLiveStations();
      setLiveStations(dedupeStations<Station>(result.stations));
      if (result.ok) {
        setCatalogState('ready');
        setCatalogError('');
      } else {
        setCatalogError(result.error || 'Can’t reach FREQ. Check your connection and try again.');
        setCatalogState((result.stations?.length ?? 0) > 0 ? 'ready' : 'error');
      }
    } finally {
      catalogBusy.current = false;
      setCatalogRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (bundledListener && !online) {
      // No network: keep saved rows, stop polling. The effect reruns and refreshes when online returns.
      return;
    }
    void refreshCatalog(false);
    const timer = window.setInterval(() => void refreshCatalog(true), 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshCatalog(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [online, refreshCatalog]);

  // Keep the open station page in sync with the live catalog: new name, show
  // info, stream link, listener count, and off-air clear without a reload.
  useEffect(() => {
    setActiveStation((current) => {
      if (!current || isLocalNetworkStation(current)) return current;
      const match = liveStations.find(
        (station) =>
          station.id === current.id ||
          Boolean(current.relayKey && station.relayKey && station.relayKey === current.relayKey) ||
          (!current.relayKey && !station.relayKey && current.host && station.host === current.host),
      );
      if (match) return match;
      if (!current.isLive && !current.listenUrl) return current;
      return {
        ...current,
        isLive: false,
        phase: undefined,
        listeners: 0,
        listenUrl: undefined,
        showTitle: undefined,
        showDescription: undefined,
        currentTrack: undefined,
        controllerActivity: undefined,
        visualUrl: undefined,
        visualType: undefined,
        liveBreakdown: undefined,
      };
    });
  }, [liveStations]);
  const autoOpenedLocalListen = useRef(false);

  useEffect(() => {
    if (bundledListener) syncNativeListenerUrl();
  }, []);

  useEffect(() => {
    if (!bundledListener || !localNetworkStation || !servedByStudioWifi()) return;
    setActiveStation(localNetworkStation);
    if (autoOpenedLocalListen.current) return;
    autoOpenedLocalListen.current = true;
    setCurrentView(AppView.LISTEN);
  }, [localNetworkStation, bundledListener]);

  useEffect(() => {
    const listenerApp = /FREQListener/i.test(navigator.userAgent);
    const timer = setTimeout(() => setShowSplash(false), listenerApp ? 900 : 3000);
    return () => clearTimeout(timer);
  }, []);

  const authReturnView = useRef<AppView>(AppView.HOME);
  const openAuth = useCallback(
    (mode: 'signin' | 'signup' = 'signin') => {
      if (currentView !== AppView.AUTH) authReturnView.current = currentView;
      setAuthMode(mode);
      setCurrentView(AppView.AUTH);
    },
    [currentView],
  );

  // After login, sign-up, or "back", return to the page the listener came from.
  const closeAuth = useCallback(() => {
    setCurrentView(authReturnView.current === AppView.AUTH ? AppView.HOME : authReturnView.current);
  }, []);

  // Invite info for the signed-out gate (station name and role, never any secret).
  useEffect(() => {
    if (!cohostInviteToken) { setInviteInfo(null); return; }
    let dead = false;
    void peekInvite(cohostInviteToken)
      .then((info) => { if (!dead) setInviteInfo(info); })
      .catch(() => undefined);
    return () => { dead = true; };
  }, [cohostInviteToken]);

  // Signed out: open sign-in once so the invite can be claimed with a real FREQ account.
  useEffect(() => {
    if (authLoading || user || !cohostInviteToken || currentView === AppView.AUTH) return;
    if (inviteAuthOpened.current === cohostInviteToken) return;
    inviteAuthOpened.current = cohostInviteToken;
    openAuth('signin');
  }, [authLoading, user, cohostInviteToken, currentView, openAuth]);

  // Signed in with an invite link: claim it with the user's own FREQ session, then open the console.
  useEffect(() => {
    if (authLoading || !user || !cohostInviteToken) return;
    const attempt = `${cohostInviteToken}:${user.id}`;
    if (inviteClaimAttempt.current === attempt) return;
    inviteClaimAttempt.current = attempt;
    let dead = false;
    setInviteBusy(true);
    setInviteError('');
    void claimCohostInvite(cohostInviteToken)
      .then((session) => {
        if (dead) return;
        setCohostSession(session);
        setCohostStationId(session.stationId);
        setConsoleClosed(false);
        setCohostInviteToken('');
        setCurrentView(AppView.LISTEN);
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('cohost');
          url.searchParams.delete('console');
          url.searchParams.delete('listen');
          url.searchParams.set('station', session.stationId);
          window.history.replaceState({}, '', url.toString());
        } catch { /* history unavailable */ }
      })
      .catch((err) => {
        if (dead) return;
        inviteClaimAttempt.current = '';
        setInviteError(err instanceof Error ? err.message : 'Could not accept this invite.');
      })
      .finally(() => { if (!dead) setInviteBusy(false); });
    return () => { dead = true; };
  }, [authLoading, user, cohostInviteToken]);

  // Returning to a station that already has a saved co-host session opens the console.
  useEffect(() => {
    if (forceListenRef.current || consoleClosed || cohostInviteToken) return;
    const sid = cohostStationId;
    if (!sid || !user) return;
    const saved = readCohostSession(sid);
    if (saved) {
      setCohostSession(saved);
      if (currentView === AppView.HOME) setCurrentView(AppView.LISTEN);
    }
  }, [user, cohostStationId, currentView, consoleClosed, cohostInviteToken]);

  const guardListenerView = useCallback(
    (view: AppView): boolean => {
      if (bundledListener) {
        const allowed = [
          AppView.HOME,
          AppView.LISTEN,
          AppView.PROFILE,
          AppView.NOTIFICATIONS,
          AppView.AUTH,
          AppView.ACCOUNT,
          AppView.STAFF,
        ];
        return allowed.includes(view);
      }
      if (view === AppView.BILLING || view === AppView.ACCOUNT) {
        return requireAuth(() => openAuth('signin'));
      }
      return true;
    },
    [requireAuth, openAuth, bundledListener],
  );

  const handleTuneIn = (station: Station) => {
    const from = currentViewRef.current;
    if (from !== AppView.LISTEN && from !== AppView.AUTH) {
      viewStack.current.push(from);
      if (viewStack.current.length > 12) viewStack.current.shift();
    }
    if (bundledListener) {
      if (currentViewRef.current !== AppView.LISTEN) {
        listenBackView.current = currentViewRef.current === AppView.AUTH ? AppView.HOME : currentViewRef.current;
        try { window.history.pushState({ freq: 'station' }, ''); } catch { /* history unavailable */ }
      }
    }
    runViewTransition(() => {
      setActiveStation(station);
      setCurrentView(AppView.LISTEN);
    });
  };

  const leaveStation = useCallback(() => {
    if (bundledListener && typeof window !== 'undefined' && window.history.state?.freq === 'station') {
      window.history.back();
      return;
    }
    const back = listenBackView.current;
    setCurrentView(back === AppView.LISTEN || back === AppView.AUTH ? AppView.HOME : back);
  }, []);

  // Android hardware back: leave the station page when its history entry is gone.
  useEffect(() => {
    if (!bundledListener) return;
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { freq?: string } | null;
      if (currentViewRef.current === AppView.LISTEN && state?.freq !== 'station' && state?.freq !== 'nowplaying') {
        const back = listenBackView.current;
        setCurrentView(back === AppView.LISTEN || back === AppView.AUTH ? AppView.HOME : back);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!bundledListener) return;
    if ([AppView.HOME, AppView.CHARTS, AppView.HISTORY, AppView.FOLLOWING, AppView.PROFILE].includes(currentView)) {
      setMountedTabs((tabs) => (tabs.has(currentView) ? tabs : new Set(tabs).add(currentView)));
    }
  }, [currentView]);

  const pull = usePullToRefresh(
    () => refreshCatalog(false),
    bundledListener && currentView !== AppView.LISTEN && currentView !== AppView.AUTH,
  );

  const handleMarkAllRead = () => {
    if (!notifications.some((n) => !n.read)) return;
    const before = notifications;
    setNotifications(notifications.map((n) => ({ ...n, read: true })));
    showToast('All alerts marked read.', { action: { label: 'Undo', run: () => setNotifications(before) } });
  };

  const handleMarkRead = (id: string) => {
    const before = notifications;
    const target = notifications.find((n) => n.id === id);
    if (!target || target.read) return;
    setNotifications(notifications.map((n) => (n.id === id ? { ...n, read: true } : n)));
    showToast(`Marked ${target.title} read.`, { action: { label: 'Undo', run: () => setNotifications(before) } });
  };

  const enterApp = useCallback(() => {
    try { window.localStorage.setItem('freq.entered', '1'); } catch { /* private mode */ }
    setShowLanding(false);
  }, []);

  // Record one channel visit on tune-in: channel name, DJ/host on air and time. No tracks.
  const lastVisitKey = useRef('');
  useEffect(() => {
    if (currentView !== AppView.LISTEN) {
      lastVisitKey.current = '';
      return;
    }
    if (!activeStation) return;
    const key = `${activeStation.id}|${visitHostName(activeStation)}`;
    if (key === lastVisitKey.current) return;
    lastVisitKey.current = key;
    recordChannelVisit(activeStation);
  }, [currentView, activeStation]);

  const openDj = useCallback((station: Station) => {
    setDjStation(station);
    setCurrentView(AppView.DJ);
  }, []);

  const handleNavigation = (view: AppView) => {
    if ((view === AppView.NOTIFICATIONS || view === AppView.BILLING || view === AppView.STAFF) && !user) {
      openAuth('signin');
      return;
    }
    if (view === AppView.STAFF && user && !user.staff) {
      setCurrentView(AppView.PROFILE);
      return;
    }
    if (!guardListenerView(view)) return;
    if (bundledListener && currentViewRef.current === AppView.LISTEN) {
      try {
        if (window.history.state?.freq) window.history.replaceState(null, '');
      } catch { /* history unavailable */ }
    }
    if (view === AppView.DJ && !djStation) {
      const live = listenerStations.find((station) => station.isLive) || listenerStations[0] || null;
      setDjStation(live);
    }
    const from = currentViewRef.current;
    if (view !== from && from !== AppView.AUTH) {
      viewStack.current.push(from);
      if (viewStack.current.length > 12) viewStack.current.shift();
    }
    setDrawerOpen(false);
    setCurrentView(view);
  };

  const goHomeTab = (tab: HomeTab) => {
    setActiveHomeTab(tab);
    setCurrentView(AppView.HOME);
  };

  const unread = user ? notifications.filter((n) => !n.read).length : 0;
  const playerStation = activeStation ?? listenerStations.find((station) => station.isLive) ?? listenerStations[0] ?? null;

  // S9: the big page title shrinks into the header after the page scrolls.
  const viewTitle = currentView === AppView.HOME
    ? (activeHomeTab === 'BROWSE' ? 'Browse' : activeHomeTab === 'SEARCH' ? 'Search' : activeHomeTab === 'FOLLOWING' ? 'Following' : 'Home')
    : currentView === AppView.CHARTS ? 'Charts'
      : currentView === AppView.HISTORY ? 'History'
        : currentView === AppView.FOLLOWING ? 'Following'
          : currentView === AppView.LISTEN ? (activeStation?.name || 'Station')
            : currentView === AppView.PROFILE ? 'Profile'
              : currentView === AppView.NOTIFICATIONS ? 'Alerts'
                : currentView === AppView.ACCOUNT ? 'Account'
                  : currentView === AppView.BILLING ? 'Billing'
                    : currentView === AppView.STAFF ? 'Staff'
                      : currentView === AppView.DJ ? 'DJ page' : '';

  // S10: swipe from the left edge to go back one step.
  const handleEdgeBack = useCallback(() => {
    const from = currentViewRef.current;
    if (from === AppView.LISTEN) {
      leaveStation();
      return;
    }
    const previous = viewStack.current.pop();
    if (previous && previous !== AppView.AUTH && previous !== AppView.LISTEN) {
      setCurrentView(previous);
    } else {
      setCurrentView(AppView.HOME);
    }
  }, [leaveStation]);

  // S4: swipe left or right between the bottom tabs on touch screens.
  const swipeTabs: AppView[] = [AppView.HOME, AppView.CHARTS, AppView.HISTORY, AppView.FOLLOWING, AppView.PROFILE];
  const swipe = useSwipeNavigation({
    enabled: currentView !== AppView.AUTH,
    canEdgeBack: currentView !== AppView.HOME && currentView !== AppView.AUTH && !drawerOpen,
    onEdgeBack: handleEdgeBack,
    onTabSwipe: (direction) => {
      const index = swipeTabs.indexOf(currentViewRef.current);
      if (index < 0) return;
      const next = swipeTabs[index + (direction === 'next' ? 1 : -1)];
      if (next) handleNavigation(next);
    },
  });

  if (showSplash) {
    return <SplashScreen />;
  }

  const showCohostConsole = Boolean(cohostSession) && Boolean(user) && !forceListenRef.current && !consoleClosed && currentView === AppView.LISTEN
    && (!cohostStationId || cohostSession?.stationId === cohostStationId);
  if (showCohostConsole && cohostSession) {
    return (
      <Suspense fallback={<div className="grid min-h-dvh place-items-center bg-freq-black text-sm text-tw-muted">Loading console…</div>}>
        <CohostConsole
          session={cohostSession}
          onExit={() => {
            setConsoleClosed(true);
            setCurrentView(AppView.HOME);
          }}
        />
      </Suspense>
    );
  }

  if (showLanding && !user && currentView !== AppView.AUTH && !cohostInviteToken) {
    return (
      <SiteLanding
        stations={listenerStations}
        onEnter={enterApp}
        onSignIn={() => { enterApp(); openAuth('signin'); }}
        onSignUp={() => { enterApp(); openAuth('signup'); }}
      />
    );
  }

  return (
    <div
      className="h-dvh overflow-hidden bg-tw-bg text-tw-text font-sans relative flex flex-col selection:bg-freq-neon selection:text-black"
    >
      <div className="freq-aurora" aria-hidden="true" />
      {cohostInviteToken && !user && !authLoading && currentView !== AppView.AUTH && (
        <div className="freq-stage-scrim fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-md rounded-2xl border border-tw-border bg-tw-card p-5 text-tw-text">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-freq-neon">FREQ co-host invite</div>
            <h2 className="mt-2 text-xl font-black text-white">
              {inviteInfo ? `Join ${inviteInfo.stationName}` : 'You are invited to a station'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-tw-muted">
              {inviteInfo
                ? `Sign in or create your own FREQ account to accept this ${inviteInfo.roleLabel} invite. You never need the owner's password.`
                : 'Sign in or create your own FREQ account to accept this invite. You never need the owner\'s password.'}
            </p>
            {inviteInfo && inviteInfo.status !== 'active' && (
              <p className="mt-3 rounded-xl border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs font-semibold text-[#e2b7b7]">
                This invite is {inviteInfo.status}. Ask the station owner for a new link.
              </p>
            )}
            {inviteError && (
              <p role="alert" className="mt-3 rounded-xl border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs font-semibold text-[#e2b7b7]">{inviteError}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => { inviteAuthOpened.current = ''; openAuth('signin'); }} className="h-10 flex-1 rounded-xl bg-freq-neon px-4 text-sm font-black text-black">Sign in to accept</button>
              <button type="button" onClick={() => { inviteAuthOpened.current = ''; openAuth('signup'); }} className="h-10 flex-1 rounded-xl border border-tw-border px-4 text-sm font-bold text-tw-text">Create account</button>
            </div>
            <button type="button" onClick={() => { setCohostInviteToken(''); setInviteError(''); inviteClaimAttempt.current = ''; inviteAuthOpened.current = ''; const url = new URL(window.location.href); url.searchParams.delete('cohost'); window.history.replaceState({}, '', url.toString()); }} className="mt-3 text-xs text-tw-muted underline">Not now</button>
          </div>
        </div>
      )}
      {cohostInviteToken && user && inviteBusy && (
        <div className="freq-stage-scrim fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4">
          <div className="rounded-2xl border border-tw-border bg-tw-card px-6 py-5 text-center text-tw-text">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-freq-neon/30 border-t-freq-neon" />
            <p className="mt-3 text-sm font-bold">Joining {inviteInfo?.stationName || 'station'} as {inviteInfo?.roleLabel || 'co-host'}…</p>
          </div>
        </div>
      )}
      {cohostInviteToken && user && !inviteBusy && inviteError && currentView !== AppView.AUTH && (
        <div className="freq-stage-scrim fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-md rounded-2xl border border-tw-border bg-tw-card p-5 text-tw-text">
            <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-freq-neon">FREQ co-host invite</div>
            <h2 className="mt-2 text-xl font-black text-white">Could not accept this invite</h2>
            <p role="alert" className="mt-3 rounded-xl border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-sm font-semibold text-[#e2b7b7]">{inviteError}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => { void signOut(); inviteClaimAttempt.current = ''; inviteAuthOpened.current = ''; setConsoleClosed(false); openAuth('signin'); }} className="h-10 flex-1 rounded-xl bg-freq-neon px-4 text-sm font-black text-black">Use another account</button>
              <button type="button" onClick={() => { setCohostInviteToken(''); setInviteError(''); inviteClaimAttempt.current = ''; const url = new URL(window.location.href); url.searchParams.delete('cohost'); window.history.replaceState({}, '', url.toString()); }} className="h-10 flex-1 rounded-xl border border-tw-border px-4 text-sm font-bold text-tw-text">Dismiss</button>
            </div>
          </div>
        </div>
      )}
      {!online && (
        <div className="freq-offline relative z-20 px-4 py-2 text-center text-xs font-bold">
          You are offline. Showing saved stations. Listening and your page come back when the network does.
        </div>
      )}
      {!isBackendConfigured() && !bundledListener && (
        <div className="bg-freq-alert/15 text-freq-alert text-center text-xs font-mono py-2 px-4 border-b border-freq-alert/30">
          Accounts, billing, and stream settings need the FREQ API. Set DATABASE_URL and JWT_SECRET as Cloudflare secrets (see docs/CLOUDFLARE.md), then redeploy.
        </div>
      )}
      {!isBackendConfigured() && bundledListener && (
        <div className="bg-freq-alert/15 text-freq-alert text-center text-xs font-mono py-2 px-4 border-b border-freq-alert/30">
          Local listening only: this build has no FREQ server, so accounts and the cloud station catalog are unavailable. Add your Studio WiFi address in FREQ settings to listen.
        </div>
      )}
      <WifiShareBar />
      <TopNav
        user={user}
        tab={activeHomeTab}
        inHome={currentView === AppView.HOME}
        query={query}
        unread={unread}
        viewTitle={viewTitle}
        onMenu={() => setDrawerOpen(true)}
        onCharts={() => handleNavigation(AppView.CHARTS)}
        onHistory={() => handleNavigation(AppView.HISTORY)}
        onQuery={setQuery}
        onTab={goHomeTab}
        onAlerts={() => handleNavigation(AppView.NOTIFICATIONS)}
        onProfile={() => setCurrentView(AppView.PROFILE)}
        onSignIn={() => openAuth('signin')}
        onSignUp={() => openAuth('signup')}
      />

      {drawerOpen && <div className="freq-drawer-dismiss lg:hidden" aria-hidden="true" onClick={() => setDrawerOpen(false)} />}
      <aside className={`freq-push-drawer ${drawerOpen ? 'is-open' : ''}`} aria-label="Stations and pages" aria-hidden={!drawerOpen}>
        <div className="flex items-center justify-between px-4 pb-2 pt-3">
          <span className="flex items-center gap-2 text-sm font-black text-white"><Radio className="h-4 w-4 text-freq-neon" /> FREQ</span>
          <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-md p-1.5 text-tw-muted hover:text-white" aria-label="Close menu"><X className="h-4 w-4" /></button>
        </div>
        <nav className="grid gap-1 px-3 py-2" aria-label="Pages">
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); goHomeTab('HOME'); }}><HomeIcon className="h-4 w-4" /> Home</button>
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); goHomeTab('BROWSE'); }}><Compass className="h-4 w-4" /> Browse stations</button>
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); handleNavigation(AppView.CHARTS); }}><BarChart2 className="h-4 w-4" /> Charts</button>
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); handleNavigation(AppView.HISTORY); }}><HistoryIcon className="h-4 w-4" /> History</button>
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); handleNavigation(AppView.FOLLOWING); }}><Heart className="h-4 w-4" /> Following</button>
          <button type="button" className="freq-drawer-link" onClick={() => { setDrawerOpen(false); handleNavigation(AppView.PROFILE); }}><UserIcon className="h-4 w-4" /> Profile</button>
        </nav>
        <div className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[0.12em] text-tw-muted">Stations</div>
        <ul className="freq-edge-fade min-h-0 flex-1 overflow-y-auto px-2 pb-6">
          {listenerStations.slice(0, 14).map((station) => (
            <li key={station.id}>
              <button type="button" className="freq-drawer-station" onClick={() => { setDrawerOpen(false); handleTuneIn(station); }}>
                <img src={station.avatarUrl} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" draggable={false} />
                <span className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-xs font-bold text-white">{station.name}</span>
                  <span className="block truncate text-[11px] text-tw-muted">{station.isLive ? 'On air' : 'Off air'}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className={`freq-shell-push relative z-10 flex flex-1 min-h-0 ${drawerOpen ? 'is-drawer-open' : ''}`}>
      {[AppView.HOME, AppView.LISTEN, AppView.CHARTS, AppView.HISTORY, AppView.FOLLOWING, AppView.DJ, AppView.PROFILE].includes(currentView) && (
        <SideRail
          stations={listenerStations}
          activeId={activeStation?.id}
          onSelect={handleTuneIn}
          currentView={currentView}
          homeTab={activeHomeTab}
          onNavigate={handleNavigation}
          onHomeTab={goHomeTab}
        />
      )}
      <main
        ref={mainRef}
        className={`tw-scroll flex-1 min-w-0 min-h-0 flex flex-col relative overflow-y-auto overflow-x-hidden pb-14 md:pb-0 ${handoff ? 'freq-handoff' : ''}`}
        onTouchStartCapture={swipe.onTouchStart}
        onTouchEndCapture={swipe.onTouchEnd}
        {...(bundledListener ? pull.handlers : {})}
      >
        {bundledListener && currentView !== AppView.LISTEN && currentView !== AppView.AUTH && (
          <div
            className={`freq-pull ${pull.refreshing ? 'is-refreshing' : ''}`}
            style={{ height: pull.pull }}
            aria-hidden={pull.pull === 0}
          >
            <RefreshCw className={`h-4 w-4 ${pull.refreshing ? 'animate-spin' : ''}`} />
            <span>{pull.refreshing ? 'Refreshing…' : pull.ready ? 'Release to refresh' : 'Pull to refresh'}</span>
          </div>
        )}
        {bundledListener && currentView === AppView.HOME && listenerStations.length === 0 && (
          catalogState === 'loading' && online ? (
            <ListenerSkeleton />
          ) : (
            <OfflineScreen
              online={online}
              error={catalogError}
              retrying={catalogRefreshing}
              onRetry={() => void refreshCatalog(false)}
            />
          )
        )}
        <Suspense fallback={<div className="p-6 text-sm text-tw-muted">Loading…</div>}>
        {(bundledListener ? mountedTabs.has(AppView.HOME) || currentView === AppView.HOME : currentView === AppView.HOME) && (
          <div
            className={
              bundledListener
                ? listenerStations.length === 0
                  ? 'hidden'
                  : currentView === AppView.HOME
                    ? 'flex min-h-0 flex-1 flex-col'
                    : 'hidden'
                : 'contents'
            }
          >
          <HomeFeed
            stations={listenerStations}
            tab={activeHomeTab}
            query={query}
            category={category}
            signedIn={Boolean(user)}
            loading={bundledListener && catalogState === 'loading' && listenerStations.length === 0}
            onCategory={setCategory}
            onTuneIn={handleTuneIn}
            onBrowse={() => goHomeTab('BROWSE')}
            onSignIn={() => openAuth('signin')}
            onSignUp={() => openAuth('signup')}
            onOpenProfile={() => setCurrentView(AppView.PROFILE)}
            onOpenCharts={() => handleNavigation(AppView.CHARTS)}
          />
          </div>
        )}
        {currentView === AppView.LISTEN && activeStation && (
          <StationListenerView
            station={activeStation}
            onNeedSignIn={() => openAuth('signin')}
            onOpenDj={openDj}
            onBack={bundledListener ? leaveStation : undefined}
          />
        )}
        {(bundledListener ? mountedTabs.has(AppView.CHARTS) || currentView === AppView.CHARTS : currentView === AppView.CHARTS) && (
          <div className={bundledListener ? (currentView === AppView.CHARTS ? 'flex min-h-0 flex-1 flex-col' : 'hidden') : 'contents'}>
            <ChartsPage
              onTuneIn={handleTuneIn}
              stations={listenerStations}
              onHistory={() => handleNavigation(AppView.HISTORY)}
            />
          </div>
        )}
        {(bundledListener ? mountedTabs.has(AppView.HISTORY) || currentView === AppView.HISTORY : currentView === AppView.HISTORY) && (
          <div className={bundledListener ? (currentView === AppView.HISTORY ? 'flex min-h-0 flex-1 flex-col' : 'hidden') : 'contents'}>
            <HistoryPage onTuneIn={handleTuneIn} stations={listenerStations} />
          </div>
        )}
        {(bundledListener ? mountedTabs.has(AppView.FOLLOWING) || currentView === AppView.FOLLOWING : currentView === AppView.FOLLOWING) && (
          <div className={bundledListener ? (currentView === AppView.FOLLOWING ? 'flex min-h-0 flex-1 flex-col' : 'hidden') : 'contents'}>
            <FollowingPage stations={listenerStations} onTuneIn={handleTuneIn}
              onSignIn={() => openAuth('signin')} onOpenDj={openDj} onBrowse={() => goHomeTab('BROWSE')} />
          </div>
        )}
        {currentView === AppView.DJ && (
          <DjPage station={djStation} onBack={() => setCurrentView(AppView.HOME)} onOpenStation={(station) => { setDjStation(station); handleTuneIn(station); }} />
        )}
        {currentView === AppView.AUTH && (
          <AuthView onClose={closeAuth} initialMode={authMode} />
        )}
        {currentView === AppView.ACCOUNT && user && (
          <AccountSettingsView onBack={() => setCurrentView(AppView.PROFILE)} />
        )}
        {currentView === AppView.BILLING && user && (
          <BillingView onBack={() => setCurrentView(AppView.PROFILE)} onNavigate={handleNavigation} />
        )}
        {currentView === AppView.STAFF && user?.staff && (
          <StaffConsoleView onBack={() => setCurrentView(AppView.PROFILE)} />
        )}
        {currentView === AppView.PROFILE && (
          <ProfileView
            hasStation={hasStation}
            onNavigate={handleNavigation}
            onSignIn={() => openAuth('signin')}
          />
        )}
        {currentView === AppView.NOTIFICATIONS && (
          <NotificationsView notifications={notifications} onMarkAllRead={handleMarkAllRead} onMarkRead={handleMarkRead} />
        )}
        </Suspense>
      </main>
      </div>

      {currentView === AppView.HOME && layout === 'desktop' && (
        <DesktopPlayerBar station={playerStation} onOpen={handleTuneIn} onBrowse={() => goHomeTab('BROWSE')} />
      )}

      {currentView === AppView.HOME && layout === 'tablet' && (
        <TabletPlayerBar station={playerStation} onOpen={handleTuneIn} onBrowse={() => goHomeTab('BROWSE')} />
      )}

      {currentView !== AppView.AUTH && (
        <BottomNavigation
          currentView={currentView}
          onNavigate={handleNavigation}
          homeTab={activeHomeTab}
          onHomeTab={goHomeTab}
          unread={unread}
          alwaysVisible={bundledListener}
        />
      )}
    </div>
  );
};

export default App;
