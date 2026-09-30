import React, { useEffect, useState } from 'react';
import { ASSIGN_ROLES, ROLE_LABEL, type StationDetails } from '../../../shared/stationDetails';
import type { AppRole } from '../appRole';
import { fetchHost, joinHost, leaveHost, readHostBase, touchHost, writeHostBase, type LinkedDesk } from '../deskLink';
import { writeExtended } from '../license/extended';
import { LIBRARY_EVENT, listStations, openStation, readActiveId, startStation, type SavedStation } from '../stationLibrary';
import { Dock, Switch } from './Dock';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  /** DJ and Production send their mix. Video only shares presence. */
  onLink?: (deskId: string | null) => void;
  note?: string;
  /** Producer leaves Settings and opens the station that was just chosen. */
  onStationOpen?: () => void;
};

function stationTitle(station: SavedStation) {
  return station.details.name.trim() || station.show.title.trim() || 'Untitled station';
}

function assignmentLine(details: StationDetails) {
  const added = ASSIGN_ROLES.filter((role) => details.modes[role] === 'someone').map((role) => ROLE_LABEL[role]);
  return added.length ? `Someone else on ${added.join(', ')}` : 'Producer covers the crew';
}

export function SettingsScreen(props: Props) {
  const [base, setBase] = useState(readHostBase);
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [deskId, setDeskId] = useState<string | null>(null);
  const [status, setStatus] = useState('Not linked');
  const [error, setError] = useState('');
  const [stations, setStations] = useState(listStations);
  const [activeId, setActiveId] = useState(readActiveId);
  const [stationName, setStationName] = useState('');
  const isHost = props.role === 'host';
  const keepsStations = isHost || props.role === 'producer';
  const clientRole = props.role === 'host' ? null : props.role;

  useEffect(() => {
    if (!keepsStations) return;
    const refresh = () => {
      setStations(listStations());
      setActiveId(readActiveId());
    };
    window.addEventListener(LIBRARY_EVENT, refresh);
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'freq.stations' || event.key === 'freq.station.active') refresh();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(LIBRARY_EVENT, refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [keepsStations]);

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
      setError('No host at that address. Open FREQ Host Studio on this PC, or type its address if the desk is on another computer.');
      setStatus('Not linked');
    }
  };

  const disconnect = async () => {
    if (deskId) await leaveHost(deskId, base).catch(() => undefined);
    setDeskId(null);
    setStatus('Not linked');
    props.onLink?.(null);
  };

  const choose = (station: SavedStation | null) => {
    if (!station) return;
    setStationName('');
    setStations(listStations());
    setActiveId(station.id);
    props.onStationOpen?.();
  };

  return (
    <div className="prod host-layout">
      <div className="prod-main">
        {keepsStations && (
          <Dock title="Station">
            <div className="stack">
              <p className="hint">
                {props.role === 'producer' && !activeId
                  ? 'Start a station or open one you saved. The other tabs stay closed until a station is open. Next time, this app comes back to that station.'
                  : 'Each station keeps its own crew, listener settings, on-air title, rundown, set list, and video scenes. Opening one brings that show back.'}
              </p>
              <div className="row">
                <label className="field grow">
                  <span>New station</span>
                  <input
                    className="input"
                    value={stationName}
                    placeholder="Station name"
                    onChange={(event) => setStationName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') choose(startStation(stationName));
                    }}
                  />
                </label>
                <button type="button" className="btn btn-go" disabled={!stationName.trim()} onClick={() => choose(startStation(stationName))}>
                  Start station
                </button>
              </div>
              <ul className="rows">
                {stations.length === 0 && <li className="row-empty">No saved stations yet.</li>}
                {stations.map((station) => {
                  const current = station.id === activeId;
                  return (
                    <li key={station.id} className="row-item">
                      <span className="grow">
                        <b>{stationTitle(station)}</b>
                        <span className="dim"> · {assignmentLine(station.details)}</span>
                      </span>
                      {current ? (
                        <button type="button" className="btn btn-sm" onClick={() => props.onStationOpen?.()}>Open now</button>
                      ) : (
                        <button type="button" className="btn btn-sm" onClick={() => choose(openStation(station.id))}>Open</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </Dock>
        )}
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
        {(isHost || props.role === 'producer') && (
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
              <p className="hint">Producer, Host, DJ, Production, and Moderation are already in this app. Extended adds Video, Broadcast, and Digital, and lets the producer add someone so that person joins from their own app. A key will replace this switch later. Linked apps do not need it.</p>
            </div>
          </Dock>
        )}
      </div>
    </div>
  );
}
