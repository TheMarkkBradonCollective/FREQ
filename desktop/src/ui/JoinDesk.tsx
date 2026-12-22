import React, { useEffect, useState } from 'react';
import { BROADCAST, SHOW_TERMS } from '../../../shared/broadcastLanguage';
import { formatHandle, normalizeHandle, type CrewSeat } from '../../../shared/broadcastSession';
import { ROLE_LABEL } from '../../../shared/stationDetails';
import type { AppRole } from '../appRole';
import { fetchHost, joinHost, leaveHost, readHostBase, touchHost, writeHostBase } from '../deskLink';
import { readExtended } from '../license/extended';
import { Dock } from './Dock';

const USER_KEY = 'freq.account.username';
const HANDLE_KEY = 'freq.join.handle';
const KEY_STORE = 'freq.connectKey';
const DESK_KEY = 'freq.joinedDesk';

const ROLE_NAME: Record<string, string> = {
  host: 'Host',
  dj: 'DJ',
  production: 'Sound',
  broadcast: 'Broadcast',
  digital: 'Digital',
  moderator: 'Moderation',
};

type StationInfo = {
  handle: string;
  stationName: string;
  phase: string;
  extended: boolean;
  joinOpen: boolean;
  crew: CrewSeat[];
  showTitle: string;
  genre: string;
  description: string;
};

type Props = {
  role: AppRole;
  onLink?: (deskId: string | null) => void;
};

function phaseLabel(phase: string) {
  if (phase === 'on-air') return BROADCAST.onAir;
  if (phase === 'day-closed') return BROADCAST.closedForDay;
  return BROADCAST.preStream;
}

function crewLine(seat: CrewSeat) {
  const label = ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role;
  return `${seat.username} · ${label}`;
}

