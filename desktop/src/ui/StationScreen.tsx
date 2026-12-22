import React, { useEffect, useMemo, useState } from 'react';
import { ROLE_LABEL } from '../../../shared/stationDetails';
import {
  canSwitchShow,
  formatHandle,
  normalizeHandle,
  readyBlock,
  sessionChanges,
  type CrewSeat,
} from '../../../shared/broadcastSession';
import { captureAirSnapshot } from '../airSnapshot';
import { BROADCAST, SHOW_TERMS } from '../../../shared/broadcastLanguage';
import type { AppRole } from '../appRole';
import {
  BROADCAST_EVENT,
  backOut,
  closeForDay,
  patchBroadcast,
  readBroadcast,
  setHandle,
  type BroadcastState,
} from '../broadcastSession';
import { fetchHost, type LinkedDesk } from '../deskLink';
import { writeExtended } from '../license/extended';
import {
  LIBRARY_EVENT,
  currentStation,
  listStations,
  openStation,
  parkShow,
  readActiveId,
  saveLastSession,
  saveShowSeats,
  startStation,
  type SavedStation,
} from '../stationLibrary';
import { Dock, Switch } from './Dock';
import { JoinDesk } from './JoinDesk';
import { StudioAccount } from './StudioAccount';
import { StudioSignIn } from './StudioSignIn';
import { ShareLinks } from './ShareLinks';
import { onStudioRoleChange, studioRoleChosen } from '../appRole';
import { readStudioAccount, studioAccountReady } from '../liveCatalog';
import { readStationDetails, writeStationDetails } from '../stationDetails';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  playlistTitles: string[];
  live: boolean;
  stopping: boolean;
  onGoOnAir: () => void;
  onGoOffAir: () => void;
  onLink?: (deskId: string | null) => void;
  stationSince?: number | null;
};

const ASSIGNABLE: { id: string; label: string; extendedOnly: boolean }[] = [
  { id: 'host', label: 'Host', extendedOnly: false },
  { id: 'dj', label: 'DJ', extendedOnly: false },
  { id: 'production', label: 'Sound', extendedOnly: false },
  { id: 'moderation', label: 'Moderation', extendedOnly: false },
  { id: 'broadcast', label: 'Broadcast', extendedOnly: true },
  { id: 'digital', label: 'Digital', extendedOnly: true },
];

const PUBLIC_SITE = 'https://freq.themarkkbrandoncollective.workers.dev';

function showTitle(station: SavedStation) {
  return station.show.title.trim() || station.details.name.trim() || 'Untitled show';
}

function airClock(since: number | null | undefined) {
  if (!since) return '00:00';
  const total = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return h === '00' ? `${m}:${s}` : `${h}:${m}:${s}`;
}

