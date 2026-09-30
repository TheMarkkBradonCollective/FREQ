import React, { useState, useEffect, useCallback } from 'react';
import { AppView, Station, AppNotification } from './types';
import { MOCK_STATIONS, MOCK_NOTIFICATIONS } from './constants';
import StationCard from './components/StationCard';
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
import WifiShareBar from './components/WifiShareBar';
import { Radio, MapPin, Search, User } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { markStationCreated } from './services/authService';
import { isDesktopHost } from './lib/desktopHost';
import { isBundledListener } from './lib/clientMode';
import { isSupabaseConfigured } from './services/supabaseClient';

const bundledListener = isBundledListener();

const SplashScreen: React.FC = () => (
  <div className="fixed inset-0 bg-black flex flex-col items-center justify-center z-50 animate-fade-out" style={{ animationDelay: '2.5s' }}>
    <div className="w-64 h-32 mb-6 opacity-80">
      <AudioVisualizer isActive={true} barCount={20} color="#00ff41" />
    </div>
    <h1 className="text-8xl font-black tracking-tighter text-white mb-4 animate-pulse">
      FREQ
    </h1>
    <p className="text-freq-neon font-mono text-lg tracking-[0.5em] uppercase animate-pulse-fast">
      Own the Air.
    </p>
  </div>
);

type HomeTab = 'LIVE' | 'GENRES' | 'FOLLOWING' | 'LOCAL' | 'SEARCH';

