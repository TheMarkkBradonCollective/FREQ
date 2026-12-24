import React, { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeHandle } from '../../../shared/broadcastSession';
import type { AppRole } from '../appRole';
import { BROADCAST_EVENT, readBroadcast } from '../broadcastSession';
import { currentControllerActivity } from '../controllerActivity';
import { readHostBase } from '../deskLink';
import { readBoard } from '../sound/board';
import { readShowBug, subscribeShowBug, writeShowBug } from '../showBug';
import { currentStation, LIBRARY_EVENT } from '../stationLibrary';
import { readStationDetails, STATION_EVENT } from '../stationDetails';
import { readStudioAccount } from '../liveCatalog';
import { HostScreen } from './HostScreen';
import { LiveVisualDock } from './LiveVisualDock';
import { PageTabs } from './Dock';
import { ShareLinks } from './ShareLinks';
import { StationScreen, useBroadcastState } from './StationScreen';
import { ChannelPicker } from './ChannelPicker';
import { CohostsPanel } from './CohostsPanel';
import { useChannels } from '../channels';
import { selectTeamForChannel, useTeamState } from '../team/teamStore';
import { onAirLabel } from '../team/teamLogic';
import { TeamPanel as ChannelTeamPanel } from './ChannelTeamPanel';
import type { AirChannel } from './ProductionScreen';
import { useOnline } from '../offline';
import { GO_LIVE_OFFLINE_LINE, PRACTICE_LABEL, practiceMode } from '../../../shared/offlinePractice';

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
  online?: boolean;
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

/** Friendly dashboards never show raw status codes or tech words. */
function streamLabel(online: boolean, live: boolean, phase: string, status: string) {
  if (!online) return PRACTICE_LABEL;
  if (status === 'reconnecting') return 'Reconnecting…';
  if (live && status === 'live') return 'On air';
  if (status === 'starting') return 'Going live…';
  if (status === 'stopping') return 'Ending the show…';
  if (status === 'error') return 'Needs a look';
  if (phase === 'day-closed') return 'Closed for today';
  return 'Off air';
}

