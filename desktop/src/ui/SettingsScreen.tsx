import React from 'react';
import type { AppRole } from '../appRole';
import { readHostBase } from '../deskLink';
import { writeExtended } from '../license/extended';
import { Dock, Switch } from './Dock';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  /** DJ and Sound send their mix. Video only shares presence. */
  onLink?: (deskId: string | null) => void;
  note?: string;
};

export function SettingsScreen(props: Props) {
  return (
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title="This desk">
          <div className="stack">
            {props.role === 'producer' ? (
              <p className="hint">
                Sign in as Producer on Station. The station lobby starts here. Pick the show, assign the team, and go on air from Station.
                Other desks sign in on the same FREQ Studio app and join that station.
              </p>
            ) : (
              <p className="hint">
                Sign in on Station with your desk role, then join using the station ID and connect key.
                Producer address on this computer: {readHostBase()}.
              </p>
            )}
            {props.note && <p className="dim">{props.note}</p>}
          </div>
        </Dock>
        {props.role !== 'producer' && (
          <Dock title="Extended">
            <div className="stack">
              <Switch
                checked={props.extended}
                onChange={(on) => {
                  writeExtended(on);
                  props.setExtended(on);
                }}
                label="Extended"
              />
              <p className="hint">
                Video, Broadcast, and Digital can connect only when the show has Extended on and this desk has Extended on too.
              </p>
            </div>
          </Dock>
        )}
      </div>
    </div>
  );
}
