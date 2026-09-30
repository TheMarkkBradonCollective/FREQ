import React from 'react';
import { ChevronRight, CreditCard, Headphones, LogOut, Mic, Radio, Settings, Shield, Smartphone, User } from 'lucide-react';
import { AppView } from '../types';
import { useAuth } from '../context/AuthContext';
import { isBundledListener } from '../lib/clientMode';
import { staffBadgeClass, useStaff } from '../lib/useStaff';
import { STAFF_ROLE_LABEL } from '../types/staff';
import { BROADCAST } from '../shared/broadcastLanguage';

const bundledListener = isBundledListener();

declare global {
  interface Window {
    /** Injected by the Android listener app. */
    FreqNative?: { openSettings: () => void; getListenerUrl?: () => string };
  }
}

interface ProfileViewProps {
  mode: 'LISTENER' | 'CREATOR';
  onSwitchMode: (mode: 'LISTENER' | 'CREATOR') => void;
  hasStation: boolean;
  onNavigate: (view: AppView) => void;
  onSignIn: () => void;
  onHostWifi?: () => void;
}

const Row: React.FC<{ icon: React.ElementType; label: string; hint?: string; tone?: 'default' | 'danger' | 'accent'; onClick: () => void }> = ({
  icon: Icon,
  label,
  hint,
  tone = 'default',
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex w-full items-center gap-3 rounded-lg bg-tw-card px-4 py-3.5 text-left transition-colors hover:bg-tw-hover"
  >
    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${tone === 'danger' ? 'bg-tw-live/15' : 'bg-tw-border'}`}>
      <Icon className={`h-[18px] w-[18px] ${tone === 'danger' ? 'text-[#ff6b6b]' : tone === 'accent' ? 'text-tw-purple-l' : 'text-tw-muted'}`} />
    </span>
    <span className="min-w-0 flex-1">
      <span className={`block text-sm font-semibold ${tone === 'danger' ? 'text-[#ff6b6b]' : 'text-tw-text'}`}>{label}</span>
      {hint && <span className="block truncate text-xs text-tw-muted">{hint}</span>}
    </span>
    {tone !== 'danger' && <ChevronRight className="h-4 w-4 text-tw-muted" />}
  </button>
);

const ProfileView: React.FC<ProfileViewProps> = ({ mode, onSwitchMode, hasStation, onNavigate, onSignIn, onHostWifi }) => {
  const { user, signOut } = useAuth();
  const { role: staffRole, isStaff } = useStaff();
  const nativeSettings = typeof window !== 'undefined' ? window.FreqNative : undefined;

  return (
    <div className="mx-auto w-full max-w-2xl animate-fade-in space-y-4 p-4 sm:p-6">
      <div className="flex items-center gap-4 rounded-lg bg-tw-card p-5">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-tw-purple text-2xl font-black text-white">
          {user ? user.displayName.slice(0, 1).toUpperCase() : <User className="h-7 w-7" />}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold text-tw-text">{user ? user.displayName : 'Guest listener'}</h1>
          <p className="truncate text-sm text-tw-muted">{user ? `@${user.handle}` : 'Listening is free. No account needed.'}</p>
          {user && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-tw-border px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{user.billing.planLabel}</span>
              {hasStation && <span className="rounded-full bg-tw-purple/20 px-2.5 py-0.5 text-xs font-semibold text-tw-purple-l">Broadcaster</span>}
              {isStaff && staffRole && (
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${staffBadgeClass(staffRole)}`}>
                  {user.staff?.title ?? STAFF_ROLE_LABEL[staffRole]}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {!user && !bundledListener && onHostWifi && (
        <div className="rounded-lg border border-[#19d36b]/35 bg-[#19d36b]/10 p-5">
          <h2 className="text-sm font-bold text-tw-text">Host on your WiFi</h2>
          <p className="mt-2 text-sm leading-relaxed text-tw-muted">
            No FREQ account needed. Open FREQ Host Studio on your PC, press <strong className="text-tw-text">{BROADCAST.goOnAir}</strong>, and share the link in the top bar so
            phones on the same network can listen.
          </p>
          <button
            type="button"
            onClick={onHostWifi}
            className="mt-4 h-10 w-full rounded-md bg-freq-neon text-sm font-bold text-black hover:brightness-110"
          >
            {BROADCAST.goOnAir} on local network
          </button>
        </div>
      )}

      {!user && (
        <div className="rounded-lg bg-tw-card p-5 text-center">
          <p className="mb-4 text-sm leading-relaxed text-tw-muted">
            {bundledListener
              ? 'Sign in to follow channels, chat, vote in polls, and request songs on the public site.'
              : 'Optional: sign in to follow channels, chat online, and manage billing or internet stream settings.'}
          </p>
          <button type="button" onClick={onSignIn} className="h-10 w-full rounded-md bg-tw-purple text-sm font-semibold text-white hover:bg-tw-purple-hover">
            Log in or sign up
          </button>
        </div>
      )}

      {user && !bundledListener && (
        <div className="rounded-lg bg-tw-card p-4">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-tw-muted">App experience</h2>
          <div className="grid grid-cols-2 gap-3">
            {(['LISTENER', 'CREATOR'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onSwitchMode(option)}
                className={`flex flex-col items-center gap-2 rounded-lg border-2 p-4 transition-colors ${
                  mode === option ? 'border-tw-purple bg-tw-purple/10 text-tw-text' : 'border-tw-border text-tw-muted hover:border-tw-muted'
                }`}
              >
                {option === 'LISTENER' ? <Headphones className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
                <span className="text-sm font-semibold">{option === 'LISTENER' ? 'Listener' : 'Creator'}</span>
              </button>
            ))}
          </div>
          {!hasStation && mode === 'CREATOR' && (
            <p className="mt-3 rounded bg-tw-live/10 p-2.5 text-center text-xs text-[#ff8f8f]">
              Create your channel page on the web. You go on air from FREQ Host Studio on Windows.
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        {nativeSettings && (
          <Row icon={Smartphone} label="FREQ Host Studio on WiFi" hint="Optional. Leave this alone to use the app on this phone." onClick={() => nativeSettings.openSettings()} />
        )}
        {!user && !bundledListener && onHostWifi && (
          <Row icon={Mic} label="Download FREQ Host Studio" hint="WiFi broadcast — no account" tone="accent" onClick={onHostWifi} />
        )}
        {user && (
          <>
            <Row icon={Settings} label="Account settings" onClick={() => onNavigate(AppView.ACCOUNT)} />
            <Row icon={CreditCard} label="Billing & plans" onClick={() => onNavigate(AppView.BILLING)} />
            {!bundledListener && <Row icon={Radio} label="Station & stream settings" onClick={() => onNavigate(AppView.SETTINGS)} />}
            {!bundledListener && <Row icon={Mic} label="Download broadcaster app" tone="accent" onClick={() => onNavigate(AppView.HOST_APPS)} />}
            {isStaff && (
              <Row icon={Shield} label="Staff console" hint="Support, moderation, and team tools" tone="accent" onClick={() => onNavigate(AppView.STAFF)} />
            )}
            <Row icon={LogOut} label="Log out" tone="danger" onClick={() => signOut().then(() => onNavigate(AppView.HOME))} />
          </>
        )}
      </div>
    </div>
  );
};

export default ProfileView;
