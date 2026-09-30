import React, { useEffect, useState } from 'react';
import type { AppRole } from '../appRole';
import { fetchHost, joinHost, leaveHost, readHostBase, touchHost, writeHostBase, type LinkedDesk } from '../deskLink';
import { writeExtended } from '../license/extended';
import { Dock, Switch } from './Dock';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  /** DJ and Production send their mix. Video only shares presence. */
  onLink?: (deskId: string | null) => void;
  note?: string;
};

export function SettingsScreen(props: Props) {
  const [base, setBase] = useState(readHostBase);
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [deskId, setDeskId] = useState<string | null>(null);
  const [status, setStatus] = useState('Not linked');
  const [error, setError] = useState('');
  const isHost = props.role === 'host';
  const clientRole = props.role === 'host' ? null : props.role;

  useEffect(() => {
    if (!isHost && !deskId) return;
    let stop = false;
    const tick = async () => {
      try {
        const snap = await fetchHost(isHost ? 'http://127.0.0.1:8787' : base);
        if (stop) return;
        setDesks(snap.desks);
        setError('');
        if (isHost) setStatus(snap.desks.length ? `${snap.desks.length} desk${snap.desks.length === 1 ? '' : 's'} linked` : 'Waiting for desks');
      } catch {
        if (!stop && isHost) setError('Host link is still starting.');
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [base, deskId, isHost]);

  useEffect(() => {
    if (!deskId || !clientRole) return;
    const timer = window.setInterval(() => {
      void touchHost(deskId, props.note ?? '', base);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [base, clientRole, deskId, props.note]);

  const connect = async () => {
    if (!clientRole) return;
    setError('');
    writeHostBase(base);
    try {
      const deskName = clientRole === 'dj' ? 'DJ desk' : clientRole === 'video' ? 'Video desk' : clientRole === 'production' ? 'Production desk' : clientRole === 'broadcast' ? 'Broadcast desk' : clientRole === 'digital' ? 'Digital desk' : clientRole === 'moderator' ? 'Moderator desk' : 'Producer desk';
      const id = await joinHost(clientRole, deskName, base);
      setDeskId(id);
      setStatus('Linked to host');
      props.onLink?.(id);
    } catch {
      setError('No host at that address. Open FREQ Host on this PC, or type its address if the desk is on another computer.');
      setStatus('Not linked');
    }
  };

  const disconnect = async () => {
    if (deskId) await leaveHost(deskId, base).catch(() => undefined);
    setDeskId(null);
    setStatus('Not linked');
    props.onLink?.(null);
  };

  return (
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title="Link to host">
          <div className="stack">
            <p className="hint">
              Desks join the host on this computer at <strong>127.0.0.1</strong>. That path stays on the machine, so it does not need a capture card or Wi-Fi.
              Use a network address only when a desk is on another PC, and prefer a cable over wireless.
            </p>
            {isHost ? (
              <div className="kv">
                <span>This host</span>
                <b>http://127.0.0.1:8787</b>
                <span>Status</span>
                <b>{error || status}</b>
              </div>
            ) : (
              <>
                <label className="field">
                  <span>Host address</span>
                  <input className="input" value={base} onChange={(event) => setBase(event.target.value)} spellCheck={false} />
                </label>
                <div className="row">
                  {!deskId ? (
                    <button type="button" className="btn btn-go" onClick={() => void connect()}>Connect to host</button>
                  ) : (
                    <button type="button" className="btn btn-stop" onClick={() => void disconnect()}>Disconnect</button>
                  )}
                  <span className="hint">{error || status}</span>
                </div>
              </>
            )}
            <ul className="rows">
              {desks.length === 0 && <li className="row-empty">No desks linked yet.</li>}
              {desks.map((desk) => (
                <li key={desk.id} className="row-item">
                  <b>{desk.role}</b>
                  <span className="grow">{desk.name}{desk.note ? ` · ${desk.note}` : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        {isHost && (
          <Dock title="Extended desks">
            <div className="stack">
              <Switch
                checked={props.extended}
                onChange={(on) => {
                  writeExtended(on);
                  props.setExtended(on);
                }}
                label="Extended"
              />
              <p className="hint">Extended unlocks every department. The producer assigns each one on Show Production: (me) lists the producer for that role, and (add someone) lists the person who joins from that role’s app. Moderators can be more than one, each with the Moderation app. A key will replace this switch later. Linked apps do not need it.</p>
            </div>
          </Dock>
        )}
      </div>
    </div>
  );
}
