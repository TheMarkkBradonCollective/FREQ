import React, { useEffect, useState } from 'react';
import { CREW_ROLES, ROLE_APP, ROLE_LABEL, buildCrew, formatCrew, type CrewRole, type StationDetails, type StationShown } from '../../../shared/stationDetails';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { publishStation, readStationDetails } from '../stationDetails';
import { readShowBug, subscribeShowBug } from '../showBug';
import { Switch } from './Dock';

type Props = {
  extended: boolean;
  teamDj: boolean;
  teamVideo: boolean;
  teamProduction: boolean;
  teamBroadcast: boolean;
  teamDigital: boolean;
  teamProducer: boolean;
  setTeamDj: (on: boolean) => void;
  setTeamVideo: (on: boolean) => void;
  setTeamProduction: (on: boolean) => void;
  setTeamBroadcast: (on: boolean) => void;
  setTeamDigital: (on: boolean) => void;
  setTeamProducer: (on: boolean) => void;
};

const SHOWN: { key: keyof StationShown; label: string; hint: string }[] = [
  { key: 'about', label: 'About', hint: 'Description on the station' },
  { key: 'chat', label: 'Chat', hint: 'Listener chat' },
  { key: 'schedule', label: 'Schedule', hint: 'Schedule tab' },
  { key: 'videos', label: 'Videos', hint: 'Videos tab' },
  { key: 'nowPlaying', label: 'Now playing', hint: 'Track line under the name' },
  { key: 'crew', label: 'Crew', hint: 'Who is on the show' },
  { key: 'setList', label: 'Set list', hint: 'Titles the host queued' },
  { key: 'voice', label: 'Voice line', hint: 'Phone-in on the live show' },
  { key: 'poll', label: 'Poll', hint: 'The live poll' },
];

function hereOf(props: Props): Record<CrewRole, boolean> {
  return {
    dj: props.teamDj,
    video: props.teamVideo,
    production: props.teamProduction,
    broadcast: props.teamBroadcast,
    digital: props.teamDigital,
    producer: props.teamProducer,
  };
}

