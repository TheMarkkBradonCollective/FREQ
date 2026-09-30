import React, { useEffect, useState } from 'react';
import { DEPARTMENTS } from '../../../shared/departments';
import {
  ASSIGN_ROLES,
  buildCrew,
  formatCrew,
  ROLE_APP,
  ROLE_LABEL,
  type AssignMode,
  type AssignRole,
  type StationDetails,
} from '../../../shared/stationDetails';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { publishStation, readStationDetails, STATION_EVENT } from '../stationDetails';
import { Dock } from './Dock';

type Props = {
  extended: boolean;
};

const CUE_DEPARTMENTS = DEPARTMENTS.map((item) => item.name);
const ASSIGNABLE = new Set<string>(ASSIGN_ROLES);

function newSeat() {
  return { id: `mod-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: '' };
}

const EXTENDED_DESK = new Set(['video', 'broadcast', 'digital']);

function listing(details: StationDetails, id: string, linked: LinkedDesk[], extended: boolean) {
  const producer = details.producerName.trim() || 'Producer';
  if (id === 'producer') return `(me) · ${producer}`;
  if (!extended) return EXTENDED_DESK.has(id) ? '' : `(me) · ${producer}`;
  const role = id as AssignRole;
  const desk = linked.find((item) => item.role === role);
  if (details.modes[role] !== 'someone') return `(me) · ${producer}`;
  if (role === 'moderation') {
    const names = details.moderators.map((seat) => seat.name.trim()).filter(Boolean);
    const linkedNames = linked.filter((item) => item.role === 'moderator').map((item) => item.name);
    const who = [...names, ...linkedNames.filter((name) => !names.includes(name))];
    return who.length ? `(add someone) · ${who.join(', ')}` : '(add someone) · name each moderator';
  }
  const credit = details.credits[role].trim();
  const who = credit || desk?.name?.trim() || 'name on the station';
  return desk ? `(add someone) · ${who} · linked` : `(add someone) · ${who}`;
}

export function ProducerScreen(props: Props) {
  const [desk, update] = useCrewDesk();
  const [linked, setLinked] = useState<LinkedDesk[]>([]);
  const [details, setDetails] = useState(readStationDetails);
  const [clock, setClock] = useState('');
  const [department, setDepartment] = useState<string>(CUE_DEPARTMENTS[0]);
  const [cue, setCue] = useState('');

  useEffect(() => {
    const tick = () => {
      void fetchHost('http://127.0.0.1:8787')
        .then((snap) => setLinked(snap.desks))
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onStation = () => setDetails(readStationDetails());
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.station') onStation();
    };
    window.addEventListener(STATION_EVENT, onStation);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STATION_EVENT, onStation);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    publishStation(details, buildCrew(details, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note }))));
  }, [details, linked, props.extended]);

  const commit = (next: StationDetails) => {
    const stamped = { ...next, at: Date.now() };
    setDetails(stamped);
    const crew = buildCrew(stamped, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note })));
    publishStation(stamped, crew);
  };

  const setMode = (role: AssignRole, mode: AssignMode) => {
    const moderators = role === 'moderation' && mode === 'someone' && details.moderators.length === 0
      ? [newSeat()]
      : details.moderators;
    commit({ ...details, modes: { ...details.modes, [role]: mode }, moderators });
  };

  const addCue = () => {
    const text = cue.trim();
    if (!text) return;
    update({
      ...desk,
      cues: [...desk.cues, { id: `cue-${Date.now().toString(36)}`, clock: clock.trim(), department, text, done: false }],
    });
    setCue('');
  };

  const preview = formatCrew(buildCrew(details, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note }))));

  return (
    <div className="prod prod-solo host-layout">
      <div className="prod-main">
        <Dock title="Departments">
          <div className="stack">
            <p className="hint">
              You cover each open role, and listeners see your name for it.
              Producer, Host, DJ, Production, and Moderation are in this app.
              Extended adds Video, Broadcast, and Digital, and it adds (add someone) so that person joins from their own app.
              That tab stays here until their app is linked, then it leaves this screen.
              Moderators can be more than one, each on the Moderation app.
            </p>
            <label className="field">
              <span>Your name on the station</span>
              <input
                className="input"
                value={details.producerName}
                placeholder="Producer"
                onChange={(event) => commit({ ...details, producerName: event.target.value })}
              />
            </label>
            {preview && <p className="dim">{preview}</p>}
            <ul className="rows">
              {DEPARTMENTS.map((item, index) => {
                const assignable = ASSIGNABLE.has(item.id);
                const role = item.id as AssignRole;
                const someone = props.extended && assignable && details.modes[role] === 'someone';
                const extendedDesk = EXTENDED_DESK.has(item.id);
                return (
                  <li key={item.id} className="row-item row-top">
                    <span className="num mono">{index + 1}</span>
                    <span className="grow">
                      <b>{item.name}</b>
                      <span className="dim"> · {item.who}</span>
                      <div className="dim">{item.control}</div>
                      <div className="row">
                        {item.id === 'producer' || !props.extended ? (
                          <span className="hint">{extendedDesk && !props.extended ? 'Extended' : '(me)'}</span>
                        ) : (
                          <div className="seg" role="group" aria-label={`${item.name} assignment`}>
                            <button type="button" className={!someone ? 'seg-on' : ''} onClick={() => setMode(role, 'me')}>(me)</button>
                            <button type="button" className={someone ? 'seg-on' : ''} onClick={() => setMode(role, 'someone')}>(add someone)</button>
                          </div>
                        )}
                        <span className="hint">{listing(details, item.id, linked, props.extended)}</span>
                      </div>
                      {someone && role !== 'moderation' && (
                        <label className="field">
                          <span>Name on the station</span>
                          <input
                            className="input"
                            value={details.credits[role]}
                            placeholder={ROLE_LABEL[role]}
                            onChange={(event) => commit({ ...details, credits: { ...details.credits, [role]: event.target.value } })}
                          />
                          <span className="hint">They join from {ROLE_APP[role]}.</span>
                        </label>
                      )}
                      {someone && role === 'moderation' && (
                        <div className="stack">
                          {details.moderators.map((seat) => (
                            <div key={seat.id} className="row">
                              <input
                                className="input grow"
                                value={seat.name}
                                placeholder="Moderator name"
                                onChange={(event) => commit({
                                  ...details,
                                  moderators: details.moderators.map((item) => item.id === seat.id ? { ...item, name: event.target.value } : item),
                                })}
                              />
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => commit({
                                  ...details,
                                  moderators: details.moderators.filter((item) => item.id !== seat.id).length
                                    ? details.moderators.filter((item) => item.id !== seat.id)
                                    : [newSeat()],
                                })}
                              >
                                Remove
                              </button>
                            </div>
                          ))}
                          <button type="button" className="btn btn-sm" onClick={() => commit({ ...details, moderators: [...details.moderators, newSeat()] })}>
                            Add moderator
                          </button>
                          <span className="hint">Each moderator joins from their own Moderation app.</span>
                        </div>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Dock>
        <Dock title="Rundown">
          <div className="stack">
            <div className="row">
              <input className="input" style={{ width: 88 }} value={clock} placeholder="0:00" onChange={(event) => setClock(event.target.value)} />
              <select className="input select" value={department} onChange={(event) => setDepartment(event.target.value)}>
                {CUE_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className="input grow" value={cue} placeholder="Cue" onChange={(event) => setCue(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addCue()} />
              <button type="button" className="btn" onClick={addCue}>Add</button>
            </div>
            <ul className="rows">
              {desk.cues.length === 0 && <li className="row-empty">No cues yet. Add the order of the show.</li>}
              {desk.cues.map((item) => (
                <li key={item.id} className="row-item">
                  <button type="button" className={`btn btn-sm ${item.done ? 'btn-on' : ''}`} onClick={() => update({ ...desk, cues: desk.cues.map((cue) => cue.id === item.id ? { ...cue, done: !cue.done } : cue) })}>
                    {item.done ? 'Done' : 'Open'}
                  </button>
                  <span className="mono">{item.clock || '—'}</span>
                  <b>{item.department}</b>
                  <span className="grow">{item.text}</span>
                  <button type="button" className="icon-btn danger" title="Remove" onClick={() => update({ ...desk, cues: desk.cues.filter((cue) => cue.id !== item.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        <Dock title="Producer notes">
          <textarea
            className="input"
            rows={5}
            value={desk.producerNotes}
            placeholder="Notes for the whole show. Departments keep their own controls."
            onChange={(event) => update({ ...desk, producerNotes: event.target.value })}
          />
        </Dock>
      </div>
    </div>
  );
}
