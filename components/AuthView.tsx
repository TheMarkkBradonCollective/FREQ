import React, { useState } from 'react';
import { Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EmailConfirmationRequired } from '../services/authService';

interface AuthViewProps {
  onClose: () => void;
  initialMode?: 'signin' | 'signup';
}

const AuthView: React.FC<AuthViewProps> = ({ onClose, initialMode = 'signin' }) => {
  const { signIn, signUp, backendReady } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!backendReady) {
      setError('The FREQ API is not configured on this deploy yet.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        if (!displayName.trim()) {
          setError('Display name is required.');
          return;
        }
        await signUp(email, password, displayName);
      } else {
        await signIn(email, password);
      }
      onClose();
    } catch (err) {
      if (err instanceof EmailConfirmationRequired) {
        setNotice(err.message);
        return;
      }
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-64px)] flex items-center justify-center p-6 pb-24">
      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-8 shadow-2xl">
        <div className="flex items-center gap-2 mb-6">
          <Radio className="w-6 h-6 text-freq-neon" />
          <span className="font-black text-xl tracking-tighter">FREQ</span>
        </div>
        <h1 className="text-2xl font-black text-white mb-2">
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </h1>
        <p className="text-sm text-gray-500 mb-6">
          Listen free on the web. Sign in to follow stations, manage billing, and configure your
          broadcast (hosting uses the desktop app).
        </p>

        <div className="flex gap-2 mb-6">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`flex-1 py-2 text-sm font-bold rounded-lg border ${
              mode === 'signin'
                ? 'border-freq-neon text-freq-neon bg-freq-neon/10'
                : 'border-zinc-700 text-gray-500'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 py-2 text-sm font-bold rounded-lg border ${
              mode === 'signup'
                ? 'border-freq-electric text-freq-electric bg-freq-electric/10'
                : 'border-zinc-700 text-gray-500'
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Display name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full bg-black border border-zinc-700 rounded-lg p-3 text-white focus:border-freq-neon outline-none"
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full bg-black border border-zinc-700 rounded-lg p-3 text-white focus:border-freq-neon outline-none"
              autoComplete="email"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="w-full bg-black border border-zinc-700 rounded-lg p-3 text-white focus:border-freq-neon outline-none"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </div>
          {notice && <p className="text-sm text-freq-neon">{notice}</p>}
          {error && <p className="text-sm text-freq-alert">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 bg-freq-neon text-black font-black rounded-lg hover:bg-white transition-colors disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button type="button" onClick={onClose} className="w-full mt-4 text-sm text-gray-500 hover:text-white">
          Continue browsing without signing in
        </button>
      </div>
    </div>
  );
};

export default AuthView;