export function StationScreen(props: Props) {
  const producer = props.role === 'producer';
  const [session, setSession] = useState(readBroadcast);
  const [shows, setShows] = useState(listStations);
  const [activeId, setActiveId] = useState(readActiveId);
  const [draft, setDraft] = useState('');
  const [handleDraft, setHandleDraft] = useState(() => readBroadcast().handle);
  const [nameDraft, setNameDraft] = useState(() => readBroadcast().stationName);
  const [username, setUsername] = useState('');
  const [seatRole, setSeatRole] = useState('host');
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [chat, setChat] = useState<{ id: string; user: string; text: string; from: string }[]>([]);
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [midiPorts, setMidiPorts] = useState<string[]>([]);
  const [clock, setClock] = useState(() => airClock(props.stationSince));

  useEffect(() => {
    if (!props.live) return;
    setClock(airClock(props.stationSince));
    const timer = window.setInterval(() => setClock(airClock(props.stationSince)), 1000);
    return () => window.clearInterval(timer);
  }, [props.live, props.stationSince]);

  useEffect(() => {
    const refresh = () => {
      const next = readBroadcast();
      setSession(next);
      setShows(listStations());
      setActiveId(readActiveId());
      if (!handleDraft && next.handle) setHandleDraft(next.handle);
      if (!nameDraft && next.stationName) setNameDraft(next.stationName);
    };
    window.addEventListener(BROADCAST_EVENT, refresh);
    window.addEventListener(LIBRARY_EVENT, refresh);
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.removeEventListener(LIBRARY_EVENT, refresh);
    };
  }, [handleDraft, nameDraft]);

  useEffect(() => {
    if (!producer) return;
    const tick = () => {
      void fetchHost('http://127.0.0.1:8787')
        .then((snap) => setDesks(snap.desks))
        .catch(() => undefined);
      void fetch('http://127.0.0.1:8787/api/chat')
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { messages?: { id: string; user: string; text: string; from: string }[] } | null) => {
          if (body?.messages) setChat(body.messages);
        })
        .catch(() => undefined);
      void fetch('http://127.0.0.1:8787/api/broadcast')
        .then((response) => (response.ok ? response.json() : null))
        .then((body: BroadcastState | null) => {
          if (!body || !Array.isArray(body.ready)) return;
          const local = readBroadcast();
          if (JSON.stringify(local.ready) !== JSON.stringify(body.ready)) {
            setSession(patchBroadcast({ ready: body.ready }));
          }
        })
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 1500);
    return () => window.clearInterval(timer);
  }, [producer]);

  useEffect(() => {
    if (!producer || !navigator.requestMIDIAccess) return;
    let dead = false;
    const tick = () => {
      navigator.requestMIDIAccess().then((access) => {
        if (dead) return;
        const names: string[] = [];
        access.inputs.forEach((input) => names.push(input.name || 'MIDI input'));
        setMidiPorts(names);
      }).catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [producer]);

  const open = shows.find((item) => item.id === activeId) ?? currentStation();
  const seats = open?.seats ?? session.crew;
  const labels = useMemo(() => {
    const map: Record<string, string> = {};
    for (const desk of desks) {
      const role = ROLE_LABEL[desk.role as keyof typeof ROLE_LABEL] || desk.role;
      map[desk.id] = `${desk.name} · ${role}`;
    }
    return map;
  }, [desks]);
  const block = readyBlock(session, desks.map((desk) => desk.id), labels);
  const switchBlock = canSwitchShow(session);
  const snapshot = captureAirSnapshot({
    playlistTitles: props.playlistTitles,
    deskRoles: desks.map((desk) => desk.role),
    midiPorts,
  });
  if (open) snapshot.showId = open.id;
  snapshot.extended = props.extended;
  const changes = session.phase === 'pre-stream' ? sessionChanges(open?.lastSession ?? session.lastOnAir, snapshot) : [];
  const hadOnAir = Boolean((open?.lastSession ?? session.lastOnAir)?.showId);
  const phaseLabel = session.phase === 'on-air' ? BROADCAST.onAir : session.phase === 'day-closed' ? BROADCAST.closedForDay : BROADCAST.preStream;
  const visibleShows = props.extended ? shows : shows.filter((item) => item.id === (activeId || shows[0]?.id)).slice(0, 1);

  /** One-time simple setup: name the station, name the show, done. */
  const quickSetup = () => {
    setNotice('');
    const name = nameDraft.trim() || session.stationName.trim() || 'My Station';
    const title = draft.trim() || name;
    const handle = normalizeHandle(handleDraft) || normalizeHandle(name) || normalizeHandle(session.handle) || 'station';
    setHandle(handle);
    patchBroadcast({ stationName: name, handle, extended: props.extended });
    setHandleDraft(handle);
    setNameDraft(name);
    if (session.showId && open) {
      setNotice('Setup saved. Press Go on air when you are ready.');
      return;
    }
    const saved = startStation(title, props.extended);
    if (!saved) {
      setNotice(canSwitchShow(readBroadcast()) || 'Could not save the show. Try again.');
      return;
    }
    writeStationDetails({ ...readStationDetails(), name: name.slice(0, 80), at: Date.now() });
    setDraft('');
    setShows(listStations());
    setActiveId(saved.id);
    setSession(readBroadcast());
    setNotice('Setup saved. You can go on air now.');
  };

  const saveIdentity = () => {
    const handle = normalizeHandle(handleDraft);
    if (!handle) return;
    setSession(setHandle(handle));
    setSession(patchBroadcast({ stationName: nameDraft.trim().slice(0, 80), handle, extended: props.extended }));
  };

  const createShow = () => {
    setNotice('');
    const saved = startStation(draft, props.extended);
    if (!saved) {
      setNotice(canSwitchShow(readBroadcast()) || 'Set up a show in pre-stream.');
      return;
    }
    setDraft('');
    setShows(listStations());
    setActiveId(saved.id);
    setSession(readBroadcast());
  };

  const chooseShow = (id: string) => {
    setNotice('');
    const saved = openStation(id);
    if (!saved) {
      setNotice(canSwitchShow(readBroadcast()) || 'That show is already open.');
      return;
    }
    setActiveId(saved.id);
    setSession(readBroadcast());
  };

  const addSeat = () => {
    if (!producer || !open) return;
    const name = normalizeHandle(username);
    if (!name) return;
    const role = ASSIGNABLE.find((item) => item.id === seatRole);
    if (!role || (role.extendedOnly && !props.extended)) return;
    const next = seats.filter((seat) => !(seat.username === name && seat.role === role.id));
    next.push({ username: name, role: role.id });
    saveShowSeats(next);
    setSession(patchBroadcast({ crew: next }));
    setUsername('');
  };

  const removeSeat = (seat: CrewSeat) => {
    if (!producer) return;
    const next = seats.filter((item) => !(item.username === seat.username && item.role === seat.role));
    saveShowSeats(next);
    setSession(patchBroadcast({ crew: next }));
  };

  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    void fetch('http://127.0.0.1:8787/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: 'Producer', text, from: 'producer' }),
    }).then(() => setReply('')).catch(() => undefined);
  };

  const goOff = () => {
    props.onGoOffAir();
  };

  const leaveShow = () => {
    if (session.phase === 'on-air') return;
    if (open?.lastSession) saveLastSession(open.lastSession);
    else if (session.lastOnAir?.showId && session.lastOnAir.showId === open?.id) saveLastSession(session.lastOnAir);
    parkShow();
    setSession(backOut());
    setActiveId('');
  };

  const [signedIn, setSignedIn] = useState(studioRoleChosen);
  const [account, setAccount] = useState(readStudioAccount);
  const accountReady = studioAccountReady();
  useEffect(() => onStudioRoleChange(() => setSignedIn(studioRoleChosen())), []);

  if (!producer) {
    return (
      <div className="prod host-layout join-screen">
        <div className="prod-main">
          <div className="page-head">
            <div>
              <p className="page-kicker">Team desk · {ROLE_LABEL[props.role as keyof typeof ROLE_LABEL] || props.role}</p>
              <h1>Join the show</h1>
              <p className="page-lede">Enter the station ID, your FREQ username and the connect key from your producer.</p>
            </div>
          </div>
          <StudioSignIn chosen={signedIn} />
          {signedIn && <StudioAccount />}
          {signedIn && <JoinDesk role={props.role} onLink={props.onLink} />}
        </div>
      </div>
    );
  }

  const hasShow = Boolean(session.showId && open);
  const onAir = props.live || session.phase === 'on-air';
  const stationUrl = handleDraft && normalizeHandle(handleDraft)
    ? `${PUBLIC_SITE}/?station=${normalizeHandle(handleDraft)}`
    : PUBLIC_SITE;
  const ready = [
    { label: accountReady ? (account ? 'Account signed in' : 'Sign in to publish') : 'Account', done: !accountReady || Boolean(account) },
    { label: 'Station setup', done: hasShow },
    { label: 'Team ready', done: !block },
  ];

  return (
    <div className="prod host-layout go-screen">
      <div className="prod-main go-main">
        <section className={`air-hero ${onAir ? 'air-hero-live' : ''}`}>
          <div className="air-hero-glow" aria-hidden="true" />
          <div className="air-hero-copy">
            <div className="air-status-row">
              <span className={`air-status ${onAir ? 'air-status-live' : ''}`}>
                <i /> {onAir ? BROADCAST.onAir : props.stopping ? 'Going off air…' : phaseLabel}
              </span>
              {onAir && <span className="air-clock mono">{clock}</span>}
            </div>
            <h1 className="air-title">{nameDraft.trim() || session.stationName.trim() || 'Your station'}</h1>
            <p className="air-sub">
              {hasShow ? `Now set: ${showTitle(open!)}` : 'One quick setup and you are ready for your first show.'}
              {session.handle ? ` · @${session.handle}` : ''}
            </p>

            <div className="air-actions">
              {!onAir ? (
                <button
                  type="button"
                  className="btn-air"
                  disabled={props.stopping || session.phase === 'day-closed'}
                  onClick={() => (hasShow ? props.onGoOnAir() : quickSetup())}
                >
                  <span className="btn-air-ring" aria-hidden="true" />
                  <b>{hasShow ? BROADCAST.goOnAir : 'Set up and go live'}</b>
                  <small>{hasShow ? 'Listeners hear you right away' : 'Takes 10 seconds'}</small>
                </button>
              ) : (
                <button type="button" className="btn-air btn-air-stop" disabled={props.stopping} onClick={goOff}>
                  <span className="btn-air-ring" aria-hidden="true" />
                  <b>{props.stopping ? 'Going off air…' : BROADCAST.goOffAir}</b>
                  <small>{session.offAirCountdownSec === 10 ? '10 second countdown' : 'Stops right away'}</small>
                </button>
              )}
              <div className="air-share">
                <span className="hint">Listener link</span>
                <ShareLinks url={stationUrl} title={nameDraft.trim() || session.stationName || 'FREQ station'} compact />
              </div>
            </div>

            {block && !onAir && <p className="air-block">{block}</p>}
            {session.phase === 'day-closed' && (
              <p className="air-block">
                Station is closed for the day.{' '}
                <button type="button" className="link-btn" onClick={() => setSession(patchBroadcast({ phase: 'pre-stream' }))}>Open the station again</button>
              </p>
            )}
            {!hasShow && (
              <div className="quick-setup">
                <label className="field grow">
                  <span>Station name</span>
                  <input
                    className="input"
                    value={nameDraft}
                    placeholder="Night Drive Radio"
                    onChange={(event) => {
                      setNameDraft(event.target.value);
                      if (!handleDraft) setHandleDraft(normalizeHandle(event.target.value));
                    }}
                  />
                </label>
                <label className="field grow">
                  <span>First show name</span>
                  <input className="input" value={draft} placeholder="Tonight with me" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') quickSetup(); }} />
                </label>
                <button type="button" className="btn btn-go" disabled={!nameDraft.trim() && !session.stationName.trim()} onClick={quickSetup}>Save setup</button>
              </div>
            )}
            {notice && <p className="air-note">{notice}</p>}
          </div>

          <div className="air-visual" aria-hidden="true">
            <div className={`air-orb ${onAir ? 'air-orb-live' : ''}`}>
              <span className="air-orb-core" />
              <span className="air-orb-ring" />
              <span className="air-orb-ring air-orb-ring-2" />
            </div>
            <div className={`air-wave ${onAir ? 'air-wave-live' : ''}`}>
              {Array.from({ length: 32 }).map((_, index) => (
                <span key={index} style={{ animationDelay: `${(index % 8) * 0.09}s` }} />
              ))}
            </div>
          </div>
        </section>

        <div className="go-checklist">
          {ready.map((item) => (
            <span key={item.label} className={`go-check ${item.done ? 'go-check-on' : ''}`}>
              <i>{item.done ? '✓' : '•'}</i> {item.label}
            </span>
          ))}
          {props.live && (
            <span className="go-listeners">
              <i /> Live now · share your link
            </span>
          )}
        </div>

        <div className="go-account">
          <StudioAccount onAccountChange={setAccount} />
        </div>

        <details className="advanced-drawer">
          <summary>
            <span>Advanced setup</span>
            <small>Station ID, team, Ready, comments and off-air controls</small>
          </summary>
          <div className="advanced-body">
            <Dock title={SHOW_TERMS.station}>
              <div className="stack">
                <p className="hint">
                  One producer owns this station. People type the station ID. The team joins with that ID and the connect key for this setup.
                </p>
                <div className="row">
                  <label className="field grow">
                    <span>Station ID</span>
                    <input className="input mono" value={handleDraft} disabled={!producer || session.phase === 'on-air'} placeholder="station-id" onChange={(event) => setHandleDraft(event.target.value)} />
                  </label>
                  <label className="field grow">
                    <span>Station name</span>
                    <input className="input" value={nameDraft} disabled={!producer} onChange={(event) => setNameDraft(event.target.value)} />
                  </label>
                  {producer && (
                    <button type="button" className="btn" disabled={!normalizeHandle(handleDraft)} onClick={saveIdentity}>Save station</button>
                  )}
                </div>
                <div className="kv">
                  <span>Station ID</span>
                  <b className="mono">{formatHandle(session.handle) || 'Set a station ID'}</b>
                  <span>Phase</span>
                  <b>{phaseLabel}</b>
                  <span>Join</span>
                  <b>{session.joinOpen ? 'Open in pre-stream' : 'Closed'}</b>
                  <span>{SHOW_TERMS.connectKey}</span>
                  <b className="mono">{session.showId ? session.connectKey : '—'}</b>
                </div>
                {producer && (
                  <Switch
                    checked={props.extended}
                    onChange={(on) => {
                      writeExtended(on);
                      props.setExtended(on);
                      setSession(patchBroadcast({ extended: on }));
                    }}
                    label={SHOW_TERMS.extended}
                  />
                )}
                <p className="hint">
                  {props.extended
                    ? 'Extended is on. This station can keep more than one show. Broadcast and Digital can connect, and you can add someone on those desks.'
                    : 'Extended is off. This station keeps one show. Setting up another show replaces it.'}
                </p>
              </div>
            </Dock>

            {producer && (
              <Dock title={SHOW_TERMS.setupShow}>
                <div className="stack">
                  <div className="row">
                    <label className="field grow">
                      <span>{SHOW_TERMS.show}</span>
                      <input
                        className="input"
                        value={draft}
                        placeholder="Tonight"
                        disabled={Boolean(switchBlock)}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') createShow();
                        }}
                      />
                    </label>
                    <button type="button" className="btn btn-go" disabled={!draft.trim() || Boolean(switchBlock)} onClick={createShow}>
                      {props.extended ? SHOW_TERMS.setupShow : open ? 'Replace show' : SHOW_TERMS.setupShow}
                    </button>
                  </div>
                  {switchBlock && <p className="hint">{switchBlock}</p>}
                  <ul className="rows">
                    {visibleShows.length === 0 && <li className="row-empty">No show yet. The desks stay open. Set up a show before you go on air.</li>}
                    {visibleShows.map((show) => {
                      const current = show.id === activeId;
                      return (
                        <li key={show.id} className="row-item">
                          <span className="grow"><b>{showTitle(show)}</b></span>
                          {current ? <span className="dim">Open</span> : (
                            <button type="button" className="btn btn-sm" disabled={Boolean(switchBlock)} onClick={() => chooseShow(show.id)}>Use show</button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {open && (
                    <div className="stack">
                      <p className="hint">Add each person by their FREQ account username and role. Only the producer adds people. They sign in on FREQ Studio and join with this station ID and connect key.</p>
                      <div className="row">
                        <input className="input grow" value={username} placeholder="username" onChange={(event) => setUsername(event.target.value)} />
                        <select className="input select" value={seatRole} onChange={(event) => setSeatRole(event.target.value)} aria-label="Role">
                          {ASSIGNABLE.filter((item) => props.extended || !item.extendedOnly).map((item) => (
                            <option key={item.id} value={item.id}>{item.label}</option>
                          ))}
                        </select>
                        <button type="button" className="btn" disabled={!normalizeHandle(username)} onClick={addSeat}>Add someone</button>
                      </div>
                      <ul className="rows">
                        {seats.length === 0 && <li className="row-empty">No one assigned yet. You can go on air solo.</li>}
                        {seats.map((seat) => (
                          <li key={`${seat.role}:${seat.username}`} className="row-item">
                            <b className="mono">{seat.username}</b>
                            <span className="grow">{ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role}</span>
                            <button type="button" className="btn btn-sm" onClick={() => removeSeat(seat)}>Remove</button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Dock>
            )}

            {session.phase === 'pre-stream' && (
              <Dock title="Before go on air">
                <div className="stack">
                  <p className="hint">Red lines are sound settings that changed since the last show. They never block Go on air.</p>
                  {!hadOnAir && <p className="hint">Go on air once. After that, differences show here in red.</p>}
                  {hadOnAir && changes.length === 0 && <p className="hint">Sound matches the last time this show was on air.</p>}
                  <ul className="rows">
                    {changes.map((line) => <li key={line} className="row-item diff-red">{line}</li>)}
                  </ul>
                </div>
              </Dock>
            )}

            <Dock title={BROADCAST.ready}>
              <div className="stack">
                <p className="hint">Every connected desk taps Ready. A helper who never connected does not block you.</p>
                <ul className="rows">
                  {desks.length === 0 && <li className="row-empty">No helper desks connected. Solo is fine.</li>}
                  {desks.map((desk) => {
                    const on = session.ready.includes(desk.id);
                    const role = ROLE_LABEL[desk.role as keyof typeof ROLE_LABEL] || desk.role;
                    return (
                      <li key={desk.id} className="row-item">
                        <span className="grow">{desk.name} · {role}</span>
                        <b>{on ? BROADCAST.ready : 'Not ready'}</b>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Dock>

            {producer && (
              <Dock title="Pre-stream comments">
                <div className="stack">
                  <p className="hint">Listeners can comment on the station page. Reply here.</p>
                  <ul className="rows">
                    {chat.length === 0 && <li className="row-empty">No comments yet.</li>}
                    {chat.map((line) => (
                      <li key={line.id} className="row-item">
                        <b>{line.user}</b>
                        <span className="grow">{line.text}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="row">
                    <input className="input grow" value={reply} placeholder="Reply" onChange={(event) => setReply(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendReply(); }} />
                    <button type="button" className="btn" disabled={!reply.trim()} onClick={sendReply}>Reply</button>
                  </div>
                </div>
              </Dock>
            )}

            {producer && (
              <Dock title="Off-air controls">
                <div className="stack">
                  <label className="row">
                    <input
                      type="checkbox"
                      checked={session.offAirCountdownSec === 10}
                      onChange={(event) => setSession(patchBroadcast({ offAirCountdownSec: event.target.checked ? 10 : 0 }))}
                    />
                    <span>Count down 10 seconds before going off air</span>
                  </label>
                  {session.phase !== 'on-air' && (
                    <div className="row">
                      <button type="button" className="btn" onClick={leaveShow}>Back out</button>
                      <button type="button" className="btn" onClick={() => setSession(closeForDay())}>Close for the day</button>
                    </div>
                  )}
                  <p className="hint">Back out saves this show and lets you pick another. Close for the day hides the station from listeners. The station stays saved.</p>
                </div>
              </Dock>
            )}
          </div>
        </details>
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
