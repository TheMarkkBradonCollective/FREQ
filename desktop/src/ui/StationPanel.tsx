import React, { useEffect, useState } from 'react';
import { buildCrew, formatCrew, type StationDetails, type StationShown } from '../../../shared/stationDetails';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { BROADCAST_EVENT, readBroadcast } from '../broadcastSession';
import { LIBRARY_EVENT, currentStation } from '../stationLibrary';
import { publishStation, readStationDetails, STATION_EVENT } from '../stationDetails';
import { readShowBug, subscribeShowBug } from '../showBug';
import { Switch } from './Dock';
import { BROADCAST, SHOW_TERMS } from '../../../shared/broadcastLanguage';

type Props = {
  extended: boolean;
};

const SHOWN: { key: keyof StationShown; label: string; hint: string }[] = [
  { key: 'about', label: 'About', hint: 'Description on the station' },
  { key: 'chat', label: 'Chat', hint: 'Listener chat' },
  { key: 'schedule', label: 'Schedule', hint: 'Schedule tab' },
  { key: 'nowPlaying', label: 'Now playing', hint: 'Track line under the name' },
  { key: 'crew', label: 'Crew', hint: 'Who is on the show' },
  { key: 'setList', label: 'Set list', hint: 'Titles the host queued' },
  { key: 'voice', label: 'Voice line', hint: 'Phone-in on the show' },
  { key: 'poll', label: 'Poll', hint: 'The on-air poll' },
];

export function StationPanel(props: Props) {
  const [details, setDetails] = useState(readStationDetails);
  const [seats, setSeats] = useState(() => currentStation()?.seats ?? readBroadcast().crew);
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [bugTitle, setBugTitle] = useState(() => readShowBug().title.trim() || 'My Station');

  useEffect(() => subscribeShowBug((bug) => setBugTitle(bug.title.trim() || 'My Station')), []);

  useEffect(() => {
    const onStation = () => {
      setDetails(readStationDetails());
      setSeats(currentStation()?.seats ?? readBroadcast().crew);
    };
    window.addEventListener(STATION_EVENT, onStation);
    window.addEventListener(BROADCAST_EVENT, onStation);
    window.addEventListener(LIBRARY_EVENT, onStation);
    return () => {
      window.removeEventListener(STATION_EVENT, onStation);
      window.removeEventListener(BROADCAST_EVENT, onStation);
      window.removeEventListener(LIBRARY_EVENT, onStation);
    };
  }, []);

  useEffect(() => {
    const tick = () => {
      void fetchHost('http://127.0.0.1:8787')
        .then((snap) => setDesks(snap.desks))
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, []);

  const linked = desks.map((desk) => ({ role: desk.role, name: desk.name, note: desk.note }));

  useEffect(() => {
    publishStation(details, buildCrew(details, props.extended, linked, seats));
  }, [bugTitle, details, desks, props.extended, seats]);

  const commit = (next: StationDetails) => {
    const stamped = { ...next, at: Date.now() };
    setDetails(stamped);
    publishStation(stamped, buildCrew(stamped, props.extended, linked, seats));
  };

  const patchShown = (key: keyof StationShown, on: boolean) => commit({ ...details, shown: { ...details.shown, [key]: on } });

  const previewCrew = details.shown.crew ? formatCrew(buildCrew(details, props.extended, linked, seats)) : '';

  return (
    <div className="stack">
      <p className="hint">
        What listeners see on your station page. Add each person under Your team on On air. Until someone is added, you cover that desk.
        The show title stays on the {BROADCAST.onAir} card.
      </p>
      <div className="station-preview">
        <strong>{details.name.trim() || bugTitle}</strong>
        <div className="dim">@{details.host.trim() || 'host'}{details.genre.trim() ? ` · ${details.genre.trim()}` : ''}</div>
        <p>{details.description.trim() || 'Listeners see a short standby line until you write a description.'}</p>
        {previewCrew && <p className="dim">{previewCrew}</p>}
      </div>
      {!props.extended && (
        <p className="hint">
          Producer, Host, DJ, Production, and Moderation are in this app. Extended adds Broadcast and Digital and lets the producer add someone on those desks.
        </p>
      )}

      <label className="field">
        <span>Station name</span>
        <input className="input" value={details.name} placeholder={bugTitle} onChange={(event) => commit({ ...details, name: event.target.value })} />
      </label>
      <div className="row">
        <label className="field grow">
          <span>Host name</span>
          <input className="input" value={details.host} placeholder="host" onChange={(event) => commit({ ...details, host: event.target.value })} />
        </label>
        <label className="field grow">
          <span>Genre</span>
          <input className="input" value={details.genre} placeholder="House / Talk" onChange={(event) => commit({ ...details, genre: event.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea className="input" rows={3} value={details.description} placeholder="What this station is, who it is for, and what is happening tonight." onChange={(event) => commit({ ...details, description: event.target.value })} />
      </label>

      <div className="stack">
        <b className="crew-label">Shown to listeners</b>
        <div className="shown-grid">
          {SHOWN.map((item) => (
            <Switch key={item.key} checked={details.shown[item.key]} onChange={(on) => patchShown(item.key, on)} label={`${item.label} · ${item.hint}`} />
          ))}
          <Switch checked={details.showLibrary} onChange={(on) => commit({ ...details, showLibrary: on })} label="Library · Songs they can request" />
          <Switch checked={details.requestsOpen} onChange={(on) => commit({ ...details, requestsOpen: on })} label="Requests · Let listeners ask for a song" />
        </div>
        <label className="field">
          <span>Now and next</span>
          <select className="input select" value={details.display} onChange={(event) => commit({ ...details, display: event.target.value as StationDetails['display'] })}>
            <option value="next">Next song only</option>
            <option value="both">Now playing and next</option>
            <option value="channels">All decks</option>
          </select>
        </label>
      </div>
    </div>
  );
}
