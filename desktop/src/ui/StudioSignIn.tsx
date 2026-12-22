import React from 'react';
import { readAppRole, STUDIO_SIGN_IN_ROLES, writeStudioRole } from '../appRole';
import { Dock } from './Dock';

type Props = {
  chosen: boolean;
};

/** One-time desk picker. After the first pick it stays small and out of the way. */
export function StudioSignIn(props: Props) {
  const role = readAppRole();
  if (props.chosen) return null;
  return (
    <Dock title="Who is on this computer?">
      <div className="stack">
        <p className="hint">
          Pick your desk once. FREQ remembers it and opens the right tools next time.
        </p>
        <select
          className="input select"
          value=""
          aria-label="Desk role"
          onChange={(event) => {
            const next = event.target.value as typeof role;
            if (next) writeStudioRole(next);
          }}
        >
          <option value="">Pick your desk</option>
          {STUDIO_SIGN_IN_ROLES.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
      </div>
    </Dock>
  );
}
