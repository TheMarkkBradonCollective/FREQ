import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppView, Station, AppNotification } from './types';
import { getStationById, loadLiveStations, readCachedStations } from './services/catalogService';
import BroadcasterStudio from './components/BroadcasterStudio';
import StationListenerView from './components/StationListenerView';
import DesktopBroadcastControls from './components/DesktopBroadcastControls';
import CreateStationWizard from './components/CreateStationWizard';
import CreatorDashboard from './components/CreatorDashboard';
import HostChannelBar, { LiveNowRow } from './components/ChannelGoLive';
import type { StationChannel } from './shared/liveBreakdown';
import { readSelectedChannelName } from './services/channelService';
import ShowScheduler from './components/ShowScheduler';
import MusicManager from './components/MusicManager';
import MonetizationHub from './components/MonetizationHub';
import AnalyticsDashboard from './components/AnalyticsDashboard';
import SettingsView from './components/SettingsView';
import BottomNavigation from './components/BottomNavigation';
import ProfileView from './components/ProfileView';
import NotificationsView from './components/NotificationsView';
import AuthView from './components/AuthView';
import AccountSettingsView from './components/AccountSettingsView';
import BillingView from './components/BillingView';
import HostAppsGate from './components/HostAppsGate';
import StaffConsoleView from './components/StaffConsoleView';
import WifiShareBar from './components/WifiShareBar';
import HomeFeed, { type HomeTab } from './components/HomeFeed';
import TopNav from './components/TopNav';
import SideRail from './components/SideRail';
import ChartsPage from './components/ChartsPage';
import HistoryPage from './components/HistoryPage';
import FollowingPage from './components/FollowingPage';
import DjPage from './components/DjPage';
import SiteLanding from './components/SiteLanding';
import FreqMark from './components/FreqMark';
import { recordChannelVisit } from './services/socialService';
import { visitHostName } from './shared/channelHistory';
import DesktopPlayerBar from './components/DesktopPlayerBar';
import TabletPlayerBar from './components/TabletPlayerBar';
import { useLayout } from './lib/useLayout';
import { Radio, RefreshCw } from 'lucide-react';
import OfflineScreen from './components/OfflineScreen';
import ListenerSkeleton from './components/ListenerSkeleton';
import { usePullToRefresh } from './lib/usePullToRefresh';
import { dedupeStations } from './shared/stationList';
import { useAuth } from './context/AuthContext';
import { markStationCreated } from './services/authService';
import { isDesktopHost } from './lib/desktopHost';
import { isBundledListener } from './lib/clientMode';
import { isBackendConfigured } from './services/apiClient';
import { localHostEntryView } from './lib/hostEntry';
import { syncNativeListenerUrl } from './lib/nativeHostSync';
import { useLocalNetworkStation } from './lib/useLocalNetworkStation';
import { buildListenerHomeCatalog, isLocalNetworkStation } from './lib/listenerCatalog';
import { servedByStudioWifi } from './lib/hostBase';
import { useOnline } from './lib/useOnline';
import CohostConsole from './components/CohostConsole';
import TeamRoom from './components/TeamRoom';
import {
  claimCohostInvite,
  peekInvite,
  readCohostSession,
  type CohostSession,
  type InviteInfo,
} from './services/cohostService';

