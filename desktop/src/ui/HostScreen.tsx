import React, { useState } from 'react';
import HostShowPanel from '../HostShowPanel';
import { activateExtended, deactivateExtended } from '../license/extended';
import { Dock, DockTabs, Switch } from './Dock';
import type { AirChannel } from './ProductionScreen';

type Props = {
  extended: boolean;
  onExtended: (on: boolean) => void;
  teamDj: boolean;
  teamVideo: boolean;
  teamProduction: boolean;
  setTeamDj: (on: boolean) => void;
  setTeamVideo: (on: boolean) => void;
  setTeamProduction: (on: boolean) => void;
  channels: AirChannel[];
  playlist: { id: string; title: string }[];
  addTitle: (title: string) => void;
  moveTrack: (index: number, direction: -1 | 1) => void;
  removeTrack: (id: string) => void;
  separateDj: boolean;
};

export function HostScreen(props: Props) {
  const [keyDraft, setKeyDraft] = useState('');
  const [keyError, setKeyError] = useState('');
  const [titleDraft, setTitleDraft] = useState('');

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
        <Dock title="Teams">
          {!props.extended ? (
            <div className="stack">
              <p className="hint">DJ, Video, and Production desks stay off until an extended key is active. This window stays the host: show, set list, and go-live.</p>
              <label className="field">
                <span>Extended key</span>
                <input className="input" value={keyDraft} onChange={(event) => setKeyDraft(event.target.value)} placeholder="FREQ-EXT-••••" spellCheck={false} />
              </label>
              {keyError && <div className="notice">{keyError}</div>}
              <button
                type="button"
                className="btn btn-go"
                onClick={() => {
                  if (!activateExtended(keyDraft)) {
                    setKeyError('Use a key like FREQ-EXT-DEMO.');
                    return;
                  }
                  setKeyError('');
                  props.onExtended(true);
                }}
              >
                Activate extended
              </button>
            </div>
          ) : (
            <div className="stack">
              <p className="hint">These switches open desks in this host window. Separate teams can also run FREQ DJ Studio, FREQ Video Studio, and FREQ Production.</p>
              <Switch checked={props.teamDj} onChange={props.setTeamDj} label="DJ" />
              <Switch checked={props.teamVideo} onChange={props.setTeamVideo} label="Video team" />
              <Switch checked={props.teamProduction} onChange={props.setTeamProduction} label="Production" />
              <button type="button" className="btn" onClick={() => { deactivateExtended(); props.onExtended(false); }}>Deactivate extended</button>
            </div>
          )}
        </Dock>
        <Dock title={props.separateDj ? 'DJ is on another computer' : 'On the air'}>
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
        <DockTabs
          tabs={[
            { id: 'show', label: 'Show', content: <HostShowPanel /> },
            { id: 'set', label: 'Set list', badge: props.playlist.length, content: setList },
          ]}
        />
      </div>
    </div>
  );
}
