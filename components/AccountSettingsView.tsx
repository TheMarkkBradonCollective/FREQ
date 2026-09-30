import React, { useState } from 'react';
import { ArrowLeft, Save, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { resetPassword, updateUser } from '../services/authService';

interface AccountSettingsViewProps {
  onBack: () => void;
}

const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({ onBack }) => {
  const { user, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [saved, setSaved] = useState(false);
  const [resetNote, setResetNote] = useState('');

  if (!user) return null;

  const handleSave = async () => {
    await updateUser({ displayName: displayName.trim(), email: email.trim() });
    refreshUser();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="p-6 max-w-2xl mx-auto pb-24 animate-fade-in">
      <button onClick={onBack} className="flex items-center gap-2 text-gray-500 hover:text-white mb-6">
        <ArrowLeft className="w-5 h-5" /> Back
      </button>
      <h1 className="text-3xl font-black tracking-tighter mb-2">Account settings</h1>
      <p className="text-gray-500 text-sm mb-8">Profile and login details for your FREQ account.</p>

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-4 mb-4">
          <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center">
            <User className="w-8 h-8 text-gray-500" />
          </div>
          <div>
            <p className="font-mono text-xs text-gray-500">@{user.handle}</p>
            <p className="text-xs text-gray-600">Member since {new Date(user.createdAt).toLocaleDateString()}</p>
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Display name</label>
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            className="w-full bg-black border border-zinc-700 rounded-lg p-3 text-white focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-black border border-zinc-700 rounded-lg p-3 text-white focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-500 mb-1 uppercase">Password</label>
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
          {resetNote && <p className="text-xs text-gray-400 mt-2">{resetNote}</p>}
        </div>
        <button
          onClick={handleSave}
          className="flex items-center gap-2 px-6 py-2 bg-white text-black font-bold rounded-lg hover:bg-freq-neon"
        >
          <Save className="w-4 h-4" /> {saved ? 'Saved' : 'Save changes'}
        </button>
      </div>
    </div>
  );
};

export default AccountSettingsView;
