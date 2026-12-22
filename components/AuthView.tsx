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
    <div className="relative flex min-h-[calc(100vh-64px)] items-center justify-center p-6 pb-24">
      <div className="freq-aurora" aria-hidden="true" />
      <div className="freq-glass relative z-10 w-full max-w-md rounded-3xl p-8">
        <div className="mb-6 flex items-center gap-2.5">
          <span className="freq-nav-icon"><Radio className="h-5 w-5" /></span>
          <div>
            <p className="text-xl font-black tracking-tighter text-white">FREQ</p>
            <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-freq-neon">Own the air</p>
          </div>
        </div>
        <h1 className="mb-1 text-2xl font-black text-white">
          {mode === 'signin' ? 'Welcome back' : 'Create your FREQ account'}
        </h1>
        <p className="mb-6 text-sm leading-relaxed text-tw-muted">
          {mode === 'signin'
            ? 'Sign in to follow stations, chat and react. Going on air needs the FREQ Studio app.'
            : 'One account for listening and hosting. Radio only — no video.'}
        </p>

        <div className="mb-6 flex gap-1 rounded-full border border-white/10 bg-black/40 p-1">
          <button
            type="button"
            onClick={() => setMode('signin')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${mode === 'signin' ? 'bg-tw-purple text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${mode === 'signup' ? 'bg-tw-purple text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Display name</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-white outline-none transition focus:border-freq-neon"
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-white outline-none transition focus:border-freq-neon"
              autoComplete="email"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-white outline-none transition focus:border-freq-neon"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </div>
          {notice && <p className="text-sm text-freq-neon">{notice}</p>}
          {error && <p className="text-sm text-freq-alert">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full freq-orb py-3 text-sm font-black uppercase tracking-wide disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button type="button" onClick={onClose} className="mt-4 w-full text-sm text-tw-muted transition hover:text-white">
          Keep listening without an account
        </button>
      </div>
    </div>
  );
};

export default AuthView;
