import React, { useEffect, useMemo, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import { formatHandle, normalizeHandle, type CrewSeat } from '../../../shared/broadcastSession';
import { ROLE_LABEL } from '../../../shared/stationDetails';
import type { AppRole } from '../appRole';
import { fetchHost, joinHost, leaveHost, readHostBase, touchHost, writeHostBase } from '../deskLink';
import { readExtended } from '../license/extended';
import { Dock } from './Dock';

const USER_KEY = 'freq.account.username';
const KEY_STORE = 'freq.connectKey';
const DESK_KEY = 'freq.joinedDesk';

type StationInfo = {
  handle: string;
  stationName: string;
  phase: string;
  extended: boolean;
  joinOpen: boolean;
  connectKey: string;
  ready: string[];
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

function deskRoleOf(role: AppRole) {
  return role === 'moderator' ? 'moderator' : role;
}

function roleLabel(role: AppRole) {
  return ROLE_LABEL[deskRoleOf(role) as keyof typeof ROLE_LABEL] || role;
}

/** Station tab for every role except the producer. Finds the station and joins with one click. */
export function JoinDesk(props: Props) {
  const [base, setBase] = useState(readHostBase);
  const [username, setUsername] = useState(() => localStorage.getItem(USER_KEY) || '');
  const [userEdited, setUserEdited] = useState(false);
  const [deskId, setDeskId] = useState<string | null>(() => localStorage.getItem(DESK_KEY));
  const [generation, setGeneration] = useState(0);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState(() => (localStorage.getItem(DESK_KEY) ? 'Connected' : ''));
  const [error, setError] = useState('');
  const [info, setInfo] = useState<StationInfo | null>(null);
  const [checking, setChecking] = useState(true);
  const [joining, setJoining] = useState(false);
  const [baseDraft, setBaseDraft] = useState(readHostBase);
  const role = deskRoleOf(props.role);

  useEffect(() => {
    const saved = localStorage.getItem(DESK_KEY);
    if (saved) props.onLink?.(saved);
  }, []);

  useEffect(() => {
    let stop = false;
    const tick = () => {
      void Promise.all([
        fetch(`${base}/api/broadcast`).then((response) => (response.ok ? response.json() : null)),
        fetch(`${base}/api/studio`).then((response) => (response.ok ? response.json() : null)),
      ]).then(([air, studio]) => {
        if (stop) return;
        setChecking(false);
        if (!air || typeof air !== 'object') {
          setInfo(null);
          return;
        }
        const body = air as {
          handle?: string;
          stationName?: string;
          phase?: string;
          extended?: boolean;
          joinOpen?: boolean;
          connectKey?: string;
          ready?: string[];
          crew?: CrewSeat[];
          generation?: number;
        };
        const card = studio && typeof studio === 'object' ? studio as { title?: string; genre?: string; description?: string; handle?: string; host?: string; stationName?: string } : {};
        setInfo({
          handle: typeof body.handle === 'string' && body.handle ? body.handle : (typeof card.handle === 'string' ? card.handle : ''),
          stationName: typeof body.stationName === 'string' && body.stationName ? body.stationName : (typeof card.stationName === 'string' ? card.stationName : ''),
          phase: typeof body.phase === 'string' ? body.phase : 'pre-stream',
          extended: Boolean(body.extended),
          joinOpen: Boolean(body.joinOpen),
          connectKey: typeof body.connectKey === 'string' ? body.connectKey : '',
          ready: Array.isArray(body.ready) ? body.ready.filter((item): item is string => typeof item === 'string') : [],
          crew: Array.isArray(body.crew) ? body.crew : [],
          showTitle: typeof card.title === 'string' ? card.title : '',
          genre: typeof card.genre === 'string' ? card.genre : '',
          description: typeof card.description === 'string' ? card.description : '',
        });
        if (deskId && Array.isArray(body.ready)) setReady(body.ready.includes(deskId));
        if (typeof body.generation === 'number' && deskId && generation && body.generation !== generation) {
          localStorage.removeItem(DESK_KEY);
          setDeskId(null);
          setReady(false);
          setStatus('The producer changed the setup. Press Join the show again.');
          props.onLink?.(null);
        }
      }).catch(() => {
        if (!stop) {
          setInfo(null);
          setChecking(false);
        }
      });
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [base, deskId, generation]);

  // Pick the helper's username from the crew list when only one person is on this desk.
  useEffect(() => {
    if (username || userEdited || !info) return;
    const seats = info.crew.filter((seat) => seat.role === role);
    if (seats.length === 1) setUsername(seats[0].username);
  }, [info, role, username, userEdited]);

  useEffect(() => {
    if (!deskId) return;
    const timer = window.setInterval(() => {
      void touchHost(deskId, '', base).then(() => undefined).catch(() => {
        localStorage.removeItem(DESK_KEY);
        setDeskId(null);
        setReady(false);
        setStatus('Connection to the producer was lost. Press Join the show again.');
        props.onLink?.(null);
      });
      void fetchHost(base)
        .then((snap) => {
          if (generation && snap.generation !== generation) {
            localStorage.removeItem(DESK_KEY);
            setDeskId(null);
            setReady(false);
            setStatus('The producer changed the setup. Press Join the show again.');
            props.onLink?.(null);
          }
        })
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [base, deskId, generation]);

  const connect = async () => {
    setError('');
    const user = normalizeHandle(username);
    if (!user) {
      setError('Type your FREQ username first.');
      return;
    }
    if (!info) {
      setError('No station found yet. Make sure the producer has FREQ Studio open on this computer.');
      return;
    }
    if (!info.handle) {
      setError('The producer has not named the station yet. Wait a moment, then try again.');
      return;
    }
    if (!info.joinOpen) {
      setError(info.phase === 'on-air' ? 'The show is already on air. You can join when the producer is back in setup.' : 'The producer has not opened the show for the team yet.');
      return;
    }
    if (!info.connectKey) {
      setError('The producer has not finished setting up the show yet. Try again in a moment.');
      return;
    }
    writeHostBase(base);
    localStorage.setItem(USER_KEY, user);
    localStorage.setItem(KEY_STORE, info.connectKey);
    setJoining(true);
    try {
      const joined = await joinHost(role, user, base, info.connectKey, {
        handle: info.handle,
        username: user,
        extended: info.extended ? readExtended() : false,
      });
      localStorage.setItem(DESK_KEY, joined.id);
      setDeskId(joined.id);
      setGeneration(joined.generation);
      setReady(false);
      setStatus(`Joined ${formatHandle(info.handle)}${info.stationName ? ` · ${info.stationName}` : ''}.`);
      props.onLink?.(joined.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not join the show. Try again.');
      setStatus('');
    } finally {
      setJoining(false);
    }
  };

  const markReady = async () => {
    if (!deskId) return;
    const next = !ready;
    try {
      const response = await fetch(`${base}/api/desk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'ready', id: deskId, on: next }),
      });
      if (!response.ok) {
        setError('Ready works only while the producer is in setup, before going on air.');
        return;
      }
      setReady(next);
      setError('');
    } catch {
      setError('Could not reach the producer. Check that FREQ Studio is still open.');
    }
  };

  const disconnect = async () => {
    if (deskId) await leaveHost(deskId, base).catch(() => undefined);
    localStorage.removeItem(DESK_KEY);
    setDeskId(null);
    setReady(false);
    setStatus('');
    setError('');
    props.onLink?.(null);
  };

  const applyBase = () => {
    setError('');
    const next = baseDraft.trim().replace(/\/$/, '');
    if (!next) {
      setError('Type the producer’s network address, for example http://192.168.1.20:8787.');
      return;
    }
    writeHostBase(next);
    setBase(next);
  };

  if (props.role === 'producer') return null;

  const mismatch = Boolean(info?.handle && username && normalizeHandle(username) && info.crew.length > 0
    && !info.crew.some((seat) => seat.role === role && seat.username === normalizeHandle(username)));
  const canJoin = Boolean(info?.handle && info.joinOpen && info.connectKey);
  const onAir = info?.phase === 'on-air';
  const closed = info?.phase === 'day-closed';

  return (
    <>
      <Dock title={`Join as ${roleLabel(props.role)}`} className="join-dock">
        <div className="stack">
          <p className="hint">
            Your station is found on this computer by itself. Type your FREQ username and press Join — no station ID or key to copy.
          </p>

          {!info && (
            <div className="notice">
              {checking
                ? 'Looking for the producer’s station on this computer…'
                : 'No station is open here yet. Ask the producer to open FREQ Studio on this computer. This screen checks again by itself.'}
            </div>
          )}

          {info && (
            <div className="station-preview">
              <strong>{info.stationName || info.showTitle || formatHandle(info.handle) || 'Station'}</strong>
              <div className="dim">
                {formatHandle(info.handle) || 'No station name yet'}
                {info.showTitle && info.showTitle !== info.stationName ? ` · ${info.showTitle}` : ''}
                {` · ${phaseLabel(info.phase)}`}
              </div>
              <p>
                {info.description.trim()
                  || (onAir ? 'The show is on air now. You can join when the producer is back in setup.'
                    : closed ? 'The station is closed for the day. Ask the producer to open it again.'
                      : info.joinOpen ? 'The producer is ready for the team. Press Join the show.'
                        : 'Waiting for the producer to open the show for the team.')}
              </p>
            </div>
          )}

          {!deskId && (
            <div className="row">
              <label className="field grow">
                <span>Your FREQ username</span>
                <input
                  className="input mono"
                  value={username}
                  placeholder="for example ada"
                  onChange={(event) => { setUserEdited(true); setUsername(event.target.value); }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void connect();
                  }}
                  spellCheck={false}
                />
              </label>
              <button type="button" className="btn btn-go btn-lg" disabled={joining || !canJoin || !username.trim()} onClick={() => void connect()}>
                {joining ? 'Joining…' : 'Join the show'}
              </button>
            </div>
          )}

          {deskId && (
            <div className="row">
              <button type="button" className={`btn btn-lg ${ready ? 'btn-go' : 'btn-on'}`} disabled={onAir || closed} onClick={() => void markReady()}>
                {onAir ? 'On air' : ready ? `${BROADCAST.ready} ✓` : `Tap ${BROADCAST.ready}`}
              </button>
              <button type="button" className="btn btn-stop" onClick={() => void disconnect()}>Leave show</button>
              <span className="hint">{onAir ? 'The show is on air.' : ready ? 'The producer sees that you are ready.' : 'Tap Ready when you are set up.'}</span>
            </div>
          )}

          {error && <p className="hint" role="alert">{error}</p>}
          {status && <p className="hint" role="status">{status}</p>}
          {mismatch && (
            <p className="hint">
              This username is not on the {roleLabel(props.role)} seat yet. Ask the producer to add you under Your team on On air.
            </p>
          )}

          <details className="advanced-drawer">
            <summary>
              <span>Producer is on another computer?</span>
              <small>Network address</small>
            </summary>
            <div className="advanced-body">
              <label className="field">
                <span>Producer address</span>
                <input
                  className="input"
                  value={baseDraft}
                  placeholder="http://127.0.0.1:8787"
                  onChange={(event) => setBaseDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') applyBase();
                  }}
                  spellCheck={false}
                />
              </label>
              <div className="row">
                <button type="button" className="btn" onClick={applyBase}>Use this address</button>
                <span className="hint">On the same WiFi, use the address shown on the producer’s Broadcast tab.</span>
              </div>
            </div>
          </details>
        </div>
      </Dock>

      <Dock title="Who is on this show">
        <div className="stack">
          {!info && <p className="hint">The team list shows here when the producer’s station is open.</p>}
          {info && (
            <>
              <ul className="rows">
                {info.crew.length === 0 && <li className="row-empty">The producer has not added anyone yet.</li>}
                {info.crew.map((seat) => (
                  <li key={`${seat.role}:${seat.username}`} className="row-item">
                    <b className="mono">{seat.username}</b>
                    <span className="grow">{ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role}</span>
                  </li>
                ))}
              </ul>
              {info.genre && <p className="dim">{info.genre}</p>}
            </>
          )}
        </div>
      </Dock>
    </>
  );
}
