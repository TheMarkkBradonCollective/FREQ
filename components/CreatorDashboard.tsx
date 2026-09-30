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
    { label: 'Listeners on air', value: '0', icon: Radio, change: BROADCAST.offAir, color: 'text-gray-500', bg: 'bg-zinc-900', action: () => onNavigate(AppView.ANALYTICS) },
    { label: 'Total Followers', value: '1.2k', icon: Users, change: '+12% this week', color: 'text-freq-neon', bg: 'bg-zinc-900', action: () => onNavigate(AppView.ANALYTICS) },
    { label: 'Revenue (Est.)', value: '$340', icon: DollarSign, change: '+$45 today', color: 'text-freq-electric', bg: 'bg-zinc-900', action: () => onNavigate(AppView.MONETIZATION) },
  ];

  const upcomingShows = [
    { title: 'Friday Night Funk', date: 'Tomorrow, 10:00 PM', duration: '2h' },
    { title: 'Sunday Chill Session', date: 'Sun, 2:00 PM', duration: '1h 30m' },
    { title: 'Tech Talk Weekly', date: 'Tue, 6:00 PM', duration: '1h' },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto animate-fade-in pb-20">
      
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
           <h1 className="text-3xl md:text-4xl font-black text-white tracking-tighter">CREATOR DASHBOARD</h1>
           <p className="text-gray-400 font-mono text-sm mt-1">Welcome back, Producer. You own the air.</p>
        </div>
        <div className="flex items-center gap-3">
           <span className="text-xs font-mono text-gray-500 uppercase">Station Status:</span>
           <span className="px-3 py-1 bg-zinc-800 rounded text-xs font-bold text-gray-400 border border-zinc-700">OFFLINE</span>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-10">
        {stats.map((stat, i) => (
          <div 
            key={i} 
            onClick={stat.action}
            className={`p-6 rounded-xl border border-zinc-800 ${stat.bg} hover:border-zinc-700 transition-colors group relative overflow-hidden ${stat.action ? 'cursor-pointer hover:border-freq-electric' : ''}`}
          >
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <stat.icon className="w-16 h-16" />
            </div>
            <div className="relative z-10">
               <div className="flex items-center gap-2 mb-4">
                  <div className="p-2 bg-black rounded-lg border border-zinc-800">
                    <stat.icon className={`w-5 h-5 ${stat.color}`} />
                  </div>
                  <span className="text-xs font-mono font-bold text-gray-500 uppercase tracking-wider">{stat.label}</span>
               </div>
               <div className="flex items-baseline gap-2">
                 <span className="text-3xl font-black text-white">{stat.value}</span>
                 <span className="text-xs font-mono text-gray-400">{stat.change}</span>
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
              className="col-span-1 md:col-span-2 p-6 bg-freq-neon text-black rounded-xl border border-transparent hover:bg-white transition-all shadow-[0_0_20px_rgba(0,255,65,0.2)] hover:shadow-[0_0_30px_rgba(0,255,65,0.4)] group flex items-center justify-between"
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
               className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-electric hover:bg-zinc-800 transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-zinc-700 flex items-center justify-center text-freq-electric group-hover:text-white group-hover:border-freq-electric transition-colors">
                 <Calendar className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-freq-electric transition-colors">Schedule Show</h4>
                 <p className="text-xs text-gray-500 mt-1">Plan future broadcasts.</p>
               </div>
            </button>

            <button 
               onClick={() => onNavigate(AppView.MUSIC_MANAGER)}
               className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-electric hover:bg-zinc-800 transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-zinc-700 flex items-center justify-center text-purple-400 group-hover:text-white group-hover:border-purple-400 transition-colors">
                 <Upload className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-purple-400 transition-colors">Upload Music</h4>
                 <p className="text-xs text-gray-500 mt-1">Manage your library.</p>
               </div>
            </button>

             <button 
               onClick={() => onNavigate(AppView.MONETIZATION)}
               className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-electric hover:bg-zinc-800 transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-zinc-700 flex items-center justify-center text-green-400 group-hover:text-white group-hover:border-green-400 transition-colors">
                 <DollarSign className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-green-400 transition-colors">Monetization</h4>
                 <p className="text-xs text-gray-500 mt-1">Tips, subs & earnings.</p>
               </div>
            </button>
            
            <button 
               onClick={() => onNavigate(AppView.ANALYTICS)}
               className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-electric hover:bg-zinc-800 transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-zinc-700 flex items-center justify-center text-blue-400 group-hover:text-white group-hover:border-blue-400 transition-colors">
                 <BarChart2 className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-blue-400 transition-colors">Analytics</h4>
                 <p className="text-xs text-gray-500 mt-1">Stats & insights.</p>
               </div>
            </button>

             <button 
               onClick={() => onNavigate(AppView.SETTINGS)}
               className="p-4 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-electric hover:bg-zinc-800 transition-all flex flex-col gap-3 group text-left"
            >
               <div className="w-10 h-10 bg-black rounded-lg border border-zinc-700 flex items-center justify-center text-gray-400 group-hover:text-white group-hover:border-gray-400 transition-colors">
                 <Settings className="w-5 h-5" />
               </div>
               <div>
                 <h4 className="font-bold text-white group-hover:text-gray-400 transition-colors">Settings</h4>
                 <p className="text-xs text-gray-500 mt-1">Config & security.</p>
               </div>
            </button>

          </div>
        </div>

        {/* Sidebar / Schedule */}
        <div className="space-y-6">
           <h2 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
            <Clock className="w-5 h-5 text-gray-400" />
            Upcoming
          </h2>

          <div className="bg-zinc-900/50 border border-zinc-800 rounded-xl p-4 space-y-4">
             {upcomingShows.map((show, i) => (
               <div key={i} className="flex items-center gap-3 pb-4 border-b border-zinc-800/50 last:border-0 last:pb-0">
                 <div className="w-12 h-12 bg-black rounded border border-zinc-800 flex flex-col items-center justify-center text-gray-500">
                    <span className="text-[10px] font-bold uppercase">{show.date.split(',')[0]}</span>
                    <Calendar className="w-4 h-4 mt-1" />
                 </div>
                 <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-white text-sm truncate">{show.title}</h4>
                    <p className="text-xs text-gray-500 font-mono">{show.date.split(',')[1]} • {show.duration}</p>
                 </div>
                 <button className="text-gray-600 hover:text-white">
                    <MoreHorizontal className="w-4 h-4" />
                 </button>
               </div>
             ))}
             
             <button className="w-full py-2 mt-2 text-xs font-mono font-bold text-gray-500 hover:text-white border border-dashed border-zinc-700 rounded hover:border-zinc-500 transition-all">
                + ADD EVENT
             </button>
          </div>
          
          <div className="p-4 bg-gradient-to-br from-freq-electric/10 to-transparent rounded-xl border border-freq-electric/20">
             <h3 className="font-bold text-white text-sm mb-2">Pro Tip</h3>
             <p className="text-xs text-gray-400 leading-relaxed">
                Schedule your shows at least 24 hours in advance to get 3x more listeners notification reach.
             </p>
          </div>

        </div>

      </div>
    </div>
  );
};

export default CreatorDashboard;