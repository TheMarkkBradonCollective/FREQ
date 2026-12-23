import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppView, Station, AppNotification } from './types';
import { listLiveStations } from './services/catalogService';
import BroadcasterStudio from './components/BroadcasterStudio';
import StationListenerView from './components/StationListenerView';
import DesktopBroadcastControls from './components/DesktopBroadcastControls';
import AudioVisualizer from './components/AudioVisualizer';
import CreateStationWizard from './components/CreateStationWizard';
import CreatorDashboard from './components/CreatorDashboard';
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
import DesktopPlayerBar from './components/DesktopPlayerBar';
import TabletPlayerBar from './components/TabletPlayerBar';
import { useLayout } from './lib/useLayout';
import { Radio } from 'lucide-react';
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

const bundledListener = isBundledListener();
const desktopHostShell = isDesktopHost();

const SplashScreen: React.FC = () => {
  const bundled = bundledListener;
  const accent = bundled ? '#00ff41' : '#9147ff';
  return (
    <div className="fixed inset-0 bg-tw-bg flex flex-col items-center justify-center z-50 animate-fade-out" style={{ animationDelay: '2.5s' }}>
      <div className="w-64 h-32 mb-6 opacity-90">
        <AudioVisualizer isActive={true} barCount={20} color={accent} />
      </div>
      <div className="flex items-center gap-3 mb-3">
        <span
          className={`grid h-14 w-14 place-items-center rounded-xl ${bundled ? 'bg-freq-neon text-black shadow-[0_0_24px_rgba(0,255,65,0.35)]' : 'bg-tw-purple'}`}
        >
          <Radio className={`h-8 w-8 ${bundled ? 'text-black' : 'text-white'}`} />
        </span>
        <h1 className="text-7xl font-black tracking-tighter text-white">FREQ</h1>
      </div>
      <p
        className={`text-sm font-semibold tracking-[0.4em] uppercase animate-pulse-fast ${bundled ? 'text-freq-electric' : 'text-tw-purple-l'}`}
      >
        Own the air
      </p>
    </div>
  );
};

const App: React.FC = () => {
  const { user, requireAuth, refreshUser } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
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
  const [liveStations, setLiveStations] = useState<Station[]>([]);

  const online = useOnline();
  const layout = useLayout();
  const hasStation = user?.hasStation ?? false;
  const localNetworkStation = useLocalNetworkStation(bundledListener);
  const listenerStations = buildListenerHomeCatalog(localNetworkStation, liveStations);

  // Shareable station links: /?station=<id> opens that station straight away.
  const deepLinkDone = useRef(false);
  useEffect(() => {
    if (deepLinkDone.current) return;
    const wanted = new URLSearchParams(window.location.search).get('station');
    if (!wanted || listenerStations.length === 0) return;
    const match = listenerStations.find((station) => station.id === wanted || station.host === wanted);
    if (!match) return;
    deepLinkDone.current = true;
    setActiveStation(match);
    setCurrentView(AppView.LISTEN);
  }, [listenerStations]);

  useEffect(() => {
    let stop = false;
    const load = () => {
      void listLiveStations()
        .then((rows) => {
          if (!stop) setLiveStations(rows);
        })
        .catch(() => {
          if (!stop) setLiveStations([]);
        });
    };
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  // Keep the open station page in sync with the live catalog: new name, show
  // info, stream link, listener count, and off-air clear without a reload.
  useEffect(() => {
    setActiveStation((current) => {
      if (!current || isLocalNetworkStation(current)) return current;
      const match = liveStations.find((station) => station.id === current.id || (current.host && station.host === current.host));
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
    setActiveStation(station);
    setCurrentView(AppView.LISTEN);
  };

  const handleMarkAllRead = () => {
    setNotifications(notifications.map((n) => ({ ...n, read: true })));
  };

  const handleStationCreated = async (data: { name?: string }) => {
    if (user) {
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

  return (
    <div
      className="h-dvh overflow-hidden bg-tw-bg text-tw-text font-sans animate-fade-in relative flex flex-col selection:bg-freq-neon selection:text-black"
    >
      <div className="freq-aurora" aria-hidden="true" />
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
      {(currentView === AppView.HOME || currentView === AppView.LISTEN) && (
        <SideRail stations={listenerStations} activeId={activeStation?.id} onSelect={handleTuneIn} />
      )}
      <main className="tw-scroll flex-1 min-w-0 min-h-0 flex flex-col relative overflow-y-auto overflow-x-hidden pb-14 md:pb-0">
        {currentView === AppView.HOME && (
          <HomeFeed
            stations={listenerStations}
            tab={activeHomeTab}
            query={query}
            category={category}
            signedIn={Boolean(user)}
            onCategory={setCategory}
            onTuneIn={handleTuneIn}
            onBrowse={() => goHomeTab('BROWSE')}
            onSignIn={() => openAuth('signin')}
            onSignUp={() => openAuth('signup')}
            onOpenProfile={() => setCurrentView(AppView.PROFILE)}
            onHostWifi={bundledListener ? undefined : openLocalHost}
          />
        )}
        {currentView === AppView.STUDIO && isDesktopHost() && (
          <>
            <DesktopBroadcastControls />
            <BroadcasterStudio />
          </>
        )}
        {currentView === AppView.LISTEN && activeStation && (
          <StationListenerView station={activeStation} onNeedSignIn={() => openAuth('signin')} />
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
          <HostAppsGate onBack={closeHostApps} />
        )}
        {currentView === AppView.CREATE_STATION && (
          <CreateStationWizard onComplete={handleStationCreated} onCancel={() => setCurrentView(AppView.HOME)} />
        )}
        {currentView === AppView.DASHBOARD && user && <CreatorDashboard onNavigate={handleNavigation} />}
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
