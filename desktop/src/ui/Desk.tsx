import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DeckId, StudioEngine } from '../studioEngine';
import { Meter } from './Meter';
import { Waveform } from './Waveform';
import { VFader } from './Dock';

export type Track = { id: string; name: string; url: string };
type DeckState = { title: string; url: string | null; peaks: Float32Array | null; loading: boolean };

const DECKS: DeckId[] = ['A', 'B', 'C', 'D'];
const DECK_COLOR: Record<DeckId, string> = { A: '#2fa8ff', B: '#ff7a1a', C: '#3ddc84', D: '#b26bff' };
const EMPTY: DeckState = { title: 'Empty', url: null, peaks: null, loading: false };

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function stripExtension(name: string) {
  return name.replace(/\.[a-z0-9]{2,5}$/i, '');
}

export function useDesk(engine: StudioEngine, decksLive = true) {
  const [library, setLibrary] = useState<Track[]>([]);
  const [decks, setDecks] = useState<Record<DeckId, DeckState>>({ A: EMPTY, B: EMPTY, C: EMPTY, D: EMPTY });
  const [pitch, setPitch] = useState<Record<DeckId, number>>({ A: 1, B: 1, C: 1, D: 1 });
  const [gain, setGain] = useState({ C: 0, D: 0 });
  const [cross, setCross] = useState(0.5);
  const [master, setMaster] = useState(1);
  const [micOn, setMicOn] = useState(false);
  const [micGain, setMicGain] = useState(0.8);

  useEffect(() => {
    DECKS.forEach((deck) => engine.setPitch(deck, pitch[deck]));
  }, [engine, pitch]);

  useEffect(() => {
    if (!decksLive) {
      engine.muteDecks();
      return;
    }
    engine.enableDecks();
    engine.setCrossfader(cross);
    engine.setChannelGain('C', gain.C);
    engine.setChannelGain('D', gain.D);
  }, [engine, decksLive, cross, gain]);

  useEffect(() => {
    engine.setMaster(master);
  }, [engine, master]);

  const addFiles = useCallback((files: FileList | File[] | null) => {
    if (!files) return;
    const next = Array.from(files)
      .filter((file) => file.type.startsWith('audio/'))
      .map((file) => ({ id: `${file.name}-${file.size}`, name: file.name, url: URL.createObjectURL(file) }));
    setLibrary((current) => [...current, ...next.filter((track) => !current.some((item) => item.id === track.id))]);
  }, []);

  const loadDeck = useCallback(
    (deck: DeckId, track: Track) => {
      engine.load(deck, track.url);
      if (deck === 'C' || deck === 'D') {
        setGain((current) => ({ ...current, [deck]: 0.85 }));
      }
      setDecks((current) => ({ ...current, [deck]: { title: stripExtension(track.name), url: track.url, peaks: null, loading: true } }));
      engine
        .peaks(track.url)
        .then((peaks) => setDecks((current) => (current[deck].url === track.url ? { ...current, [deck]: { ...current[deck], peaks, loading: false } } : current)))
        .catch(() => setDecks((current) => (current[deck].url === track.url ? { ...current, [deck]: { ...current[deck], loading: false } } : current)));
    },
    [engine],
  );

  const eject = useCallback(
    (deck: DeckId) => {
      engine.unload(deck);
      setDecks((current) => ({ ...current, [deck]: EMPTY }));
    },
    [engine],
  );

  const armMic = useCallback(async () => {
    await engine.enableMic();
    engine.setMicGain(micGain);
    setMicOn(true);
  }, [engine, micGain]);

  const channels = useCallback(
    () =>
      DECKS.map((deck, index) => ({
        index: index + 1,
        title: decks[deck].title,
        playing: !engine.decks[deck].paused && Boolean(engine.decks[deck].src),
      })),
    [decks, engine],
  );

  return { library, addFiles, decks, loadDeck, eject, pitch, setPitch, gain, setGain, cross, setCross, master, setMaster, micOn, micGain, setMicGain, armMic, channels };
}

export type Desk = ReturnType<typeof useDesk>;

