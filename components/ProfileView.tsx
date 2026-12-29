import React from 'react';
import { ChevronRight, CreditCard, LogOut, Settings, Shield, Smartphone } from 'lucide-react';
import { AppView } from '../types';
import { useAuth } from '../context/AuthContext';
import { isBundledListener } from '../lib/clientMode';
import { staffBadgeClass, useStaff } from '../lib/useStaff';
import ProfileStats from './ProfileStats';
import TeamInvitesPanel from './TeamInvitesPanel';
import FreqMark from './FreqMark';
import { STAFF_ROLE_LABEL } from '../types/staff';
const bundledListener = isBundledListener();

interface ProfileViewProps {
  hasStation: boolean;
  onNavigate: (view: AppView) => void;
  onSignIn: () => void;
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
      <Icon className={`h-[18px] w-[18px] ${tone === 'danger' ? 'text-[#d6bcbc]' : tone === 'accent' ? 'text-tw-purple-l' : 'text-tw-muted'}`} />
    </span>
    <span className="min-w-0 flex-1">
      <span className={`block text-sm font-semibold ${tone === 'danger' ? 'text-[#d6bcbc]' : 'text-tw-text'}`}>{label}</span>
      {hint && <span className="block truncate text-xs text-tw-muted">{hint}</span>}
    </span>
    {tone !== 'danger' && <ChevronRight className="h-4 w-4 text-tw-muted" />}
  </button>
);

const ProfileView: React.FC<ProfileViewProps> = ({ hasStation, onNavigate, onSignIn }) => {
  const { user, signOut } = useAuth();
  const { role: staffRole, isStaff } = useStaff();
  const nativeSettings = typeof window !== 'undefined' ? window.FreqNative : undefined;

  return (
    <div className="mx-auto w-full max-w-[1080px] space-y-4 p-4 sm:p-6 lg:px-8">
      <div className="flex items-center gap-4 rounded-lg border border-tw-border bg-tw-card p-5">
        <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-freq-neon text-2xl font-black text-black">
          {user ? user.displayName.slice(0, 1).toUpperCase() : <FreqMark size={42} />}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold text-tw-text">{user ? user.displayName : 'Guest listener'}</h1>
          <p className="truncate text-sm text-tw-muted">{user ? `@${user.handle}` : 'Listening is free. No account needed.'}</p>
          {user && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-tw-border px-2.5 py-0.5 text-xs font-semibold text-tw-muted">{user.billing.planLabel}</span>
              {hasStation && <span className="rounded-full bg-freq-neon/15 px-2.5 py-0.5 text-xs font-semibold text-freq-neon">Host</span>}
              {isStaff && staffRole && (
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${staffBadgeClass(staffRole)}`}>
                  {user.staff?.title ?? STAFF_ROLE_LABEL[staffRole]}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {user && <TeamInvitesPanel />}

      <ProfileStats />

      {!user && (
        <div className="rounded-lg border border-tw-border bg-tw-card p-5 text-center">
          <p className="mb-4 text-sm leading-relaxed text-tw-muted">
            {bundledListener
              ? 'Sign in to follow channels, chat, vote in polls, and request songs on the public site.'
              : 'Optional: sign in to follow channels, chat online, and manage billing or internet stream settings.'}
          </p>
          <button type="button" onClick={onSignIn} className="h-10 w-full rounded-md bg-freq-neon text-sm font-bold text-black hover:bg-freq-neon-hot">
            Log in or sign up
          </button>
        </div>
      )}

      <div className="space-y-2">
        {nativeSettings && (
          <Row icon={Smartphone} label="Listener settings" onClick={() => nativeSettings.openSettings()} />
        )}
        {user && (
          <>
            <Row icon={Settings} label="Settings" hint="Profile, login and hosting" onClick={() => onNavigate(AppView.ACCOUNT)} />
            <Row icon={CreditCard} label="Billing & plans" onClick={() => onNavigate(AppView.BILLING)} />
            {isStaff && (
              <Row icon={Shield} label="Staff console" hint="Support, moderation, and team tools" tone="accent" onClick={() => onNavigate(AppView.STAFF)} />
            )}
            <Row icon={LogOut} label="Log out" tone="danger" onClick={() => signOut().then(() => onNavigate(AppView.HOME))} />
          </>
        )}
      </div>

      <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 pt-2 text-xs font-bold text-tw-muted">
        <a href="/privacy" className="hover:text-freq-neon">Privacy Policy</a>
        <a href="/terms" className="hover:text-freq-neon">Terms of Use</a>
        <a href="/cookies" className="hover:text-freq-neon">Cookie Policy</a>
      </nav>
    </div>
  );
};

export default ProfileView;
