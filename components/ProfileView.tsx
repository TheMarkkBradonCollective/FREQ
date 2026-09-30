import React from 'react';
import { User, Settings, LogOut, Mic, Headphones, CreditCard, Radio } from 'lucide-react';
import { AppView } from '../types';
import { useAuth } from '../context/AuthContext';
import { isBundledListener } from '../lib/clientMode';

const bundledListener = isBundledListener();

interface ProfileViewProps {
  mode: 'LISTENER' | 'CREATOR';
  onSwitchMode: (mode: 'LISTENER' | 'CREATOR') => void;
  hasStation: boolean;
  onNavigate: (view: AppView) => void;
  onSignIn: () => void;
}

const ProfileView: React.FC<ProfileViewProps> = ({
  mode,
  onSwitchMode,
  hasStation,
  onNavigate,
  onSignIn,
}) => {
  const { user, signOut } = useAuth();

  if (!user) {
    return (
      <div className="p-6 max-w-2xl mx-auto animate-fade-in pb-24 text-center">
        <h1 className="text-3xl font-black text-white mb-4 tracking-tighter">PROFILE</h1>
        <p className="text-gray-500 mb-8">
          {bundledListener
            ? 'Listening is free without an account. Sign in to follow, chat, vote, and request songs.'
            : 'Listening is free without an account. Sign in to follow, chat, and manage billing or broadcast settings.'}
        </p>
        <button
          onClick={onSignIn}
          className="bg-freq-neon text-black px-8 py-3 rounded-lg font-black hover:bg-white"
        >
          Sign in or create account
        </button>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto animate-fade-in pb-24">
      <h1 className="text-3xl font-black text-white mb-8 tracking-tighter">PROFILE</h1>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 mb-8 flex items-center gap-6">
        <div className="w-20 h-20 rounded-full bg-zinc-800 border-2 border-zinc-700 flex items-center justify-center text-gray-400">
          <User className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-white">{user.displayName}</h2>
          <p className="text-sm text-gray-500 font-mono">@{user.handle}</p>
          <p className="text-xs text-gray-600 mt-1">{user.email}</p>
          <div className="flex gap-2 mt-3 flex-wrap">
            <span className="bg-zinc-800 text-xs px-2 py-1 rounded text-gray-400 border border-zinc-700">
              {user.billing.planLabel}
            </span>
            {hasStation && (
              <span className="bg-freq-neon/10 text-xs px-2 py-1 rounded text-freq-neon border border-freq-neon/20">
                Broadcaster
              </span>
            )}
          </div>
        </div>
      </div>

      {!bundledListener && (
        <div className="bg-gradient-to-br from-zinc-900 to-black border border-zinc-800 rounded-xl p-6 mb-8">
          <h3 className="text-sm font-bold text-gray-500 uppercase tracking-widest mb-4">App experience</h3>
          <div className="grid grid-cols-2 gap-4">
            <button
              onClick={() => onSwitchMode('LISTENER')}
              className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${
                mode === 'LISTENER'
                  ? 'bg-zinc-800 border-freq-neon text-white'
                  : 'bg-transparent border-zinc-800 text-gray-500 hover:border-zinc-600'
              }`}
            >
              <Headphones className={`w-8 h-8 ${mode === 'LISTENER' ? 'text-freq-neon' : 'text-gray-600'}`} />
              <span className="font-bold text-sm">Listener</span>
            </button>
            <button
              onClick={() => onSwitchMode('CREATOR')}
              className={`p-4 rounded-xl border flex flex-col items-center gap-3 transition-all ${
                mode === 'CREATOR'
                  ? 'bg-zinc-800 border-freq-electric text-white'
                  : 'bg-transparent border-zinc-800 text-gray-500 hover:border-zinc-600'
              }`}
            >
              <Mic className={`w-8 h-8 ${mode === 'CREATOR' ? 'text-freq-electric' : 'text-gray-600'}`} />
              <span className="font-bold text-sm">Creator</span>
            </button>
          </div>
          {!hasStation && mode === 'CREATOR' && (
            <div className="mt-4 p-3 bg-freq-alert/10 border border-freq-alert/20 rounded text-xs text-freq-alert text-center">
              Create your station page on the web — go live only from FREQ Stream (Windows).
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <button
          onClick={() => onNavigate(AppView.ACCOUNT)}
          className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center gap-3 hover:bg-zinc-800 transition-colors"
        >
          <Settings className="w-5 h-5 text-gray-400" />
          <span className="font-bold text-white">Account settings</span>
        </button>
        <button
          onClick={() => onNavigate(AppView.BILLING)}
          className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center gap-3 hover:bg-zinc-800 transition-colors"
        >
          <CreditCard className="w-5 h-5 text-gray-400" />
          <span className="font-bold text-white">Billing & plans</span>
        </button>
        {!bundledListener && (
          <button
            onClick={() => onNavigate(AppView.SETTINGS)}
            className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center gap-3 hover:bg-zinc-800 transition-colors"
          >
            <Radio className="w-5 h-5 text-gray-400" />
            <span className="font-bold text-white">Station & stream settings</span>
          </button>
        )}
        {!bundledListener && (
          <button
            onClick={() => onNavigate(AppView.HOST_APPS)}
            className="w-full p-4 bg-zinc-900 border border-freq-neon/30 rounded-lg flex items-center gap-3 hover:bg-zinc-800 transition-colors"
          >
            <Mic className="w-5 h-5 text-freq-neon" />
            <span className="font-bold text-freq-neon">Download broadcaster app</span>
          </button>
        )}
        <button
          onClick={() => signOut().then(() => onNavigate(AppView.HOME))}
          className="w-full p-4 bg-zinc-900 border border-zinc-800 rounded-lg flex items-center gap-3 hover:bg-zinc-800 transition-colors"
        >
          <LogOut className="w-5 h-5 text-red-500" />
          <span className="font-bold text-red-500">Log out</span>
        </button>
      </div>
    </div>
  );
};

export default ProfileView;