function DeckView({ id, engine, desk, compact }: { id: DeckId; engine: StudioEngine; desk: Desk; compact?: boolean }) {
  const state = desk.decks[id];
  const color = DECK_COLOR[id];
  const elapsed = useRef<HTMLSpanElement>(null);
  const remain = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let raf = 0;
    let last = false;
    const tick = () => {
      const pos = engine.position(id);
      if (elapsed.current) elapsed.current.textContent = clock(pos.time);
      if (remain.current) remain.current.textContent = pos.duration ? `-${clock(Math.max(0, pos.duration - pos.time))}` : '-0:00.0';
      if (pos.playing !== last) {
        last = pos.playing;
        setPlaying(pos.playing);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, id]);

  const progress = useCallback(() => {
    const pos = engine.position(id);
    return pos.duration ? pos.time / pos.duration : 0;
  }, [engine, id]);
  const duration = useCallback(() => engine.position(id).duration, [engine, id]);
  const loaded = Boolean(state.url);
  const pct = (desk.pitch[id] - 1) * 100;

  return (
    <div className={`deck ${compact ? 'deck-compact' : ''} ${playing ? 'deck-playing' : ''}`} style={{ ['--deck' as string]: color }}>
      <div className="deck-head">
        <span className="deck-badge">{id}</span>
        <div className="deck-meta">
          <div className="deck-title" title={state.title}>{state.loading ? 'Analyzing…' : state.title}</div>
          <div className="deck-sub">{loaded ? (playing ? 'PLAYING' : 'PAUSED') : 'EJECTED'}</div>
        </div>
        <div className="deck-time">
          <span ref={elapsed} className="deck-elapsed">0:00.0</span>
          <span ref={remain} className="deck-remain">-0:00.0</span>
        </div>
      </div>

      <div className="deck-body">
        <div className="deck-waves">
          <Waveform peaks={state.peaks} color={color} progress={progress} duration={duration} mode="scroll" emptyLabel={state.loading ? 'ANALYZING…' : 'DROP A TRACK FROM THE LIBRARY'} />
          {!compact && <Waveform peaks={state.peaks} color={color} progress={progress} duration={duration} mode="overview" onSeek={(f) => engine.seek(id, f)} emptyLabel="" />}
          <div className="transport">
            <button type="button" className="t-btn" disabled={!loaded} onClick={() => engine.cue(id)} title="Back to start">CUE</button>
            <button
              type="button"
              className={`t-btn t-play ${playing ? 't-on' : ''}`}
              disabled={!loaded}
              onClick={() => void engine.toggle(id)}
              title="Play / pause"
            >
              {playing ? '❚❚' : '▶'}
            </button>
            <button type="button" className="t-btn" disabled={!loaded} onClick={() => desk.eject(id)} title="Eject">⏏</button>
            <div className="pitch-readout">
              <span>PITCH</span>
              <b>{pct >= 0 ? '+' : ''}{pct.toFixed(1)}%</b>
            </div>
            <button type="button" className="t-btn t-mini" onClick={() => desk.setPitch((c) => ({ ...c, [id]: 1 }))} title="Reset pitch">0</button>
          </div>
        </div>
        <div className="deck-pitch">
          <VFader value={desk.pitch[id]} min={0.92} max={1.08} step={0.001} label={`Deck ${id} pitch`} onChange={(value) => desk.setPitch((c) => ({ ...c, [id]: value }))} />
        </div>
      </div>
    </div>
  );
}

function Strip({
  label,
  color,
  meter,
  children,
  foot,
}: {
  label: string;
  color: string;
  meter: () => number;
  children?: React.ReactNode;
  foot?: React.ReactNode;
}) {
  return (
    <div className="strip" style={{ ['--deck' as string]: color }}>
      <div className="strip-label">{label}</div>
      <div className="strip-body">
        <Meter read={meter} />
        {children}
      </div>
      <div className="strip-foot">{foot}</div>
    </div>
  );
}

