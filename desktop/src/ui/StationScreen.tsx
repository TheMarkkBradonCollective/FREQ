import React, { useEffect, useMemo, useState } from 'react';
import { ROLE_LABEL, buildCrew, formatCrew } from '../../../shared/stationDetails';
import { readyBlock, requiredReadyRoles, sessionChanges, type AirSnapshot } from '../../../shared/broadcastSession';
import { BROADCAST, SHOW_TERMS } from '../../../shared/broadcastLanguage';
import type { AppRole } from '../appRole';
import {
  BROADCAST_EVENT,
  openGreenRoom,
  patchBroadcast,
  readBroadcast,
  toggleReady,
  type BroadcastState,
} from '../broadcastSession';
import { LIBRARY_EVENT, currentStation, listStations, openStation, readActiveId, startStation, type SavedStation } from '../stationLibrary';
import { readStationDetails, STATION_EVENT } from '../stationDetails';
import { Dock } from './Dock';

type Props = {
  role: AppRole;
  extended: boolean;
  playlistTitles: string[];
};

function showTitle(station: SavedStation) {
  return station.details.name.trim() || station.show.title.trim() || `Untitled ${SHOW_TERMS.show.toLowerCase()}`;
}

export function StationScreen(props: Props) {
  const [session, setSession] = useState(readBroadcast);
  const [shows, setShows] = useState(listStations);
  const [activeId, setActiveId] = useState(readActiveId);
  const [draft, setDraft] = useState('');
  const [channelDraft, setChannelDraft] = useState(() => readBroadcast().channelName);
  const [details, setDetails] = useState(readStationDetails);
  const canEdit = props.role === 'host' || props.role === 'producer';

  useEffect(() => {
    const refresh = () => {
      setSession(readBroadcast());
      setShows(listStations());
      setActiveId(readActiveId());
    };
    const onStation = () => setDetails(readStationDetails());
    window.addEventListener(BROADCAST_EVENT, refresh);
    window.addEventListener(LIBRARY_EVENT, refresh);
    window.addEventListener(STATION_EVENT, onStation);
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.removeEventListener(LIBRARY_EVENT, refresh);
      window.removeEventListener(STATION_EVENT, onStation);
    };
  }, []);

  const required = useMemo(() => requiredReadyRoles(details, props.extended), [details, props.extended]);
  const block = readyBlock(session, required, ROLE_LABEL);
  const open = shows.find((item) => item.id === activeId) ?? currentStation();
  const snapshot: AirSnapshot = {
    showId: open?.id || session.showId,
    title: open?.details.name.trim() || open?.show.title.trim() || '',
    crew: formatCrew(buildCrew(details, props.extended, [])).split('·').map((part) => part.trim()).filter(Boolean),
    playlist: props.playlistTitles,
    at: Date.now(),
  };
  const changes = session.lastOnAir ? sessionChanges(session.lastOnAir, snapshot) : sessionChanges(null, snapshot);

  const saveChannel = () => {
    const name = channelDraft.trim();
    if (!name) return;
    setSession(patchBroadcast({ channelName: name }));
  };

  const createShow = () => {
    const saved = startStation(draft, props.extended);
    if (!saved) return;
    setDraft('');
    setShows(listStations());
    setActiveId(saved.id);
    if (!readBroadcast().channelName.trim()) {
      setChannelDraft(saved.details.name);
      setSession(patchBroadcast({ channelName: saved.details.name }));
    }
  };

  const visibleShows = props.extended ? shows : (activeId ? shows.filter((item) => item.id === activeId) : shows.slice(0, 1));
  const phaseLabel = session.phase === 'on-air' ? BROADCAST.onAir : session.phase === 'off-air' ? BROADCAST.offAir : BROADCAST.greenRoom;

  return (
    <div className="prod host-layout">
      <div className="prod-main">
        <Dock title={SHOW_TERMS.channel}>
          <div className="stack">
            <p className="hint">
              The channel stays with this producer. Shows are the saved productions under it.
              {props.extended ? ' Extended can keep more than one show.' : ' This desk keeps one show. Starting another replaces it.'}
            </p>
            <div className="row">
              <label className="field grow">
                <span>Channel name</span>
                <input className="input" value={channelDraft} disabled={!canEdit} onChange={(event) => setChannelDraft(event.target.value)} />
              </label>
              {canEdit && (
                <button type="button" className="btn" disabled={!channelDraft.trim()} onClick={saveChannel}>Save channel</button>
              )}
            </div>
            <div className="kv">
              <span>Phase</span>
              <b>{phaseLabel}</b>
              <span>Join</span>
              <b>{session.joinOpen ? 'Open in the green room' : 'Closed'}</b>
              <span>Connect key</span>
              <b className="mono">{session.connectKey}</b>
            </div>
          </div>
        </Dock>

        {canEdit && (
          <Dock title={SHOW_TERMS.setupShow}>
            <div className="stack">
              <div className="row">
                <label className="field grow">
                  <span>{props.extended ? 'New show' : 'Show name'}</span>
                  <input
                    className="input"
                    value={draft}
                    placeholder="Tonight's show"
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') createShow();
                    }}
                  />
                </label>
                <button type="button" className="btn btn-go" disabled={!draft.trim()} onClick={createShow}>
                  {props.extended ? 'Add show' : open ? 'Replace show' : 'Set up show'}
                </button>
              </div>
              <ul className="rows">
                {shows.length === 0 && <li className="row-empty">No show yet. Set one up before you go on air.</li>}
                {visibleShows.map((show) => {
                  const current = show.id === activeId;
                  return (
                    <li key={show.id} className="row-item">
                      <span className="grow"><b>{showTitle(show)}</b></span>
                      {current ? <span className="dim">Open</span> : (
                        <button type="button" className="btn btn-sm" onClick={() => { openStation(show.id); setActiveId(show.id); }}>Open</button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!props.extended && shows.length > 1 && <p className="hint">Older shows stay on this computer, but only the open show is used until Extended is on.</p>}
            </div>
          </Dock>
        )}

        <Dock title={BROADCAST.ready}>
          <div className="stack">
            <p className="hint">
              Everyone required for this show marks Ready in the green room. The host goes on air from the top bar after that.
              Joining closes when the show is on air. Going off air clears the crew so they connect again with a new key.
            </p>
            {required.map((role) => {
              const mine = props.role === 'host' || props.role === 'producer' || props.role === role || (role === 'moderation' && props.role === 'moderator');
              const on = session.ready.includes(role);
              return (
                <div key={role} className="row">
                  <span className="grow">{ROLE_LABEL[role as keyof typeof ROLE_LABEL] || role}</span>
                  <button type="button" className={`btn btn-sm ${on ? 'btn-go' : ''}`} disabled={!mine || session.phase === 'on-air'} onClick={() => setSession(toggleReady(role))}>
                    {on ? BROADCAST.ready : `Mark ${BROADCAST.ready.toLowerCase()}`}
                  </button>
                </div>
              );
            })}
            {block && <p className="hint">{block}</p>}
          </div>
        </Dock>

        {canEdit && (
          <Dock title="Listeners">
            <div className="stack">
              <label className="row">
                <input
                  type="checkbox"
                  checked={session.preview}
                  onChange={(event) => setSession(patchBroadcast({ preview: event.target.checked }))}
                />
                <span>Green room preview — listeners hear a fuzzy mix and can use chat before you go on air</span>
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={session.offAirCountdownSec === 10}
                  onChange={(event) => setSession(patchBroadcast({ offAirCountdownSec: event.target.checked ? 10 : 0 }))}
                />
                <span>Count down 10 seconds before going off air</span>
              </label>
              <label className="row">
                <input
                  type="checkbox"
                  checked={session.holdOffAir}
                  onChange={(event) => setSession(patchBroadcast({ holdOffAir: event.target.checked }))}
                />
                <span>Leave the channel off air until you open the green room again</span>
              </label>
              {session.phase === 'off-air' && (
                <button type="button" className="btn btn-go" onClick={() => setSession(openGreenRoom())}>Open green room</button>
              )}
            </div>
          </Dock>
        )}

        <Dock title="Since last on air">
          <ul className="rows">
            {changes.map((line) => <li key={line} className="row-item"><span>{line}</span></li>)}
          </ul>
        </Dock>
      </div>
    </div>
  );
}

export function useBroadcastState(): BroadcastState {
  const [session, setSession] = useState(readBroadcast);
  useEffect(() => {
    const refresh = () => setSession(readBroadcast());
    window.addEventListener(BROADCAST_EVENT, refresh);
    return () => window.removeEventListener(BROADCAST_EVENT, refresh);
  }, []);
  return session;
}
