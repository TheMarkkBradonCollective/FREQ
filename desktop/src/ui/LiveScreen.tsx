import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BROADCAST } from '../../../shared/broadcastLanguage';
import { normalizeHandle } from '../../../shared/broadcastSession';
import type { AppRole } from '../appRole';
import { BROADCAST_EVENT, readBroadcast } from '../broadcastSession';
import { currentControllerActivity } from '../controllerActivity';
import { readHostBase } from '../deskLink';
import { readBoard } from '../sound/board';
import { readShowBug, subscribeShowBug, writeShowBug } from '../showBug';
import { currentStation, LIBRARY_EVENT } from '../stationLibrary';
import { HostScreen } from './HostScreen';
import { LiveVisualDock } from './LiveVisualDock';
import { PageTabs } from './Dock';
import { ShareLinks } from './ShareLinks';
import { StationScreen, useBroadcastState } from './StationScreen';
import { ChannelPicker } from './ChannelPicker';
import { CohostsPanel } from './CohostsPanel';
import { useChannels } from '../channels';
import type { AirChannel } from './ProductionScreen';

const PUBLIC_SITE = 'https://freq.themarkkbrandoncollective.workers.dev';
const PUBLIC_API = 'https://freq.themarkkbrandoncollective.workers.dev';
const LOCAL_HOST = 'http://127.0.0.1:8787';
const REACTIONS = ['🔥', '❤️', '💯', '👏', '🎧'];

export type LiveTab = 'onair' | 'host' | 'setup' | 'join';

export type LiveScreenProps = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  playlist: { id: string; title: string }[];
  addTitle: (title: string) => void;
  moveTrack: (index: number, direction: -1 | 1) => void;
  removeTrack: (id: string) => void;
  channels: AirChannel[];
  separateDj: boolean;
  live: boolean;
  stopping: boolean;
  stationSince?: number | null;
  status: string;
  error: string;
  source?: 'studio' | 'device';
  onGoOnAir: () => void;
  onGoOffAir: () => void;
  onLink?: (deskId: string | null) => void;
  initialTab?: LiveTab;
};

type ChatLine = { id: string; user: string; text: string; from?: string; at?: number };