const App: React.FC = () => {
  const { user, requireAuth, refreshUser } = useAuth();
  const [showSplash, setShowSplash] = useState(true);
  const [currentView, setCurrentView] = useState<AppView>(AppView.HOME);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [activeStation, setActiveStation] = useState<Station | null>(null);
  const [activeHomeTab, setActiveHomeTab] = useState<HomeTab>('LIVE');
  const [navMode, setNavMode] = useState<'LISTENER' | 'CREATOR'>(bundledListener ? 'LISTENER' : 'LISTENER');
  const [notifications, setNotifications] = useState<AppNotification[]>(MOCK_NOTIFICATIONS);

  const hasStation = user?.hasStation ?? false;

  useEffect(() => {
    const listenerApp = /FREQListener/i.test(navigator.userAgent);
    const timer = setTimeout(() => setShowSplash(false), listenerApp ? 900 : 3000);
    return () => clearTimeout(timer);
  }, []);

  const openAuth = useCallback((mode: 'signin' | 'signup' = 'signin') => {
    setAuthMode(mode);
    setCurrentView(AppView.AUTH);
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

  const handleNavigation = (view: AppView) => {
    if (view === AppView.STUDIO) {
      setCurrentView(isDesktopHost() ? AppView.STUDIO : AppView.HOST_APPS);
      return;
    }
    if ((view === AppView.NOTIFICATIONS || view === AppView.BILLING) && !user) {
      openAuth('signin');
      return;
    }
    if (!guardCreatorView(view)) return;
    setCurrentView(view);
  };

  const renderHome = () => (
    <div className="p-6 max-w-7xl mx-auto pb-24">
      <div className="mb-10 text-center pt-8">
        <h1 className="text-5xl md:text-7xl font-black tracking-tighter mb-4 text-white">
          OWN THE <span className="text-transparent bg-clip-text bg-gradient-to-r from-freq-neon to-freq-electric">AIR.</span>
        </h1>
        <p className="text-gray-400 text-lg max-w-2xl mx-auto font-light">
          {bundledListener
            ? 'Listen from the app on your phone. Live audio comes from FREQ Studio on your WiFi when a show is running.'
            : 'Public radio for listeners on the web and mobile. Creators configure here, broadcast from the desktop app.'}
        </p>
      </div>

      <div className="flex items-center justify-center gap-2 md:gap-8 mb-10 border-b border-zinc-800 pb-1 overflow-x-auto scrollbar-hide">
        {['LIVE', 'GENRES', 'FOLLOWING', 'LOCAL', 'SEARCH'].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveHomeTab(tab as HomeTab)}
            className={`text-xs md:text-sm font-mono font-bold tracking-widest pb-4 px-4 border-b-2 transition-colors whitespace-nowrap ${
              activeHomeTab === tab
                ? 'border-freq-neon text-freq-neon'
                : 'border-transparent text-gray-500 hover:text-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="min-h-[400px]">
        {activeHomeTab === 'LIVE' && (
          <div className="animate-fade-in">
            <div className="flex items-center gap-2 mb-6">
              <span className="relative flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-freq-alert opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-freq-alert"></span>
              </span>
              <h2 className="text-xl font-bold text-white tracking-wide">LIVE NOW</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {MOCK_STATIONS.filter((s) => s.isLive).map((station) => (
                <StationCard key={station.id} station={station} onClick={() => handleTuneIn(station)} />
              ))}
            </div>
          </div>
        )}

        {activeHomeTab === 'GENRES' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-fade-in">
            {['Hip-Hop', 'R&B', 'EDM', 'Talk', 'Gospel', 'Jazz', 'Underground', 'Local Radio'].map((genre) => (
              <div
                key={genre}
                className="aspect-[4/3] bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex items-end hover:border-freq-electric hover:bg-zinc-800 cursor-pointer transition-all group relative overflow-hidden"
              >
                <h3 className="font-black text-xl md:text-2xl text-white italic tracking-tighter relative z-10 group-hover:text-freq-electric transition-colors">
                  {genre}
                </h3>
              </div>
            ))}
          </div>
        )}

        {activeHomeTab === 'FOLLOWING' && (
          <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in border border-dashed border-zinc-800 rounded-xl">
            <User className="w-12 h-12 text-gray-600 mb-4" />
            <h3 className="text-2xl font-bold text-white mb-2">Your feed is empty</h3>
            <p className="text-gray-500 max-w-sm mb-6">Sign in to follow broadcasters and get alerts.</p>
            <button
              onClick={() => openAuth('signup')}
              className="bg-freq-neon text-black px-6 py-2 rounded font-bold hover:bg-white transition-colors"
            >
              Create free account
            </button>
          </div>
        )}

        {activeHomeTab === 'LOCAL' && (
          <div className="animate-fade-in">
            <div className="flex items-center justify-between mb-6 bg-zinc-900/50 p-4 rounded-lg border border-zinc-800">
              <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
                <MapPin className="w-5 h-5 text-freq-electric" />
                NEARBY BROADCASTS
              </h2>
              <span className="text-xs font-mono font-bold text-freq-electric border border-freq-electric/30 px-2 py-1 rounded bg-freq-electric/10">
                SAN FRANCISCO, CA
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {MOCK_STATIONS.slice(0, 2).map((station) => (
                <StationCard key={station.id} station={station} onClick={() => handleTuneIn(station)} />
              ))}
            </div>
          </div>
        )}

        {activeHomeTab === 'SEARCH' && (
          <div className="max-w-2xl mx-auto py-6 animate-fade-in">
            <div className="relative group">
              <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-6 h-6 text-gray-500 group-focus-within:text-freq-neon transition-colors" />
              <input
                type="text"
                placeholder="Search stations, hosts, or tags..."
                className="w-full bg-zinc-900 border border-zinc-800 rounded-full py-6 pl-16 pr-6 text-xl text-white focus:outline-none focus:border-freq-neon transition-all"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (showSplash) {
    return <SplashScreen />;
  }

  return (
    <div className="min-h-screen bg-freq-black text-white font-sans selection:bg-freq-neon selection:text-black animate-fade-in relative flex flex-col">
      {!isSupabaseConfigured() && !bundledListener && (
        <div className="bg-freq-alert/15 text-freq-alert text-center text-xs font-mono py-2 px-4 border-b border-freq-alert/30">
          Accounts, billing, and stream settings need Supabase. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY on Vercel, then redeploy.
        </div>
      )}
      <WifiShareBar />
      <header className="h-16 border-b border-zinc-900 flex items-center justify-between px-6 bg-freq-black/80 backdrop-blur z-40 sticky top-0">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => setCurrentView(AppView.HOME)}>
          <Radio className="w-6 h-6 text-freq-neon" />
          <span className="font-black text-xl tracking-tighter">FREQ</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs font-mono font-bold text-gray-500 uppercase">
            {navMode === 'CREATOR' ? 'Creator hub' : 'Public listening'}
          </span>
          {user ? (
            <button
              onClick={() => setCurrentView(AppView.PROFILE)}
              className="text-xs font-bold px-3 py-1.5 rounded-full border border-zinc-700 hover:border-freq-neon"
            >
              {user.displayName}
            </button>
          ) : (
            <>
              <button onClick={() => openAuth('signin')} className="text-xs font-bold text-gray-400 hover:text-white">
                Sign in
              </button>
              <button
                onClick={() => openAuth('signup')}
                className="text-xs font-bold px-3 py-1.5 rounded-full bg-freq-neon text-black hover:bg-white"
              >
                Sign up
              </button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 flex flex-col relative">
        {currentView === AppView.HOME && renderHome()}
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
          <AuthView onClose={() => setCurrentView(AppView.HOME)} initialMode={authMode} />
        )}
        {currentView === AppView.ACCOUNT && user && (
          <AccountSettingsView onBack={() => setCurrentView(AppView.PROFILE)} />
        )}
        {currentView === AppView.BILLING && user && (
          <BillingView onBack={() => setCurrentView(AppView.PROFILE)} onNavigate={handleNavigation} />
        )}
        {currentView === AppView.HOST_APPS && (
          <HostAppsGate onBack={() => setCurrentView(hasStation ? AppView.DASHBOARD : AppView.HOME)} />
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
        {currentView === AppView.PROFILE && (
          <ProfileView
            mode={navMode}
            hasStation={hasStation}
            onSwitchMode={(mode) => {
              if (bundledListener && mode === 'CREATOR') return;
              setNavMode(mode);
              if (mode === 'CREATOR' && !user) {
                openAuth('signin');
                return;
              }
              setCurrentView(mode === 'CREATOR' && hasStation ? AppView.DASHBOARD : AppView.HOME);
            }}
            onNavigate={handleNavigation}
            onSignIn={() => openAuth('signin')}
          />
        )}
        {currentView === AppView.NOTIFICATIONS && (
          <NotificationsView notifications={notifications} onMarkAllRead={handleMarkAllRead} />
        )}
      </main>

      {currentView !== AppView.AUTH && (
        <BottomNavigation currentView={currentView} onNavigate={handleNavigation} mode={navMode} />
      )}
    </div>
  );
};

export default App;