/** Station tab for every role except the producer. Log in here and read this station. */
export function JoinDesk(props: Props) {
  const [base, setBase] = useState(readHostBase);
  const [handle, setHandle] = useState(() => localStorage.getItem(HANDLE_KEY) || '');
  const [connectKey, setConnectKey] = useState(() => localStorage.getItem(KEY_STORE) || '');
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) || '');
  const [deskId, setDeskId] = useState<string | null>(() => localStorage.getItem(DESK_KEY));
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState(() => (localStorage.getItem(DESK_KEY) ? 'Connected' : 'Not connected'));
  const [error, setError] = useState('');
  const [info, setInfo] = useState<StationInfo | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(DESK_KEY);
    if (!saved) return;
    props.onLink?.(saved);
  }, []);

  useEffect(() => {
    let stop = false;
    const tick = () => {
      void Promise.all([
        fetch(`${base}/api/broadcast`).then((response) => (response.ok ? response.json() : null)),
        fetch(`${base}/api/studio`).then((response) => (response.ok ? response.json() : null)),
      ]).then(([air, studio]) => {
        if (stop || !air || typeof air !== 'object') return;
        const body = air as {
          handle?: string;
          stationName?: string;
          phase?: string;
          extended?: boolean;
          joinOpen?: boolean;
          crew?: CrewSeat[];
          generation?: number;
        };
        const card = studio && typeof studio === 'object' ? studio as { title?: string; genre?: string; description?: string } : {};
        setInfo({
          handle: typeof body.handle === 'string' ? body.handle : '',
          stationName: typeof body.stationName === 'string' ? body.stationName : '',
          phase: typeof body.phase === 'string' ? body.phase : 'pre-stream',
          extended: Boolean(body.extended),
          joinOpen: Boolean(body.joinOpen),
          crew: Array.isArray(body.crew) ? body.crew : [],
          showTitle: typeof card.title === 'string' ? card.title : '',
          genre: typeof card.genre === 'string' ? card.genre : '',
          description: typeof card.description === 'string' ? card.description : '',
        });
        if (typeof body.generation === 'number' && deskId && generation && body.generation !== generation) {
          localStorage.removeItem(DESK_KEY);
          setDeskId(null);
          setReady(false);
          setStatus('The producer changed the setup. Join again.');
          props.onLink?.(null);
        }
      }).catch(() => {
        if (!stop) setInfo(null);
      });
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [base, deskId, generation]);

  useEffect(() => {
    if (!deskId) return;
    const timer = window.setInterval(() => {
      void touchHost(deskId, '', base).then(() => undefined).catch(() => {
        localStorage.removeItem(DESK_KEY);
        setDeskId(null);
        setStatus('Not connected');
        props.onLink?.(null);
      });
      void fetchHost(base)
        .then((snap) => {
          if (generation && snap.generation !== generation) {
            localStorage.removeItem(DESK_KEY);
            setDeskId(null);
            setReady(false);
            setStatus('The producer changed the setup. Join again.');
            props.onLink?.(null);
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
      localStorage.setItem(DESK_KEY, joined.id);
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
    localStorage.removeItem(DESK_KEY);
    setDeskId(null);
    setReady(false);
    setStatus('Not connected');
    props.onLink?.(null);
  };

  if (props.role === 'producer') return null;

  const typed = normalizeHandle(handle);
  const mismatch = Boolean(info?.handle && typed && typed !== info.handle);

  return (
    <>
      <Dock title="Connect to your producer" className="join-dock">
        <div className="stack">
          <p className="hint">
            Ask your producer for these three things. Then tap Connect and wait for your turn on air.
          </p>
          <div className="row">
            <label className="field grow">
              <span>Station ID</span>
              <input className="input mono" value={handle} placeholder="station-id" onChange={(event) => setHandle(event.target.value)} spellCheck={false} />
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
          <details className="advanced-drawer">
            <summary><span>Not on this computer?</span><small>Producer address</small></summary>
            <div className="advanced-body">
              <label className="field">
                <span>Producer address</span>
                <input className="input" value={base} onChange={(event) => setBase(event.target.value)} spellCheck={false} />
              </label>
            </div>
          </details>
          <div className="row">
            {!deskId ? (
              <button type="button" className="btn btn-go btn-lg" onClick={() => void connect()}>Connect</button>
            ) : (
              <>
                <button type="button" className={`btn ${ready ? 'btn-go' : ''}`} onClick={() => void markReady()}>{ready ? BROADCAST.ready : `Tap ${BROADCAST.ready}`}</button>
                <button type="button" className="btn btn-stop" onClick={() => void disconnect()}>Leave</button>
              </>
            )}
            <span className="hint">{error || status}</span>
          </div>
          {mismatch && <p className="hint">That station ID does not match the station this producer has open ({formatHandle(info?.handle || '')}).</p>}
        </div>
      </Dock>
      <Dock title="Station">
        <div className="stack">
          {!info && <p className="hint">Station info shows here when the producer has this station open on this computer.</p>}
          {info && (
            <>
              <div className="kv">
                <span>Station ID</span>
                <b className="mono">{formatHandle(info.handle) || '—'}</b>
                <span>Station name</span>
                <b>{info.stationName || '—'}</b>
                <span>Show</span>
                <b>{info.showTitle || '—'}</b>
                <span>Phase</span>
                <b>{phaseLabel(info.phase)}</b>
                <span>Join</span>
                <b>{info.joinOpen ? 'Open in pre-stream' : 'Closed'}</b>
                <span>{SHOW_TERMS.extended}</span>
                <b>{info.extended ? 'On' : 'Off'}</b>
              </div>
              {info.genre && <p className="dim">{info.genre}</p>}
              {info.description && <p className="hint">{info.description}</p>}
              <ul className="rows">
                {info.crew.length === 0 && <li className="row-empty">No one is assigned to this show yet.</li>}
                {info.crew.map((seat) => (
                  <li key={`${seat.role}:${seat.username}`} className="row-item">
                    <b className="mono">{seat.username}</b>
                    <span className="grow">{ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Dock>
    </>
  );
}
