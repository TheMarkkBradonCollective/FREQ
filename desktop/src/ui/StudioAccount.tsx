import React, { useEffect, useState } from 'react';
import {
  STUDIO_SESSION_ENDED_EVENT,
  pendingAirCount,
  readCachedCatalog,
  changeStudioHandle,
  readStudioAccount,
  refreshStudioCatalog,
  signInStudioAccount,
  signOutStudioAccount,
  studioAccountReady,
  type SavedSession,
  type StudioCatalogCache,
} from '../liveCatalog';
import { useOnline } from '../offline';
import { refreshChannels, resetChannels } from '../channels';
import { Dock } from './Dock';

export function StudioAccount({ onAccountChange }: { onAccountChange?: (account: SavedSession | null) => void } = {}) {
  const [account, setAccount] = useState(readStudioAccount);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [catalog, setCatalog] = useState<StudioCatalogCache | null>(readCachedCatalog);
  const [handleDraft, setHandleDraft] = useState(() => readStudioAccount()?.handle || '');
  const [handleBusy, setHandleBusy] = useState(false);
  const [handleNote, setHandleNote] = useState('');
  const online = useOnline();

  useEffect(() => {
    if (account?.handle) setHandleDraft(account.handle);
  }, [account?.handle]);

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

  const submit = () => {
    setError('');
    setNotice('');
    if (!email.trim() || !password) {
      setError('Type your FREQ account email and password.');
      return;
    }
    if (!online) {
      setError('You are offline. Sign in needs internet.');
      return;
    }
    setBusy(true);
    void signInStudioAccount(email, password)
      .then((next) => {
        setAccount(next);
        setPassword('');
        onAccountChange?.(next);
        void refreshChannels();
        setNotice('Signed in. Pick or make a channel on Live, then go on air.');
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign in failed.'))
      .finally(() => setBusy(false));
  };

  return (
    <Dock title="FREQ account">
      <div className="stack">
        <p className="hint">
          Use the same account as the FREQ website. Sign in once here so going on air shows your station to listeners.
        </p>
        <div className="row">
          <span className={`offline-chip ${online ? 'offline-chip-on' : 'offline-chip-off'}`}>
            <i />{online ? 'Online' : 'Offline'}
          </span>
          {!online && <span className="hint">Sign in and station publishing need internet. The last catalog stays below.</span>}
        </div>
        {account ? (
          <div className="stack">
            <div className="row">
              <span className="grow mono">{account.email}</span>
              <span className="hint">Signed in. Ready to publish.</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  signOutStudioAccount();
                  resetChannels();
                  setNotice('Signed out.');
                  setAccount(null);
                  onAccountChange?.(null);
                }}
              >
                Sign out
              </button>
            </div>
            <form
              className="row"
              onSubmit={(event) => {
                event.preventDefault();
                setHandleBusy(true);
                setHandleNote('');
                void changeStudioHandle(handleDraft)
                  .then((result) => {
                    if (!result.ok) {
                      setHandleNote(result.error || 'Could not change the handle.');
                      return;
                    }
                    setAccount(readStudioAccount());
                    onAccountChange?.(readStudioAccount());
                    void refreshChannels();
                    setNotice(`Handle changed to @${result.handle}.`);
                  })
                  .finally(() => setHandleBusy(false));
              }}
            >
              <span className="hint">@{account.handle || 'handle'}</span>
              <input
                className="input grow"
                value={handleDraft}
                placeholder="your_handle"
                aria-label="Handle"
                maxLength={20}
                disabled={!online || handleBusy}
                onChange={(event) => setHandleDraft(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              />
              <button type="submit" className="btn btn-sm" disabled={!online || handleBusy || !handleDraft.trim() || handleDraft === account.handle}>
                {handleBusy ? 'Saving…' : 'Change handle'}
              </button>
            </form>
            {handleNote && <p className="hint" role="alert">{handleNote}</p>}
          </div>
        ) : (
          <form
            className="row"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <input className="input grow" type="email" value={email} placeholder="FREQ account email" aria-label="Email" disabled={!online} onChange={(event) => setEmail(event.target.value)} />
            <input className="input" type="password" value={password} placeholder="Password" aria-label="Password" disabled={!online} onChange={(event) => setPassword(event.target.value)} />
            <button type="submit" className="btn btn-sm btn-go" disabled={!online || busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}
        {notice && <p className="hint" role="status">{notice}</p>}
        {error && <p className="hint" role="alert">{error}</p>}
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
