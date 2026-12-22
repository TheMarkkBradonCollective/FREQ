import React from 'react';
import { STUDIO_SIGN_IN_ROLES, studioRoleChosen, writeStudioRole, type AppRole } from '../appRole';
import { readHostBase } from '../deskLink';
import { writeExtended } from '../license/extended';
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
              {studioRoleChosen() ? `You picked the ${props.role} desk on this computer.` : 'No desk picked yet.'} Change it here if someone else takes this computer.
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
            <span>FREQ site</span>
            <b className="mono">freq.themarkkbrandoncollective.workers.dev</b>
          </div>
        </Dock>
        <details className="advanced-drawer">
          <summary>
            <span>Advanced</span>
            <small>Extended desks and team connection details</small>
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
                <p className="hint">Broadcast and Digital can connect only when the show has Extended on and this desk has Extended on too.</p>
              </div>
            </Dock>
            <Dock title="Team connection">
              <div className="stack">
                <p className="hint">
                  {props.role === 'producer'
                    ? 'Helpers sign in on the same FREQ Studio app and join from their Station screen with the station ID and connect key.'
                    : `Producer address on this computer: ${readHostBase()}.`}
                </p>
              </div>
            </Dock>
          </div>
        </details>
      </div>
    </div>
  );
}
