import React, { useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, Save, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resetPassword, updateUser } from '../services/authService';
import { ACCOUNT_EMAIL_RE } from '../shared/accountValidation';
import FreqField from './FreqField';
import HostingPanel from './HostingPanel';

interface AccountSettingsViewProps {
  onBack: () => void;
}

type FieldKey = 'handle' | 'name' | 'email';

const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({ onBack }) => {
  const { user, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [handle, setHandle] = useState(user?.handle ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetNote, setResetNote] = useState('');
  const [saveError, setSaveError] = useState('');
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const saveRef = useRef(false);

  if (!user) return null;

  const cleanHandle = handle.trim().toLowerCase().replace(/^@+/, '');
  const handleError = !cleanHandle
    ? 'Enter a handle.'
    : !/^[a-z0-9_]{3,20}$/.test(cleanHandle)
      ? 'Handle must be 3 to 20 letters, numbers or underscores.'
      : '';
  const nameError = !displayName.trim()
    ? 'Enter a display name.'
    : displayName.trim().length > 60
      ? 'Display name must be 60 characters or fewer.'
      : '';
  const emailClean = email.trim();
  const emailError = !emailClean
    ? 'Enter your email.'
    : !ACCOUNT_EMAIL_RE.test(emailClean)
      ? 'Enter a valid email, like you@example.com.'
      : '';
  const showError = (key: FieldKey, message: string) => (submitted || touched[key] ? message : '');

  const handleSave = async () => {
    if (saving || saveRef.current) return;
    setSaveError('');
    setSubmitted(true);
    const clean = handle.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setSaveError('Handle must be 3 to 20 letters, numbers or _.');
      return;
    }
    if (nameError || emailError) {
      setSaveError(nameError || emailError);
      return;
    }
    saveRef.current = true;
    setSaving(true);
    try {
      await updateUser({ displayName: displayName.trim(), handle: clean, email: emailClean });
      setHandle(clean);
      setSaved(true);
      await refreshUser();
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save. Check your connection and try again.');
    } finally {
      saveRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl p-6 pb-24">
      <button type="button" onClick={onBack} className="mb-6 flex items-center gap-2 text-tw-text hover:text-white">
        <ArrowLeft className="h-5 w-5" /> Back
      </button>
      <h1 className="mb-2 text-3xl font-black tracking-tighter">Settings</h1>
      <p className="mb-8 text-sm text-tw-text">Profile, login and hosting for your FREQ account.</p>

      <HostingPanel />

      <div className="space-y-4 rounded-xl border border-tw-border bg-tw-card p-6">
        <div className="mb-4 flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-tw-hover">
            <User className="h-8 w-8 text-tw-text" />
          </div>
          <div>
            <p className="font-mono text-xs text-tw-text">@{user.handle}</p>
            <p className="text-xs text-tw-muted">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
          </div>
        </div>
        <FreqField
          id="settings-handle"
          label="Handle"
          value={handle}
          onChange={(value) => setHandle(value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))}
          autoComplete="username"
          error={showError('handle', handleError)}
          hint={`3 to 20 letters, numbers or _. Your profile link uses @${cleanHandle || user.handle}.`}
          onBlur={() => setTouched((current) => ({ ...current, handle: true }))}
        />
        <FreqField
          id="settings-display-name"
          label="Display name"
          value={displayName}
          onChange={setDisplayName}
          autoComplete="name"
          maxLength={60}
          error={showError('name', nameError)}
          onBlur={() => setTouched((current) => ({ ...current, name: true }))}
        />
        <FreqField
          id="settings-email"
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          error={showError('email', emailError)}
          hint="We use this email only for your account and sign-in."
          onBlur={() => setTouched((current) => ({ ...current, email: true }))}
        />
        <div>
          <p className="freq-field-label-static">Password</p>
          <button
            type="button"
            className="text-sm font-bold text-freq-electric hover:underline"
            onClick={async () => {
              setResetNote('');
              try {
                await resetPassword(email);
                setResetNote('Password reset email sent.');
              } catch (err) {
                setResetNote(err instanceof Error ? err.message : 'Could not send reset email.');
              }
            }}
          >
            Send password reset link
          </button>
          {resetNote && <p role="status" className="mt-2 text-xs text-tw-text">{resetNote}</p>}
        </div>
        <div className="freq-action-bar">
          {saveError && <p className="text-xs text-[#d6bcbc]" role="alert">{saveError}</p>}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || saved}
            className={`flex items-center gap-2 rounded-lg bg-white px-6 py-2 font-bold text-black hover:bg-freq-neon disabled:opacity-60 ${saved ? 'freq-pulse-confirm' : ''}`}
          >
            {saving ? (
              <><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Saving…</>
            ) : saved ? (
              <><CheckCircle2 className="freq-check-draw h-4 w-4" aria-hidden="true" /> Saved</>
            ) : (
              <><Save className="h-4 w-4" aria-hidden="true" /> Save changes</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AccountSettingsView;
