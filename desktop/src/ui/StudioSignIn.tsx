import React from 'react';
import { readAppRole, STUDIO_SIGN_IN_ROLES, writeStudioRole } from '../appRole';
import { Dock } from './Dock';

type Props = {
  chosen: boolean;
};

export function StudioSignIn(props: Props) {
  const role = readAppRole();
  return (
    <Dock title="Sign in to FREQ Studio">
      <div className="stack">
        <p className="hint">
          One Windows app for every desk. Pick who you are on this computer, then use the Station tab to open the station or join the team.
        </p>
        <label className="field">
          <span>This desk</span>
          <select
            className="input select"
            value={props.chosen ? role : ''}
            aria-label="Desk role"
            onChange={(event) => {
              const next = event.target.value as typeof role;
              if (next) writeStudioRole(next);
            }}
          >
            {!props.chosen && <option value="">Pick your desk</option>}
            {STUDIO_SIGN_IN_ROLES.map((item) => (
              <option key={item.id} value={item.id}>{item.label}</option>
            ))}
          </select>
        </label>
        {!props.chosen && <p className="hint">Choose a desk to unlock your tabs.</p>}
        {props.chosen && role === 'producer' && (
          <p className="hint">Producer opens this station, assigns the team, and goes on air from Station.</p>
        )}
        {props.chosen && role !== 'producer' && (
          <p className="hint">Join below with the station ID, your FREQ username, and the connect key for this setup.</p>
        )}
      </div>
    </Dock>
  );
}
