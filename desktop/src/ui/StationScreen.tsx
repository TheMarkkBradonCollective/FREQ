import React, { useEffect, useMemo, useState } from 'react';
import { ROLE_LABEL } from '../../../shared/stationDetails';
import {
  canSwitchShow,
  normalizeHandle,
  readyBlock,
  sessionChanges,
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
  startStation,
  type SavedStation,
} from '../stationLibrary';
import { Dock, Switch } from './Dock';
import { JoinDesk } from './JoinDesk';
import { ChannelCard, ChannelPicker } from './ChannelPicker';
import { createChannel, renameChannel, useChannels } from '../channels';
import { StudioAccount } from './StudioAccount';
import { LiveVisualDock } from './LiveVisualDock';
import { ShareLinks } from './ShareLinks';
import { TeamPanel } from './TeamPanel';
import { CohostsPanel } from './CohostsPanel';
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
  const [desks, setDesks] = useState<LinkedDesk[]>([]);
  const [chat, setChat] = useState<{ id: string; user: string; text: string; from: string }[]>([]);
  const [reply, setReply] = useState('');
  const [notice, setNotice] = useState('');
  const [midiPorts, setMidiPorts] = useState<string[]>([]);
  const [clock, setClock] = useState(() => airClock(props.stationSince));
  const [account, setAccount] = useState(readStudioAccount);
  const { selected: selectedChannel, channels: ownedChannels, status: channelStatus } = useChannels();
  const [pickerOpen, setPickerOpen] = useState(false);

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

  // The picked channel owns the name listeners see. Keep Setup fields in step.
  useEffect(() => {
    if (!selectedChannel) return;
    const owner = normalizeHandle(selectedChannel.host || readStudioAccount()?.handle || readBroadcast().handle || '');
    setNameDraft(selectedChannel.name);
    if (owner) setHandleDraft(owner);
    const current = readBroadcast();
    if (current.stationName !== selectedChannel.name || (owner && current.handle !== owner)) {
      setSession(patchBroadcast({ stationName: selectedChannel.name, ...(owner ? { handle: owner } : {}) }));
    }
  }, [selectedChannel?.id, selectedChannel?.name, selectedChannel?.host]);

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

  /** Open the channel picker for Go Live, making the first channel from the setup name when needed. */
  const askGoLive = (name: string) => {
    const owner = readStudioAccount();
    if (!selectedChannel && (channelStatus === 'ready' || channelStatus === 'error') && ownedChannels.length === 0 && owner && name.trim()) {
      void createChannel({ name: name.trim().slice(0, 60) })
        .catch(() => undefined)
        .finally(() => setPickerOpen(true));
      return;
    }
    setPickerOpen(true);
  };

  /** One-time simple setup: name the station, name the show, done. */
  const quickSetup = (andGo: boolean) => {
    setNotice('');
    const name = nameDraft.trim() || selectedChannel?.name.trim() || session.stationName.trim() || 'My Station';
    const title = draft.trim() || name;
    const handle = normalizeHandle(handleDraft) || normalizeHandle(selectedChannel?.host || '') || normalizeHandle(name) || normalizeHandle(session.handle) || 'station';
    const current = readBroadcast();
    if (selectedChannel && name.trim() && name.trim() !== selectedChannel.name) {
      void renameChannel(selectedChannel.id, { name: name.trim().slice(0, 60) }).catch(() => undefined);
    }
    patchBroadcast({ stationName: name.slice(0, 80), handle, extended: props.extended });
    setHandle(handle);
    setHandleDraft(handle);
    setNameDraft(name);
    if (current.showId && currentStation()) {
      writeStationDetails({ ...readStationDetails(), name: name.slice(0, 80), at: Date.now() });
      setSession(readBroadcast());
      if (andGo) askGoLive(name);
      else setNotice('Station name saved. Press Go on air when you are ready.');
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
    if (andGo) askGoLive(name);
    else setNotice('Setup saved. Press Go on air when you are ready.');
  };

  const saveIdentity = () => {
    const handle = normalizeHandle(handleDraft);
    if (!handle) {
      setNotice('Type a station name first. FREQ makes the link from it.');
      return;
    }
    if (selectedChannel && nameDraft.trim() && nameDraft.trim() !== selectedChannel.name) {
      void renameChannel(selectedChannel.id, { name: nameDraft.trim().slice(0, 60) }).catch(() => undefined);
    }
    setSession(setHandle(handle));
    setSession(patchBroadcast({ stationName: nameDraft.trim().slice(0, 80), handle, extended: props.extended }));
    setNotice('Station name saved.');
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
    setNotice('Show saved. Press Go on air when you are ready.');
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
    setNotice(`Show "${showTitle(saved)}" is open.`);
  };

  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    void fetch('http://127.0.0.1:8787/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user: 'Producer', text, from: 'producer' }),
    }).then((response) => {
      if (!response.ok) throw new Error('send failed');
      setReply('');
      setNotice('Reply sent to the station comments.');
    }).catch(() => setNotice('Could not send the reply. Check that the station is open on this computer.'));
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
    setNotice('Show saved. Set up a show when you are ready to go back on air.');
  };

  const accountReady = studioAccountReady();

  if (!producer) {
    return (
      <div className="prod host-layout join-screen">
        <div className="prod-main">
          <div className="page-head">
            <div>
              <p className="page-kicker">Team desk · {ROLE_LABEL[props.role as keyof typeof ROLE_LABEL] || props.role}</p>
              <h1>Join the show</h1>
              <p className="page-lede">Your station is found on this computer. One click joins you — no IDs or keys to type.</p>
            </div>
          </div>
          <JoinDesk role={props.role} onLink={props.onLink} />
        </div>
      </div>
    );
  }

  const hasShow = Boolean(session.showId && open);
  const onAir = props.live || session.phase === 'on-air';
  const stationUrl = selectedChannel?.id
    ? `${PUBLIC_SITE}/?station=${selectedChannel.id}`
    : handleDraft && normalizeHandle(handleDraft)
      ? `${PUBLIC_SITE}/?station=${normalizeHandle(handleDraft)}`
      : PUBLIC_SITE;
  const ready = [
    { label: accountReady ? (account ? 'Account signed in' : 'Sign in to publish') : 'Account', done: !accountReady || Boolean(account) },
    { label: selectedChannel ? `Channel ${selectedChannel.name}` : 'Make a channel', done: Boolean(selectedChannel) },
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
                  onClick={() => (hasShow ? setPickerOpen(true) : quickSetup(true))}
                >
                  <span className="btn-air-ring" aria-hidden="true" />
                  <b>{hasShow ? BROADCAST.goOnAir : 'Set up and go on air'}</b>
                  <small>{hasShow ? 'Pick your channel' : 'Takes 10 seconds'}</small>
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
                  <input className="input" value={draft} placeholder="Tonight with me" onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') quickSetup(false); }} />
                </label>
                <button type="button" className="btn btn-go" disabled={!nameDraft.trim() && !session.stationName.trim()} onClick={() => quickSetup(false)}>Save setup</button>
              </div>
            )}
            {notice && <p className="air-note" role="status">{notice}</p>}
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
          <ChannelCard live={onAir} />
          <StudioAccount onAccountChange={setAccount} />
        </div>

        <LiveVisualDock />

        <Dock title="Your team">
          <TeamPanel extended={props.extended} />
        </Dock>

        <CohostsPanel />

        <details className="advanced-drawer">
          <summary>
            <span>Advanced setup</span>
            <small>Shows, station name, Ready, comments and off-air controls</small>
          </summary>
          <div className="advanced-body">
            <Dock title={SHOW_TERMS.station}>
              <div className="stack">
                <p className="hint">
                  Your station ID and link are made automatically from the station name. Your team finds this station on its own — nothing to copy or paste.
                </p>
                <div className="row">
                  <label className="field grow">
                    <span>Station name</span>
                    <input className="input" value={nameDraft} disabled={!producer} placeholder="Night Drive Radio" onChange={(event) => { setNameDraft(event.target.value); if (!handleDraft) setHandleDraft(normalizeHandle(event.target.value)); }} />
                  </label>
                  <button type="button" className="btn" disabled={!nameDraft.trim() && !session.stationName.trim()} onClick={saveIdentity}>Save station</button>
                </div>
                <div className="kv">
                  <span>Station link name</span>
                  <b className="mono">{session.handle ? `@${session.handle}` : 'Made from the station name'}</b>
                  <span>Phase</span>
                  <b>{phaseLabel}</b>
                  <span>Team join</span>
                  <b>{session.joinOpen ? 'Open' : onAir ? 'Closed while on air' : 'Closed'}</b>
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
                    ? 'Extended is on. This station can keep more than one show. Broadcast and Digital can join.'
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
                    <input className="input grow" value={reply} placeholder="Reply to listeners" onChange={(event) => setReply(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') sendReply(); }} />
                    <button type="button" className="btn" disabled={!reply.trim()} onClick={sendReply}>Send reply</button>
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
                      <button type="button" className="btn" onClick={() => { setSession(closeForDay()); setNotice('Station closed for the day. It stays saved.'); }}>Close for the day</button>
                    </div>
                  )}
                  <p className="hint">Back out saves this show and lets you pick another. Close for the day hides the station from listeners. The station stays saved.</p>
                </div>
              </Dock>
            )}
          </div>
        </details>
      </div>
      <ChannelPicker
        open={pickerOpen}
        mode="go-live"
        live={onAir}
        onClose={() => setPickerOpen(false)}
        onGoLive={() => props.onGoOnAir()}
      />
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
