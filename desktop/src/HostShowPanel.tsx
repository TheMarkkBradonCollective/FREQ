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
  showSetList: true,
  showVoice: true,
  showPoll: true,
  library: [],
  channels: [1, 2, 3, 4].map((index) => ({ index, title: 'Empty', playing: false })),
  playlist: [],
  requests: [],
};

export default function HostShowPanel() {
  const [show, setShow] = useState<PublicLiveShow>(blankShow);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState('');
  const [question, setQuestion] = useState('What should we play next?');
  const [choices, setChoices] = useState('House\nDisco\nHip-hop');
  const [cooldownSec, setCooldownSec] = useState(60);
  const [queueMaxSec, setQueueMaxSec] = useState(180);

  const refresh = () => {
    const liveState = window.freqStream?.liveState;
    if (!liveState) {
      setReady(false);
      return;
    }
    void liveState()
      .then((next) => {
        setShow(next);
        setReady(true);
      })
      .catch(() => setReady(false));
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => clearInterval(timer);
  }, []);

  const act = async (action: Record<string, unknown>) => {
    if (!window.freqStream?.liveAction) {
      setNote('Calls and polls work in the FREQ Studio desktop app.');
      return;
    }
    try {
      const result = await window.freqStream.liveAction(action);
      if (!result) {
        setNote('Calls and polls work in the FREQ Studio desktop app.');
        return;
      }
      if (result.show) setShow(result.show);
      setNote(result.error ?? '');
    } catch {
      setNote('Could not reach the show controls. Try again.');
    }
  };

  const votes = show.poll?.options.reduce((sum, option) => sum + option.votes, 0) ?? 0;
  const lines = choices.split('\n').map((line) => line.trim()).filter(Boolean);

  return (
    <div className="show">
      {note && <div className="notice notice-error" role="alert">{note}</div>}
      {!ready && (
        <p className="hint">Calls, polls and song requests work in the FREQ Studio desktop app. Open this tab there to run them.</p>
      )}

      <div className="sec">
        <div className="sec-head">
          <h3>Callers</h3>
          <button type="button" className={show.linesOpen ? 'btn btn-stop' : 'btn btn-go'} onClick={() => act({ type: 'setLinesOpen', open: !show.linesOpen })}>
            {show.linesOpen ? 'Close the phone line' : 'Open the phone line'}
          </button>
        </div>
        <p className="hint">When the phone line is open, listeners can ask to talk on air. Say yes to one at a time, or say no.</p>
        <div className="row">
          <label className="inline">
            Wait between calls
            <input className="input num" type="number" min={10} value={cooldownSec} onChange={(event) => setCooldownSec(Number(event.target.value))} />
            <em>seconds</em>
          </label>
          <label className="inline">
            Longest wait
            <input className="input num" type="number" min={30} value={queueMaxSec} onChange={(event) => setQueueMaxSec(Number(event.target.value))} />
            <em>seconds</em>
          </label>
          <button type="button" className="btn" onClick={() => act({ type: 'setTimings', cooldownSec, queueMaxSec })}>Save</button>
        </div>
        <ul className="rows">
          {show.callers.length === 0 && <li className="row-empty">No one is waiting. Open the phone line when you are ready for callers.</li>}
          {show.callers.map((caller) => (
            <li key={caller.id} className="row-item">
              <span className={`dot ${caller.status === 'live' ? 'dot-live' : 'dot-wait'}`} />
              <span className="grow">{caller.name}</span>
              <span className="dim mono">{caller.status === 'live' ? 'On air' : `${caller.waitingSec}s`}</span>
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
          {show.poll && <span className="pill">{show.poll.phase === 'running' ? 'Voting open' : show.poll.phase === 'paused' ? 'Voting paused' : 'Voting closed'} · {votes} {votes === 1 ? 'vote' : 'votes'}</span>}
        </div>
        <p className="hint">Write a question and at least two choices. Start poll lets listeners vote. You can pause, stop, or show it again.</p>
        <input className="input" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Question" aria-label="Poll question" />
        <textarea className="input" value={choices} onChange={(event) => setChoices(event.target.value)} rows={3} placeholder="One choice per line" aria-label="Poll choices" />
        <div className="row">
          <button type="button" className="btn btn-go" disabled={!question.trim() || lines.length < 2} onClick={() => act({ type: 'startPoll', question: question.trim(), options: lines })}>Start poll</button>
          <button type="button" className="btn" disabled={!show.poll || show.poll.phase !== 'running'} onClick={() => act({ type: 'pausePoll' })}>Pause</button>
          <button type="button" className="btn" disabled={!show.poll || show.poll.phase === 'stopped'} onClick={() => act({ type: 'stopPoll' })}>Stop</button>
          <button type="button" className="btn" disabled={!show.poll} onClick={() => act({ type: 'bringBackPoll', allowChange: true })}>Show again, votes can change</button>
          <button type="button" className="btn" disabled={!show.poll} onClick={() => act({ type: 'bringBackPoll', allowChange: false })}>Show again, votes locked</button>
        </div>
        {!show.poll && <p className="hint">No poll yet. Start one above and the live results show here.</p>}
        {show.poll && (
          <div className="poll-bars">
            <p className="hint">{show.poll.question}</p>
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
          <h3>Song requests</h3>
        </div>
        <p className="hint">Turn requests on in your station page details so listeners can ask for a song. Clear removes a request when you have played it.</p>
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
