import React, { useEffect, useState } from 'react';
import { Mic2, PhoneOff, BarChart2, ListMusic, Music, Radio } from 'lucide-react';
import type { PublicLiveShow } from '../shared/liveShow';
import { isLocalStudioSession, studioApiBase } from '../lib/hostBase';
import { BROADCAST } from '../shared/broadcastLanguage';
import {
  getEphemeralCallerId,
  getEphemeralCallerName,
  isLocalBetaTestMode,
  setEphemeralCallerName,
} from '../lib/localBetaSession';

function persistedCallerId() {
  const key = 'freq_caller_id';
  try {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const next = `c_${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 12)}`;
    sessionStorage.setItem(key, next);
    return next;
  } catch {
    return `c_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function initialCallerId() {
  return isLocalBetaTestMode() ? getEphemeralCallerId() : persistedCallerId();
}

interface LiveShowProps {
  onAvailability?: (online: boolean) => void;
  onNeedSignIn: () => void;
  signedIn: boolean;
}

const LiveShow: React.FC<LiveShowProps> = ({ onAvailability, onNeedSignIn, signedIn }) => {
  const ephemeral = isLocalBetaTestMode();
  const canUseShow = signedIn || ephemeral;
  const [clientId] = useState(initialCallerId);
  const [show, setShow] = useState<PublicLiveShow | null>(null);
  const [name, setName] = useState(() => {
    if (ephemeral) return getEphemeralCallerName();
    try {
      return sessionStorage.getItem('freq_caller_name') || '';
    } catch {
      return '';
    }
  });
  const [requestTitle, setRequestTitle] = useState('');
  const [note, setNote] = useState('');
  const [micError, setMicError] = useState('');

  const refresh = async () => {
    try {
      const response = await fetch(`${studioApiBase()}/api/live?clientId=${encodeURIComponent(clientId)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('offline');
      const next = (await response.json()) as PublicLiveShow;
      setShow(next);
      onAvailability?.(true);
    } catch {
      setShow(null);
      onAvailability?.(false);
    }
  };

  useEffect(() => {
    // The live show panel reads the Studio on this computer (WiFi page or saved host).
    // The public HTTPS site has no local show endpoint, so do not poll for one.
    if (!isLocalStudioSession()) {
      setShow(null);
      onAvailability?.(false);
      return;
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1000);
    return () => clearInterval(timer);
  }, [clientId]);

  const act = async (action: Record<string, unknown>) => {
    const local = isLocalStudioSession();
    if (!signedIn && !local) {
      onNeedSignIn();
      return;
    }
    if (local && !signedIn && !name.trim()) {
      setNote('Enter a display name below (no account needed on WiFi).');
      return;
    }
    setNote('');
    const response = await fetch(`${studioApiBase()}/api/live`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...action, clientId }),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; show?: PublicLiveShow };
    if (body.show) setShow(body.show);
    if (body.error) setNote(body.error);
  };

  const you = show?.you;
  const onAir = you?.caller?.status === 'live';

  useEffect(() => {
    if (!onAir) return;
    let stopped = false;
    let context: AudioContext | null = null;
    let processor: ScriptProcessorNode | null = null;
    let stream: MediaStream | null = null;
    const run = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        context = new AudioContext();
        const rate = context.sampleRate;
        const source = context.createMediaStreamSource(stream);
        processor = context.createScriptProcessor(4096, 1, 1);
        const mute = context.createGain();
        mute.gain.value = 0;
        source.connect(processor);
        processor.connect(mute);
        mute.connect(context.destination);
        processor.onaudioprocess = (event) => {
          const input = event.inputBuffer.getChannelData(0);
          const pcm = new Int16Array(input.length);
          for (let i = 0; i < input.length; i += 1) {
            const sample = Math.max(-1, Math.min(1, input[i]));
            pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
          }
          const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
          void fetch(`${studioApiBase()}/api/caller-pcm?clientId=${encodeURIComponent(clientId)}&rate=${rate}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: bytes,
          });
        };
        setMicError('');
      } catch {
        if (!stopped) setMicError('Allow the microphone so the host can hear you.');
      }
    };
    void run();
    return () => {
      stopped = true;
      processor?.disconnect();
      void context?.close();
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onAir, clientId]);

  if (!show) return null;

  const playing = show.channels.filter((channel) => channel.playing && channel.title !== 'Empty');
  const nextTrack = show.playlist[0];
  const voteTotal = show.poll?.options.reduce((sum, option) => sum + option.votes, 0) ?? 0;
  const locked = Boolean(you?.vote && show.poll && !show.poll.allowChange);
  const inLine = you?.caller?.status === 'queued' || you?.caller?.status === 'live';
  const cooling = !inLine && (you?.cooldownSecLeft ?? 0) > 0;

  const saveName = (value: string) => {
    setName(value);
    if (ephemeral) {
      setEphemeralCallerName(value);
      return;
    }
    try {
      sessionStorage.setItem('freq_caller_name', value);
    } catch {
      /* session name is optional */
    }
  };

  return (
    <section className="p-4">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-tw-purple-l font-mono text-xs font-bold uppercase tracking-[0.2em]">
          <Radio className="w-4 h-4" />
          {BROADCAST.onAir} with the host
          {ephemeral && (
            <span className="rounded border border-tw-purple/40 bg-tw-purple/10 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-tw-purple-l">
              Local test — nothing saved
            </span>
          )}
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {(show.display === 'both' || show.display === 'channels') && (
            <div className="rounded-xl border border-tw-border bg-tw-card p-4">
              <div className="text-[11px] font-mono uppercase tracking-widest text-tw-muted mb-2">{BROADCAST.onAir}</div>
              {show.display === 'channels' ? (
                <div className="grid grid-cols-2 gap-2">
                  {show.channels.map((channel) => (
                    <div key={channel.index} className={`rounded-lg border px-3 py-2 ${channel.playing ? 'border-tw-purple text-white' : 'border-tw-border text-tw-muted'}`}>
                      <div className="text-[10px] font-mono uppercase">Channel {channel.index}</div>
                      <div className="font-bold truncate">{channel.title}</div>
                    </div>
                  ))}
                </div>
              ) : playing.length > 0 ? (
                playing.map((channel) => (
                  <div key={channel.index} className="font-bold text-white">
                    Ch {channel.index} · {channel.title}
                  </div>
                ))
              ) : (
                <div className="text-tw-muted">Waiting for the mix.</div>
              )}
            </div>
          )}

          {(show.display === 'next' || show.display === 'both') && (
            <div className="rounded-xl border border-tw-border bg-tw-card p-4">
              <div className="text-[11px] font-mono uppercase tracking-widest text-tw-muted mb-2">Next</div>
              <div className="font-black text-xl text-white">{nextTrack ? nextTrack.title : 'Nothing queued yet'}</div>
            </div>
          )}
        </div>

        {show.showSetList !== false && show.playlist.length > 0 && (
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-tw-muted mb-2">
              <ListMusic className="w-4 h-4" />
              Set list
            </div>
            <ol className="space-y-1">
              {show.playlist.map((track, index) => (
                <li key={track.id} className="flex gap-3 text-sm">
                  <span className="font-mono text-tw-purple-l w-6">{index + 1}</span>
                  <span className={index === 0 ? 'text-white font-bold' : 'text-tw-muted'}>{track.title}</span>
                </li>
              ))}
            </ol>
          </div>
        )}

        {show.showVoice !== false && (
        <div className="rounded-xl border border-tw-border bg-tw-card p-4">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-tw-purple-l mb-3">
            <Mic2 className="w-4 h-4" />
            Voice line {show.linesOpen ? '· open' : '· closed'}
          </div>
          <div className="space-y-1 mb-3">
            {show.callers.length === 0 && <div className="text-sm text-tw-muted">Nobody is waiting.</div>}
            {show.callers.map((caller) => (
              <div key={caller.id} className="text-sm text-tw-text">
                <span className="font-bold text-white">{caller.name}</span>
                <span className="text-tw-muted"> · {caller.status === 'live' ? 'on the air' : `waiting ${caller.waitingSec}s`}</span>
              </div>
            ))}
          </div>
          {onAir && <div className="text-tw-purple-l font-bold mb-2">You are live. Your mic is in the mix.</div>}
          {micError && <div className="text-freq-alert text-sm mb-2">{micError}</div>}
          {you?.caller?.status === 'queued' && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-white">You are in line.</span>
              <button type="button" onClick={() => act({ type: 'cancelLine' })} className="text-xs font-bold uppercase tracking-wider text-tw-muted hover:text-white">
                Leave
              </button>
            </div>
          )}
          {you?.caller?.status === 'denied' && <div className="text-sm text-freq-alert">The host declined the line.</div>}
          {you?.caller?.status === 'timeout' && <div className="text-sm text-tw-text">You waited too long, so the line dropped you.</div>}
          {you?.caller?.status === 'hungup' && (
            <div className="flex items-center gap-2 text-sm text-tw-text">
              <PhoneOff className="w-4 h-4" />
              The host hung up.
            </div>
          )}
          {cooling && <div className="text-sm text-tw-muted">You can get back in line in {you?.cooldownSecLeft}s.</div>}
          {show.linesOpen && !inLine && !cooling && (
            <div className="flex gap-2">
              {canUseShow ? (
                <>
                  <input
                    value={name}
                    onChange={(event) => saveName(event.target.value)}
                    placeholder="Your name"
                    className="flex-1 bg-tw-bg border border-tw-border rounded-lg px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="button"
                    onClick={() => act({ type: 'joinLine', name: name.trim() || 'Listener' })}
                    className="px-4 py-2 rounded-lg bg-tw-purple text-white hover:bg-tw-purple-hover font-bold text-sm"
                  >
                    Get in line
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onNeedSignIn}
                  className="w-full px-4 py-2 rounded-lg border border-tw-border text-sm font-bold text-tw-text hover:border-tw-purple"
                >
                  Sign in to join the voice line, vote, or request songs
                </button>
              )}
            </div>
          )}
          {!show.linesOpen && <div className="text-sm text-tw-muted">The host has the lines closed.</div>}
        </div>
        )}

        {show.showPoll !== false && show.poll && (
          <div className="rounded-xl border border-tw-border bg-tw-card p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2 text-tw-purple-l font-mono text-xs font-bold uppercase tracking-wider">
                <BarChart2 className="w-4 h-4" />
                Poll · {show.poll.phase}
              </div>
              <span className="text-xs text-tw-muted font-mono">{voteTotal} votes</span>
            </div>
            <h4 className="text-white font-bold mb-3">{show.poll.question}</h4>
            {show.poll.phase === 'running' && show.poll.allowChange && you?.vote && (
              <p className="text-xs text-tw-muted mb-2">You can change your answer.</p>
            )}
            {locked && <p className="text-xs text-tw-muted mb-2">Your answer stays where you left it.</p>}
            <div className="space-y-2">
              {show.poll.options.map((option) => {
                const percent = voteTotal ? Math.round((option.votes / voteTotal) * 100) : 0;
                const selected = you?.vote === option.id;
                const open = show.poll?.phase === 'running' && (!locked || selected);
                return (
                  <button
                    key={option.id}
                    type="button"
                    disabled={!open}
                    onClick={() => {
                      if (!signedIn && !isLocalStudioSession()) {
                        onNeedSignIn();
                        return;
                      }
                      void act({ type: 'vote', optionId: option.id });
                    }}
                    className={`relative h-9 w-full bg-tw-bg rounded overflow-hidden text-left border ${selected ? 'border-tw-purple' : 'border-transparent'} disabled:cursor-default`}
                  >
                    <div className="absolute inset-y-0 left-0 bg-tw-purple/30" style={{ width: `${percent}%` }} />
                    <span className="relative z-10 flex items-center justify-between px-3 text-xs font-bold">
                      <span>{option.label}</span>
                      <span className="font-mono text-tw-muted">{percent}%</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {show.showLibrary && (
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-tw-muted mb-2">
              <Music className="w-4 h-4" />
              Host library
            </div>
            <div className="flex flex-wrap gap-2">
              {show.library.length === 0 && <span className="text-sm text-tw-muted">The library is empty.</span>}
              {show.library.map((track) => (
                <button
                  key={track.id}
                  type="button"
                  disabled={!show.requestsOpen || !canUseShow}
                  onClick={() => {
                    if (!canUseShow) {
                      onNeedSignIn();
                      return;
                    }
                    void act({ type: 'requestSong', name: name.trim() || 'Listener', title: track.title });
                  }}
                  className="px-3 py-1 rounded-full border border-tw-border text-sm text-tw-text disabled:text-tw-muted"
                >
                  {track.title}
                </button>
              ))}
            </div>
          </div>
        )}

        {show.requestsOpen &&
          (canUseShow ? (
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!requestTitle.trim()) return;
                void act({ type: 'requestSong', name: name.trim() || 'Listener', title: requestTitle.trim() });
                setRequestTitle('');
              }}
            >
              <input
                value={requestTitle}
                onChange={(event) => setRequestTitle(event.target.value)}
                placeholder="Request a song"
                className="flex-1 bg-tw-bg border border-tw-border rounded-lg px-3 py-2 text-sm text-white"
              />
              <button type="submit" className="px-4 py-2 rounded-lg bg-tw-purple text-white hover:bg-tw-purple-hover font-bold text-sm">
                Request
              </button>
            </form>
          ) : (
            <p className="text-xs text-tw-muted font-mono">Sign in to send song requests. You can still listen and follow the set list.</p>
          ))}

        {!show.requestsOpen && (show.display === 'next' || show.display === 'both' || show.display === 'channels') && (
          <p className="text-xs font-mono text-tw-muted">Requests are closed. You can still see what the host is playing.</p>
        )}

        {show.requests.length > 0 && (
          <ul className="space-y-1">
            {show.requests.slice(0, 6).map((request) => (
              <li key={request.id} className="text-sm text-tw-muted">
                <span className="text-white">{request.name}</span> requested {request.title}
              </li>
            ))}
          </ul>
        )}

        {note && <p className="text-sm text-freq-alert">{note}</p>}
      </div>
    </section>
  );
};

export default LiveShow;