export function MixerView({ engine, desk, showMaster }: { engine: StudioEngine; desk: Desk; showMaster?: boolean }) {
  return (
    <div className="mixer">
      <div className="mixer-title">MIXER</div>
      <div className="strips">
        <Strip label="CH 1" color={DECK_COLOR.A} meter={() => engine.level('A')} foot={<span className="strip-tag">XFADE</span>} />
        <Strip label="CH 2" color={DECK_COLOR.B} meter={() => engine.level('B')} foot={<span className="strip-tag">XFADE</span>} />
        {(['C', 'D'] as const).map((deck, i) => (
          <Strip
            key={deck}
            label={`CH ${i + 3}`}
            color={DECK_COLOR[deck]}
            meter={() => engine.level(deck)}
            foot={<span className="strip-val">{Math.round(desk.gain[deck] * 100)}</span>}
          >
            <VFader value={desk.gain[deck]} min={0} max={1} step={0.01} label={`Channel ${i + 3} level`} onChange={(value) => desk.setGain((c) => ({ ...c, [deck]: value }))} />
          </Strip>
        ))}
        <Strip
          label="MIC"
          color="#ff4d6d"
          meter={() => engine.level('MIC')}
          foot={
            <button
              type="button"
              className={`mic-btn ${desk.micOn ? 'mic-on' : ''}`}
              onClick={() => void desk.armMic()}
              title={desk.micOn ? 'Mic is armed' : 'Arm the microphone'}
            >
              {desk.micOn ? 'ARMED' : 'ARM'}
            </button>
          }
        >
          <VFader
            value={desk.micGain}
            min={0}
            max={1.5}
            step={0.01}
            label="Mic level"
            onChange={(value) => {
              desk.setMicGain(value);
              engine.setMicGain(value);
            }}
          />
        </Strip>
        <Strip label="MASTER" color="#e6e8eb" meter={() => engine.level('MASTER')} foot={showMaster ? <span className="strip-val">{Math.round(desk.master * 100)}</span> : <span className="strip-tag">OUT</span>}>
          {showMaster && <VFader value={desk.master} min={0} max={1.5} step={0.01} label="Master output" onChange={desk.setMaster} />}
        </Strip>
      </div>
      <div className="xfader">
        <span className="xf-a">A</span>
        <input
          className="hfader"
          type="range"
          aria-label="Crossfader"
          min={0}
          max={1}
          step={0.01}
          value={desk.cross}
          onChange={(event) => desk.setCross(Number(event.target.value))}
          onDoubleClick={() => desk.setCross(0.5)}
        />
        <span className="xf-b">B</span>
      </div>
    </div>
  );
}

export function DeckBoard({ engine, desk, showMaster }: { engine: StudioEngine; desk: Desk; showMaster?: boolean }) {
  return (
    <div className="desk">
      <div className="desk-main">
        <DeckView id="A" engine={engine} desk={desk} />
        <MixerView engine={engine} desk={desk} showMaster={showMaster} />
        <DeckView id="B" engine={engine} desk={desk} />
      </div>
      <div className="desk-aux">
        <DeckView id="C" engine={engine} desk={desk} compact />
        <DeckView id="D" engine={engine} desk={desk} compact />
      </div>
    </div>
  );
}

export function LibraryView({ desk, onQueue }: { desk: Desk; onQueue?: (track: Track) => void }) {
  const [query, setQuery] = useState('');
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => desk.library.filter((track) => track.name.toLowerCase().includes(query.toLowerCase())), [desk.library, query]);

  return (
    <div
      className={`library ${over ? 'library-over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        desk.addFiles(event.dataTransfer.files);
      }}
    >
      <div className="lib-toolbar">
        <input className="input lib-search" placeholder="Search collection" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button type="button" className="btn" onClick={() => input.current?.click()}>+ Add tracks</button>
        <input ref={input} type="file" accept="audio/*" multiple hidden onChange={(event) => { desk.addFiles(event.target.files); event.target.value = ''; }} />
        <span className="lib-count">{desk.library.length} tracks</span>
      </div>
      <div className="lib-head">
        <span className="c-num">#</span>
        <span className="c-title">Title</span>
        <span className="c-load">Load to deck</span>
      </div>
      <div className="lib-rows">
        {rows.length === 0 && (
          <div className="lib-empty">
            {desk.library.length === 0 ? 'Drop audio files here or use Add tracks. Your collection stays on this computer.' : 'Nothing matches that search.'}
          </div>
        )}
        {rows.map((track, index) => (
          <div key={track.id} className="lib-row">
            <span className="c-num">{index + 1}</span>
            <span className="c-title" title={track.name}>{stripExtension(track.name)}</span>
            <span className="c-load">
              {DECKS.map((deck) => (
                <button key={deck} type="button" className="load-btn" style={{ ['--deck' as string]: DECK_COLOR[deck] }} onClick={() => desk.loadDeck(deck, track)} title={`Load on deck ${deck}`}>
                  {deck}
                </button>
              ))}
              {onQueue && (
                <button type="button" className="load-btn load-queue" onClick={() => onQueue(track)} title="Add to the show set list">
                  + SET
                </button>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
