import React, { useState } from 'react';
import { Radio, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { updateStreamSettings, updateUser } from '../services/authService';
import { PLATFORM } from '../constants/platform';

const StreamSettingsPanel: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const [saved, setSaved] = useState(false);
  if (!user) {
    return (
      <p className="text-tw-text text-sm">Sign in to configure stream settings for the desktop broadcaster.</p>
    );
  }

  const [bitrate, setBitrate] = useState(String(user.stream.bitrateKbps));
  const [mount, setMount] = useState(user.stream.mount);
  const [stationTitle, setStationTitle] = useState(user.stationName ?? user.displayName);

  const save = async () => {
    await updateStreamSettings({
      bitrateKbps: Number(bitrate) || 192,
      mount: mount.startsWith('/') ? mount : `/${mount}`,
      publicListenUrl: `https://listen.freq.radio${mount.startsWith('/') ? mount : `/${mount}`}`,
    });
    if (stationTitle !== user.stationName) {
      await updateUser({ stationName: stationTitle });
    }
    refreshUser();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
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
        <button
          onClick={save}
          className="flex items-center gap-2 px-6 py-2 bg-white text-black font-bold rounded-lg hover:bg-freq-neon"
        >
          <Save className="w-4 h-4" /> {saved ? 'Saved' : 'Save stream settings'}
        </button>
      </div>
    </div>
  );
};

export default StreamSettingsPanel;
