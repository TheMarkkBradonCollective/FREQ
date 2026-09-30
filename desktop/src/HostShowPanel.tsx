import React, { useEffect, useState } from 'react';
import type { PublicLiveShow } from '../../shared/liveShow';

const blankShow: PublicLiveShow = {
  linesOpen: false,
  cooldownSec: 60,
  queueMaxSec: 180,
  callers: [],
  you: null,
  poll: null,
  showLibrary: false,
  requestsOpen: false,
  display: 'both',
  library: [],
  channels: [1, 2, 3, 4].map((index) => ({ index, title: 'Empty', playing: false })),
  playlist: [],
  requests: [],
};

export default function HostShowPanel() {
  const [show, setShow] = useState<PublicLiveShow>(blankShow);
  const [note, setNote] = useState('');
  const [question, setQuestion] = useState('What should we play next?');
  const [choices, setChoices] = useState('House\nDisco\nHip-hop');
  const [cooldownSec, setCooldownSec] = useState(60);
  const [queueMaxSec, setQueueMaxSec] = useState(180);

  const refresh = () => {
    void window.freqStream?.liveState?.().then(setShow);
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, []);

  const act = async (action: Record<string, unknown>) => {
    const result = await window.freqStream?.liveAction?.(action);
    if (result?.show) setShow(result.show);
    setNote(result?.error ?? '');
  };

  const votes = show.poll?.options.reduce((sum, option) => sum + option.votes, 0) ?? 0;

  return (
    <div className="show">
      {note && <div className="notice notice-error">{note}</div>}

      <div className="sec">
        <div className="sec-head">
          <h3>Voice lines</h3>
          <button type="button" className={show.linesOpen ? 'btn btn-stop' : 'btn btn-go'} onClick={() => act({ type: 'setLinesOpen', open: !show.linesOpen })}>
            {show.linesOpen ? 'Close lines' : 'Open lines'}
          </button>
        </div>
        <div className="row">
          <label className="inline">
            Cooldown
            <input className="input num" type="number" value={cooldownSec} onChange={(event) => setCooldownSec(Number(event.target.value))} />
            <em>sec</em>
          </label>
          <label className="inline">
            Queue limit
            <input className="input num" type="number" value={queueMaxSec} onChange={(event) => setQueueMaxSec(Number(event.target.value))} />
            <em>sec</em>
          </label>
          <button type="button" className="btn" onClick={() => act({ type: 'setTimings', cooldownSec, queueMaxSec })}>Apply</button>
        </div>
        <ul className="rows">
          {show.callers.length === 0 && <li className="row-empty">No one is waiting.</li>}
          {show.callers.map((caller) => (
            <li key={caller.id} className="row-item">
              <span className={`dot ${caller.status === 'live' ? 'dot-live' : 'dot-wait'}`} />
              <span className="grow">{caller.name}</span>
              <span className="dim mono">{caller.status === 'live' ? 'ON AIR' : `${caller.waitingSec}s`}</span>
              {caller.status === 'queued' && (
                <>
                  <button type="button" className="btn btn-go btn-sm" onClick={() => act({ type: 'answer', id: caller.id })}>Answer</button>
                  <button type="button" className="btn btn-stop btn-sm" onClick={() => act({ type: 'decline', id: caller.id })}>Decline</button>
                </>
              )}
              {caller.status === 'live' && (
                <button type="button" className="btn btn-stop btn-sm" onClick={() => act({ type: 'hangup', id: caller.id })}>Hang up</button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="sec">
        <div className="sec-head">
          <h3>Poll</h3>
          {show.poll && <span className="pill">{show.poll.phase.toUpperCase()} · {votes} votes</span>}
        </div>
        <input className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Question" />
        <textarea className="input" value={choices} onChange={(event) => setChoices(event.target.value)} rows={3} placeholder="One choice per line" />
        <div className="row">
          <button type="button" className="btn btn-go" onClick={() => act({ type: 'startPoll', question, options: choices.split('\n') })}>Start</button>
          <button type="button" className="btn" onClick={() => act({ type: 'pausePoll' })}>Pause</button>
          <button type="button" className="btn" onClick={() => act({ type: 'stopPoll' })}>Stop</button>
          <button type="button" className="btn" onClick={() => act({ type: 'bringBackPoll', allowChange: true })}>Reopen (can change)</button>
          <button type="button" className="btn" onClick={() => act({ type: 'bringBackPoll', allowChange: false })}>Reopen (locked)</button>
        </div>
        {show.poll && (
          <div className="poll-bars">
            {show.poll.options.map((option) => (
              <div key={option.id} className="poll-bar">
                <div className="poll-fill" style={{ width: `${votes ? (option.votes / votes) * 100 : 0}%` }} />
                <span>{option.label}</span>
                <b className="mono">{option.votes}</b>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="sec">
        <div className="sec-head">
          <h3>Games</h3>
        </div>
        <p className="hint">No games on this show yet. When games are added, the host starts and closes them here.</p>
      </div>

      <div className="sec">
        <div className="sec-head">
          <h3>What listeners see</h3>
        </div>
        <div className="row">
          <button type="button" className={`btn ${show.showLibrary ? 'btn-on' : ''}`} onClick={() => act({ type: 'setVisibility', showLibrary: !show.showLibrary, requestsOpen: show.requestsOpen, display: show.display })}>
            {show.showLibrary ? 'Library visible' : 'Show library'}
          </button>
          <button type="button" className={`btn ${show.requestsOpen ? 'btn-on' : ''}`} onClick={() => act({ type: 'setVisibility', showLibrary: show.showLibrary, requestsOpen: !show.requestsOpen, display: show.display })}>
            {show.requestsOpen ? 'Requests open' : 'Open requests'}
          </button>
          <select
            className="input select"
            value={show.display}
            onChange={(event) => act({ type: 'setVisibility', showLibrary: show.showLibrary, requestsOpen: show.requestsOpen, display: event.target.value })}
          >
            <option value="next">Next song only</option>
            <option value="both">Now playing and next</option>
            <option value="channels">All 4 channels</option>
          </select>
        </div>
        <ul className="rows">
          {show.requests.length === 0 && <li className="row-empty">No song requests yet.</li>}
          {show.requests.map((request) => (
            <li key={request.id} className="row-item">
              <span className="grow"><b>{request.name}</b> <span className="dim">wants</span> {request.title}</span>
              <button type="button" className="btn btn-sm" onClick={() => act({ type: 'dismissRequest', id: request.id })}>Clear</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
