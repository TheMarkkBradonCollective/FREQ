import React, { useEffect, useState } from 'react';
import { STUDIO_SIGN_IN_ROLES, studioRoleChosen, writeStudioRole, type AppRole } from '../appRole';
import { readHostBase } from '../deskLink';
import { writeExtended } from '../license/extended';
import { readStudioAccount, signOutStudioAccount, STUDIO_SESSION_ENDED_EVENT } from '../liveCatalog';
import { useOnline } from '../offline';
import { Dock, Switch } from './Dock';
import { ShareLinks } from './ShareLinks';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  /** DJ and Sound send their mix. */
  onLink?: (deskId: string | null) => void;
  note?: string;
};

const SITE = 'https://freq.themarkkbrandoncollective.workers.dev';

export function SettingsScreen(props: Props) {
  const online = useOnline();
  const [account, setAccount] = useState(readStudioAccount);

  useEffect(() => {
    const refresh = () => setAccount(readStudioAccount());
    window.addEventListener(STUDIO_SESSION_ENDED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(STUDIO_SESSION_ENDED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const roleLabel = STUDIO_SIGN_IN_ROLES.find((item) => item.id === props.role)?.label || props.role;

  return (
    <div className="prod host-layout settings-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Settings</p>
            <h1>Keep it simple</h1>
            <p className="page-lede">Most people never need this screen. Your desk, sound and station link are remembered on this computer.</p>
          </div>
        </div>
        <Dock title="This desk">
          <div className="stack">
            <p className="hint">
              {studioRoleChosen() ? `This computer is set to the ${roleLabel} desk.` : 'No desk picked yet.'} Pick another desk if someone else takes this computer. The tabs change to match.
            </p>
            <div className="row">
              {STUDIO_SIGN_IN_ROLES.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  className={`btn ${role.id === props.role ? 'btn-on' : ''}`}
                  onClick={() => writeStudioRole(role.id)}
                >
                  {role.label}
                </button>
              ))}
            </div>
            {props.note && <p className="dim">{props.note}</p>}
          </div>
        </Dock>
        <Dock title="FREQ account">
          <div className="stack">
            {account ? (
              <div className="row">
                <span className="grow mono">{account.email}</span>
                <span className="hint">Signed in</span>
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
              <p className="hint">Not signed in. Sign in on the On air tab to publish your station to the FREQ site and apps.</p>
            )}
          </div>
        </Dock>
        <Dock title="Share FREQ">
          <div className="stack">
            <p className="hint">Invite listeners or your team with one link.</p>
            <ShareLinks url={SITE} title="FREQ — radio, live" />
          </div>
        </Dock>
        <Dock title="Status">
          <div className="kv">
            <span>Network</span>
            <b>{online ? 'Online' : 'Offline mode (local use works)'}</b>
            <span>Producer on this computer</span>
            <b className="mono">{readHostBase()}</b>
          </div>
        </Dock>
        <details className="advanced-drawer">
          <summary>
            <span>Advanced</span>
            <small>Extended desks and helper connection</small>
          </summary>
          <div className="advanced-body">
            <Dock title="Extended">
              <div className="stack">
                <Switch
                  checked={props.extended}
                  onChange={(on) => {
                    writeExtended(on);
                    props.setExtended(on);
                  }}
                  label="Extended desks (Broadcast + Digital)"
                />
                <p className="hint">Broadcast and Digital can join only when the show has Extended on and this desk has Extended on too.</p>
              </div>
            </Dock>
            <Dock title="Helpers">
              <div className="stack">
                <p className="hint">
                  {props.role === 'producer'
                    ? 'Helpers open FREQ Studio on their own computers. On this computer they find your station by themselves and type only their FREQ username. On another computer they type this address in their Join screen.'
                    : `Producer address on this computer: ${readHostBase()}. Helpers on this computer find the station by themselves.`}
                </p>
              </div>
            </Dock>
          </div>
        </details>
      </div>
    </div>
  );
}
