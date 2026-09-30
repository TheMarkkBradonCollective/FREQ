import React from 'react';
import { User, Settings, LogOut, Radio, Mic, Headphones } from 'lucide-react';

interface ProfileViewProps {
  mode: 'LISTENER' | 'CREATOR';
  onSwitchMode: (mode: 'LISTENER' | 'CREATOR') => void;
  hasStation: boolean;
}

const ProfileView: React.FC<ProfileViewProps> = ({ mode, onSwitchMode, hasStation }) => {
  return (
    <div className="p-6 max-w-2xl mx-auto animate-fade-in pb-24">
      <h1 className="text-3xl font-black text-white mb-8 tracking-tighter">PROFILE</h1>
      
      {/* User Info Card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 mb-8 flex items-center gap-6">
         <div className="w-20 h-20 rounded-full bg-zinc-800 border-2 border-zinc-700 flex items-center justify-center text-gray-400">
            <User className="w-8 h-8" />
         </div>
         <div>
            <h2 className="text-xl font-bold text-white">Guest User</h2>
            <p className="text-sm text-gray-500 font-mono">@guest_1234</p>
            <div className="flex gap-2 mt-3">
               <span className="bg-zinc-800 text-xs px-2 py-1 rounded text-gray-400 border border-zinc-700">Level 1 Listener</span>
               {hasStation && <span className="bg-freq-neon/10 text-xs px-2 py-1 rounded text-freq-neon border border-freq-neon/20">Broadcaster</span>}
            </div>
         </div>
      </div>

      {/* Mode Switcher */}
      <div className="bg-gradient-to-br from-zinc-900 to-black border border-zinc-800 rounded-xl p-6 mb-8">
         <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-4">App Experience</h3>
         
         <div className="grid grid-cols-2 gap-4">
            <button 
               onClick={() => onSwitchMode('LISTENER')}
               className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${mode === 'LISTENER' ? 'bg-zinc-800 border-freq-neon text-white' : 'bg-transparent border-zinc-800 text-gray-500 hover:border-zinc-600'}`}
            >
               <Headphones className={`w-8 h-8 ${mode === 'LISTENER' ? 'text-freq-neon' : 'text-gray-600'}`} />
               <span className="font-bold text-sm">Listener Mode</span>
            </button>

            <button 
               onClick={() => onSwitchMode('CREATOR')}
               className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${mode === 'CREATOR' ? 'bg-zinc-800 border-freq-electric text-white' : 'bg-transparent border-zinc-800 text-gray-500 hover:border-zinc-600'}`}
            >
               <Mic className={`w-8 h-8 ${mode === 'CREATOR' ? 'text-freq-electric' : 'text-gray-600'}`} />
               <span className="font-bold text-sm">Creator Mode</span>
            </button>
         </div>
         
         {!hasStation && mode === 'CREATOR' && (
            <div className="mt-4 p-3 bg-freq-alert/10 border border-freq-alert/20 rounded text-xs text-freq-alert text-center">
               You haven't created a station yet. Head to the dashboard to get started.
            </div>
         )}
      </div>

      {/* Account Settings */}
      <div className="space-y-2">
         <button className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-between hover:bg-zinc-800 transition-colors">
            <div className="flex items-center gap-3">
               <Settings className="w-5 h-5 text-gray-400" />
               <span className="font-bold text-white">Account Settings</span>
            </div>
         </button>
         <button className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center justify-between hover:bg-zinc-800 transition-colors">
            <div className="flex items-center gap-3">
               <LogOut className="w-5 h-5 text-red-500" />
               <span className="font-bold text-red-500">Log Out</span>
            </div>
         </button>
      </div>

    </div>
  );
};

export default ProfileView;