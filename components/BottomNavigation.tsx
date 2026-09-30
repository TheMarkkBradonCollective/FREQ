import React from 'react';
import { 
  Radio, Search, Bell, User, LayoutDashboard, 
  Mic, Calendar, BarChart2, Home 
} from 'lucide-react';
import { AppView } from '../types';

interface BottomNavigationProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  mode: 'LISTENER' | 'CREATOR';
}

const BottomNavigation: React.FC<BottomNavigationProps> = ({ currentView, onNavigate, mode }) => {
  
  const NavItem = ({ view, icon: Icon, label, isActive, onClick }: any) => (
    <button 
      onClick={onClick || (() => onNavigate(view))}
      className={`flex flex-col items-center justify-center w-full h-full gap-1 transition-colors ${isActive ? 'text-freq-neon' : 'text-gray-500 hover:text-white'}`}
    >
      <Icon className={`w-6 h-6 ${isActive ? 'fill-current/20' : ''}`} />
      <span className="text-[10px] font-bold font-mono uppercase tracking-wider">{label}</span>
    </button>
  );

  const CentralButton = ({ onClick, icon: Icon }: any) => (
    <div className="relative -top-6">
      <button 
        onClick={onClick}
        className="w-16 h-16 rounded-full bg-freq-black border-4 border-zinc-900 flex items-center justify-center text-freq-neon shadow-[0_0_20px_rgba(0,255,65,0.3)] hover:scale-105 transition-transform"
      >
        <Icon className="w-8 h-8" />
      </button>
    </div>
  );

  return (
    <div className="h-20 bg-black border-t border-zinc-900 fixed bottom-0 left-0 right-0 z-50 px-2 pb-2">
      <div className="max-w-7xl mx-auto h-full flex items-center justify-between">
        
        {mode === 'LISTENER' ? (
          <>
            <NavItem 
              view={AppView.HOME} 
              icon={Radio} 
              label="Live" 
              isActive={currentView === AppView.HOME || currentView === AppView.LISTEN} 
            />
            <NavItem 
              view={AppView.HOME} 
              icon={Search} 
              label="Search" 
              onClick={() => onNavigate(AppView.HOME)} // In real app, this might pass a param to focus search
              isActive={false} // Search is usually a modal or state on Home
            />
            
            <CentralButton 
              onClick={() => onNavigate(AppView.HOME)} 
              icon={() => <span className="font-black text-xs tracking-tighter">FREQ</span>} 
            />
            
            <NavItem 
              view={AppView.NOTIFICATIONS} 
              icon={Bell} 
              label="Alerts" 
              isActive={currentView === AppView.NOTIFICATIONS} 
            />
            <NavItem 
              view={AppView.PROFILE} 
              icon={User} 
              label="Profile" 
              isActive={currentView === AppView.PROFILE} 
            />
          </>
        ) : (
          <>
            <NavItem 
              view={AppView.DASHBOARD} 
              icon={LayoutDashboard} 
              label="Dash" 
              isActive={currentView === AppView.DASHBOARD} 
            />
            <NavItem 
              view={AppView.SCHEDULE} 
              icon={Calendar} 
              label="Plan" 
              isActive={currentView === AppView.SCHEDULE} 
            />
            
            <CentralButton 
              onClick={() => onNavigate(AppView.HOST_APPS)} 
              icon={Mic} 
            />
            
            <NavItem 
              view={AppView.ANALYTICS} 
              icon={BarChart2} 
              label="Stats" 
              isActive={currentView === AppView.ANALYTICS} 
            />
            <NavItem 
              view={AppView.PROFILE} 
              icon={User} 
              label="Profile" 
              isActive={currentView === AppView.PROFILE} 
            />
          </>
        )}

      </div>
    </div>
  );
};

export default BottomNavigation;