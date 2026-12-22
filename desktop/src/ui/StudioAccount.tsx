import React, { useEffect, useState } from 'react';
import {
  STUDIO_SESSION_ENDED_EVENT,
  pendingAirCount,
  readCachedCatalog,
  readStudioAccount,
  refreshStudioCatalog,
  signInStudioAccount,
  signOutStudioAccount,
  studioAccountReady,
  type SavedSession,
  type StudioCatalogCache,
} from '../liveCatalog';
import { useOnline } from '../offline';
import { Dock } from './Dock';

export function StudioAccount({ onAccountChange }: { onAccountChange?: (account: SavedSession | null) => void } = {}) {
  const [account, setAccount] = useState(readStudioAccount);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [catalog, setCatalog] = useState<StudioCatalogCache | null>(readCachedCatalog);
  const online = useOnline();

  useEffect(() => {
    const onEnded = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setError('');
      setNotice(detail?.message || '');
      setAccount(null);
      onAccountChange?.(null);
    };
    window.addEventListener(STUDIO_SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(STUDIO_SESSION_ENDED_EVENT, onEnded);
  }, [onAccountChange]);

  useEffect(() => {
    let dead = false;
    void refreshStudioCatalog().then((next) => {
      if (!dead) setCatalog(next);
    });
    return () => {
      dead = true;
    };
  }, [online]);

  if (!studioAccountReady()) return null;

  const pending = pendingAirCount();
  const updated = catalog?.at ? new Date(catalog.at).toLocaleString() : '';

  return (
    <Dock title="FREQ account">
      <div className="stack">
        <div className="row">
          <span className={`offline-chip ${online ? 'offline-chip-on' : 'offline-chip-off'}`}>
            <i />{online ? 'Online' : 'Offline'}
          </span>
          {!online && <span className="hint">Sign in and station publishing need internet. The last catalog stays below.</span>}
        </div>
        {account ? (
          <div className="row">
            <span className="grow mono">{account.email}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                signOutStudioAccount();
                setNotice('');
                setAccount(null);
                onAccountChange?.(null);
              }}
            >
              Sign out
            </button>
          </div>
        ) : (
          <div className="row">
            <input className="input grow" type="email" value={email} placeholder="Email" aria-label="Email" disabled={!online} onChange={(event) => setEmail(event.target.value)} />
            <input className="input" type="password" value={password} placeholder="Password" aria-label="Password" disabled={!online} onChange={(event) => setPassword(event.target.value)} />
            <button
              type="button"
              className="btn btn-sm"
              disabled={!online}
              onClick={() => {
                setError('');
                setNotice('');
                void signInStudioAccount(email, password)
                  .then((next) => {
                    setAccount(next);
                    setPassword('');
                    onAccountChange?.(next);
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign in failed.'));
              }}
            >
              Sign in
            </button>
          </div>
        )}
        {notice && <p className="hint" role="alert">{notice}</p>}
        {error && <p className="hint">{error}</p>}
        {pending > 0 && <p className="hint">{pending} station update{pending === 1 ? '' : 's'} waiting for internet.</p>}
        {catalog && (
          <div className="catalog-cache">
            <div className="catalog-cache-head">
              <b>Last station catalog</b>
              <span>{catalog.offline ? 'Cached · offline' : 'Synced'}{updated ? ` · ${updated}` : ''}</span>
            </div>
            {catalog.stations.length === 0 ? (
              <p className="hint">No station catalog saved yet. It saves when you go on air.</p>
            ) : (
              <ul className="rows">
                {catalog.stations.slice(0, 6).map((station, index) => (
                  <li key={`${station.host}-${station.name}-${index}`} className="row-item">
                    <b className="grow">{station.name}</b>
                    <span className="dim">{station.host ? `@${station.host}` : ''}</span>
                    <span className={`pill ${station.isLive ? 'pill-live' : ''}`}>{station.isLive ? 'LIVE' : 'Off air'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Dock>
  );
}
