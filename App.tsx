import React, { useState, useEffect } from 'react';
import { AppView, Station, AppNotification } from './types';
import { MOCK_STATIONS, MOCK_NOTIFICATIONS } from './constants';
import StationCard from './components/StationCard';
import BroadcasterStudio from './components/BroadcasterStudio';
import StationListenerView from './components/StationListenerView';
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
import { Radio, MapPin, Search, User } from 'lucide-react';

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
  const [showSplash, setShowSplash] = useState(true);
  const [currentView, setCurrentView] = useState<AppView>(AppView.HOME);
  const [activeStation, setActiveStation] = useState<Station | null>(null);
  const [activeHomeTab, setActiveHomeTab] = useState<HomeTab>('LIVE');
  const [hasStation, setHasStation] = useState(false);
  const [navMode, setNavMode] = useState<'LISTENER' | 'CREATOR'>('LISTENER');
  
  // Notification State
  const [notifications, setNotifications] = useState<AppNotification[]>(MOCK_NOTIFICATIONS);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  const handleTuneIn = (station: Station) => {
    setActiveStation(station);
    setCurrentView(AppView.LISTEN);
  };

  const handleMarkAllRead = () => {
    setNotifications(notifications.map(n => ({ ...n, read: true })));
  };

  const handleStationCreated = (data: any) => {
    console.log("Station Created:", data);
    setHasStation(true);
    setNavMode('CREATOR');
    setCurrentView(AppView.DASHBOARD);
  };

  // Handle bottom nav clicks that might need special logic
  const handleNavigation = (view: AppView) => {
    if (view === AppView.HOME && currentView === AppView.HOME) {
      // If clicking Home/Search while on Home, maybe reset tab?
      // For now, we rely on the Home component to show the right tab if passed props, 
      // but here we just reset view.
    }
    setCurrentView(view);
  };

  const renderHome = () => (
    <div className="p-6 max-w-7xl mx-auto pb-24">
      <div className="mb-10 text-center pt-8">
        <h1 className="text-5xl md:text-7xl font-black tracking-tighter mb-4 text-white">
          OWN THE <span className="text-transparent bg-clip-text bg-gradient-to-r from-freq-neon to-freq-electric">AIR.</span>
        </h1>
        <p className="text-gray-400 text-lg max-w-2xl mx-auto font-light">
          No algorithms. No gatekeepers. Just raw, human radio.
        </p>
      </div>

      {/* Home Navigation Tabs */}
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
        {/* LIVE TAB */}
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
               {MOCK_STATIONS.filter(s => s.isLive).map(station => (
                 <StationCard 
                   key={station.id} 
                   station={station} 
                   onClick={() => handleTuneIn(station)} 
                 />
               ))}
               {/* Placeholder for when no live stations match filter */}
               {MOCK_STATIONS.filter(s => s.isLive).length === 0 && (
                 <div className="col-span-full text-center py-20 text-gray-500 font-mono">
                   NO SIGNAL DETECTED
                 </div>
               )}
             </div>
           </div>
        )}

        {/* GENRES TAB */}
        {activeHomeTab === 'GENRES' && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 animate-fade-in">
                {['Hip-Hop', 'R&B', 'EDM', 'Talk', 'Gospel', 'Jazz', 'Underground', 'Local Radio'].map((genre) => (
                    <div key={genre} className="aspect-[4/3] bg-zinc-900 border border-zinc-800 rounded-xl p-6 flex items-end hover:border-freq-electric hover:bg-zinc-800 cursor-pointer transition-all group relative overflow-hidden">
                        <div className={`absolute inset-0 bg-gradient-to-br from-transparent to-freq-electric/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500`}></div>
                        <h3 className="font-black text-xl md:text-2xl text-white italic tracking-tighter relative z-10 group-hover:text-freq-electric transition-colors">{genre}</h3>
                        <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity -translate-y-2 group-hover:translate-y-0 duration-300">
                          <Radio className="w-5 h-5 text-freq-electric" />
                        </div>
                    </div>
                ))}
            </div>
        )}

        {/* FOLLOWING TAB */}
        {activeHomeTab === 'FOLLOWING' && (
             <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in border border-dashed border-zinc-800 rounded-xl">
                 <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mb-6 text-gray-600">
                    <User className="w-8 h-8" />
                 </div>
                 <h3 className="text-2xl font-bold text-white mb-2">Your Feed is Empty</h3>
                 <p className="text-gray-500 max-w-sm mb-6">Follow broadcasters to build your personal radio network.</p>
                 <button onClick={() => setActiveHomeTab('LIVE')} className="bg-freq-neon text-black px-6 py-2 rounded font-bold hover:bg-white transition-colors">
                   FIND CREATORS
                 </button>
             </div>
        )}

        {/* LOCAL TAB */}
        {activeHomeTab === 'LOCAL' && (
             <div className="animate-fade-in">
                  <div className="flex items-center justify-between mb-6 bg-zinc-900/50 p-4 rounded-lg border border-zinc-800">
                    <h2 className="text-xl font-bold text-white tracking-wide flex items-center gap-2">
                       <MapPin className="w-5 h-5 text-freq-electric" />
                       NEARBY BROADCASTS
                    </h2>
                    <span className="text-xs font-mono font-bold text-freq-electric border border-freq-electric/30 px-2 py-1 rounded bg-freq-electric/10">SAN FRANCISCO, CA</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                     {MOCK_STATIONS.slice(0, 2).map(station => (
                        <StationCard 
                        key={station.id} 
                        station={station} 
                        onClick={() => handleTuneIn(station)} 
                        />
                    ))}
                  </div>
             </div>
        )}

        {/* SEARCH TAB */}
        {activeHomeTab === 'SEARCH' && (
            <div className="max-w-2xl mx-auto py-6 animate-fade-in">
                <div className="relative group">
                    <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-6 h-6 text-gray-500 group-focus-within:text-freq-neon transition-colors" />
                    <input 
                        type="text" 
                        placeholder="Search stations, hosts, or tags..." 
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-full py-6 pl-16 pr-6 text-xl text-white focus:outline-none focus:border-freq-neon transition-all shadow-[0_0_0_1px_rgba(0,0,0,0)] focus:shadow-[0_0_20px_rgba(0,255,65,0.1)]"
                        autoFocus
                    />
                </div>
                <div className="mt-12">
                    <h4 className="text-xs font-mono font-bold text-gray-600 mb-6 uppercase tracking-widest">Trending Frequencies</h4>
                    <div className="flex flex-wrap gap-3">
                        {['#LateNight', 'Synthwave', 'Politics', 'Meditation', 'Trap', 'Indie', 'TechTalk', 'VinylOnly'].map(tag => (
                            <span key={tag} className="px-5 py-2 rounded-full bg-zinc-900 border border-zinc-800 text-sm font-medium text-gray-400 hover:text-black hover:bg-freq-neon hover:border-freq-neon cursor-pointer transition-all">
                                {tag}
                            </span>
                        ))}
                    </div>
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
      {/* Header - kept minimal for branding */}
      <header className="h-16 border-b border-zinc-900 flex items-center justify-between px-6 bg-freq-black/80 backdrop-blur z-40 sticky top-0">
        <div 
          className="flex items-center gap-2 cursor-pointer"
          onClick={() => setCurrentView(AppView.HOME)}
        >
          <Radio className="w-6 h-6 text-freq-neon" />
          <span className="font-black text-xl tracking-tighter">FREQ</span>
        </div>
        
        {/* Dynamic header content based on mode/view can go here */}
        <div className="text-xs font-mono font-bold text-gray-500 uppercase">
           {navMode === 'CREATOR' ? 'Creator Studio' : 'Beta Build v0.9'}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative">
        {currentView === AppView.HOME && renderHome()}
        {currentView === AppView.STUDIO && <BroadcasterStudio />}
        {currentView === AppView.LISTEN && activeStation && <StationListenerView station={activeStation} />}
        {currentView === AppView.CREATE_STATION && (
          <CreateStationWizard 
            onComplete={handleStationCreated} 
            onCancel={() => setCurrentView(AppView.HOME)} 
          />
        )}
        {currentView === AppView.DASHBOARD && (
          <CreatorDashboard onNavigate={setCurrentView} />
        )}
        {currentView === AppView.SCHEDULE && (
          <ShowScheduler onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.MUSIC_MANAGER && (
          <MusicManager onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.MONETIZATION && (
          <MonetizationHub onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.ANALYTICS && (
          <AnalyticsDashboard onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.SETTINGS && (
          <SettingsView onBack={() => setCurrentView(AppView.DASHBOARD)} />
        )}
        {currentView === AppView.PROFILE && (
          <ProfileView 
            mode={navMode} 
            hasStation={hasStation}
            onSwitchMode={(mode) => {
              setNavMode(mode);
              // Reset to safe default view when switching
              setCurrentView(mode === 'CREATOR' && hasStation ? AppView.DASHBOARD : AppView.HOME);
            }} 
          />
        )}
        {currentView === AppView.NOTIFICATIONS && (
          <NotificationsView 
            notifications={notifications} 
            onMarkAllRead={handleMarkAllRead} 
          />
        )}
      </main>

      {/* Bottom Navigation */}
      <BottomNavigation 
        currentView={currentView} 
        onNavigate={handleNavigation} 
        mode={navMode} 
      />
    </div>
  );
};

export default App;