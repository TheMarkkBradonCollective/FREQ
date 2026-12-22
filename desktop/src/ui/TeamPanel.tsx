import React, { useEffect, useMemo, useState } from 'react';
import { normalizeHandle, type CrewSeat } from '../../../shared/broadcastSession';
import { ROLE_LABEL } from '../../../shared/stationDetails';
import { BROADCAST_EVENT, patchBroadcast, readBroadcast } from '../broadcastSession';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { LIBRARY_EVENT, currentStation, saveShowSeats } from '../stationLibrary';

type Props = {
  extended: boolean;
  /** Short note shown under the add row. */
  hint?: string;
};

const ROLES: { id: string; label: string; extendedOnly: boolean }[] = [
  { id: 'host', label: 'Host', extendedOnly: false },
  { id: 'dj', label: 'DJ', extendedOnly: false },
  { id: 'production', label: 'Sound', extendedOnly: false },
  { id: 'moderation', label: 'Moderation', extendedOnly: false },
  { id: 'broadcast', label: 'Broadcast', extendedOnly: true },
  { id: 'digital', label: 'Digital', extendedOnly: true },
];

/**
 * Add and remove the people on this show. One place on On air and Producer.
 * The helper only types their FREQ username on their own computer; the station finds itself.
 */
export function TeamPanel({ extended, hint }: Props) {
  const [seats, setSeats] = useState<CrewSeat[]>(() => currentStation()?.seats ?? readBroadcast().crew);
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('host');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [hasShow, setHasShow] = useState(() => Boolean(currentStation()));

  useEffect(() => {
    const refresh = () => {
      const station = currentStation();
      setHasShow(Boolean(station));
      setSeats(station?.seats ?? readBroadcast().crew);
    };
    window.addEventListener(BROADCAST_EVENT, refresh);
    window.addEventListener(LIBRARY_EVENT, refresh);
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.removeEventListener(LIBRARY_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    const tick = () => {
      void fetchHost('http://127.0.0.1:8787')
        .then((snap) => setDesks(snap.desks))
        .catch(() => setDesks([]));
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, []);

  const allowed = useMemo(() => ROLES.filter((item) => extended || !item.extendedOnly), [extended]);

  useEffect(() => {
    if (!allowed.some((item) => item.id === role)) setRole(allowed[0]?.id ?? 'host');
  }, [allowed, role]);

  const add = () => {
    setNotice('');
    setError('');
    const name = normalizeHandle(username);
    if (!name) {
      setError('Type the helper’s FREQ username first, for example ada.');
      return;
    }
    const picked = ROLES.find((item) => item.id === role);
    if (!picked) {
      setError('Pick a desk for this person.');
      return;
    }
    if (picked.extendedOnly && !extended) {
      setError('Broadcast and Digital need Extended on first.');
      return;
    }
    if (!hasShow) {
      setError('Set up your show first, then add your team.');
      return;
    }
    const next = seats.filter((seat) => !(seat.username === name && seat.role === picked.id));
    next.push({ username: name, role: picked.id });
    saveShowSeats(next);
    patchBroadcast({ crew: next });
    setSeats(next);
    setUsername('');
    setNotice(`${name} added as ${picked.label}.`);
  };

  const remove = (seat: CrewSeat) => {
    const next = seats.filter((item) => !(item.username === seat.username && item.role === seat.role));
    saveShowSeats(next);
    patchBroadcast({ crew: next });
    setSeats(next);
    setNotice(`${seat.username} removed.`);
    setError('');
  };

  const deskFor = (roleId: string) => desks.find((desk) => desk.role === roleId);

  return (
    <div className="stack">
      <p className="hint">
        {hint || 'Type a helper’s FREQ username and pick their desk. On their computer they open FREQ Studio and press Join — no IDs or keys to copy.'}
      </p>
      <div className="row">
        <input
          className="input grow"
          value={username}
          placeholder="FREQ username, for example ada"
          aria-label="Team member username"
          onChange={(event) => setUsername(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') add();
          }}
          spellCheck={false}
        />
        <select className="input select" value={role} onChange={(event) => setRole(event.target.value)} aria-label="Desk for this person">
          {allowed.map((item) => (
            <option key={item.id} value={item.id}>{item.label}</option>
          ))}
        </select>
        <button type="button" className="btn" disabled={!username.trim()} onClick={add}>Add to team</button>
      </div>
      {!extended && <p className="hint">Broadcast and Digital join when you turn on Extended in Advanced setup or Settings.</p>}
      {error && <p className="hint" role="alert">{error}</p>}
      {notice && <p className="hint" role="status">{notice}</p>}
      <ul className="rows">
        {seats.length === 0 && <li className="row-empty">No one added yet. You can go on air solo, or add your team above.</li>}
        {seats.map((seat) => {
          const label = ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role;
          const desk = deskFor(seat.role);
          return (
            <li key={`${seat.role}:${seat.username}`} className="row-item">
              <b className="mono">{seat.username}</b>
              <span className="grow">{label}</span>
              <span className="dim">{desk ? 'Connected now' : 'Not connected yet'}</span>
              <button type="button" className="btn btn-sm" onClick={() => remove(seat)}>Remove</button>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        Connected desks tap Ready before you go on air. Helpers who have not opened FREQ Studio do not block you.
      </p>
    </div>
  );
}
