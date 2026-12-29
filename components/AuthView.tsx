import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Loader2, Radio } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EmailConfirmationRequired } from '../services/authService';
import {
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PASSWORD_MIN_ERROR,
  passwordRules,
} from '../shared/passwordRules';
import { ACCOUNT_EMAIL_RE } from '../shared/accountValidation';
import FreqField from './FreqField';
import { useGlide } from '../lib/useGlide';

interface AuthViewProps {
  onClose: () => void;
  initialMode?: 'signin' | 'signup';
}

type FieldKey = 'name' | 'email' | 'password' | 'consent';

const AuthView: React.FC<AuthViewProps> = ({ onClose, initialMode = 'signin' }) => {
  const { signIn, signUp, backendReady } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const glide = useGlide<HTMLDivElement>(mode);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setNotice('');
    setTouched({});
    setSubmitted(false);
    setDone(false);
    setAgreed(false);
    setShowPassword(false);
  }, [initialMode]);

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setError('');
    setNotice('');
    setSubmitted(false);
    setDone(false);
    setTouched({});
  };

  const emailClean = email.trim();
  const emailError = !emailClean
    ? 'Enter your email.'
    : !ACCOUNT_EMAIL_RE.test(emailClean)
      ? 'Enter a valid email, like you@example.com.'
      : '';
  const nameError = mode === 'signup' && !displayName.trim()
    ? 'Enter a display name so listeners know who you are.'
    : '';
  const passwordError = mode === 'signup' && password.length < MIN_PASSWORD_LENGTH ? PASSWORD_MIN_ERROR : '';
  const consentError = mode === 'signup' && !agreed
    ? 'Tick the box to agree to the Terms of Use and Privacy Policy.'
    : '';
  const showError = (key: FieldKey, message: string) => (submitted || touched[key] ? message : '');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitted(true);
    setDone(false);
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
    if (mode === 'signup' && password.length > MAX_PASSWORD_LENGTH) {
      setError(`Use ${MAX_PASSWORD_LENGTH} characters or fewer for your password.`);
      return;
    }
    if (mode === 'signup' && !agreed) {
      setError(consentError);
      return;
    }
    if (emailError) {
      setError(emailError);
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        await signUp(emailClean, password, displayName.trim());
      } else {
        await signIn(emailClean, password);
      }
      setDone(true);
      await new Promise((resolve) => window.setTimeout(resolve, 340));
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

  const passwordHint = mode === 'signup' ? (
    <ul className="space-y-1" aria-live="polite">
      {passwordRules(password).map((rule) => (
        <li key={rule.id} className={`flex items-center gap-1.5 ${rule.ok ? 'text-[#adc899]' : 'text-tw-muted'}`}>
          {rule.ok
            ? <Check className="freq-check-draw h-3 w-3" aria-hidden="true" />
            : <span className="inline-block h-3 w-3 rounded-full border border-current" aria-hidden="true" />}
          <span>{rule.label}</span>
          <span className="sr-only">{rule.ok ? 'met' : 'not met yet'}</span>
        </li>
      ))}
      <li className="text-tw-muted">Letters, numbers and symbols are all fine.</li>
    </ul>
  ) : 'Passwords are case sensitive.';

  return (
    <div className="relative flex min-h-[calc(100dvh-64px)] items-center justify-center p-6 pb-24 md:pb-8">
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
            : 'One account for listening, chat and song requests. Radio only. No video.'}
        </p>

        <div
          ref={glide.ref}
          className="relative mb-6 flex gap-1 rounded-full border border-white/10 bg-black/40 p-1"
          role="tablist"
          aria-label="Account options"
        >
          <span aria-hidden="true" className="freq-glide" style={glide.style} data-ready={glide.ready} />
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            data-glide-active={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`relative z-10 flex-1 rounded-full py-2 text-sm font-bold transition-colors ${mode === 'signin' ? 'text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            data-glide-active={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`relative z-10 flex-1 rounded-full py-2 text-sm font-bold transition-colors ${mode === 'signup' ? 'text-black' : 'text-tw-muted hover:text-white'}`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={submit} noValidate className="space-y-4">
          {mode === 'signup' && (
            <FreqField
              id="auth-display-name"
              label="Display name"
              value={displayName}
              onChange={setDisplayName}
              autoComplete="name"
              maxLength={60}
              error={showError('name', nameError)}
              hint="How listeners see you."
              onBlur={() => setTouched((current) => ({ ...current, name: true }))}
            />
          )}
          <FreqField
            id="auth-email"
            label="Email"
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            error={showError('email', emailError)}
            onBlur={() => setTouched((current) => ({ ...current, email: true }))}
          />
          <FreqField
            id="auth-password"
            label="Password"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={setPassword}
            maxLength={MAX_PASSWORD_LENGTH}
            minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            error={showError('password', passwordError)}
            hint={passwordHint}
            onBlur={() => setTouched((current) => ({ ...current, password: true }))}
            rightSlot={(
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
                className="grid h-8 w-8 place-items-center rounded-lg text-tw-muted hover:bg-white/5 hover:text-white"
              >
                {showPassword
                  ? <EyeOff key="off" className="freq-icon-swap h-4 w-4" />
                  : <Eye key="on" className="freq-icon-swap h-4 w-4" />}
              </button>
            )}
          />
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-consent" className="flex items-start gap-2 text-xs leading-relaxed text-tw-muted">
                <input
                  id="auth-consent"
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => {
                    setAgreed(event.target.checked);
                    setTouched((current) => ({ ...current, consent: true }));
                  }}
                  aria-invalid={showError('consent', consentError) ? true : undefined}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#8fae7b]"
                />
                <span>
                  I agree to the{' '}
                  <a href="/terms" target="_blank" rel="noreferrer" className="font-bold text-freq-neon underline">Terms of Use</a>
                  {' '}and the{' '}
                  <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-freq-neon underline">Privacy Policy</a>.
                </span>
              </label>
              {showError('consent', consentError) && (
                <p role="alert" className="freq-field-error">{showError('consent', consentError)}</p>
              )}
            </div>
          )}
          {notice && <p role="status" className="rounded-lg border border-freq-neon/30 bg-freq-neon/10 px-3 py-2 text-sm text-freq-neon">{notice}</p>}
          {error && <p role="alert" className="rounded-lg border border-freq-alert/30 bg-freq-alert/10 px-3 py-2 text-sm text-freq-alert">{error}</p>}
          <button
            type="submit"
            disabled={busy || done}
            data-magnetic
            className="freq-orb flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-black uppercase tracking-wide disabled:opacity-60"
          >
            {done ? (
              <>
                <Check className="freq-check-draw h-4 w-4" aria-hidden="true" />
                {mode === 'signin' ? 'Logged in' : 'Account created'}
              </>
            ) : busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {mode === 'signin' ? 'Logging in…' : 'Creating account…'}
              </>
            ) : mode === 'signin' ? 'Log in' : 'Create account'}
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