function LiveDashboard(props: {
  role: AppRole;
  extended: boolean;
  channels: AirChannel[];
  live: boolean;
  online: boolean;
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
  const [hostName, setHostName] = useState(() => readStationDetails().host.trim());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cohostsOpen, setCohostsOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { selected: selectedChannel } = useChannels();
  const teamState = useTeamState();
  const chatList = useRef<HTMLDivElement>(null);
  const chatBase = props.role === 'producer' ? LOCAL_HOST : readHostBase();

  useEffect(() => subscribeShowBug(setBug), []);

  useEffect(() => {
    const refresh = () => {
      const session = readBroadcast();
      setStationName(session.stationName.trim() || currentStation()?.details.name.trim() || 'Your station');
      setHostName(readStationDetails().host.trim());
    };
    window.addEventListener(BROADCAST_EVENT, refresh);
    window.addEventListener(LIBRARY_EVENT, refresh);
    window.addEventListener(STATION_EVENT, refresh);
    refresh();
    return () => {
      window.removeEventListener(BROADCAST_EVENT, refresh);
      window.removeEventListener(LIBRARY_EVENT, refresh);
      window.removeEventListener(STATION_EVENT, refresh);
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
    if (!props.online || !props.live || props.status !== 'live') {
      setListeners(null);
      return;
    }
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
          else setListeners(null);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 3000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [selectedChannel?.id, relayKey, handle, props.live, props.online, props.status]);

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

  const online = props.online;
  const starting = props.status === 'starting';
  const reconnecting = props.live && props.status === 'reconnecting';
  // ON AIR only when this Studio is really broadcasting. Cached public phase never turns it on.
  const onAir = online && props.live && props.status === 'live';
  const practice = practiceMode({ online, broadcasting: props.live, starting, reconnecting });
  const team = selectTeamForChannel(teamState, selectedChannel?.id ?? null);
  const sessionOnAir = onAir;
  const onAirNameText = onAirLabel({ team, channelName: selectedChannel?.name || stationName, onAir: sessionOnAir });
  const ending = props.stopping || props.status === 'stopping';
  const phaseText = reconnecting ? 'Reconnecting…' : !online ? PRACTICE_LABEL : streamLabel(online, props.live, air.phase, props.status);
  const station = currentStation();
  const hasShow = Boolean(air.showId && station);
  const active = props.channels.filter((channel) => channel.title.trim() && channel.title !== 'Empty');
  const playing = active.find((channel) => channel.playing);
  const loaded = playing ?? active[0];
  const controller = currentControllerActivity();
  const board = readBoard();
  const account = readStudioAccount();
  const greetingName = hostName || account?.displayName?.trim() || account?.handle?.trim() || air.handle?.trim() || 'there';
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

  const stateLine = reconnecting
    ? 'Reconnecting… Your mix keeps playing on this computer.'
    : !online
      ? 'Practice, not live. Decks, mixer, FX, loops, cues, recording and sessions all work with no internet.'
      : onAir
        ? listeners === null
          ? "You're live."
          : `You're live, ${listeners} listening.`
        : starting
          ? 'Going live now…'
          : ending
            ? 'Ending the show…'
            : air.phase === 'day-closed'
              ? 'Your station is closed for today.'
              : "You're off air. Ready when you are.";
  const helperLine = !online
    ? GO_LIVE_OFFLINE_LINE
    : reconnecting
      ? 'Your show state is kept. The stream resumes when the relay is back.'
      : onAir
        ? 'Your show is going out now. Press End show when you are done.'
        : hasShow
          ? 'Press Go live. Your listeners hear you as soon as you are on air.'
          : 'Press Set up your show to add your show details once.';
  const timeOnAir = (onAir || reconnecting) && props.stationSince ? clockText(props.stationSince, now) : '';

  return (
    <div className="live-dash friendly-dash">
      <section className="fd-hero">
        <div className="fd-hero-top">
          <span className={`fd-pill ${onAir ? 'on' : props.status === 'error' ? 'err' : ''}`}><i />{phaseText}</span>
          <div className="fd-hero-tools">
            <button type="button" className="fd-more-btn fd-team-btn" onClick={() => setTeamOpen(true)} title="Invite your team, set deck holders and hand over a deck">
              Channel team
            </button>
            <button type="button" className="fd-more-btn" onClick={() => setMoreOpen(true)} title="Decks, co-hosts, station picture and broadcast details">
              More <span aria-hidden="true">⋯</span>
            </button>
          </div>
        </div>
        <h1>Hello, {greetingName}!</h1>
        <p className="fd-onair-line"><span>{onAir ? 'On air' : 'Channel'}</span><b>{onAirNameText}</b></p>
        <p className={`fd-state ${onAir ? 'on' : ''}`}>
          {onAir && <i className="fd-live-dot" aria-hidden="true" />}
          <span>{stateLine}</span>
          {timeOnAir && <em>{timeOnAir}</em>}
        </p>
        <div className="fd-hero-action">
          {!onAir && !reconnecting ? (
            <button
              type="button"
              className="fd-go"
              disabled={ending || !online || air.phase === 'day-closed'}
              title={!online ? GO_LIVE_OFFLINE_LINE : undefined}
              onClick={() => {
                if (!online) return;
                if (hasShow) setPickerOpen(true);
                else props.onOpenSetup();
              }}
            >
              {!online ? 'Go live' : hasShow ? 'Go live' : 'Set up your show'}
            </button>
          ) : (
            <button type="button" className="fd-go fd-go-stop" disabled={ending} onClick={props.onGoOffAir}>
              {ending ? 'Ending the show…' : reconnecting ? 'Reconnecting… End show' : 'End show'}
            </button>
          )}
          <p className="fd-help">{helperLine}</p>
        </div>
        {!online && <p className="fd-help practice-mode-line"><b>{PRACTICE_LABEL}.</b> {practice.statusLine}</p>}
        {props.error && <p className="fd-error" role="alert">{props.error}</p>}
        {air.phase === 'day-closed' && !props.error && (
          <p className="fd-error">Your station is closed for today. Open Setup to open it again.</p>
        )}
      </section>

      <section className="fd-card fd-show">
        <div className="fd-card-head">
          <h2>Your show</h2>
          <span>{selectedChannel ? selectedChannel.name : 'No channel yet'}</span>
        </div>
        <p className="fd-help">These two lines sit at the top of your station page while you talk.</p>
        <div className="fd-fields">
          <label>
            <span>Show title</span>
            <input value={bug.title} onChange={(event) => setBugField({ title: event.target.value })} placeholder="Show title" />
          </label>
          <label>
            <span>Line under it</span>
            <input value={bug.subtitle} onChange={(event) => setBugField({ subtitle: event.target.value })} placeholder="Now playing, a guest name, or a short hello" />
          </label>
        </div>
        <div className="fd-show-foot">
          <button type="button" className="fd-channel-btn" onClick={() => setPickerOpen(true)} title="Pick which channel goes live">
            <span>Channel</span>
            <b>{selectedChannel ? selectedChannel.name : 'Choose a channel'}</b>
            <em>{onAir ? 'Live now' : 'Change'}</em>
          </button>
          <div className="fd-share">
            <ShareLinks url={publicUrl} title={shownName} compact />
          </div>
        </div>
      </section>

      <section className="fd-card fd-room" aria-label="Listener chat">
        <div className="fd-card-head">
          <h2>Listener chat</h2>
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
            <p className="fd-empty">
              No messages yet. When listeners say hello on your station page, it shows here.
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
            placeholder="Say hello to your listeners"
            aria-label="Say hello to your listeners"
          />
          <button type="button" className="fd-send" disabled={!reply.trim()} onClick={sendReply}>Send</button>
        </div>
        {chatNotice && <p className="fd-help" role="status">{chatNotice}</p>}
      </section>

      {moreOpen && (
        <div className="fd-modal" role="dialog" aria-modal="true" aria-label="More options">
          <div className="fd-modal-card">
            <header className="fd-modal-head">
              <div>
                <h2>More options</h2>
                <p>Everything else for your show, in one place.</p>
              </div>
              <button type="button" className="fd-close" onClick={() => setMoreOpen(false)}>Close</button>
            </header>
            <div className="fd-modal-grid">
              <section className="fd-more-card fd-more-now">
                <h3>On the decks</h3>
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
                      <div className="ld-deck-top"><b>Deck {channel.id}</b><span>{channel.playing ? 'PLAYING' : channel.title && channel.title !== 'Empty' ? 'READY' : 'EMPTY'}</span></div>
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

              <section className="fd-more-card">
                <h3>Invite a co-host</h3>
                <p className="fd-help">Let someone you trust take the controls for a while, or send listeners the station link.</p>
                <button type="button" className="fd-soft-btn" onClick={() => { setMoreOpen(false); setCohostsOpen(true); }}>
                  Co-hosts &amp; invite links
                </button>
              </section>

              <section className="fd-more-card fd-more-team">
                <h3>Channel team</h3>
                <p className="fd-help">Invite your team, pick who holds Deck A and Deck B, and hand a deck over during a show.</p>
                <button type="button" className="fd-soft-btn" onClick={() => { setMoreOpen(false); setTeamOpen(true); }}>
                  Open channel team
                </button>
              </section>

              <section className="fd-more-card fd-more-visual">
                <h3>Picture on your station page</h3>
                <LiveVisualDock compact />
              </section>

              <section className="fd-more-card">
                <h3>Broadcast details</h3>
                <div className="fd-stats">
                  {online && (onAir || reconnecting) && (
                    <div><span>People listening</span><b>{onAir && listeners !== null ? listeners : '—'}</b></div>
                  )}
                  <div><span>Sound quality</span><b>{board.bitrate} kbps · {board.sampleRate === 48000 ? '48' : '44.1'} kHz</b></div>
                  <div><span>Sound comes from</span><b>{props.source === 'device' ? 'Controller or sound card' : 'Studio mix'}</b></div>
                  {(onAir || reconnecting) && <div><span>Live for</span><b className="mono">{timeOnAir || '—'}</b></div>}
                </div>
                {!props.error && starting && <p className="fd-help">Going live. Give it a moment.</p>}
                {!props.error && !onAir && !reconnecting && !starting && online && <p className="fd-help">Press Go live when you are ready.</p>}
                {!online && <p className="fd-help">{GO_LIVE_OFFLINE_LINE}</p>}
                {props.error && <p className="fd-error">{props.error}</p>}
              </section>
            </div>
          </div>
        </div>
      )}

      {cohostsOpen && (
        <div className="cohost-modal-backdrop" role="dialog" aria-modal="true" aria-label="Co-hosts">
          <div className="cohost-modal">
            <div className="cohost-modal-head">
              <span>Co-hosts &amp; invite links</span>
              <button type="button" className="btn btn-sm" onClick={() => setCohostsOpen(false)}>Close</button>
            </div>
            <CohostsPanel />
          </div>
        </div>
      )}

      {teamOpen && (
        <div className="tm-modal-backdrop" role="dialog" aria-modal="true" aria-label="Channel team">
          <div className="tm-modal">
            <div className="tm-modal-head">
              <span>Channel team</span>
              <button type="button" className="btn btn-sm" onClick={() => setTeamOpen(false)}>Close</button>
            </div>
            <div className="tm-modal-body">
              <ChannelTeamPanel stationId={selectedChannel?.id ?? null} channelName={selectedChannel?.name} />
            </div>
          </div>
        </div>
      )}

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

export function LiveScreen(props: LiveScreenProps) {
  const detectedOnline = useOnline();
  const online = props.online ?? detectedOnline;
  const producer = props.role === 'producer';
  const host = props.role === 'host';
  const tabs: { id: LiveTab; label: string }[] = producer
    ? [
        { id: 'onair', label: 'On air' },
        { id: 'host', label: 'Host desk' },
        { id: 'setup', label: 'Setup' },
      ]
    : host
      ? [
          { id: 'host', label: 'Host desk' },
          { id: 'join', label: 'Station' },
        ]
      : [{ id: 'join', label: 'Station' }];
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
            online={online}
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
          <div className="merged-scroll host-merged">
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
