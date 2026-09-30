import React, { useEffect, useState } from 'react';
import HostShowPanel from '../HostShowPanel';
import { readShowBug, writeShowBug } from '../showBug';
import { Dock, DockTabs } from './Dock';
import { MicRack } from './MicRack';
import type { AirChannel } from './ProductionScreen';
import { ShowTicker } from './ShowTicker';
import { StationPanel } from './StationPanel';

type Props = {
  channels: AirChannel[];
  playlist: { id: string; title: string }[];
  addTitle: (title: string) => void;
  moveTrack: (index: number, direction: -1 | 1) => void;
  removeTrack: (id: string) => void;
  separateDj: boolean;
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

export function HostScreen(props: Props) {
  const [bug, setBug] = useState(readShowBug);
  const [titleDraft, setTitleDraft] = useState('');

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

  const setList = (
    <div className="stack">
      <div className="row">
        <input className="input grow" value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && add()} placeholder="Add a song title to the set list" />
        <button type="button" className="btn" onClick={add}>Add</button>
      </div>
      <ol className="rows numbered">
        {props.playlist.length === 0 && <li className="row-empty">The set list is what listeners see. Add titles here, or queue from the DJ desk when that team is on.</li>}
        {props.playlist.map((track, index) => (
          <li key={track.id} className="row-item">
            <span className="num mono">{index + 1}</span>
            <span className="grow">{track.title}</span>
            <button type="button" className="icon-btn" onClick={() => props.moveTrack(index, -1)} title="Move up">↑</button>
            <button type="button" className="icon-btn" onClick={() => props.moveTrack(index, 1)} title="Move down">↓</button>
            <button type="button" className="icon-btn danger" onClick={() => props.removeTrack(track.id)} title="Remove">✕</button>
          </li>
        ))}
      </ol>
    </div>
  );

  return (
    <div className="prod host-layout">
      <div className="prod-side">
        <Dock title="Microphones">
          <MicRack desk="host" teams={['host', 'cohost']} pickTeam />
        </Dock>
        <Dock title={props.separateDj ? 'DJ mix is linked' : 'On the air'}>
          <div className="now-grid">
            {props.channels.map((channel) => (
              <div key={channel.id} className={`now-card ${channel.playing ? 'now-on' : ''}`}>
                <div className="now-top"><b>DECK {channel.id}</b><span>{channel.playing ? 'PLAYING' : 'STOPPED'}</span></div>
                <strong>{channel.title}</strong>
                <div className="now-meta">
                  <span className="mono">{channel.bpm}</span>
                  <span>{channel.key}</span>
                  <span className="mono">{channel.elapsed}</span>
                </div>
              </div>
            ))}
          </div>
        </Dock>
      </div>
      <div className="prod-main">
        <Dock title="Station">
          <StationPanel
            extended={props.extended}
            teamDj={props.teamDj}
            teamVideo={props.teamVideo}
            teamProduction={props.teamProduction}
            teamBroadcast={props.teamBroadcast}
            teamDigital={props.teamDigital}
            teamProducer={props.teamProducer}
            setTeamDj={props.setTeamDj}
            setTeamVideo={props.setTeamVideo}
            setTeamProduction={props.setTeamProduction}
            setTeamBroadcast={props.setTeamBroadcast}
            setTeamDigital={props.setTeamDigital}
            setTeamProducer={props.setTeamProducer}
          />
        </Dock>
        <Dock title="On the air">
          <div className="stack">
            <p className="hint">The host sets the title and the line under it. A short line stays put. A long line scrolls like a news ticker. Video shows this on the program.</p>
            <label className="field">
              <span>Title</span>
              <input className="input" value={bug.title} onChange={(event) => setBugField({ title: event.target.value })} />
            </label>
            <label className="field">
              <span>Subtitle</span>
              <input className="input" value={bug.subtitle} onChange={(event) => setBugField({ subtitle: event.target.value })} placeholder="Now playing, a guest name, or a long news line" />
            </label>
            <div className="bug-preview">
              <strong>{bug.title || 'Untitled'}</strong>
              <ShowTicker text={bug.subtitle} />
            </div>
          </div>
        </Dock>
        <DockTabs
          tabs={[
            { id: 'show', label: 'Calls and polls', content: <HostShowPanel /> },
            { id: 'set', label: 'Set list', badge: props.playlist.length, content: setList },
          ]}
        />
      </div>
    </div>
  );
}
