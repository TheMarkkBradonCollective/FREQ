import React, { useEffect, useMemo, useState } from 'react';
import { DEPARTMENTS } from '../../../shared/departments';
import {
  buildCrew,
  formatCrew,
  ROLE_LABEL,
  type StationDetails,
} from '../../../shared/stationDetails';
import { BROADCAST_EVENT, readBroadcast } from '../broadcastSession';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { LIBRARY_EVENT, currentStation } from '../stationLibrary';
import { publishStation, readStationDetails, STATION_EVENT } from '../stationDetails';
import { Dock } from './Dock';
import { TeamPanel } from './TeamPanel';

type Props = {
  extended: boolean;
  onExtended?: (on: boolean) => void;
};

const CUE_DEPARTMENTS = DEPARTMENTS.map((item) => item.name);
const EXTENDED_DESK = new Set(['broadcast', 'digital']);

export function ProducerScreen(props: Props) {
  const [desk, update] = useCrewDesk();
  const [linked, setLinked] = useState<LinkedDesk[]>([]);
  const [details, setDetails] = useState(readStationDetails);
  const [seats, setSeats] = useState(() => currentStation()?.seats ?? readBroadcast().crew);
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
    const onStationChange = () => {
      const station = currentStation();
      setSeats(station?.seats ?? readBroadcast().crew);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.station') onStation();
    };
    window.addEventListener(STATION_EVENT, onStation);
    window.addEventListener(BROADCAST_EVENT, onStationChange);
    window.addEventListener(LIBRARY_EVENT, onStationChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(STATION_EVENT, onStation);
      window.removeEventListener(BROADCAST_EVENT, onStationChange);
      window.removeEventListener(LIBRARY_EVENT, onStationChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    publishStation(details, buildCrew(details, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note })), seats));
  }, [details, linked, props.extended, seats]);

  const commit = (next: StationDetails) => {
    const stamped = { ...next, at: Date.now() };
    setDetails(stamped);
    const crew = buildCrew(stamped, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note })), seats);
    publishStation(stamped, crew);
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

  const preview = formatCrew(buildCrew(details, props.extended, linked.map((item) => ({ role: item.role, name: item.name, note: item.note })), seats));

  const seatFor = (roleId: string) => {
    const names = seats.filter((seat) => seat.role === roleId).map((seat) => seat.username);
    if (names.length) return names.join(', ');
    return '';
  };

  const connectedRoles = useMemo(() => linked.map((item) => item.role), [linked]);

  return (
    <div className="prod prod-solo host-layout">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Producer</p>
            <h1>Run the show</h1>
            <p className="page-lede">Your team, the desks they cover, and the rundown. Everything here saves on this computer and shows on the station page.</p>
          </div>
        </div>
        <Dock title="Your team">
          <TeamPanel extended={props.extended} hint="Add each person here. They open FREQ Studio on their computer and press Join — the station finds itself. This list is also on the On air tab." />
        </Dock>
        <Dock title="Departments">
          <div className="stack">
            <p className="hint">
              One line for each desk on the show. The producer covers any desk with no helper.
            </p>
            <label className="field">
              <span>Producer name on the station</span>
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
                const extendedDesk = EXTENDED_DESK.has(item.id);
                const roleId = item.id;
                const name = seatFor(item.id);
                const connected = connectedRoles.includes(roleId as LinkedDesk['role']);
                const label = ROLE_LABEL[roleId as keyof typeof ROLE_LABEL] || item.name;
                return (
                  <li key={item.id} className="row-item row-top">
                    <span className="num mono">{index + 1}</span>
                    <span className="grow">
                      <b>{item.name}</b>
                      <span className="dim"> · {item.who}</span>
                      <div className="dim">{item.control}</div>
                      <div className="hint">
                        {item.id === 'producer'
                          ? 'You own the station and go on air from On air.'
                          : extendedDesk && !props.extended
                            ? (
                              <>
                                Needs Extended. Broadcast and Digital join only when Extended is on.{' '}
                                {props.onExtended && (
                                  <button type="button" className="link-btn" onClick={() => props.onExtended!(true)}>Turn on Extended</button>
                                )}
                              </>
                            )
                            : name
                              ? `${name} is assigned as ${label}${connected ? ' · connected now' : ' · not connected yet'}. They join from FREQ Studio.`
                              : `You cover ${label}. Add someone above to hand this desk over.`}
                      </div>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </Dock>
        <Dock title="Rundown">
          <div className="stack">
            <p className="hint">The order of the show. Mark a cue Done as you pass it.</p>
            <div className="row">
              <input className="input" style={{ width: 88 }} value={clock} placeholder="0:00" aria-label="Cue time" onChange={(event) => setClock(event.target.value)} />
              <select className="input select" aria-label="Department" value={department} onChange={(event) => setDepartment(event.target.value)}>
                {CUE_DEPARTMENTS.map((item) => <option key={item}>{item}</option>)}
              </select>
              <input className="input grow" value={cue} placeholder="Cue, for example: play the interview" aria-label="Cue text" onChange={(event) => setCue(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && addCue()} />
              <button type="button" className="btn" disabled={!cue.trim()} onClick={addCue}>Add cue</button>
            </div>
            <ul className="rows">
              {desk.cues.length === 0 && <li className="row-empty">No cues yet. Add the order of the show above.</li>}
              {desk.cues.map((item) => (
                <li key={item.id} className="row-item">
                  <button type="button" className={`btn btn-sm ${item.done ? 'btn-on' : ''}`} onClick={() => update({ ...desk, cues: desk.cues.map((nextCue) => nextCue.id === item.id ? { ...nextCue, done: !nextCue.done } : nextCue) })}>
                    {item.done ? 'Done ✓' : 'Open'}
                  </button>
                  <span className="mono">{item.clock || '—'}</span>
                  <b>{item.department}</b>
                  <span className="grow">{item.text}</span>
                  <button type="button" className="icon-btn danger" title="Remove cue" aria-label="Remove cue" onClick={() => update({ ...desk, cues: desk.cues.filter((nextCue) => nextCue.id !== item.id) })}>✕</button>
                </li>
              ))}
            </ul>
          </div>
        </Dock>
        <details className="advanced-drawer">
          <summary>
            <span>Producer notes</span>
            <small>Private notes saved on this computer</small>
          </summary>
          <div className="advanced-body">
            <p className="hint">Notes for the whole show, for example guests, timings, or reminders.</p>
            <textarea
              className="input"
              rows={5}
              value={desk.producerNotes}
              placeholder="Notes for the whole show, for example guests, timings, or reminders."
              onChange={(event) => update({ ...desk, producerNotes: event.target.value })}
            />
          </div>
        </details>
      </div>
    </div>
  );
}
