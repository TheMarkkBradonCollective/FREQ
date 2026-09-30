import React, { useEffect, useState } from 'react';
import { DEPARTMENTS } from '../../../shared/departments';
import type { CrewRole } from '../../../shared/stationDetails';
import { useCrewDesk } from '../crewDesk';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { Dock } from './Dock';

type Props = {
  extended: boolean;
  teams: Record<CrewRole, boolean>;
};

const CUE_DEPARTMENTS = DEPARTMENTS.map((item) => item.name);

function whereFor(id: string, props: Props, linked: LinkedDesk[]) {
  if (id === 'host' || id === 'moderation') return 'With the host';
  const role = id as CrewRole;
  if (!props.extended) return 'Host is running this show';
  const desk = linked.find((item) => item.role === role);
  if (desk) return `Linked · ${desk.name}`;
  return props.teams[role] ? 'In the host app' : 'Joining from their app';
}

export function ProducerScreen(props: Props) {
  const [desk, update] = useCrewDesk();
  const [linked, setLinked] = useState<LinkedDesk[]>([]);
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

  const addCue = () => {
    const text = cue.trim();
    if (!text) return;
    update({
      ...desk,
      cues: [...desk.cues, { id: `cue-${Date.now().toString(36)}`, clock: clock.trim(), department, text, done: false }],
    });
    setCue('');
  };

  return (
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title="Departments">
          <div className="stack">
            <p className="hint">The producer coordinates the show. Each department still owns its own desk. This board is who is on it and where they are working.</p>
            <ul className="rows">
              {DEPARTMENTS.map((item, index) => (
                <li key={item.id} className="row-item">
                  <span className="num mono">{index + 1}</span>
                  <span className="grow">
                    <b>{item.name}</b>
                    <span className="dim"> · {item.who}</span>
                    <div className="dim">{item.control}</div>
                  </span>
                  <span className="hint">{whereFor(item.id, props, linked)}</span>
                </li>
              ))}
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
