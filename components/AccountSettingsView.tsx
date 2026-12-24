import React, { useRef, useState } from 'react';
import { ArrowLeft, Save, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resetPassword, updateUser } from '../services/authService';
import HostingPanel from './HostingPanel';

interface AccountSettingsViewProps {
  onBack: () => void;
}

const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({ onBack }) => {
  const { user, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [handle, setHandle] = useState(user?.handle ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetNote, setResetNote] = useState('');
  const [saveError, setSaveError] = useState('');
  const saveRef = useRef(false);

  if (!user) return null;

  const handleSave = async () => {
    if (saving || saveRef.current) return;
    saveRef.current = true;
    setSaveError('');
    const clean = handle.trim().toLowerCase().replace(/^@+/, '');
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setSaveError('Handle must be 3 to 20 letters, numbers or _.');
      return;
    }
    setSaving(true);
    try {
      await updateUser({ displayName: displayName.trim(), handle: clean, email: email.trim() });
      setHandle(clean);
      await refreshUser();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      saveRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="p-6 max-w-2xl mx-auto pb-24 animate-fade-in">
      <button onClick={onBack} className="flex items-center gap-2 text-tw-text hover:text-white mb-6">
        <ArrowLeft className="w-5 h-5" /> Back
      </button>
      <h1 className="text-3xl font-black tracking-tighter mb-2">Settings</h1>
      <p className="text-tw-text text-sm mb-8">Profile, login and hosting for your FREQ account.</p>

      <HostingPanel />

      <div className="bg-tw-card border border-tw-border rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 rounded-full bg-tw-hover flex items-center justify-center">
            <User className="w-8 h-8 text-tw-text" />
          </div>
          <div>
            <p className="font-mono text-xs text-tw-text">@{user.handle}</p>
            <p className="text-xs text-tw-muted">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Handle</label>
          <div className="flex items-center gap-1">
            <span className="text-tw-text">@</span>
            <input
              value={handle}
              onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              maxLength={20}
              placeholder="your_handle"
              className="w-full bg-black border border-tw-border rounded-lg p-3 text-white focus:border-freq-neon outline-none"
            />
          </div>
          <p className="mt-1 text-xs text-tw-text">3 to 20 letters, numbers or _. Your profile link uses @{handle || user.handle}.</p>
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Display name</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full bg-black border border-tw-border rounded-lg p-3 text-white focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-black border border-tw-border rounded-lg p-3 text-white focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Password</label>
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
          {resetNote && <p className="text-xs text-tw-text mt-2">{resetNote}</p>}
        </div>
        {saveError && <p className="text-xs text-[#d6bcbc]" role="alert">{saveError}</p>}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2 bg-white text-black font-bold rounded-lg hover:bg-freq-neon disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : saved ? 'Saved' : 'Save changes'}
        </button>
      </div>
    </div>
  );
};

export default AccountSettingsView;
