import React, { useEffect, useState } from 'react';
import HostShowPanel from '../HostShowPanel';
import { readShowBug, subscribeShowBug, writeShowBug } from '../showBug';
import { MicRack } from './MicRack';
import type { AirChannel } from './ProductionScreen';
import { ShowTicker } from './ShowTicker';
import { StationPanel } from './StationPanel';
import { readStationDetails, STATION_EVENT } from '../stationDetails';
import { readBroadcast } from '../broadcastSession';
import { readStudioAccount } from '../liveCatalog';

type Props = {
  channels: AirChannel[];
  playlist: { id: string; title: string }[];
  addTitle: (title: string) => void;
  moveTrack: (index: number, direction: -1 | 1) => void;
  removeTrack: (id: string) => void;
  separateDj: boolean;
  extended: boolean;
};

/** Host desk: warm, plain cards. One job per card. Nothing here is jargon. */
export function HostScreen(props: Props) {
  const [bug, setBug] = useState(readShowBug);
  const [titleDraft, setTitleDraft] = useState('');
  const [hostName, setHostName] = useState(() => readStationDetails().host.trim());

  useEffect(() => subscribeShowBug(setBug), []);

  useEffect(() => {
    const refresh = () => setHostName(readStationDetails().host.trim());
    window.addEventListener(STATION_EVENT, refresh);
    refresh();
    return () => window.removeEventListener(STATION_EVENT, refresh);
  }, []);

  useEffect(() => {
    writeShowBug(readShowBug());
  }, []);

  const setBugField = (patch: Partial<{ title: string; subtitle: string }>) => {
    const next = { ...bug, ...patch };
    setBug(next);
    writeShowBug(next);
  };

  const add = () => {
    const title = titleDraft.trim();
    if (!title) return;
    props.addTitle(title);
    setTitleDraft('');
  };

  const account = readStudioAccount();
  const greetingName = hostName || account?.displayName?.trim() || account?.handle?.trim() || readBroadcast().handle?.trim() || 'there';

  return (
    <div className="prod host-layout hostify">
      <div className="hostify-main">
        <header className="hostify-head">
          <span className="hostify-kicker">Host desk</span>
          <h1>Hello, {greetingName}!</h1>
          <p>Three simple jobs: talk, keep the set list tidy, and answer callers. Take them one at a time.</p>
        </header>

        <section className="hostify-card hostify-show">
          <div className="hostify-card-head">
            <h2>What listeners see</h2>
            <span>Top of your station page</span>
          </div>
          <p className="hostify-help">Two short lines: the show title and a line under it. A long line scrolls like a ticker.</p>
          <div className="hostify-fields">
            <label>
              <span>Show title</span>
              <input value={bug.title} onChange={(event) => setBugField({ title: event.target.value })} placeholder="Show title" />
            </label>
            <label>
              <span>Line under it</span>
              <input value={bug.subtitle} onChange={(event) => setBugField({ subtitle: event.target.value })} placeholder="Now playing, a guest name, or a short hello" />
            </label>
          </div>
          <div className="bug-preview">
            <strong>{bug.title || 'Your show title'}</strong>
            <ShowTicker text={bug.subtitle || 'Your line under it shows here.'} />
          </div>
        </section>

        <section className="hostify-card hostify-set">
          <div className="hostify-card-head">
            <h2>Set list</h2>
            <span>{props.playlist.length} {props.playlist.length === 1 ? 'song' : 'songs'}</span>
          </div>
          <p className="hostify-help">Songs you plan to play. Listeners can see this list, so keep it in the order you want.</p>
          <div className="hostify-add">
            <input
              value={titleDraft}
              onChange={(event) => setTitleDraft(event.target.value)}
              onKeyDown={(event) => event.key === 'Enter' && add()}
              placeholder="Add a song title"
              aria-label="Song title"
            />
            <button type="button" className="hostify-add-btn" disabled={!titleDraft.trim()} onClick={add}>Add song</button>
          </div>
          <ol className="rows numbered hostify-list">
            {props.playlist.length === 0 && (
              <li className="row-empty">No songs yet. Add the first one above. You can also queue songs from the DJ desk when that desk is open.</li>
            )}
            {props.playlist.map((track, index) => (
              <li key={track.id} className="row-item">
                <span className="num mono">{index + 1}</span>
                <span className="grow">{track.title}</span>
                <button type="button" className="hostify-icon" disabled={index === 0} onClick={() => props.moveTrack(index, -1)} title="Move up" aria-label={`Move ${track.title} up`}>↑</button>
                <button type="button" className="hostify-icon" disabled={index === props.playlist.length - 1} onClick={() => props.moveTrack(index, 1)} title="Move down" aria-label={`Move ${track.title} down`}>↓</button>
                <button type="button" className="hostify-icon danger" onClick={() => props.removeTrack(track.id)} title="Remove" aria-label={`Remove ${track.title}`}>✕</button>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <aside className="hostify-side">
        <section className="hostify-card hostify-mic">
          <div className="hostify-card-head"><h2>Your microphone</h2></div>
          <MicRack desk="host" teams={['host', 'cohost']} pickTeam />
        </section>

        <section className="hostify-card hostify-decks">
          <div className="hostify-card-head">
            <h2>On the decks</h2>
            <span>{props.separateDj ? 'DJ desk is linked' : 'What is playing now'}</span>
          </div>
          <div className="now-grid">
            {props.channels.length === 0 && <p className="hostify-help">No decks are open.</p>}
            {props.channels.map((channel) => (
              <div key={channel.id} className={`now-card ${channel.playing ? 'now-on' : ''}`}>
                <div className="now-top"><b>Deck {channel.id}</b><span>{channel.playing ? 'Playing' : channel.title && channel.title !== 'Empty' ? 'Ready' : 'Empty'}</span></div>
                <strong>{channel.title || 'Empty'}</strong>
                <div className="now-meta">
                  <span className="mono">{channel.bpm || '—'}</span>
                  <span>{channel.key || '—'}</span>
                  <span className="mono">{channel.elapsed || '0:00'}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="hostify-card hostify-calls">
          <div className="hostify-card-head"><h2>Callers, polls and requests</h2></div>
          <div className="hostify-scroll">
            <HostShowPanel />
          </div>
        </section>

        <details className="hostify-card hostify-page">
          <summary>Station page details</summary>
          <div className="hostify-scroll">
            <StationPanel extended={props.extended} />
          </div>
        </details>
      </aside>
    </div>
  );
}