export function StationPanel(props: Props) {
  const [details, setDetails] = useState(readStationDetails);
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [bugTitle, setBugTitle] = useState(() => readShowBug().title.trim() || 'My Station');

  const here = hereOf(props);

  useEffect(() => subscribeShowBug((bug) => setBugTitle(bug.title.trim() || 'My Station')), []);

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

  useEffect(() => {
    const linked = desks.map((desk) => ({ role: desk.role, name: desk.name, note: desk.note }));
    const modes = hereOf(props);
    publishStation(details, buildCrew(details.credits, modes, props.extended, linked));
  }, [bugTitle, details, desks, props.extended, props.teamBroadcast, props.teamDigital, props.teamDj, props.teamProducer, props.teamProduction, props.teamVideo]);

  const patch = (next: Partial<StationDetails>) => setDetails((current) => ({ ...current, ...next }));
  const patchShown = (key: keyof StationShown, on: boolean) =>
    setDetails((current) => ({ ...current, shown: { ...current.shown, [key]: on } }));
  const setHere = (role: CrewRole, on: boolean) => {
    if (role === 'dj') props.setTeamDj(on);
    if (role === 'video') props.setTeamVideo(on);
    if (role === 'production') props.setTeamProduction(on);
    if (role === 'broadcast') props.setTeamBroadcast(on);
    if (role === 'digital') props.setTeamDigital(on);
    if (role === 'producer') props.setTeamProducer(on);
  };

  const previewCrew = formatCrew(
    props.extended
      ? CREW_ROLES.map((role) => {
          const desk = desks.find((item) => item.role === role);
          const joined = Boolean(desk) || !here[role];
          const credit = details.credits[role].trim();
          return {
            role,
            name: credit || desk?.name?.trim() || (joined ? ROLE_LABEL[role] : 'Host'),
            where: joined ? 'app' as const : 'here' as const,
            note: desk?.note ?? '',
          };
        }).filter(() => details.shown.crew)
      : [],
  );

  return (
    <div className="stack">
      <p className="hint">
        Set the station before you go live. Listeners see this name, description, and who is on the show.
        The title on the picture is separate and stays on the On the air card.
      </p>
      <div className="station-preview">
        <strong>{details.name.trim() || bugTitle}</strong>
        <div className="dim">@{details.host.trim() || 'host'}{details.genre.trim() ? ` · ${details.genre.trim()}` : ''}</div>
        <p>{details.description.trim() || 'Listeners see a short standby line until you write a description.'}</p>
        {previewCrew && <p className="dim">{previewCrew}</p>}
      </div>
      {props.extended ? (
        <div className="stack">
          <p className="hint">
            Each team is its own choice. In this app, you run that desk here. Their app lets them join from DJ Studio, Video Studio, Production, Broadcast, Digital, or Show Production.
            Their name is on the station either way, including before they connect.
          </p>
          {CREW_ROLES.map((role) => {
            const inApp = here[role];
            const desk = desks.find((item) => item.role === role);
            return (
              <div key={role} className="crew-row">
                <b>{ROLE_LABEL[role]}</b>
                <div className="stack">
                  <div className="row">
                    <div className="seg" role="group" aria-label={`${ROLE_LABEL[role]} desk`}>
                      <button type="button" className={inApp ? 'seg-on' : ''} onClick={() => setHere(role, true)}>In this app</button>
                      <button type="button" className={!inApp ? 'seg-on' : ''} onClick={() => setHere(role, false)}>Their app</button>
                    </div>
                    <span className="hint">{inApp ? 'You run this desk in the host app.' : `They join from ${ROLE_APP[role]}.`}</span>
                  </div>
                  <label className="field">
                    <span>Name on the station</span>
                    <input
                      className="input"
                      value={details.credits[role]}
                      placeholder={inApp ? 'Host' : ROLE_LABEL[role]}
                      onChange={(event) => patch({ credits: { ...details.credits, [role]: event.target.value } })}
                    />
                  </label>
                  {desk && <span className="hint">Linked · {desk.name}{desk.note ? ` · ${desk.note}` : ''}</span>}
                  {!inApp && !desk && <span className="hint">Not linked yet. The name above is what listeners see until they join.</span>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="hint">
          You are running the show from this host app. Turn on Extended in Settings when a department should join from their own app, or when you want that desk in this window. Choose each one here before you go live.
        </p>
      )}

      <label className="field">
        <span>Station name</span>
        <input className="input" value={details.name} placeholder={bugTitle} onChange={(event) => patch({ name: event.target.value })} />
      </label>
      <div className="row">
        <label className="field grow">
          <span>Host name</span>
          <input className="input" value={details.host} placeholder="host" onChange={(event) => patch({ host: event.target.value })} />
        </label>
        <label className="field grow">
          <span>Genre</span>
          <input className="input" value={details.genre} placeholder="House / Talk" onChange={(event) => patch({ genre: event.target.value })} />
        </label>
      </div>
      <label className="field">
        <span>Description</span>
        <textarea className="input" rows={3} value={details.description} placeholder="What this station is, who it is for, and what is happening tonight." onChange={(event) => patch({ description: event.target.value })} />
      </label>

      <div className="stack">
        <b className="crew-label">Shown to listeners</b>
        <div className="shown-grid">
          {SHOWN.map((item) => (
            <Switch key={item.key} checked={details.shown[item.key]} onChange={(on) => patchShown(item.key, on)} label={`${item.label} · ${item.hint}`} />
          ))}
          <Switch checked={details.showLibrary} onChange={(on) => patch({ showLibrary: on })} label="Library · Songs they can request" />
          <Switch checked={details.requestsOpen} onChange={(on) => patch({ requestsOpen: on })} label="Requests · Let listeners ask for a song" />
        </div>
        <label className="field">
          <span>Now and next</span>
          <select className="input select" value={details.display} onChange={(event) => patch({ display: event.target.value as StationDetails['display'] })}>
            <option value="next">Next song only</option>
            <option value="both">Now playing and next</option>
            <option value="channels">All decks</option>
          </select>
        </label>
      </div>
    </div>
  );
}
