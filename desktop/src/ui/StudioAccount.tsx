import React, { useState } from 'react';
import { readStudioAccount, signInStudioAccount, signOutStudioAccount, studioAccountReady } from '../liveCatalog';
import { Dock } from './Dock';

export function StudioAccount() {
  const [account, setAccount] = useState(readStudioAccount);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  if (!studioAccountReady()) return null;

  return (
    <Dock title="FREQ account">
      <div className="stack">
        {account ? (
          <div className="row">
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
          <div className="row">
            <input className="input grow" type="email" value={email} placeholder="Email" aria-label="Email" onChange={(event) => setEmail(event.target.value)} />
            <input className="input" type="password" value={password} placeholder="Password" aria-label="Password" onChange={(event) => setPassword(event.target.value)} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setError('');
                void signInStudioAccount(email, password)
                  .then((next) => {
                    setAccount(next);
                    setPassword('');
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign in failed.'));
              }}
            >
              Sign in
            </button>
          </div>
        )}
        {error && <p className="hint">{error}</p>}
      </div>
    </Dock>
  );
}
