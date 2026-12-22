import React, { useState } from 'react';
import { readStudioAccount, signInStudioAccount, signOutStudioAccount, studioAccountReady } from '../liveCatalog';
import { Dock } from './Dock';
import { useOnline } from '../online';

export function StudioAccount() {
  const [account, setAccount] = useState(readStudioAccount);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const online = useOnline();

  if (!studioAccountReady()) return null;

  return (
    <Dock title="FREQ account" className="account-dock">
      <div className="stack">
        {account ? (
          <div className="row">
            <span className="account-badge">Signed in</span>
            <span className="grow mono">{account.email}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                signOutStudioAccount();
                setAccount(null);
              }}
            >
              Sign out
            </button>
          </div>
        ) : (
          <>
            <p className="hint">
              {online ? 'Sign in once so your station can go on the FREQ map and share page.' : 'You are offline. You can still set up and test locally. Sign in when the network is back.'}
            </p>
            <div className="row">
              <input className="input grow" type="email" value={email} placeholder="Email" aria-label="Email" onChange={(event) => setEmail(event.target.value)} />
              <input className="input" type="password" value={password} placeholder="Password" aria-label="Password" onChange={(event) => setPassword(event.target.value)} />
              <button
                type="button"
                className="btn btn-go"
                disabled={busy || !email.trim() || !password}
                onClick={() => {
                  setError('');
                  setBusy(true);
                  void signInStudioAccount(email, password)
                    .then((next) => {
                      setAccount(next);
                      setPassword('');
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign in failed.'))
                    .finally(() => setBusy(false));
                }}
              >
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </div>
          </>
        )}
        {error && <p className="hint error-text">{error}</p>}
      </div>
    </Dock>
  );
}
