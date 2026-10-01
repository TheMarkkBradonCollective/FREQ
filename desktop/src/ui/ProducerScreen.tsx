import React, { useEffect, useState } from 'react';
import { DEPARTMENTS } from '../../../shared/departments';
import {
  buildCrew,
  formatCrew,
  ROLE_APP,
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
const EXTENDED_DESK = new Set(['video', 'broadcast', 'digital']);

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
              Assign each person on the Station tab with their FREQ username and role. This desk is the rundown.
              Host, DJ, Sound, and Moderation can be assigned without Extended.
              Extended adds Video, Broadcast, and Digital, and add someone on those desks.
              The desks stay on this screen. Their apps join the station. They do not replace these tabs.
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
                const extendedDesk = EXTENDED_DESK.has(item.id);
                return (
                  <li key={item.id} className="row-item row-top">
                    <span className="num mono">{index + 1}</span>
                    <span className="grow">
                      <b>{item.name}</b>
                      <span className="dim"> · {item.who}</span>
                      <div className="dim">{item.control}</div>
                      <div className="hint">
                        {item.id === 'producer'
                          ? 'This producer owns the station.'
                          : extendedDesk && !props.extended
                            ? 'Turn Extended on from the Station tab before this desk can connect.'
                            : `Add this person on the Station tab. They join from ${ROLE_APP[item.id as keyof typeof ROLE_APP]}.`}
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
