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

  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2>Show controls</h2>
      <p>Listeners on your WiFi link share this show: lines, polls, requests, the library, and the set list.</p>
      {note && <p className="status-error">{note}</p>}

      <h2>Voice lines</h2>
      <p>Open the lines, answer someone to put their mic on the air, decline, or hang up. Joining, a decline, a hang up, or sitting in the queue too long starts their cooldown.</p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => act({ type: 'setLinesOpen', open: !show.linesOpen })}>
          {show.linesOpen ? 'Close lines' : 'Open lines'}
        </button>
        <label>Cooldown sec</label>
        <input type="number" value={cooldownSec} onChange={(event) => setCooldownSec(Number(event.target.value))} />
        <label>Queue limit sec</label>
        <input type="number" value={queueMaxSec} onChange={(event) => setQueueMaxSec(Number(event.target.value))} />
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'setTimings', cooldownSec, queueMaxSec })}>
          Save timings
        </button>
      </div>
      <ul className="list">
        {show.callers.length === 0 && <li>No one is waiting.</li>}
        {show.callers.map((caller) => (
          <li key={caller.id}>
            {caller.name} · {caller.status} · {caller.waitingSec}s{' '}
            {caller.status === 'queued' && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => act({ type: 'answer', id: caller.id })}>Answer</button>{' '}
                <button type="button" className="btn btn-danger" onClick={() => act({ type: 'decline', id: caller.id })}>Decline</button>
              </>
            )}
            {caller.status === 'live' && (
              <button type="button" className="btn btn-danger" onClick={() => act({ type: 'hangup', id: caller.id })}>Hang up</button>
            )}
          </li>
        ))}
      </ul>

      <h2>Poll</h2>
      <label>Question</label>
      <input value={question} onChange={(event) => setQuestion(event.target.value)} />
      <label>Choices, one per line</label>
      <textarea value={choices} onChange={(event) => setChoices(event.target.value)} rows={3} />
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={() => act({ type: 'startPoll', question, options: choices.split('\n') })}>Start</button>
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'pausePoll' })}>Pause</button>
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'stopPoll' })}>Stop</button>
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'bringBackPoll', allowChange: true })}>Bring back, let them change</button>
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'bringBackPoll', allowChange: false })}>Bring back, keep answers</button>
      </div>
      {show.poll && (
        <p className="mono">
          {show.poll.phase}: {show.poll.question}
          {show.poll.options.map((option) => ` · ${option.label} ${option.votes}`).join('')}
        </p>
      )}

      <h2>What listeners see</h2>
      <div className="row">
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'setVisibility', showLibrary: !show.showLibrary, requestsOpen: show.requestsOpen, display: show.display })}>
          {show.showLibrary ? 'Library visible' : 'Show library'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'setVisibility', showLibrary: show.showLibrary, requestsOpen: !show.requestsOpen, display: show.display })}>
          {show.requestsOpen ? 'Requests open' : 'Open requests'}
        </button>
        <select
          value={show.display}
          onChange={(event) => act({ type: 'setVisibility', showLibrary: show.showLibrary, requestsOpen: show.requestsOpen, display: event.target.value })}
        >
          <option value="next">Next song only</option>
          <option value="both">Now playing and next</option>
          <option value="channels">All 4 channels</option>
        </select>
      </div>
      <ul className="list">
        {show.requests.length === 0 && <li>No requests yet.</li>}
        {show.requests.map((request) => (
          <li key={request.id}>
            {request.name} wants {request.title}{' '}
            <button type="button" className="btn btn-ghost" onClick={() => act({ type: 'dismissRequest', id: request.id })}>Clear</button>
          </li>
        ))}
      </ul>
      <h2>On the air</h2>
      <ul className="list">
        {show.channels.map((channel) => (
          <li key={channel.index}>
            Channel {channel.index}: {channel.title}{channel.playing ? ' · playing' : ''}
          </li>
        ))}
      </ul>
      <h2>Set list</h2>
      <ol className="list">
        {show.playlist.length === 0 && <li>Queue is empty. Add tracks from the library.</li>}
        {show.playlist.map((track) => (
          <li key={track.id}>{track.title}</li>
        ))}
      </ol>
    </section>
  );
}
