import React from 'react';
import { ArrowLeft, Download, Mic, Monitor, Shield } from 'lucide-react';
import { PLATFORM } from '../constants/platform';
import { useAuth } from '../context/AuthContext';
import { isDesktopHost } from '../lib/desktopHost';
import { BROADCAST } from '../shared/broadcastLanguage';

interface HostAppsGateProps {
  onBack: () => void;
}

const HostAppsGate: React.FC<HostAppsGateProps> = ({ onBack }) => {
  const { user } = useAuth();
  const inStudioApp = isDesktopHost();

  return (
    <div className="p-6 max-w-3xl mx-auto pb-24 animate-fade-in">
      <button onClick={onBack} className="flex items-center gap-2 text-gray-500 hover:text-white mb-6">
        <ArrowLeft className="w-5 h-5" /> Back
      </button>

      <div className="flex items-start gap-4 mb-8">
        <div className="p-4 rounded-xl bg-freq-alert/10 border border-freq-alert/30">
          <Shield className="w-8 h-8 text-freq-alert" />
        </div>
        <div>
          <h1 className="text-3xl font-black tracking-tighter text-white">Broadcast from the app</h1>
          <p className="text-gray-400 mt-2 leading-relaxed">
            The FREQ website is for <strong className="text-white">listening</strong> and optional account
            tools. <strong className="text-freq-neon">WiFi hosting does not require sign-in</strong> — install{' '}
            <strong className="text-white">FREQ Host Studio</strong>, press <strong className="text-white">{BROADCAST.goOnAir}</strong>, and
            share the link so anyone on your network can listen.
          </p>
        </div>
      </div>

      {PLATFORM.localLanBroadcastWithoutAccount && (
        <div className="mb-8 rounded-xl border border-freq-neon/40 bg-freq-neon/5 p-5 text-sm text-gray-300">
          <p className="font-bold text-freq-neon">Local network (WiFi / LAN)</p>
          <p className="mt-2 leading-relaxed">
            {inStudioApp
              ? `You are in FREQ Host Studio. Open the Stream tab and tap ${BROADCAST.goOnAir} — listeners on the same WiFi use the link in the top bar. No FREQ account, channel page, or stream key required.`
              : `Download FREQ Host Studio for Windows, connect to WiFi, and go on air immediately. Icecast credentials below are only for broadcasting to the public internet.`}
          </p>
        </div>
      )}

      {user?.stream && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-6 mb-8 font-mono text-sm">
          <p className="text-xs text-gray-500 uppercase mb-3">Your ingest (paste into FREQ Stream)</p>
          <div className="space-y-2 text-gray-300 break-all">
            <p>
              <span className="text-gray-500">Host:</span> {user.stream.icecastHost}:{user.stream.icecastPort}
            </p>
            <p>
              <span className="text-gray-500">Mount:</span> {user.stream.mount}
            </p>
            <p>
              <span className="text-gray-500">Stream key:</span> {user.stream.streamKey}
            </p>
            <p>
              <span className="text-gray-500">Public listen:</span> {user.stream.publicListenUrl}
            </p>
          </div>
          <p className="text-xs text-gray-600 mt-4">
            Configure bitrate and station details under Settings → Stream on the web; changes sync when backend
            is live.
          </p>
        </div>
      )}

      <div className="space-y-4">
        {PLATFORM.broadcastClients.map((client) => (
          <a
            key={client.id}
            href={client.href}
            target="_blank"
            rel="noreferrer"
            className="block p-5 bg-zinc-900 border border-zinc-800 rounded-xl hover:border-freq-neon transition-colors"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {client.id.includes('win') ? (
                  <Monitor className="w-8 h-8 text-freq-neon" />
                ) : (
                  <Download className="w-8 h-8 text-freq-electric" />
                )}
                <div>
                  <h3 className="font-bold text-white">{client.name}</h3>
                  <p className="text-sm text-gray-500">{client.description}</p>
                </div>
              </div>
              <Download className="w-5 h-5 text-gray-500" />
            </div>
          </a>
        ))}
      </div>

      <div className="mt-8 p-4 border border-dashed border-zinc-700 rounded-xl flex items-center gap-3 text-gray-500 text-sm">
        <Mic className="w-5 h-5 shrink-0" />
        <span>
          For WiFi-only hosting: install FREQ Host Studio, press {BROADCAST.goOnAir}, and share the LAN link — no ingest setup. Add
          stream keys only when you want listeners on the public internet.
        </span>
      </div>
    </div>
  );
};

export default HostAppsGate;
