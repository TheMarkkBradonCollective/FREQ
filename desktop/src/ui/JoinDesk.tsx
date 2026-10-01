import React, { useEffect, useState } from 'react';
import { BROADCAST, SHOW_TERMS } from '../../../shared/broadcastLanguage';
import { formatHandle, normalizeHandle } from '../../../shared/broadcastSession';
import type { AppRole } from '../appRole';
import { fetchHost, joinHost, leaveHost, readHostBase, touchHost, writeHostBase } from '../deskLink';
import { readExtended } from '../license/extended';
import { Dock } from './Dock';

const USER_KEY = 'freq.account.username';
const HANDLE_KEY = 'freq.join.handle';
const KEY_STORE = 'freq.connectKey';

const ROLE_NAME: Record<string, string> = {
  host: 'Host',
  dj: 'DJ',
  video: 'Video',
  production: 'Sound',
  broadcast: 'Broadcast',
  digital: 'Digital',
  moderator: 'Moderation',
};

type Props = {
  role: AppRole;
  onLink?: (deskId: string | null) => void;
};

/** Join a station Producer Studio already has open. This app does not create the station. */
export function JoinDesk(props: Props) {
  const [base, setBase] = useState(readHostBase);
  const [handle, setHandle] = useState(() => localStorage.getItem(HANDLE_KEY) || '');
  const [connectKey, setConnectKey] = useState(() => localStorage.getItem(KEY_STORE) || '');
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) || '');
  const [deskId, setDeskId] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('Not connected');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!deskId) return;
    const timer = window.setInterval(() => {
      void touchHost(deskId, '', base);
      void fetchHost(base)
        .then((snap) => {
          if (snap.generation !== generation) {
            setDeskId(null);
            setReady(false);
            setStatus('The producer changed the setup. Join again.');
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [base, deskId, generation]);

  const connect = async () => {
    setError('');
    const station = normalizeHandle(handle);
    const user = normalizeHandle(username);
    if (!station || !user || !connectKey.trim()) {
      setError('Enter the station ID, your FREQ username, and the connect key.');
      return;
    }
    writeHostBase(base);
    localStorage.setItem(HANDLE_KEY, station);
    localStorage.setItem(USER_KEY, user);
    localStorage.setItem(KEY_STORE, connectKey.trim().toUpperCase());
    try {
      const joined = await joinHost(props.role === 'moderator' ? 'moderator' : props.role, user, base, connectKey.trim(), {
        handle: station,
        username: user,
        extended: readExtended(),
      });
      setDeskId(joined.id);
      setGeneration(joined.generation);
      setReady(false);
      setStatus(`Connected to ${formatHandle(station)}`);
      props.onLink?.(joined.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect.');
      setStatus('Not connected');
    }
  };

  const markReady = async () => {
    if (!deskId) return;
    const next = !ready;
    const response = await fetch(`${base}/api/desk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'ready', id: deskId, on: next }),
    });
    if (!response.ok) {
      setError('Ready is only available in pre-stream.');
      return;
    }
    setReady(next);
    setError('');
  };

  const disconnect = async () => {
    if (deskId) await leaveHost(deskId, base).catch(() => undefined);
    setDeskId(null);
    setReady(false);
    setStatus('Not connected');
    props.onLink?.(null);
  };

  if (props.role === 'producer') return null;

  return (
    <Dock title="Join station">
      <div className="stack">
        <p className="hint">
          Open your {ROLE_NAME[props.role] || props.role} app, then enter this producer’s station ID and connect key.
          You do not pick from a list of shows. Join is open in pre-stream and closed on air.
        </p>
        <div className="row">
          <label className="field grow">
            <span>Station ID</span>
            <input className="input mono" value={handle} placeholder="nightfreq" onChange={(event) => setHandle(event.target.value)} spellCheck={false} />
          </label>
          <label className="field grow">
            <span>FREQ username</span>
            <input className="input mono" value={username} onChange={(event) => setUsername(event.target.value)} spellCheck={false} />
          </label>
          <label className="field">
            <span>{SHOW_TERMS.connectKey}</span>
            <input className="input mono" value={connectKey} onChange={(event) => setConnectKey(event.target.value.toUpperCase())} spellCheck={false} />
          </label>
        </div>
        <label className="field">
          <span>Producer on this computer</span>
          <input className="input" value={base} onChange={(event) => setBase(event.target.value)} spellCheck={false} />
        </label>
        <div className="row">
          {!deskId ? (
            <button type="button" className="btn btn-go" onClick={() => void connect()}>Connect</button>
          ) : (
            <>
              <button type="button" className={`btn ${ready ? 'btn-go' : ''}`} onClick={() => void markReady()}>{ready ? BROADCAST.ready : `Tap ${BROADCAST.ready}`}</button>
              <button type="button" className="btn btn-stop" onClick={() => void disconnect()}>Leave</button>
            </>
          )}
          <span className="hint">{error || status}</span>
        </div>
      </div>
    </Dock>
  );
}
