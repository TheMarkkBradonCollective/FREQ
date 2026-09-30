import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import type { DesktopStreamStatus } from '../lib/desktopHost';
import { BROADCAST } from '../shared/broadcastLanguage';

const DesktopBroadcastControls: React.FC = () => {
  const bridge = window.freqStream;
  const [devices, setDevices] = useState<{ id: string; name: string }[]>([]);
  const [detected, setDetected] = useState<string[]>([]);
  const [audioDeviceName, setAudioDeviceName] = useState('');
  const [host, setHost] = useState('ingest.freq.radio');
  const [port, setPort] = useState(8000);
  const [mount, setMount] = useState('/live.mp3');
  const [username, setUsername] = useState('source');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState<DesktopStreamStatus>({ state: 'idle' });

  useEffect(() => {
    if (!bridge) return;
    bridge.getDevices().then((snap) => {
      setDevices(snap.audioDevices);
      setDetected(snap.detected.map((d) => d.profile.name));
      if (snap.suggestedAudioDevice) setAudioDeviceName(snap.suggestedAudioDevice);
    });
    bridge.getStreamStatus().then(setStatus);
    return bridge.subscribeStreamStatus(setStatus);
  }, [bridge]);

  if (!bridge) return null;

  const live = status.state === 'live' || status.state === 'starting';

  return (
    <section className="mx-6 mt-6 mb-2 p-5 rounded-xl border border-freq-neon/40 bg-zinc-950">
      <div className="flex items-center gap-2 mb-3">
        <Radio className="w-5 h-5 text-freq-neon" />
        <h2 className="font-black tracking-tight">PC broadcast</h2>
        <span className="text-xs font-mono text-gray-500">FREQ Stream</span>
      </div>
      {detected.length > 0 && (
        <p className="text-xs text-freq-neon mb-3">Detected: {detected.join(', ')}</p>
      )}
      <div className="grid md:grid-cols-2 gap-3">
        <label className="text-xs text-gray-500">
          Audio input
          <select
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white"
            value={audioDeviceName}
            onChange={(e) => setAudioDeviceName(e.target.value)}
          >
            <option value="">Select device…</option>
            {devices.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-gray-500">
          Icecast host
          <input
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white"
            value={host}
            onChange={(e) => setHost(e.target.value)}
          />
        </label>
        <label className="text-xs text-gray-500">
          Port
          <input
            type="number"
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white"
            value={port}
            onChange={(e) => setPort(Number(e.target.value))}
          />
        </label>
        <label className="text-xs text-gray-500">
          Mount
          <input
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white font-mono"
            value={mount}
            onChange={(e) => setMount(e.target.value)}
          />
        </label>
        <label className="text-xs text-gray-500">
          Username
          <input
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="text-xs text-gray-500">
          Password
          <input
            type="password"
            className="mt-1 w-full bg-black border border-zinc-700 rounded p-2 text-white"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
      </div>
      <div className="flex items-center gap-3 mt-4">
        {live ? (
          <button
            type="button"
            onClick={() => bridge.stopStream()}
            className="px-5 py-2 rounded font-black bg-freq-alert text-white"
          >
            Stop stream
          </button>
        ) : (
          <button
            type="button"
            disabled={!audioDeviceName}
            onClick={() =>
              bridge.startStream({
                audioDeviceName,
                icecastHost: host,
                icecastPort: port,
                mount,
                username,
                password,
                bitrateKbps: 192,
                sampleRate: 44100,
              })
            }
            className="px-5 py-2 rounded font-black bg-freq-neon text-black disabled:opacity-40"
          >
            {BROADCAST.goOnAir} from this PC
          </button>
        )}
        <span className="text-xs font-mono uppercase text-gray-400">{status.state}</span>
      </div>
      {status.error && <p className="text-sm text-freq-alert mt-2">{status.error}</p>}
    </section>
  );
};

export default DesktopBroadcastControls;
