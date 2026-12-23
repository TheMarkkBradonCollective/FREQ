import React from 'react';
import { 
  Mic, Calendar, Upload, Settings, Users, DollarSign, 
  Radio, TrendingUp, ArrowRight, Clock, MoreHorizontal, BarChart2 
} from 'lucide-react';
import { AppView } from '../types';
import { BROADCAST } from '../shared/broadcastLanguage';

interface CreatorDashboardProps {
  onNavigate: (view: AppView) => void;
}

const CreatorDashboard: React.FC<CreatorDashboardProps> = ({ onNavigate }) => {
  // Mock Data for Dashboard
  const stats = [
    { label: 'Listeners on air', value: '0', icon: Radio, change: BROADCAST.offAir, color: 'text-tw-text', bg: 'bg-tw-card', action: () => onNavigate(AppView.ANALYTICS) },
    { label: 'Total Followers', value: '0', icon: Users, change: 'No follows yet', color: 'text-freq-neon', bg: 'bg-tw-card', action: () => onNavigate(AppView.ANALYTICS) },
    { label: 'Revenue (Est.)', value: '$0', icon: DollarSign, change: 'No payouts yet', color: 'text-freq-electric', bg: 'bg-tw-card', action: () => onNavigate(AppView.MONETIZATION) },
  ];

  const upcomingShows: { title: string; date: string; duration: string }[] = [];

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in pb-20">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
           <h1 className="text-3xl md:text-4xl font-black text-white tracking-tighter">CREATOR DASHBOARD</h1>
           <p className="text-tw-text font-mono text-sm mt-1">Welcome back, Producer. You own the air.</p>
        </div>
        <div className="flex items-center gap-3">
           <span className="text-xs font-mono text-tw-text uppercase">Station Status:</span>
           <span className="px-3 py-1 bg-tw-hover rounded text-xs font-bold text-tw-text border border-tw-border">OFFLINE</span>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        {stats.map((stat, i) => (
          <div 
            key={i} 
            onClick={stat.action}
            className={`p-6 rounded-xl border border-tw-border ${stat.bg} hover:border-tw-border transition-colors group relative overflow-hidden ${stat.action ? 'cursor-pointer hover:border-freq-electric' : ''}`}
          >
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <stat.icon className="w-16 h-16" />
            </div>
            <div className="relative z-10">
               <div className="flex items-center gap-2 mb-4">
                  <div className="p-2 bg-black rounded-lg border border-tw-border">
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                  </div>
                  <span className="text-xs font-mono font-bold text-tw-text uppercase tracking-wider">{stat.label}</span>
               </div>
               <div className="flex items-baseline gap-2">
                 <span className="text-3xl font-black text-white">{stat.value}</span>
                 <span className="text-xs font-mono text-tw-text">{stat.change}</span>
               </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Main Actions */}
        <div className="lg:col-span-2 space-y-8">
          
          <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-freq-neon" />
            Quick Actions
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Go Live Button - Primary */}
            <button 
              onClick={() => onNavigate(AppView.STUDIO)}
              className="col-span-1 md:col-span-2 p-6 bg-freq-neon text-black rounded-xl border border-transparent hover:bg-white transition-all shadow-none hover:shadow-none group flex items-center justify-between"
            >
              <div className="flex items-center gap-4">
                 <div className="w-12 h-12 bg-black/10 rounded-full flex items-center justify-center group-hover:bg-black/5">
                    <Mic className="w-6 h-6" />
                 </div>
                 <div className="text-left">
                    <h3 className="font-black text-xl tracking-tighter">{BROADCAST.goOnAir.toUpperCase()}</h3>
                    <p className="text-sm font-medium opacity-70">Go on air from FREQ Host Studio on your PC. The website cannot host audio.</p>
                 </div>
              </div>
              <ArrowRight className="w-6 h-6 transform group-hover:translate-x-1 transition-transform" />
            </button>

            {/* Secondary Actions */}
            <button 
               onClick={() => onNavigate(AppView.SCHEDULE)}
               className="p-4 bg-tw-card border border-tw-border rounded-xl hover:border-freq-electric hover:bg-tw-hover transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-tw-border flex items-center justify-center text-freq-electric group-hover:text-white group-hover:border-freq-electric transition-colors">
                 <Calendar className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-freq-electric transition-colors">Schedule Show</h4>
                 <p className="text-xs text-tw-text mt-1">Plan future broadcasts.</p>
               </div>
            </button>

            <button 
               onClick={() => onNavigate(AppView.MUSIC_MANAGER)}
               className="p-4 bg-tw-card border border-tw-border rounded-xl hover:border-freq-electric hover:bg-tw-hover transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-tw-border flex items-center justify-center text-freq-neon group-hover:text-white group-hover:border-freq-neon transition-colors">
                 <Upload className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-freq-neon transition-colors">Upload Music</h4>
                 <p className="text-xs text-tw-text mt-1">Manage your library.</p>
               </div>
            </button>

             <button 
               onClick={() => onNavigate(AppView.MONETIZATION)}
               className="p-4 bg-tw-card border border-tw-border rounded-xl hover:border-freq-electric hover:bg-tw-hover transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-tw-border flex items-center justify-center text-freq-neon group-hover:text-white group-hover:border-freq-neon transition-colors">
                 <DollarSign className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-freq-neon transition-colors">Monetization</h4>
                 <p className="text-xs text-tw-text mt-1">Tips, subs & earnings.</p>
               </div>
            </button>
            
            <button 
               onClick={() => onNavigate(AppView.ANALYTICS)}
               className="p-4 bg-tw-card border border-tw-border rounded-xl hover:border-freq-electric hover:bg-tw-hover transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-tw-border flex items-center justify-center text-freq-neon group-hover:text-white group-hover:border-freq-neon transition-colors">
                 <BarChart2 className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-freq-neon transition-colors">Analytics</h4>
                 <p className="text-xs text-tw-text mt-1">Stats & insights.</p>
               </div>
            </button>

             <button 
               onClick={() => onNavigate(AppView.SETTINGS)}
               className="p-4 bg-tw-card border border-tw-border rounded-xl hover:border-freq-electric hover:bg-tw-hover transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-tw-border flex items-center justify-center text-tw-text group-hover:text-white group-hover:border-tw-border transition-colors">
                 <Settings className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-tw-text transition-colors">Settings</h4>
                 <p className="text-xs text-tw-text mt-1">Config & security.</p>
               </div>
            </button>

          </div>
        </div>

        {/* Sidebar / Schedule */}
        <div className="space-y-6">
           <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Clock className="w-5 h-5 text-tw-text" />
            Upcoming
          </h2>

          <div className="bg-tw-card border border-tw-border rounded-xl p-4 space-y-4">
             {upcomingShows.length === 0 && <p className="text-sm text-tw-text">No shows scheduled.</p>}
             {upcomingShows.map((show, i) => (
               <div key={i} className="flex items-center gap-3 pb-4 border-b border-tw-border last:border-0 last:pb-0">
                 <div className="w-12 h-12 bg-black rounded border border-tw-border flex flex-col items-center justify-center text-tw-text">
                    <span className="text-[10px] font-bold uppercase">{show.date.split(',')[0]}</span>
                    <Calendar className="w-4 h-4 mt-1" />
                 </div>
                 <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-white text-sm truncate">{show.title}</h4>
                    <p className="text-xs text-tw-text font-mono">{show.date.split(',')[1]} • {show.duration}</p>
                 </div>
                 <button className="text-tw-muted hover:text-white">
                    <MoreHorizontal className="w-4 h-4" />
                 </button>
               </div>
             ))}
             
             <button className="w-full py-2 mt-2 text-xs font-mono font-bold text-tw-text hover:text-white border border-dashed border-tw-border rounded hover:border-tw-border transition-all">
                + ADD EVENT
             </button>
          </div>
          

        </div>

      </div>
    </div>
  );
};

export default CreatorDashboard;