const bundledListener = isBundledListener();
const desktopHostShell = isDesktopHost();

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
  const { user, requireAuth, refreshUser, signOut, isLoading: authLoading } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [showLanding, setShowLanding] = useState(() => {
    if (bundledListener || desktopHostShell) return false;
    const params = new URLSearchParams(window.location.search);
    if (params.has('station') || params.has('app')) return false;
    try { return window.localStorage.getItem('freq.entered') !== '1'; } catch { return true; }
  });
  const [djStation, setDjStation] = useState<Station | null>(null);
  const [currentView, setCurrentView] = useState<AppView>(() =>
    desktopHostShell ? localHostEntryView() : AppView.HOME,
  );
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [activeStation, setActiveStation] = useState<Station | null>(null);
  const [activeHomeTab, setActiveHomeTab] = useState<HomeTab>('HOME');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [navMode, setNavMode] = useState<'LISTENER' | 'CREATOR'>(() =>
    desktopHostShell ? 'CREATOR' : 'LISTENER',
  );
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
  const [selectedChannelName, setSelectedChannelName] = useState(() => readSelectedChannelName());

  // FREQ 1.4.10: co-host invite links (?station=<id>&cohost=<token>) and the browser console.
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
  // Channel team room opens in the same tab via #team=<stationId>.
  const readTeamHash = () => {
    const match = /^#team=([^&]+)/.exec(window.location.hash || '');
    return match ? decodeURIComponent(match[1]) : '';
  };
  const [teamRoomStationId, setTeamRoomStationId] = useState(readTeamHash);
  useEffect(() => {
    const onHash = () => setTeamRoomStationId(readTeamHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const closeTeamRoom = () => {
    window.history.replaceState({}, '', window.location.pathname + window.location.search);
    setTeamRoomStationId('');
    setCurrentView(AppView.HOME);
  };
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
    const fastSplash = listenerApp || desktopHostShell;
    const timer = setTimeout(() => setShowSplash(false), fastSplash ? 900 : 3000);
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

  const guardCreatorView = useCallback(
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
      const creatorViews = [
        AppView.DASHBOARD,
        AppView.CREATE_STATION,
        AppView.SCHEDULE,
        AppView.MUSIC_MANAGER,
        AppView.MONETIZATION,
        AppView.ANALYTICS,
        AppView.SETTINGS,
        AppView.HOST_APPS,
        AppView.BILLING,
        AppView.ACCOUNT,
      ];
      if (!creatorViews.includes(view) && view !== AppView.PROFILE) return true;
      if (view === AppView.PROFILE || view === AppView.HOST_APPS) return true;
      if (view === AppView.STUDIO && isDesktopHost()) return true;
      return requireAuth(() => openAuth('signin'));
    },
    [requireAuth, openAuth, bundledListener],
  );

  const handleTuneIn = (station: Station) => {
    if (bundledListener) {
      if (currentViewRef.current !== AppView.LISTEN) {
        listenBackView.current = currentViewRef.current === AppView.AUTH ? AppView.HOME : currentViewRef.current;
        try { window.history.pushState({ freq: 'station' }, ''); } catch { /* history unavailable */ }
      }
    }
    setActiveStation(station);
    setCurrentView(AppView.LISTEN);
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
    setNotifications(notifications.map((n) => ({ ...n, read: true })));
  };

  const openStudioForChannel = useCallback((channel: StationChannel | null) => {
    if (channel) setSelectedChannelName(channel.name);
    setNavMode('CREATOR');
    setCurrentView(isDesktopHost() ? AppView.STUDIO : AppView.HOST_APPS);
  }, []);

  const handleStationCreated = async (data: { name?: string; channel?: StationChannel }) => {
    if (data.channel) {
      setSelectedChannelName(data.channel.name);
      if (user) refreshUser();
    } else if (user) {
      await markStationCreated(data.name ?? 'My Station');
      refreshUser();
    }
    setNavMode('CREATOR');
    setCurrentView(isDesktopHost() ? AppView.STUDIO : AppView.HOST_APPS);
  };

  const hostReturnView = useRef<AppView>(AppView.HOME);
  const openLocalHost = useCallback(() => {
    if (currentView !== AppView.HOST_APPS) hostReturnView.current = currentView;
    // The web Go on air page is a download guide, so keep the listener tabs underneath.
    if (isDesktopHost()) setNavMode('CREATOR');
    setCurrentView(localHostEntryView());
  }, [currentView]);

  // Back from the Go on air page returns to the page the listener came from.
  const closeHostApps = useCallback(() => {
    const back = hostReturnView.current;
    setCurrentView(back !== AppView.HOST_APPS && back !== AppView.STUDIO && back !== AppView.AUTH ? back : hasStation ? AppView.DASHBOARD : AppView.HOME);
  }, [hasStation]);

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
    if (view === AppView.STUDIO) {
      setNavMode('CREATOR');
      setCurrentView(isDesktopHost() ? AppView.STUDIO : AppView.HOST_APPS);
      return;
    }
    if ((view === AppView.NOTIFICATIONS || view === AppView.BILLING || view === AppView.STAFF) && !user) {
      openAuth('signin');
      return;
    }
    if (view === AppView.STAFF && user && !user.staff) {
      setCurrentView(AppView.PROFILE);
      return;
    }
    if (!guardCreatorView(view)) return;
    if (bundledListener && currentViewRef.current === AppView.LISTEN) {
      try {
        if (window.history.state?.freq) window.history.replaceState(null, '');
      } catch { /* history unavailable */ }
    }
    if (view === AppView.DJ && !djStation) {
      const live = listenerStations.find((station) => station.isLive) || listenerStations[0] || null;
      setDjStation(live);
    }
    setCurrentView(view);
  };

  const goHomeTab = (tab: HomeTab) => {
    setActiveHomeTab(tab);
    setCurrentView(AppView.HOME);
  };

  const unread = user ? notifications.filter((n) => !n.read).length : 0;
  const playerStation = activeStation ?? listenerStations.find((station) => station.isLive) ?? listenerStations[0] ?? null;

  if (showSplash) {
    return <SplashScreen />;
  }

  if (teamRoomStationId && user) {
    return <TeamRoom stationId={teamRoomStationId} onExit={closeTeamRoom} />;
  }

  const showCohostConsole = Boolean(cohostSession) && Boolean(user) && !forceListenRef.current && !consoleClosed && currentView === AppView.LISTEN
    && (!cohostStationId || cohostSession?.stationId === cohostStationId);
  if (showCohostConsole && cohostSession) {
    return (
      <CohostConsole
        session={cohostSession}
        onExit={() => {
          setConsoleClosed(true);
          setCurrentView(AppView.HOME);
        }}
      />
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
      className="h-dvh overflow-hidden bg-tw-bg text-tw-text font-sans animate-fade-in relative flex flex-col selection:bg-freq-neon selection:text-black"
    >
      <div className="freq-aurora" aria-hidden="true" />
      {cohostInviteToken && !user && !authLoading && currentView !== AppView.AUTH && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-tw-border bg-tw-card p-5 text-tw-text shadow-2xl">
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
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="rounded-2xl border border-tw-border bg-tw-card px-6 py-5 text-center text-tw-text shadow-2xl">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-freq-neon/30 border-t-freq-neon" />
            <p className="mt-3 text-sm font-bold">Joining {inviteInfo?.stationName || 'station'} as {inviteInfo?.roleLabel || 'co-host'}…</p>
          </div>
        </div>
      )}
      {cohostInviteToken && user && !inviteBusy && inviteError && currentView !== AppView.AUTH && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-tw-border bg-tw-card p-5 text-tw-text shadow-2xl">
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
          You are offline — showing saved stations. Listening and your page come back when the network does.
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
        onQuery={setQuery}
        onTab={goHomeTab}
        onAlerts={() => handleNavigation(AppView.NOTIFICATIONS)}
        onProfile={() => setCurrentView(AppView.PROFILE)}
        onSignIn={() => openAuth('signin')}
        onSignUp={() => openAuth('signup')}
        onHostWifi={bundledListener ? undefined : openLocalHost}
      />

      <div className="relative z-10 flex flex-1 min-h-0">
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
        className="tw-scroll flex-1 min-w-0 min-h-0 flex flex-col relative overflow-y-auto overflow-x-hidden pb-14 md:pb-0"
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
            onHostWifi={bundledListener ? undefined : openLocalHost}
            onOpenCharts={() => handleNavigation(AppView.CHARTS)}
            liveRow={<LiveNowRow stations={listenerStations} onTuneIn={handleTuneIn} />}
            hostPanel={
              !bundledListener ? (
                <HostChannelBar
                  signedIn={Boolean(user)}
                  onOpenStudio={openStudioForChannel}
                  onChannelsChanged={() => void refreshUser()}
                  desktopStudio={isDesktopHost()}
                />
              ) : undefined
            }
          />
          </div>
        )}
        {currentView === AppView.STUDIO && isDesktopHost() && (
          <>
            <DesktopBroadcastControls />
            <BroadcasterStudio />
          </>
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
        {currentView === AppView.HOST_APPS && (
          <HostAppsGate onBack={closeHostApps} channelName={selectedChannelName} />
        )}
        {currentView === AppView.CREATE_STATION && (
          <CreateStationWizard onComplete={handleStationCreated} onCancel={() => setCurrentView(AppView.HOME)} />
        )}
        {currentView === AppView.DASHBOARD && user && (
          <CreatorDashboard
            onNavigate={handleNavigation}
            signedIn={Boolean(user)}
            onOpenStudio={openStudioForChannel}
            onChannelsChanged={() => void refreshUser()}
            desktopStudio={isDesktopHost()}
          />
        )}
        {currentView === AppView.SCHEDULE && <ShowScheduler onBack={() => setCurrentView(AppView.DASHBOARD)} />}
        {currentView === AppView.MUSIC_MANAGER && <MusicManager onBack={() => setCurrentView(AppView.DASHBOARD)} />}
        {currentView === AppView.MONETIZATION && (
          <MonetizationHub onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.ANALYTICS && (
          <AnalyticsDashboard onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.SETTINGS && <SettingsView onBack={() => setCurrentView(AppView.DASHBOARD)} />}
        {currentView === AppView.STAFF && user?.staff && (
          <StaffConsoleView onBack={() => setCurrentView(AppView.PROFILE)} />
        )}
        {currentView === AppView.PROFILE && (
          <ProfileView
            mode={navMode}
            hasStation={hasStation}
            onSwitchMode={(mode) => {
              if (bundledListener && mode === 'CREATOR') return;
              setNavMode(mode);
              if (mode === 'CREATOR' && !user) {
                openLocalHost();
                return;
              }
              setCurrentView(mode === 'CREATOR' && hasStation ? AppView.DASHBOARD : AppView.HOME);
            }}
            onNavigate={handleNavigation}
            onSignIn={() => openAuth('signin')}
            onHostWifi={bundledListener ? undefined : openLocalHost}
          />
        )}
        {currentView === AppView.NOTIFICATIONS && (
          <NotificationsView notifications={notifications} onMarkAllRead={handleMarkAllRead} />
        )}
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
          mode={navMode}
          homeTab={activeHomeTab}
          onHomeTab={goHomeTab}
          unread={unread}
          alwaysVisible={bundledListener || navMode === 'CREATOR'}
        />
      )}
    </div>
  );
};

export default App;