function clockText(since: number | null | undefined, now: number) {
  if (!since) return '00:00:00';
  const total = Math.max(0, Math.floor((now - since) / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function streamLabel(live: boolean, phase: string, status: string) {
  if (live || phase === 'on-air') return BROADCAST.onAir;
  if (status === 'starting') return 'Starting…';
  if (status === 'stopping') return 'Stopping…';
  if (status === 'error') return 'Stream error';
  if (phase === 'day-closed') return BROADCAST.closedForDay;
  return 'Off air';
}

function LiveDashboard(props: {
  role: AppRole;
  extended: boolean;
  channels: AirChannel[];
  live: boolean;
  stopping: boolean;
  stationSince?: number | null;
  status: string;
  error: string;
  source?: 'studio' | 'device';
  onGoOnAir: () => void;
  onGoOffAir: () => void;
  onOpenSetup: () => void;
}) {
  const air = useBroadcastState();
  const [bug, setBug] = useState(readShowBug);
  const [now, setNow] = useState(Date.now());
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [reply, setReply] = useState('');
  const [chatNotice, setChatNotice] = useState('');
  const [listeners, setListeners] = useState<number | null>(null);
  const [stationName, setStationName] = useState(() => readBroadcast().stationName || currentStation()?.details.name || 'Your station');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cohostsOpen, setCohostsOpen] = useState(false);
  const { selected: selectedChannel } = useChannels();
  const chatList = useRef<HTMLDivElement>(null);
  const chatBase = props.role === 'producer' ? LOCAL_HOST : readHostBase();

  useEffect(() => subscribeShowBug(setBug), []);

  useEffect(() => {
    const refresh = () => {
      const session = readBroadcast();
      setStationName(session.stationName.trim() || currentStation()?.details.name.trim() || 'Your station');
    };
    window.addEventListener(BROADCAST_EVENT, refresh);
    window.addEventListener(LIBRARY_EVENT, refresh);
    refresh();
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.removeEventListener(LIBRARY_EVENT, refresh);
    };
  }, []);

  useEffect(() => {
    if (!props.live && air.phase !== 'on-air') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [props.live, air.phase]);

  const handle = normalizeHandle(air.handle || '');
  const relayKey = (selectedChannel?.relayKey || '').trim().toLowerCase();
  const publicUrl = selectedChannel?.id
    ? `${PUBLIC_SITE}/?station=${selectedChannel.id}`
    : relayKey
      ? `${PUBLIC_SITE}/?station=${relayKey}`
      : handle
        ? `${PUBLIC_SITE}/?station=${handle}`
        : PUBLIC_SITE;
  const shownName = selectedChannel?.name || stationName;

  useEffect(() => {
    if (!selectedChannel?.id && !relayKey && !handle) {
      setListeners(null);
      return;
    }
    let dead = false;
    const load = () => {
      void fetch(`${PUBLIC_API}/api/stations`, { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() as Promise<{ stations?: { id?: string; relay_key?: string; host_name?: string; name?: string; listeners?: number }[] }> : null))
        .then((body) => {
          if (dead || !body) return;
          const found = (body.stations ?? []).find((item) =>
            (selectedChannel?.id && item.id === selectedChannel.id)
            || (relayKey && ((item.relay_key || '').toLowerCase() === relayKey || (item.host_name || '').toLowerCase() === relayKey))
            || (handle && (item.host_name || '').toLowerCase() === handle.toLowerCase()),
          );
          if (found) setListeners(Number(found.listeners) || 0);
          else if (!props.live && air.phase !== 'on-air') setListeners(null);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 3000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [selectedChannel?.id, relayKey, handle, props.live, air.phase]);

  useEffect(() => {
    let dead = false;
    const load = () => {
      void fetch(`${chatBase}/api/chat`, { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() as Promise<{ messages?: ChatLine[] }> : null))
        .then((body) => {
          if (dead || !body) return;
          if (Array.isArray(body.messages)) {
            setChat(body.messages);
            setChatNotice('');
          }
        })
        .catch(() => {
          if (!dead) setChatNotice('Chat shows when the station page is open on this computer.');
        });
    };
    load();
    const timer = window.setInterval(load, 1500);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [chatBase]);

  useEffect(() => {
    const list = chatList.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [chat.length]);

  const postChat = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const who = props.role === 'producer' ? 'Producer' : 'Host';
    try {
      const response = await fetch(`${chatBase}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user: who, text: clean, from: 'producer' }),
      });
      if (!response.ok) throw new Error('send failed');
      setChatNotice('');
      const body = await response.json() as { message?: ChatLine };
      if (body.message) setChat((current) => [...current, body.message!]);
    } catch {
      setChatNotice('Could not send. Start the station on this computer to reply.');
    }
  };

  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    setReply('');
    void postChat(text);
  };

  const setBugField = (patch: Partial<{ title: string; subtitle: string }>) => {
    const next = { ...bug, ...patch };
    setBug(next);
    writeShowBug(next);
  };

  const onAir = props.live || air.phase === 'on-air';
  const phaseText = streamLabel(props.live, air.phase, props.status);
  const station = currentStation();
  const hasShow = Boolean(air.showId && station);
  const active = props.channels.filter((channel) => channel.title.trim() && channel.title !== 'Empty');
  const playing = active.find((channel) => channel.playing);
  const loaded = playing ?? active[0];
  const controller = currentControllerActivity();
  const board = readBoard();
  const reactionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const emoji of REACTIONS) counts[emoji] = 0;
    for (const line of chat) {
      for (const emoji of REACTIONS) {
        const occurrences = line.text.split(emoji).length - 1;
        if (occurrences > 0) counts[emoji] += occurrences;
      }
    }
    return counts;
  }, [chat]);

  return (
    <div className="live-dash">
      <section className="ld-card ld-show">
        <div className="ld-card-head">
          <span className="ld-kicker">Show</span>
          <span className={`ld-pill ${onAir ? 'on' : ''}`}><i />{phaseText}</span>
        </div>
        <div className="ld-show-head">
          <div className="ld-show-title">
            <h1>{shownName}</h1>
            <p>
              {relayKey ? `@${relayKey}` : handle ? `@${handle}` : 'No channel link yet'}
              {onAir && props.stationSince ? <span className="mono"> · {clockText(props.stationSince, now)}</span> : null}
            </p>
            <button
              type="button"
              className="ld-channel-btn"
              onClick={() => setPickerOpen(true)}
              title="Pick which channel goes live"
            >
              {selectedChannel ? `Channel: ${selectedChannel.name}` : 'Choose a channel'} <span>{onAir ? 'Live · change blocked' : 'Change'}</span>
            </button>
          </div>
          <div className="ld-air-btn-wrap">
            {!onAir ? (
              <button
                type="button"
                className="btn-air ld-go"
                disabled={props.stopping || air.phase === 'day-closed'}
                onClick={() => (hasShow ? setPickerOpen(true) : props.onOpenSetup())}
              >
                <span className="btn-air-ring" aria-hidden="true" />
                <b>{hasShow ? BROADCAST.goOnAir : 'Set up show'}</b>
                <small>{hasShow ? 'Pick your channel' : 'Open Setup'}</small>
              </button>
            ) : (
              <button type="button" className="btn-air btn-air-stop ld-go" disabled={props.stopping} onClick={props.onGoOffAir}>
                <span className="btn-air-ring" aria-hidden="true" />
                <b>{props.stopping ? 'Going off air…' : BROADCAST.goOffAir}</b>
                <small>{air.offAirCountdownSec === 10 ? '10 second countdown' : 'Stops right away'}</small>
              </button>
            )}
          </div>
        </div>
        <div className="ld-fields">
          <label>
            <span>Show title</span>
            <input value={bug.title} onChange={(event) => setBugField({ title: event.target.value })} placeholder="Show title" />
          </label>
          <label>
            <span>Subtitle</span>
            <input value={bug.subtitle} onChange={(event) => setBugField({ subtitle: event.target.value })} placeholder="Now playing or a short line" />
          </label>
        </div>
        <div className="ld-share-row">
          <ShareLinks url={publicUrl} title={shownName} compact />
        </div>
        <button type="button" className="btn btn-sm cohost-open-btn" onClick={() => setCohostsOpen(true)}>
          Co-hosts &amp; invite links
        </button>
        {air.phase === 'day-closed' && (
          <p className="ld-error">Station is closed for the day. Open Setup to reopen it.</p>
        )}
        {props.error && <p className="ld-error" role="alert">{props.error}</p>}
      </section>

      <section className="ld-card ld-now">
        <div className="ld-card-head">
          <span className="ld-kicker">Now playing</span>
          <span className="ld-dim">{controller || (playing ? 'Deck live' : loaded ? 'Deck ready' : 'No deck')}</span>
        </div>
        <div className="ld-now-current">
          <b>{loaded ? loaded.title : 'No track loaded'}</b>
          <span>
            {loaded
              ? `${loaded.playing ? 'Playing' : 'Ready'} on deck ${loaded.id}${loaded.bpm ? ` · ${loaded.bpm} BPM` : ''}${loaded.key ? ` · ${loaded.key}` : ''}${loaded.elapsed ? ` · ${loaded.elapsed}` : ''}`
              : 'Load a track on the DJ tab.'}
          </span>
          {controller && <small>On the decks: {controller}</small>}
        </div>
        <div className="ld-decks">
          {props.channels.length === 0 && <span className="ld-empty">No decks open.</span>}
          {props.channels.map((channel) => (
            <div key={channel.id} className={`ld-deck ld-deck-${channel.id.toLowerCase()} ${channel.playing ? 'on' : ''}`}>
              <div className="ld-deck-top"><b>{channel.id}</b><span>{channel.playing ? 'PLAYING' : channel.title && channel.title !== 'Empty' ? 'READY' : 'EMPTY'}</span></div>
              <strong>{channel.title || 'Empty'}</strong>
              <div className="ld-deck-meta mono">
                <span>{channel.bpm || '—'}</span>
                <span>{channel.key || '—'}</span>
                <span>{channel.elapsed || '0:00'}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="ld-card ld-stream">
        <div className="ld-card-head">
          <span className="ld-kicker">Stream</span>
          <span className={`ld-pill ${onAir ? 'on' : props.status === 'error' ? 'err' : ''}`}><i />{phaseText}</span>
        </div>
        <div className="ld-stats">
          <div className="ld-stat-big">
            <span>Listeners</span>
            <b>{listeners === null ? '—' : listeners}</b>
          </div>
          <div><span>Encoder</span><b>{board.bitrate} kbps · {board.sampleRate === 48000 ? '48' : '44.1'} kHz</b></div>
          <div><span>Source</span><b>{props.source === 'device' ? 'Controller / sound card' : 'Studio mix'}</b></div>
          <div><span>On air</span><b className="mono">{onAir && props.stationSince ? clockText(props.stationSince, now) : '—'}</b></div>
        </div>
        {props.error && <p className="ld-error">{props.error}</p>}
        {!props.error && props.status === 'starting' && <p className="ld-hint">Stream is starting. Give it a moment.</p>}
        {!props.error && !onAir && props.status !== 'starting' && <p className="ld-hint">Press Go on air when you are ready.</p>}
      </section>

      {cohostsOpen && (
        <div className="cohost-modal-backdrop" role="dialog" aria-modal="true" aria-label="Co-hosts">
          <div className="cohost-modal">
            <div className="cohost-modal-head">
              <span>Remote co-host control</span>
              <button type="button" className="btn btn-sm" onClick={() => setCohostsOpen(false)}>Close</button>
            </div>
            <CohostsPanel />
          </div>
        </div>
      )}

      <section className="ld-card ld-visual">
        <LiveVisualDock compact />
      </section>

      <section className="ld-card ld-chat">
        <div className="ld-card-head">
          <span className="ld-kicker">Chat &amp; reactions</span>
          <div className="ld-reaction-counts" aria-label="Listener reactions">
            {REACTIONS.map((emoji) => (
              <button key={emoji} type="button" className="ld-reaction-chip" title={`Send ${emoji} as host`} onClick={() => void postChat(emoji)}>
                <span>{emoji}</span><b>{reactionCounts[emoji]}</b>
              </button>
            ))}
          </div>
        </div>
        <div className="ld-chat-list" ref={chatList}>
          {chat.length === 0 && (
            <p className="ld-empty">
              No comments yet. Comments and reactions from the station page show here while the show is live.
            </p>
          )}
          {chat.slice(-80).map((line) => (
            <div key={line.id} className={`ld-chat-line ${line.from === 'producer' ? 'host' : ''}`}>
              <b>{line.user || 'Listener'}</b>
              <span> {line.text}</span>
            </div>
          ))}
        </div>
        <div className="ld-chat-reply">
          <input
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Enter') sendReply(); }}
            placeholder="Reply to listeners"
            aria-label="Reply to listeners"
          />
          <button type="button" className="btn btn-sm btn-primary" disabled={!reply.trim()} onClick={sendReply}>Send</button>
        </div>
        {chatNotice && <p className="ld-hint" role="status">{chatNotice}</p>}
      </section>
      <ChannelPicker
        open={pickerOpen}
        mode="go-live"
        live={onAir}
        onClose={() => setPickerOpen(false)}
        onGoLive={() => props.onGoOnAir()}
        onOpenStation={props.onOpenSetup}
      />
    </div>
  );
}

export function LiveScreen(props: LiveScreenProps) {
  const producer = props.role === 'producer';
  const host = props.role === 'host';
  const tabs: { id: LiveTab; label: string }[] = producer
    ? [
        { id: 'onair', label: 'On Air' },
        { id: 'host', label: 'Host' },
        { id: 'setup', label: 'Setup' },
      ]
    : host
      ? [
          { id: 'host', label: 'Host' },
          { id: 'join', label: 'Join' },
        ]
      : [{ id: 'join', label: 'Join' }];
  const [tab, setTab] = useState<LiveTab>(props.initialTab && tabs.some((item) => item.id === props.initialTab)
    ? props.initialTab
    : producer ? 'onair' : host ? 'host' : 'join');

  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab(tabs[0].id);
  }, [tab, tabs]);

  const stationScreen = (
    <StationScreen
      role={props.role}
      extended={props.extended}
      setExtended={props.setExtended}
      playlistTitles={props.playlist.map((item) => item.title)}
      live={props.live}
      stopping={props.stopping}
      onGoOnAir={props.onGoOnAir}
      onGoOffAir={props.onGoOffAir}
      onLink={props.onLink}
      stationSince={props.stationSince}
    />
  );

  return (
    <div className="merged-page live-merged">
      {tabs.length > 1 && <PageTabs tabs={tabs} active={tab} onChange={(id) => setTab(id as LiveTab)} />}
      <div className="merged-body">
        {tab === 'onair' && producer && (
          <LiveDashboard
            role={props.role}
            extended={props.extended}
            channels={props.channels}
            live={props.live}
            stopping={props.stopping}
            stationSince={props.stationSince}
            status={props.status}
            error={props.error}
            source={props.source}
            onGoOnAir={props.onGoOnAir}
            onGoOffAir={props.onGoOffAir}
            onOpenSetup={() => setTab('setup')}
          />
        )}
        {tab === 'host' && (producer || host) && (
          <div className="merged-scroll">
            <HostScreen
              channels={props.channels}
              playlist={props.playlist}
              addTitle={props.addTitle}
              moveTrack={props.moveTrack}
              removeTrack={props.removeTrack}
              separateDj={props.separateDj}
              extended={props.extended}
            />
          </div>
        )}
        {tab === 'setup' && producer && <div className="merged-scroll">{stationScreen}</div>}
        {tab === 'join' && !producer && <div className="merged-scroll">{stationScreen}</div>}
      </div>
    </div>
  );
}
