import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EmailConfirmationRequired } from '../services/authService';
import { MIN_PASSWORD_LENGTH, PASSWORD_MIN_ERROR, PASSWORD_MIN_HINT, PASSWORD_MIN_PLACEHOLDER } from '../shared/passwordRules';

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
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setNotice('');
  }, [initialMode]);

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setError('');
    setNotice('');
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!backendReady) {
      setError('Log in is not available right now. You can still listen without an account.');
      return;
    }
    if (mode === 'signup' && !displayName.trim()) {
      setError('Enter a display name so listeners know who you are.');
      return;
    }
    if (mode === 'signup' && password.length < MIN_PASSWORD_LENGTH) {
      setError(PASSWORD_MIN_ERROR);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUp(email.trim(), password, displayName.trim());
      } else {
        await signIn(email.trim(), password);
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
    <div className="relative flex min-h-[calc(100vh-64px)] items-center justify-center p-6 pb-24 md:pb-8">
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
            ? 'Log in to follow stations, chat and react. You can always listen without an account.'
            : 'One account for listening, chat and song requests. Radio only — no video.'}
        </p>

        <div className="mb-6 flex gap-1 rounded-full border border-white/10 bg-black/40 p-1" role="tablist" aria-label="Account options">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${mode === 'signin' ? 'bg-tw-purple text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`flex-1 rounded-full py-2 text-sm font-bold transition ${mode === 'signup' ? 'bg-tw-purple text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-display-name" className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Display name</label>
              <input
                id="auth-display-name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="How listeners see you"
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-white outline-none transition placeholder:text-tw-muted/60 focus:border-freq-neon"
                autoComplete="name"
                required
              />
            </div>
          )}
          <div>
            <label htmlFor="auth-email" className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Email</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/10 bg-black/50 p-3 text-white outline-none transition placeholder:text-tw-muted/60 focus:border-freq-neon"
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label htmlFor="auth-password" className="mb-1 block text-xs font-bold uppercase tracking-wide text-tw-muted">Password</label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? PASSWORD_MIN_PLACEHOLDER : 'Your password'}
                className="w-full rounded-xl border border-white/10 bg-black/50 p-3 pr-12 text-white outline-none transition placeholder:text-tw-muted/60 focus:border-freq-neon"
                required
                minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                aria-describedby="auth-password-hint"
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-tw-muted hover:bg-white/5 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p id="auth-password-hint" className="mt-1 text-xs text-tw-muted">
              {mode === 'signup' ? PASSWORD_MIN_HINT : 'Passwords are case sensitive.'}
            </p>
          </div>
          {notice && <p role="status" className="rounded-lg border border-freq-neon/30 bg-freq-neon/10 px-3 py-2 text-sm text-freq-neon">{notice}</p>}
          {error && <p role="alert" className="rounded-lg border border-freq-alert/30 bg-freq-alert/10 px-3 py-2 text-sm text-freq-alert">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full freq-orb py-3 text-sm font-black uppercase tracking-wide disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Log in' : 'Create account'}
          </button>
        </form>

        <button type="button" onClick={onClose} className="mt-4 w-full text-sm font-semibold text-tw-muted transition hover:text-white">
          Back without an account
        </button>
      </div>
    </div>
  );
};

export default AuthView;
