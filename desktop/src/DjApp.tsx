import React, { useEffect, useMemo, useState } from 'react';
import { StudioEngine } from './studioEngine';

type Track = { id: string; name: string; url: string };

export default function DjApp() {
  const engine = useMemo(() => new StudioEngine(), []);
  const [library, setLibrary] = useState<Track[]>([]);
  const [names, setNames] = useState({ A: 'Empty', B: 'Empty', C: 'Empty', D: 'Empty' });
  const [cross, setCross] = useState(0.5);
  const [pitch, setPitch] = useState({ A: 1, B: 1, C: 1, D: 1 });
  const [gain, setGain] = useState({ C: 0, D: 0 });
  const [playing, setPlaying] = useState({ A: false, B: false, C: false, D: false });
  const [master, setMaster] = useState(1);
  const [micOn, setMicOn] = useState(false);
  const [micGain, setMicGain] = useState(0.8);
  const [controllers, setControllers] = useState<string[]>([]);

  useEffect(() => {
    void window.freqStream?.getDevices().then((snap) => {
      setControllers(snap.detected.map((item) => item.profile.name));
    });
  }, []);

  useEffect(() => {
    engine.setCrossfader(cross);
  }, [cross, engine]);

  useEffect(() => {
    (['A', 'B', 'C', 'D'] as const).forEach((deck) => engine.setPitch(deck, pitch[deck]));
  }, [engine, pitch]);

  useEffect(() => {
    engine.setMaster(master);
  }, [engine, master]);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const next = Array.from(files)
      .filter((file) => file.type.startsWith('audio/'))
      .map((file) => ({ id: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file) }));
    setLibrary((current) => [...current, ...next]);
  };

  const loadDeck = (deck: 'A' | 'B' | 'C' | 'D', track: Track) => {
    engine.load(deck, track.url);
    if (deck === 'C' || deck === 'D') {
      setGain((current) => ({ ...current, [deck]: 0.85 }));
      engine.setChannelGain(deck, 0.85);
    }
    setNames((current) => ({ ...current, [deck]: track.name }));
  };

  const toggleDeck = async (deck: 'A' | 'B' | 'C' | 'D') => {
    await engine.toggle(deck);
    setPlaying((current) => ({ ...current, [deck]: !engine.decks[deck].paused }));
  };

  return (
    <div className="app">
      <header>
        <h1>FREQ DJ Studio</h1>
        <p>Mix on four decks and send the master out of this computer. The host captures that master in FREQ Studio and rides the DJ level.</p>
      </header>

      <div className="grid two">
        <section className="panel">
          <h2>Music library</h2>
          <input type="file" accept="audio/*" multiple onChange={(event) => addFiles(event.target.files)} />
          <ul className="list">
            {library.length === 0 && <li>Add tracks from this computer.</li>}
            {library.map((track) => (
              <li key={track.id}>
                {track.name}{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('A', track)}>A</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('B', track)}>B</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('C', track)}>C</button>{' '}
                <button type="button" className="btn btn-ghost" onClick={() => loadDeck('D', track)}>D</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2>Decks</h2>
          <p>A and B ride the crossfader. C and D are the extra channels.</p>
          <div className="grid four">
            {(['A', 'B', 'C', 'D'] as const).map((deck) => (
              <div key={deck}>
                <strong>Deck {deck} {playing[deck] ? '· playing' : ''}</strong>
                <div className="mono">{names[deck]}</div>
                <button type="button" className="btn btn-primary" onClick={() => toggleDeck(deck)}>Play / Pause</button>
                <label>Pitch {pitch[deck].toFixed(2)}</label>
                <input
                  type="range"
                  min={0.92}
                  max={1.08}
                  step={0.001}
                  value={pitch[deck]}
                  onChange={(event) => setPitch((current) => ({ ...current, [deck]: Number(event.target.value) }))}
                />
                {(deck === 'C' || deck === 'D') && (
                  <>
                    <label>Level {gain[deck].toFixed(2)}</label>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={gain[deck]}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        setGain((current) => ({ ...current, [deck]: value }));
                        engine.setChannelGain(deck, value);
                      }}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
          <label>Crossfader A — B</label>
          <input type="range" min={0} max={1} step={0.01} value={cross} onChange={(event) => setCross(Number(event.target.value))} />
          <label>Master output {Math.round(master * 100)}%</label>
          <input type="range" min={0} max={1.5} step={0.01} value={master} onChange={(event) => setMaster(Number(event.target.value))} />
          <div className="row" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await engine.enableMic();
                engine.setMicGain(micGain);
                setMicOn(true);
              }}
            >
              {micOn ? 'Mic armed' : 'Add mic'}
            </button>
            <label>Mic level</label>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={micGain}
              onChange={(event) => {
                const value = Number(event.target.value);
                setMicGain(value);
                engine.setMicGain(value);
              }}
            />
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Controller</h2>
        <p>{controllers.length ? `Connected: ${controllers.join(', ')}` : 'Plug in a controller such as the DDJ-RB. The master from this app, or from Serato or Rekordbox, is what the host captures.'}</p>
      </section>
    </div>
  );
}
