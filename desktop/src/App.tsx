import React, { useCallback, useEffect, useState } from 'react';

type Detected = Awaited<ReturnType<typeof window.freqStream.getDevices>>['detected'][number];

const defaultStream = {
  icecastHost: 'localhost',
  icecastPort: 8000,
  mount: '/live.mp3',
  username: 'source',
  password: '',
  bitrateKbps: 192,
  sampleRate: 44100,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [audioDevices, setAudioDevices] = useState<{ id: string; name: string }[]>([]);
  const [midiPorts, setMidiPorts] = useState<{ name: string }[]>([]);
  const [detected, setDetected] = useState<Detected[]>([]);
  const [profileCount, setProfileCount] = useState(0);
  const [platform, setPlatform] = useState('unknown');
  const [audioDeviceName, setAudioDeviceName] = useState('');
  const [stream, setStream] = useState(defaultStream);
  const [status, setStatus] = useState<Awaited<ReturnType<typeof window.freqStream.getStreamStatus>>>({
    state: 'idle',
  });

  const refresh = useCallback(async () => {
    setLoading(true);
    const snap = await window.freqStream.getDevices();
    setAudioDevices(snap.audioDevices);
    setMidiPorts(snap.midiPorts);
    setDetected(snap.detected);
    setProfileCount(snap.profiles.length);
    setPlatform(snap.platform);
    if (snap.suggestedAudioDevice && !audioDeviceName) {
      setAudioDeviceName(snap.suggestedAudioDevice);
    }
    setLoading(false);
  }, [audioDeviceName]);

  useEffect(() => {
    refresh();
    window.freqStream.getStreamStatus().then(setStatus);
    return window.freqStream.subscribeStreamStatus(setStatus);
  }, [refresh]);

  const onStart = async () => {
    if (!audioDeviceName) return;
    await window.freqStream.startStream({
      audioDeviceName,
      ...stream,
    });
  };

  const onStop = () => window.freqStream.stopStream();

  return (
    <div className="app">
      <header>
        <h1>FREQ Stream</h1>
        <p>
          Capture audio from your DJ controller&apos;s USB interface and broadcast to Icecast. MIDI
          profiles help auto-detect hardware like the <strong>Pioneer DDJ-RB</strong> and dozens of
          other units.
        </p>
      </header>

      <div className="row" style={{ marginTop: 16 }}>
        <button type="button" className="btn btn-ghost" onClick={refresh} disabled={loading}>
          {loading ? 'Scanning…' : 'Rescan devices'}
        </button>
        <span className="mono" style={{ color: 'var(--muted)' }}>
          Platform: {platform} · {profileCount} controller profiles loaded
        </span>
      </div>

      <div className="grid two">
        <section className="panel">
          <h2>Detected controllers</h2>
          {detected.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>
              No mapped controller found. Plug in USB, install vendor drivers (e.g. Rekordbox for
              DDJ-RB), then rescan. You can still pick an audio input manually below.
            </p>
          ) : (
            detected.map((d) => (
              <div key={d.profile.id} style={{ marginBottom: 14 }}>
                <div>
                  <strong>{d.profile.name}</strong>{' '}
                  <span className={`chip chip-${d.confidence === 'high' ? 'high' : ''}`}>
                    {d.confidence} match
                  </span>
                </div>
                {d.matchedMidiPorts.length > 0 && (
                  <div className="mono" style={{ marginTop: 4 }}>
                    MIDI: {d.matchedMidiPorts.join(', ')}
                  </div>
                )}
                {d.matchedAudioDevices.length > 0 && (
                  <div className="mono">Audio: {d.matchedAudioDevices.join(', ')}</div>
                )}
                {d.profile.audioHints && (
                  <ul className="list">
                    {d.profile.audioHints.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}

          <h2 style={{ marginTop: 20 }}>MIDI ports</h2>
          {midiPorts.length === 0 ? (
            <p className="mono" style={{ color: 'var(--muted)' }}>
              None
            </p>
          ) : (
            midiPorts.map((p) => (
              <div key={p.name} className="chip">
                {p.name}
              </div>
            ))
          )}
        </section>

        <section className="panel">
          <h2>Broadcast</h2>
          <label htmlFor="audio">Audio input (DirectShow device name)</label>
          <select
            id="audio"
            value={audioDeviceName}
            onChange={(e) => setAudioDeviceName(e.target.value)}
          >
            <option value="">Select input…</option>
            {audioDevices.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>

          <div style={{ marginTop: 12 }}>
            <label htmlFor="host">Icecast host</label>
            <input
              id="host"
              value={stream.icecastHost}
              onChange={(e) => setStream({ ...stream, icecastHost: e.target.value })}
            />
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <div style={{ flex: 1 }}>
              <label htmlFor="port">Port</label>
              <input
                id="port"
                type="number"
                value={stream.icecastPort}
                onChange={(e) => setStream({ ...stream, icecastPort: Number(e.target.value) })}
              />
            </div>
            <div style={{ flex: 2 }}>
              <label htmlFor="mount">Mount</label>
              <input
                id="mount"
                value={stream.mount}
                onChange={(e) => setStream({ ...stream, mount: e.target.value })}
              />
            </div>
          </div>
          <div className="row">
            <div style={{ flex: 1 }}>
              <label htmlFor="user">Username</label>
              <input
                id="user"
                value={stream.username}
                onChange={(e) => setStream({ ...stream, username: e.target.value })}
              />
            </div>
            <div style={{ flex: 1 }}>
              <label htmlFor="pass">Password</label>
              <input
                id="pass"
                type="password"
                value={stream.password}
                onChange={(e) => setStream({ ...stream, password: e.target.value })}
              />
            </div>
          </div>

          <div className="row" style={{ marginTop: 16 }}>
            {status.state === 'live' || status.state === 'starting' ? (
              <button type="button" className="btn btn-danger" onClick={onStop}>
                Stop stream
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={onStart}
                disabled={!audioDeviceName || !stream.password}
              >
                Go live
              </button>
            )}
            <span>
              Status:{' '}
              <span
                className={
                  status.state === 'live'
                    ? 'status-live'
                    : status.state === 'error'
                      ? 'status-error'
                      : ''
                }
              >
                {status.state.toUpperCase()}
              </span>
            </span>
          </div>
          {status.error && <p className="status-error mono">{status.error}</p>}
          {status.ffmpegLine && <p className="mono" style={{ color: 'var(--muted)' }}>{status.ffmpegLine}</p>}
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>How this relates to Serato / Rekordbox</h2>
        <ul className="list">
          <li>
            Serato and Rekordbox ship their own DJ engine plus licensed mappings. FREQ Stream does
            not replace them — it captures the <em>master output</em> from your controller&apos;s USB
            audio interface and sends it to your radio server.
          </li>
          <li>
            For DDJ-RB: install Pioneer drivers, use Rekordbox if you want full pad/jog control, and
            select the DDJ-RB recording input (often channels 1/2 or master rec) in the dropdown
            above.
          </li>
          <li>
            New controllers: add a JSON file under <code>controllers/profiles/</code> with MIDI and
            audio name fragments — no app update required.
          </li>
        </ul>
      </section>
    </div>
  );
}
