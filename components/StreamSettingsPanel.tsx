import React, { useEffect, useRef, useState } from 'react';
import { Radio, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateStreamSettings, updateUser } from '../services/authService';
import { PLATFORM } from '../constants/platform';

const StreamSettingsPanel: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const saveRef = useRef(false);
  const [bitrate, setBitrate] = useState(user ? String(user.stream.bitrateKbps) : '192');
  const [mount, setMount] = useState(user ? user.stream.mount : '/live/stream.mp3');
  const [stationTitle, setStationTitle] = useState(user ? user.stationName ?? user.displayName : '');

  const userId = user?.id ?? '';
  useEffect(() => {
    if (!user) return;
    setBitrate(String(user.stream.bitrateKbps));
    setMount(user.stream.mount);
    setStationTitle(user.stationName ?? user.displayName);
    // Only reseed when the signed-in account changes, not after every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (!user) {
    return (
      <p className="text-tw-text text-sm">Sign in to configure stream settings for the desktop broadcaster.</p>
    );
  }

  const save = async () => {
    if (saving || saveRef.current) return;
    saveRef.current = true;
    setError('');
    const safeMount = mount.trim().startsWith('/') ? mount.trim() : `/${mount.trim()}`;
    setSaving(true);
    try {
      await updateStreamSettings({
        bitrateKbps: Number(bitrate) || 192,
        mount: safeMount,
        publicListenUrl: `https://listen.freq.radio${safeMount}`,
      });
      if (stationTitle !== user.stationName) {
        await updateUser({ stationName: stationTitle });
      }
      await refreshUser();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save stream settings.');
    } finally {
      saveRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="p-4 bg-freq-electric/10 border border-freq-electric/20 rounded-xl text-sm text-white">
        <Radio className="w-4 h-4 inline mr-2 text-freq-electric" />
        These settings apply to your station on FREQ. Audio is sent only from{' '}
        {PLATFORM.broadcastClients[0].name} — not from this website.
      </div>

      <div className="bg-tw-card border border-tw-border rounded-xl p-6 space-y-4">
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Station title</label>
          <input
            value={stationTitle}
            onChange={(e) => setStationTitle(e.target.value)}
            className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Mount path</label>
          <input
            value={mount}
            onChange={(e) => setMount(e.target.value)}
            className="w-full bg-black border border-tw-border rounded p-3 text-white font-mono focus:border-freq-neon outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-tw-text mb-1 uppercase">Target bitrate (kbps)</label>
          <select
            value={bitrate}
            onChange={(e) => setBitrate(e.target.value)}
            className="w-full bg-black border border-tw-border rounded p-3 text-white focus:border-freq-neon outline-none"
          >
            {['128', '160', '192', '256', '320'].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
        <div className="pt-2 border-t border-tw-border">
          <p className="text-xs text-tw-text uppercase mb-2">Ingest credentials (read-only)</p>
          <p className="font-mono text-xs text-tw-text break-all">Key: {user.stream.streamKey}</p>
          {user.stream.icecastHost && (
            <p className="font-mono text-xs text-tw-text">
              Server: {user.stream.icecastHost}:{user.stream.icecastPort}
            </p>
          )}
        </div>
        {error && <p role="alert" className="rounded-lg border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{error}</p>}
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2 bg-white text-black font-bold rounded-lg hover:bg-freq-neon disabled:opacity-50"
        >
          <Save className="w-4 h-4" /> {saving ? 'Saving…' : saved ? 'Saved' : 'Save stream settings'}
        </button>
      </div>
    </div>
  );
};

export default StreamSettingsPanel;
