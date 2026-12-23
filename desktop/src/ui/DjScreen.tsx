import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { UseMidi } from '../dj/midi';
import type { MidiFeedback } from '../dj/midiFeedback';
import { midiOutSnapshot, subscribeMidiOutLog, type MidiOutRow } from '../dj/midiOutLog';
import { readAppRole } from '../appRole';
import { connectMics, onConnectOpen, takeConnectRequest } from '../gear/access';
import { useControllerLink } from '../gear/autoConnect';
import { addShowMic, removeShowMic, setMicLevel, useMics } from '../mics';
import { useOnline } from '../offline';
import { formatClock, formatDuration } from '../dj/theory';
import type { DeckId, StudioEngine } from '../studioEngine';
import { DECKS, DECK_COLOR, type Desk } from './Desk';
import { PAD_FX_COLORS, PAD_FX_HOLD_LABEL, PAD_FX_KINDS, PAD_FX_LABELS, padColor, padModeColor } from '../dj/padStyle';
import { LIGHT_COLORS, meterColor, meterLevel } from '../dj/lights';
import { useLightsLevel, useLightsOn } from './useLights';
import { LibraryView } from './DjLibrary';
import { ControllerDeck } from './ControllerDeck';
import { ControllerProfilePanel } from './ControllerProfilePanel';
import { Meter } from './Meter';
import { VFader } from './Dock';
import { ScrollWave, StackWave } from './ProWave';
import { isLiteMode } from '../perf';
import { useDeckLock } from '../team/teamStore';

const PAD_MODES = [
  { id: 'cue', label: 'HOT CUE', short: 'HOT' },
  { id: 'loop', label: 'BEAT LOOP', short: 'LOOP' },
  { id: 'jump', label: 'BEAT JUMP', short: 'JUMP' },
  { id: 'fx', label: 'PAD FX', short: 'FX' },
  { id: 'sample', label: 'SAMPLER', short: 'SAMP' },
  { id: 'roller', label: 'ROLLER', short: 'ROLL' },
  { id: 'key', label: 'KEY', short: 'KEY' },
] as const;
type PadMode = (typeof PAD_MODES)[number]['id'];
const LOOP_BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const AUTO_LOOPS = [0.5, 0.25, 0.125, 0.0625, 0.03125, 1, 2, 4];
const JUMPS = [-16, -8, -4, -1, 1, 4, 8, 16];
const KEYS = [-3, -2, -1, 0, 1, 2, 3, 4];
const RING_CIRCUMFERENCE = 2 * Math.PI * 46;
const DECK_LIGHT: Record<DeckId, string> = { A: LIGHT_COLORS.deckA, B: LIGHT_COLORS.deckB, C: LIGHT_COLORS.deckC, D: LIGHT_COLORS.deckD };

function padLabel(mode: PadMode, index: number) {
  if (mode === 'cue') return String(index + 1);
  if (mode === 'loop' || mode === 'roller') return LOOP_BEATS[index] < 1 ? `1/${1 / LOOP_BEATS[index]}` : String(LOOP_BEATS[index]);
  if (mode === 'jump') return JUMPS[index] > 0 ? `+${JUMPS[index]}` : String(JUMPS[index]);
  if (mode === 'fx') return index < PAD_FX_LABELS.length ? PAD_FX_LABELS[index] : PAD_FX_HOLD_LABEL;
  if (mode === 'key') return KEYS[index] > 0 ? `+${KEYS[index]}` : String(KEYS[index]);
  return String(index + 1);
}

function hashText(text: string) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash;
}

function artStyle(title: string): React.CSSProperties {
  const hue = hashText(title || 'FREQ') % 360;
  return { background: `linear-gradient(135deg, hsl(${hue} 72% 46%) 0%, hsl(${(hue + 42) % 360} 68% 24%) 100%)` };
}

const Knob = React.memo(function Knob({
  label,
  value,
  min,
  max,
  step,
  onChange,
  knobClass = '',
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  knobClass?: string;
}) {
  const angle = ((value - min) / (max - min || 1)) * 270 - 135;
  const amount = meterLevel(value, min, max);
  const lightsLevel = useLightsLevel();
  return (
    <label className={`dj2-knob ${knobClass}`} title={`${label} ${value.toFixed(2)} — double-click to reset`}>
      <span className="dj2-knob-wrap">
        <span className="dj2-knob-ring" style={{ ['--amt' as string]: amount, ['--lt' as string]: meterColor(amount, lightsLevel) }} aria-hidden="true" />
        <span className="dj2-knob-dial" style={{ ['--angle' as string]: `${angle}deg` }}>
          <i />
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(event) => onChange(Number(event.target.value))}
        onDoubleClick={() => onChange((min + max) / 2)}
      />
      <span className="dj2-knob-label">{label}</span>
    </label>
  );
});

function DeckPanel({
  id,
  engine,
  desk,
  mode,
  setMode,
  sampleNames,
  sampleOn,
  onSample,
  onLoadSample,
  compact = false,
}: {
  id: DeckId;
  engine: StudioEngine;
  desk: Desk;
  mode: PadMode;
  setMode: (mode: PadMode) => void;
  sampleNames: (string | null)[];
  sampleOn: boolean[];
  onSample: (index: number) => void;
  onLoadSample: (index: number, file: File) => void;
  compact?: boolean;
}) {
  const state = desk.decks[id];
  const lock = useDeckLock(id);
  const [playing, setPlaying] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [cueing, setCueing] = useState(false);
  const scrubbingRef = useRef(false);
  scrubbingRef.current = scrubbing;
  const elapsed = useRef<HTMLElement>(null);
  const remain = useRef<HTMLElement>(null);
  const total = useRef<HTMLElement>(null);
  const remainTop = useRef<HTMLElement>(null);
  const totalTop = useRef<HTMLElement>(null);
  const disc = useRef<HTMLDivElement>(null);
  const ring = useRef<SVGCircleElement>(null);
  const needle = useRef<HTMLElement>(null);
  const pctText = useRef<HTMLElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadSlot = useRef(0);
  const drag = useRef<{ x: number; time: number } | null>(null);
  const rangeRef = useRef(desk.pitchRange);
  rangeRef.current = desk.pitchRange;
  const loaded = Boolean(state.url);
  const track = desk.library.find((item) => item.id === state.trackId);
  const pitchPos = Math.max(0, Math.min(1, (desk.pitch[id] + desk.pitchRange) / (desk.pitchRange * 2 || 1)));
  const artist = track?.artist || '';
  const palette = state.artPalette || track?.artPalette || null;
  const artColor = palette?.primary || DECK_COLOR[id];
  const shownBpm = state.bpm ? state.bpm * engine.currentRate(id) : 0;
  const pct = (engine.currentRate(id) - 1) * 100;
  // Text nodes driven by requestAnimationFrame must not contain React children:
  // direct textContent writes would detach them and the next React render would
  // fail with removeChild. Bind them as empty nodes and write once on mount.
  const bindText = (ref: React.MutableRefObject<HTMLElement | null>, initial: string) => (el: HTMLElement | null) => {
    ref.current = el;
    if (el && !el.textContent) el.textContent = initial;
  };
  const lastText = useRef<Record<string, string>>({});
  const [flash, setFlash] = useState(false);
  const [liveCue, setLiveCue] = useState(-1);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const hotRef = useRef(desk.hotCues[id]);
  hotRef.current = desk.hotCues[id];
  const lastTrack = useRef<string | null>(null);

  // Loading a track feels like loading a deck: a short accent flash when a new song lands.
  useEffect(() => {
    if (!state.trackId || state.trackId === lastTrack.current) return;
    lastTrack.current = state.trackId;
    setFlash(true);
    const timer = window.setTimeout(() => setFlash(false), 700);
    return () => window.clearTimeout(timer);
  }, [state.trackId]);

  useEffect(() => {
    if (!loaded) {
      setPlaying(false);
      return;
    }
    const audio = engine.decks[id];
    let raf = 0;
    let last = false;
    let lastAt = 0;
    let lastPct = '';
    let lastTime = '';
    let lastRemain = '';
    let lastTotal = '';
    const FRAME_MS = isLiteMode() ? 55 : 32;
    const write = (key: keyof typeof lastText.current, el: HTMLElement | null, text: string) => {
      if (!el || lastText.current[key] === text) return;
      lastText.current[key] = text;
      el.textContent = text;
    };
    const tick = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      if (now - lastAt >= FRAME_MS) {
        lastAt = now;
        const pos = engine.position(id);
        const elapsedText = formatClock(pos.time);
        const remainText = pos.duration ? `-${formatClock(Math.max(0, pos.duration - pos.time))}` : '-0:00.0';
        const totalText = pos.duration ? formatDuration(pos.duration) : '0:00';
        const remainTopText = pos.duration ? formatDuration(Math.max(0, pos.duration - pos.time)) : '0:00';
        const totalTopText = pos.duration ? formatDuration(pos.duration) : '0:00';
        if (lastTime !== elapsedText || lastRemain !== remainText || lastTotal !== totalText) {
          lastTime = elapsedText;
          lastRemain = remainText;
          lastTotal = totalText;
          write('elapsed', elapsed.current, elapsedText);
          write('remain', remain.current, remainText);
          write('total', total.current, totalText);
          write('remainTop', remainTop.current, remainTopText);
          write('totalTop', totalTop.current, totalTopText);
        }
        const frac = pos.duration ? Math.min(1, Math.max(0, pos.time / pos.duration)) : 0;
        if (ring.current) ring.current.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - frac));
        if (disc.current && !isLiteMode()) disc.current.style.transform = `rotate(${(pos.time * 80) % 360}deg)`;
        const ratePct = (engine.currentRate(id) - 1) * 100;
        const pctStr = `${ratePct >= 0 ? '+' : ''}${ratePct.toFixed(2)}%`;
        if (lastPct !== pctStr) {
          lastPct = pctStr;
          write('pct', pctText.current, pctStr);
          if (needle.current) {
            const range = rangeRef.current || 1;
            const at = Math.min(1, Math.max(0, (ratePct + range) / (range * 2)));
            needle.current.style.bottom = `${at * 100}%`;
          }
        }
        if (modeRef.current === 'cue') {
          let near = -1;
          if (pos.playing) {
            hotRef.current.forEach((cue, index) => {
              if (cue && pos.time >= cue.time && pos.time - cue.time < 0.45) near = index;
            });
          }
          setLiveCue((prev) => (prev === near ? prev : near));
        }
        if (pos.playing !== last) {
          last = pos.playing;
          setPlaying(pos.playing);
        }
        // Stop when the deck is at rest; play/pause events and scrub wake it again.
        if (!pos.playing && !scrubbingRef.current) return;
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else {
        start();
      }
    };
    const onTransport = () => start();
    start();
    ['play', 'playing', 'pause', 'ended', 'emptied', 'seeked'].forEach((name) => audio.addEventListener(name, onTransport));
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      ['play', 'playing', 'pause', 'ended', 'emptied', 'seeked'].forEach((name) => audio.removeEventListener(name, onTransport));
    };
  }, [engine, id, loaded, scrubbing]);

  useEffect(() => {
    if (scrubbing) {
      const audio = engine.decks[id];
      if (audio) audio.dispatchEvent(new Event('seeked'));
    }
  }, [engine, id, scrubbing]);

  const progress = () => {
    const pos = engine.position(id);
    return pos.duration ? pos.time / pos.duration : 0;
  };
  const duration = () => {
    const fromDeck = engine.position(id).duration;
    if (fromDeck) return fromDeck;
    return desk.library.find((track) => track.id === state.trackId)?.duration ?? 0;
  };
  const overlay = () => ({
    cues: desk.hotCues[id].flatMap((cue) => (cue ? [{ time: cue.time, color: cue.color }] : [])),
    memory: desk.memory[id],
    loop: desk.loops[id],
    bpm: state.bpm,
    downbeat: state.downbeat,
  });
  const bands = state.low && state.mid && state.high ? { low: state.low, mid: state.mid, high: state.high } : null;

  const onPad = (index: number, down: boolean) => {
    if (mode === 'sample' && down && !sampleNames[index]) {
      loadSlot.current = index;
      fileRef.current?.click();
      return;
    }
    if (down) desk.padDown(id, index);
    else desk.padUp(id, index);
  };

  const platterDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!loaded) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, time: engine.position(id).time };
    setScrubbing(true);
  };
  const platterMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const pos = engine.position(id);
    const next = drag.current.time + (event.clientX - drag.current.x) * 0.05;
    const max = pos.duration ? Math.max(0, pos.duration - 0.05) : 1e9;
    engine.seekSeconds(id, Math.max(0, Math.min(max, next)));
  };
  const platterUp = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    setScrubbing(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* pointer already released */
    }
  };
  const platterWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!loaded) return;
    const pos = engine.position(id);
    const step = event.deltaY > 0 ? 0.4 : -0.4;
    const max = pos.duration ? Math.max(0, pos.duration - 0.05) : 1e9;
    engine.seekSeconds(id, Math.max(0, Math.min(max, pos.time + step)));
  };

  const dropTrack = (event: React.DragEvent) => {
    event.preventDefault();
    const trackId = event.dataTransfer.getData('application/x-freq-track');
    if (trackId) {
      desk.loadTrackById(id, trackId);
      return;
    }
    const added = desk.addFiles(event.dataTransfer.files);
    if (added[0]) desk.loadDeck(id, added[0]);
  };

  const activeFx = (type: string) => desk.fxOn[id] && desk.fxType === type;
  const pickFx = (type: Desk['fxType']) => {
    if (activeFx(type)) {
      desk.setFxOn((current) => ({ ...current, [id]: false }));
      desk.setFxHold((current) => ({ ...current, [id]: false }));
      return;
    }
    desk.setFxType(type);
    desk.setFxWet((current) => Math.max(current, 0.45));
    desk.setFxOn((current) => ({ ...current, [id]: true }));
  };
  const toggleFxOn = () => {
    if (desk.fxOn[id]) {
      desk.setFxOn((current) => ({ ...current, [id]: false }));
      desk.setFxHold((current) => ({ ...current, [id]: false }));
      return;
    }
    desk.setFxOn((current) => ({ ...current, [id]: true }));
  };

  const pads = (
    <>
      <div className="dj2-pad-modes" style={{ ['--pad-mode' as string]: padModeColor(mode) }}>
        {PAD_MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={mode === item.id ? 'on' : ''}
            style={{ ['--mode' as string]: padModeColor(item.id) }}
            onClick={() => setMode(item.id)}
            title={item.label}
          >{item.short}</button>
        ))}
      </div>
      <div className="dj2-pads">
        {Array.from({ length: 8 }, (_, index) => {
          const cue = desk.hotCues[id][index];
          const holdPad = index >= PAD_FX_KINDS.length;
          const active = (mode === 'cue' && cue)
            || (mode === 'loop' && desk.loops[id]?.beats === LOOP_BEATS[index])
            || (mode === 'fx' && (holdPad ? desk.fxHold[id] && desk.fxOn[id] : desk.fxOn[id] && desk.fxType === PAD_FX_KINDS[index]))
            || (mode === 'roller' && desk.loops[id]?.beats === LOOP_BEATS[index])
            || (mode === 'key' && desk.semitones[id] === KEYS[index])
            || (mode === 'sample' && sampleOn[index]);
          const color = padColor(mode, index, mode === 'cue' ? cue?.color : null);
          return (
            <button
              key={index}
              type="button"
              className={`dj2-pad ${active ? 'on' : ''} ${mode === 'fx' && holdPad ? 'dj2-pad-hold' : ''} ${mode === 'cue' && liveCue === index ? 'dj2-pad-play' : ''}`}
              style={{ ['--pad' as string]: color, ['--pad-mode' as string]: padModeColor(mode) }}
              onPointerDown={() => onPad(index, true)}
              onPointerUp={() => onPad(index, false)}
              onPointerLeave={() => onPad(index, false)}
              onContextMenu={(event) => {
                event.preventDefault();
                if (mode === 'cue') desk.clearHot(id, index);
                if (mode === 'sample') {
                  loadSlot.current = index;
                  fileRef.current?.click();
                }
              }}
              title={mode === 'sample' ? sampleNames[index] || 'Load a sample (right-click to change)' : mode === 'cue' ? (cue ? 'Jump. Right-click clears.' : 'Set hot cue') : mode === 'fx' && holdPad ? 'Hold: keep the selected FX on after you let go' : padLabel(mode, index)}
            >
              {mode === 'sample' && sampleNames[index] ? sampleNames[index]!.slice(0, 8) : padLabel(mode, index)}
            </button>
          );
        })}
      </div>
    </>
  );

  const transport = (
    <div className="dj2-transport">
      <button type="button" className={`dj2-play ${playing ? 'dj2-play-on' : ''}`} disabled={!loaded} onClick={() => void desk.play(id)} title="Play / pause (Z for A, N for B)">
        {playing ? '❚❚' : '▶'} {playing ? 'PAUSE' : 'PLAY'}
      </button>
      <button
        type="button"
        className={`dj2-cue ${cueing ? 'dj2-cue-on' : ''}`}
        disabled={!loaded}
        onPointerDown={() => { setCueing(true); void desk.cueDown(id); }}
        onPointerUp={() => { setCueing(false); desk.cueUp(id); }}
        onPointerLeave={() => { if (cueing) { setCueing(false); desk.cueUp(id); } }}
        onContextMenu={(event) => { event.preventDefault(); desk.setCue(id); }}
        title="Cue. Hold to preview. Right-click sets the cue point."
      >
        CUE
      </button>
      <button type="button" className={`dj2-tbtn dj2-tbtn-sync ${desk.sync[id] ? 'on' : ''}`} onClick={() => desk.toggleSync(id)} title="Beat sync to the master deck">SYNC</button>
      <button type="button" className={`dj2-tbtn dj2-tbtn-master ${desk.masterDeck === id ? 'on' : ''}`} onClick={() => desk.toggleMaster(id)} title="Tempo master">MASTER</button>
    </div>
  );

  return (
    <section
      className={`dj2-deck dj2-deck-${id.toLowerCase()} ${compact ? 'dj2-deck-compact' : ''} ${playing ? 'dj2-deck-live' : ''} ${flash ? 'dj2-deck-flash' : ''} ${state.loading ? 'dj2-deck-loading' : ''} ${lock.locked ? 'dj2-deck-locked' : ''}`}
      style={{ ['--deck' as string]: DECK_COLOR[id], ['--art' as string]: artColor }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={dropTrack}
    >
      <div className="dj2-deck-head">
        <div
          className={`dj2-art ${state.coverUrl ? 'dj2-art-img' : ''}`}
          style={state.coverUrl ? undefined : { background: palette ? `linear-gradient(140deg, ${palette.primary}, ${palette.secondary})` : artStyle(state.title || id).background }}
          title={state.coverUrl ? `${state.title} cover art` : 'No cover art in this file — FREQ tile from the track colours and initials'}
        >
          {state.coverUrl
            ? <img src={state.coverUrl} alt="" draggable={false} />
            : (state.artInitials || (loaded ? (state.title || '?').trim().charAt(0).toUpperCase() : id))}
        </div>
        <div className="dj2-id">
          <div className="dj2-id-top">
            <span className="dj2-deck-badge">{id}</span>
            <span className={`dj2-state ${state.error ? 'dj2-state-error' : playing ? 'dj2-state-playing' : loaded ? 'dj2-state-loaded' : ''}`}>
              {state.error ? 'LOAD ERROR' : playing ? 'PLAYING' : loaded ? 'NOW LOADED' : 'EMPTY'}
            </span>
            {state.loading && <span className="dj2-state dj2-state-loading">ANALYZING…</span>}
          </div>
          <b title={loaded ? state.title : undefined}>{loaded ? state.title : 'Load a track'}</b>
          <small title={state.error || artist} className={state.error ? 'dj2-id-error' : ''}>
            {state.error
              ? state.error
              : loaded
                ? `${artist || 'Unknown artist'}${track?.keyName ? ` · ${track.keyName}` : ''}`
                : 'Drop a track here or double-click the library'}
          </small>
        </div>
        <button type="button" className="dj2-eject" disabled={!loaded} onClick={() => desk.eject(id)} title="Eject track" aria-label={`Eject deck ${id}`}>⏏</button>
      </div>

      {lock.locked && (
        <div className="dj2-deck-lock" role="status">
          <b>{lock.title}</b>
          <span>{lock.line}</span>
        </div>
      )}

      {compact && (
        <div className="dj2-mini-wave">
          <StackWave
            peaks={state.peaks}
            quickWave={state.quickWave}
            color={DECK_COLOR[id]}
            progress={progress}
            duration={duration}
            overlay={overlay}
            onSeek={(fraction) => desk.seek(id, fraction)}
            emptyLabel="DROP A TRACK HERE"
          />
        </div>
      )}

      <div className="dj2-readouts">
        <div className="dj2-ro dj2-ro-bpm">
          <span>BPM</span>
          <b>{shownBpm ? shownBpm.toFixed(1) : '—.—'}</b>
        </div>
        <div className="dj2-ro dj2-ro-key" title={state.keyName ? `${state.key} · ${state.keyName}` : state.key}>
          <span>KEY</span>
          <b>{state.key || '—'}{state.keyName && <i>{state.keyName}</i>}</b>
        </div>
        <div className="dj2-ro dj2-ro-pitch">
          <span>PITCH</span>
          <b ref={bindText(pctText, `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`)} />
        </div>
        <div className="dj2-ro">
          <span>REMAIN</span>
          <b ref={bindText(remainTop, '0:00')} />
        </div>
        <div className="dj2-ro">
          <span>TOTAL</span>
          <b ref={bindText(totalTop, '0:00')} />
        </div>
      </div>

      <div className="dj2-deck-body">
        {!compact && (
          <div className="dj2-left">
            <div className="dj2-jog-wrap">
              <div
                className={`dj2-jog ${playing ? 'dj2-jog-live' : ''}`}
                onPointerDown={platterDown}
                onPointerMove={platterMove}
                onPointerUp={platterUp}
                onPointerCancel={platterUp}
                onWheel={platterWheel}
                title="Jog wheel: drag left or right to scrub, or use the mouse wheel"
              >
                <svg className="dj2-jog-ring" viewBox="0 0 100 100" aria-hidden="true">
                  <circle className="ring-bg" cx="50" cy="50" r="46" />
                  <circle ref={ring} className="ring-fg" cx="50" cy="50" r="46" strokeDasharray={RING_CIRCUMFERENCE} strokeDashoffset={RING_CIRCUMFERENCE} />
                </svg>
                <div className="dj2-disc" ref={disc}>
                  <div className="dj2-disc-label">{id}</div>
                  <div className="dj2-disc-marker" />
                </div>
                <span className="dj2-jog-cap">{scrubbing ? 'SCRUB' : playing ? 'PLAY' : loaded ? 'PAUSED' : 'NO TRACK'}</span>
              </div>
              <div className="dj2-time-big">
                <b ref={bindText(elapsed, '0:00.0')} />
                <span ref={bindText(remain, '-0:00.0')} />
              </div>
              <div className="dj2-total">TOTAL <span ref={bindText(total, '0:00')} /></div>
            </div>

            <div className="dj2-pitch" onDoubleClick={() => desk.setPitch((current) => ({ ...current, [id]: 0 }))}>
              <div className="dj2-pitch-top">
                <span>TEMPO ±{desk.pitchRange}%</span>
              </div>
              <div className="dj2-pitch-row">
                <div className="dj2-needle" title="Pitch needle: current tempo against the slider range">
                  <i ref={needle} />
                </div>
                <VFader
                  value={desk.pitch[id]}
                  min={-desk.pitchRange}
                  max={desk.pitchRange}
                  step={0.01}
                  label={`Deck ${id} pitch`}
                  style={{ ['--pos' as string]: pitchPos, ['--lt' as string]: DECK_LIGHT[id] }}
                  onChange={(value) => desk.setPitch((current) => ({ ...current, [id]: value }))}
                />
              </div>
              <div className="dj2-pitch-btns">
                <button type="button" onPointerDown={() => engine.nudge(id, 0.97)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend down">−</button>
                <button type="button" onClick={() => desk.setPitch((current) => ({ ...current, [id]: 0 }))} title="Reset pitch to 0%">0</button>
                <button type="button" onPointerDown={() => engine.nudge(id, 1.03)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend up">+</button>
              </div>
              <select
                className="dj2-range"
                aria-label={`Deck ${id} pitch range`}
                value={desk.pitchRange}
                onChange={(event) => desk.setPitchRange(Number(event.target.value) as Desk['pitchRange'])}
                title="Pitch range"
              >
                {[6, 8, 10, 16, 50].map((range) => <option key={range} value={range}>±{range}%</option>)}
              </select>
            </div>
          </div>
        )}

        <div className="dj2-controls">
          {transport}
          {pads}
          {!compact && (
            <>
              <div className="dj2-loops">
                <button type="button" className="dj2-loop-btn" onClick={() => desk.markLoopIn(id)} title="Set loop in at the playhead">LOOP IN</button>
                <button type="button" className="dj2-loop-btn" onClick={() => desk.markLoopOut(id)} title="Set loop out at the playhead">LOOP OUT</button>
                <button type="button" className={`dj2-loop-btn ${desk.loops[id] ? 'on' : ''}`} onClick={() => (desk.loops[id] ? desk.exitLoop(id) : desk.reloop(id))} title="Reloop the last loop or exit the active loop">
                  {desk.loops[id] ? 'EXIT LOOP' : 'RELOOP'}
                </button>
                <div className="dj2-loop-group" role="group" aria-label={`Deck ${id} auto loop`}>
                  {AUTO_LOOPS.map((beats) => (
                    <button
                      key={beats}
                      type="button"
                      className={`dj2-loop-btn ${desk.loops[id]?.beats === beats ? 'on' : ''}`}
                      onClick={() => desk.setLoopBeats(id, beats)}
                      title={`Auto loop ${beats < 1 ? `1/${Math.round(1 / beats)}` : beats} beat${beats === 1 ? '' : 's'}`}
                    >
                      {beats < 1 ? `1/${Math.round(1 / beats)}` : beats}
                    </button>
                  ))}
                </div>
              </div>
              <div className="dj2-jump" role="group" aria-label={`Deck ${id} beat jump`}>
                {JUMPS.map((beats) => (
                  <button key={beats} type="button" onClick={() => desk.beatJump(id, beats)} title={`Beat jump ${beats > 0 ? '+' : ''}${beats}`}>
                    {beats > 0 ? `+${beats}` : beats}
                  </button>
                ))}
              </div>
              <div className="dj2-deck-foot">
                <button type="button" className="dj2-foot-btn dj2-foot-tap" onClick={() => desk.tap(id)} title="Tap tempo (4 taps)">TAP</button>
                <button type="button" className="dj2-foot-btn dj2-foot-grid" onClick={() => desk.nudgeGrid(id, -0.01)} title="Nudge beat grid earlier">GRID ‹</button>
                <button type="button" className="dj2-foot-btn dj2-foot-grid" onClick={() => desk.nudgeGrid(id, 0.01)} title="Nudge beat grid later">GRID ›</button>
                <button type="button" className={`dj2-foot-btn dj2-foot-key ${desk.keyLock[id] ? 'on' : ''}`} onClick={() => desk.setKeyLock((current) => ({ ...current, [id]: !current[id] }))} title="Key lock keeps the musical key while tempo changes">KEY LOCK</button>
                <button type="button" className={`dj2-foot-btn dj2-foot-slip ${desk.slip[id] ? 'on' : ''}`} onClick={() => desk.toggleSlip(id)} title="Slip: loops and hot cues return to the running playhead">SLIP</button>
                <button type="button" className={`dj2-foot-btn dj2-foot-pfl ${desk.pfl[id] ? 'on' : ''}`} onClick={() => desk.setPfl((current) => ({ ...current, [id]: !current[id] }))} title="Cue to headphones">PFL</button>
                <button type="button" className={`dj2-foot-btn dj2-foot-quant ${desk.quantize ? 'on' : ''}`} onClick={() => desk.setQuantize((on) => !on)} title="Quantize cues, loops and jumps to the beat">QUANT</button>
                <span className="dj2-shift mono">{desk.semitones[id] > 0 ? `+${desk.semitones[id]}` : desk.semitones[id]} st</span>
              </div>
            </>
          )}
        </div>
      </div>

      {!compact && (
        <div className="dj2-fxstem">
          <div className="dj2-fx-row">
            <span className="dj2-sect-label">BEAT FX</span>
            {PAD_FX_KINDS.map((fx, fxIndex) => (
              <button
                key={fx}
                type="button"
                className={`dj2-fx-btn ${activeFx(fx) ? 'on' : ''}`}
                style={{ ['--fx' as string]: PAD_FX_COLORS[fxIndex] }}
                onClick={() => pickFx(fx)}
                title={`${PAD_FX_LABELS[fxIndex]} on deck ${id}`}
              >
                {PAD_FX_LABELS[fxIndex]}
              </button>
            ))}
            <button type="button" className={`dj2-fx-on ${desk.fxOn[id] ? 'on' : ''}`} onClick={toggleFxOn} title={`Send deck ${id} to beat FX`}>
              ON
            </button>
            <label className="dj2-fx-depth" title="FX depth (shared beat FX unit)">
              <span>DEPTH</span>
              <input type="range" min={0} max={1} step={0.01} aria-label={`Deck ${id} FX depth`} value={desk.fxWet} onChange={(event) => desk.setFxWet(Number(event.target.value))} />
            </label>
          </div>
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        accept="audio/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onLoadSample(loadSlot.current, file);
          event.target.value = '';
        }}
      />
    </section>
  );
}

function Mixer({ engine, desk, showMaster }: { engine: StudioEngine; desk: Desk; showMaster?: boolean }) {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [recOn, setRecOn] = useState(false);
  const [hpDevice, setHpDevice] = useState('');
  const showMics = useMics();
  const djMic = showMics.mics.find((mic) => mic.team === 'dj');
  const micOwner = readAppRole() === 'dj' ? 'dj' : 'host';
  const lightsOn = useLightsOn();
  const lightsLevel = useLightsLevel();
  const micGain = djMic?.gain ?? desk.micGain;

  useEffect(() => {
    const load = async () => {
      const listed = await navigator.mediaDevices.enumerateDevices();
      setOutputs(listed.filter((device) => device.kind === 'audiooutput'));
    };
    void load();
    navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', load);
  }, []);

  const toggleRec = async () => {
    if (!recOn) {
      engine.startRecording();
      setRecOn(true);
      return;
    }
    const blob = await engine.stopRecording();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `FREQ-mix-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
    link.click();
    URL.revokeObjectURL(url);
    setRecOn(false);
  };

  const channel = (id: DeckId, index: number) => (
    <div key={id} className={`dj2-ch dj2-ch-${id.toLowerCase()}`} style={{ ['--deck' as string]: DECK_COLOR[id] }}>
      <div className="dj2-ch-head">CH {index + 1} <span>{id}</span></div>
      <div className="dj2-ch-toprow">
        <Knob label="TRIM" knobClass="dj2-knob-trim" value={desk.trim[id]} min={0} max={1.5} step={0.01} onChange={(value) => desk.setTrim((current) => ({ ...current, [id]: value }))} />
        <button type="button" className={`dj2-ch-pfl ${desk.pfl[id] ? 'on' : ''}`} onClick={() => desk.setPfl((current) => ({ ...current, [id]: !current[id] }))} title="Cue to headphones (PFL)">PFL</button>
      </div>
      <div className="dj2-knobs-row">
        <Knob label="HI" knobClass="dj2-knob-eq" value={desk.eq[id].hi} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], hi: value } }))} />
        <Knob label="MID" knobClass="dj2-knob-eq" value={desk.eq[id].mid} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], mid: value } }))} />
        <Knob label="LOW" knobClass="dj2-knob-eq" value={desk.eq[id].low} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], low: value } }))} />
        <Knob label="FLT" knobClass="dj2-knob-flt" value={desk.filter[id]} min={-1} max={1} step={0.01} onChange={(value) => desk.setFilter((current) => ({ ...current, [id]: value }))} />
      </div>
      <div className="dj2-ch-assign" role="group" aria-label={`Deck ${id} crossfader assign`}>
        {(['A', 'THRU', 'B'] as const).map((side) => (
          <button key={side} type="button" className={desk.assign[id] === side ? 'on' : ''} onClick={() => desk.setAssign((current) => ({ ...current, [id]: side }))} title={side === 'THRU' ? 'Bypass crossfader' : `Assign to crossfader ${side}`}>
            {side === 'THRU' ? 'THRU' : `→${side}`}
          </button>
        ))}
      </div>
      <div className="dj2-ch-below">
        <Meter read={() => engine.level(id)} rgb={lightsOn} level={lightsLevel} />
        <VFader
          value={desk.fader[id]}
          min={0}
          max={1}
          step={0.01}
          label={`Channel ${index + 1} fader`}
          style={{ ['--pos' as string]: desk.fader[id], ['--lt' as string]: DECK_LIGHT[id] }}
          onChange={(value) => desk.setFader((current) => ({ ...current, [id]: value }))}
        />
      </div>
    </div>
  );

  const extraDecks = desk.activeDecks.filter((id) => id === 'C' || id === 'D');

  const fxBar = (
    <div className="dj2-fxbar">
      <span className="dj2-fxbar-label">BEAT FX</span>
      <select className="dj2-select" aria-label="Beat FX" value={desk.fxType} onChange={(event) => desk.setFxType(event.target.value as Desk['fxType'])}>
        <option value="off">OFF</option>
        <option value="echo">ECHO</option>
        <option value="delay">DELAY</option>
        <option value="reverb">REVERB</option>
        <option value="flanger">FLANGER</option>
        <option value="phaser">PHASER</option>
        <option value="crush">CRUSHER</option>
        <option value="filter">FILTER</option>
      </select>
      <div className="dj2-fxbar-beats">
        {[0.25, 0.5, 1, 2, 4, 8].map((beats) => (
          <button key={beats} type="button" className={desk.fxBeats === beats ? 'on' : ''} onClick={() => desk.setFxBeats(beats)}>{beats < 1 ? `1/${1 / beats}` : beats}</button>
        ))}
      </div>
      <label className="dj2-fxbar-depth">
        <span>DEPTH</span>
        <input className="hslider" type="range" min={0} max={1} step={0.01} aria-label="FX depth" value={desk.fxWet} onChange={(event) => desk.setFxWet(Number(event.target.value))} />
      </label>
    </div>
  );

  return (
    <aside className="dj2-mixer" aria-label="Mixer">
      <div className="dj2-mixer-head">
        <b>MIXER</b>
        <span>2 CH · BEAT FX</span>
        <button type="button" className={`dj2-chip ${recOn ? 'dj2-rec-on' : ''}`} onClick={() => void toggleRec()}>{recOn ? '■ STOP REC' : '● REC'}</button>
      </div>

      {fxBar}

      <div className="dj2-channels">
        {desk.activeDecks.filter((id) => id === 'A' || id === 'B').map((id) => channel(id, id === 'A' ? 0 : 1))}

        <div className="dj2-ch dj2-ch-mic" style={{ ['--deck' as string]: '#d6bcbc' }}>
          <div className="dj2-ch-head">MIC</div>
          <div className="dj2-ch-below">
            <Meter read={() => engine.level('MIC')} rgb={lightsOn} level={lightsLevel} />
            <VFader
              value={micGain}
              min={0}
              max={1.5}
              step={0.01}
              label="Mic level"
              style={{ ['--pos' as string]: Math.min(1, micGain / 1.5), ['--lt' as string]: LIGHT_COLORS.mic }}
              onChange={(value) => {
                if (djMic) setMicLevel(djMic.id, value);
                else {
                  desk.setMicGain(value);
                  engine.setMicGain(value);
                }
              }}
            />
          </div>
          <button
            type="button"
            className={`dj2-ch-pfl ${djMic ? 'on' : ''}`}
            onClick={() => {
              if (djMic) {
                removeShowMic(djMic.id);
                return;
              }
              void connectMics().then(() => {
                addShowMic({ name: 'DJ mic', team: 'dj', desk: micOwner, deviceId: '', deviceLabel: 'Default microphone' });
              });
            }}
          >
            {djMic ? 'MIC ON' : 'ADD MIC'}
          </button>
        </div>

        <div className="dj2-ch dj2-ch-master" style={{ ['--deck' as string]: '#dbe6d3' }}>
          <div className="dj2-ch-head">MASTER</div>
          <div className="dj2-master-lr"><span>L</span><span>R</span></div>
          <div className="dj2-ch-below">
            <div className="dj2-master-meters">
              <Meter read={() => engine.stereoLevel().left} rgb={lightsOn} level={lightsLevel} />
              <Meter read={() => engine.stereoLevel().right} rgb={lightsOn} level={lightsLevel} />
            </div>
            {showMaster && (
              <VFader
                value={desk.master}
                min={0}
                max={1.5}
                step={0.01}
                label="Master"
                style={{ ['--pos' as string]: Math.min(1, desk.master / 1.5), ['--lt' as string]: LIGHT_COLORS.deckA }}
                onChange={desk.setMaster}
              />
            )}
          </div>
          <span className="dj2-ch-val">{Math.round(desk.master * 100)}</span>
        </div>
      </div>

      {extraDecks.length > 0 && (
        <div className="dj2-channels">
          {extraDecks.map((id) => channel(id, id === 'C' ? 2 : 3))}
        </div>
      )}

      <div className="dj2-xfader">
        <span className="dj2-xf-a">A</span>
        <input
          className="hfader"
          type="range"
          aria-label="Crossfader"
          min={0}
          max={1}
          step={0.01}
          value={desk.cross}
          style={{ ['--pos' as string]: desk.cross, ['--lt-a' as string]: LIGHT_COLORS.deckA, ['--lt-b' as string]: LIGHT_COLORS.deckB }}
          onChange={(event) => desk.setCross(Number(event.target.value))}
          onDoubleClick={() => desk.setCross(0.5)}
        />
        <span className="dj2-xf-b">B</span>
      </div>

      <details className="djv-mixer-more">
        <summary>Output, pitch range &amp; crossfader</summary>
        <div className="djv-mixer-tools">
          <button type="button" className={`djv-chip ${desk.quantize ? 'on' : ''}`} onClick={() => desk.setQuantize((on) => !on)} title="Quantize cues, loops, and jumps to the beat">QUANTIZE</button>
          <label className="djv-tool">
            <span>Pitch range</span>
            <select className="input select djv-select" aria-label="Pitch range" value={desk.pitchRange} onChange={(event) => desk.setPitchRange(Number(event.target.value) as Desk['pitchRange'])}>
              {[6, 8, 10, 16, 50].map((range) => <option key={range} value={range}>±{range}%</option>)}
            </select>
          </label>
          <label className="djv-tool">
            <span>Crossfader curve</span>
            <select className="input select djv-select" aria-label="Crossfader curve" value={desk.curve} onChange={(event) => desk.setCurve(event.target.value as Desk['curve'])}>
              <option value="smooth">Smooth</option>
              <option value="linear">Linear</option>
              <option value="cut">Cut</option>
            </select>
          </label>
          <label className="djv-tool">
            <span>Headphones</span>
            <select className="input select djv-select" aria-label="Headphones" value={hpDevice} onChange={(event) => { setHpDevice(event.target.value); void engine.setHeadphoneDevice(event.target.value); }}>
              <option value="">System output</option>
              {outputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || 'Output'}</option>)}
            </select>
          </label>
          <label className="djv-tool">
            <span>Cue mix</span>
            <input className="hslider" type="range" min={0} max={1} step={0.01} aria-label="Cue mix" defaultValue={0} onChange={(event) => engine.setCueMix(Number(event.target.value))} />
          </label>
          <label className="djv-tool">
            <span>Cue level</span>
            <input className="hslider" type="range" min={0} max={1.5} step={0.01} aria-label="Cue level" defaultValue={0.85} onChange={(event) => engine.setHeadphoneLevel(Number(event.target.value))} />
          </label>
        </div>
      </details>
    </aside>
  );
}

function MidiOutPanel({ feedback }: { feedback: MidiFeedback }) {
  const log = useSyncExternalStore(subscribeMidiOutLog, midiOutSnapshot);
  return (
    <section className="djv-midi-monitor djv-midi-out" aria-label="Outgoing MIDI messages">
      <header className="djv-midi-mon-head">
        <b>MIDI OUTPUT</b>
        <span>{feedback.outputs.length ? `${feedback.outputs.join(' · ')}${feedback.sentPort ? ` · sending to ${feedback.sentPort}` : ''}` : 'No output port'}</span>
        <button
          type="button"
          className={`djv-chip ${feedback.enabled ? 'on' : ''}`}
          onClick={() => feedback.setEnabled(!feedback.enabled)}
          title="Send lamp and jog display state to the controller. Turn off if a device misbehaves."
        >
          {feedback.enabled ? 'FEEDBACK ON' : 'FEEDBACK OFF'}
        </button>
      </header>
      <div className="djv-midi-msgs">
        {!feedback.enabled && (
          <div className="djv-midi-empty">Feedback is off. Turn it on to send lamp and jog display state to the controller.</div>
        )}
        {feedback.enabled && !feedback.outputs.length && (
          <div className="djv-midi-empty">No MIDI output port yet. Connect the controller. FREQ opens its output port on its own.</div>
        )}
        {feedback.enabled && feedback.outputs.length > 0 && log.total === 0 && (
          <div className="djv-midi-empty">
            No outgoing messages yet. Play a track, load one, or press SYNC. FREQ sends each lamp or display value only when the app state changes.
          </div>
        )}
        {feedback.enabled && log.rows.map((row: MidiOutRow) => (
          <div key={row.id} className="djv-midi-msg mapped">
            <span className="djv-midi-time">{new Date(row.at).toLocaleTimeString([], { hour12: false })}</span>
            <code>{row.raw}</code>
            <span className="djv-midi-desc">{row.text}</span>
            <span className="djv-midi-map on">{row.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

const PAD_MODE_LIST = ['cue', 'loop', 'jump', 'fx', 'sampler', 'roller', 'key'] as const;

const MIDI_ROWS: { id: string; label: string }[] = [
  { id: 'cross', label: 'Crossfader' },
  { id: 'fxwet', label: 'Beat FX level' },
  { id: 'fxbeats', label: 'Beat FX beat select' },
  { id: 'beatfx', label: 'Beat FX on / off' },
  { id: 'fxnext', label: 'Beat FX next' },
  { id: 'fxprev', label: 'Beat FX previous' },
  { id: 'fxbeatnext', label: 'Beat FX beats +' },
  { id: 'fxbeatprev', label: 'Beat FX beats -' },
  { id: 'mic', label: 'Mic level' },
  { id: 'cuemix', label: 'Headphone mix' },
  { id: 'cuelevel', label: 'Headphone level' },
  { id: 'mastergain', label: 'Master level' },
  { id: 'browse', label: 'Browse / select track' },
  { id: 'quantize', label: 'Quantize' },
  { id: 'shift', label: 'Shift layer button' },
  ...Array.from({ length: 4 }, (_, index) => ({ id: `fxselect:${index + 1}`, label: `Beat FX ${index + 1}` })),
  ...DECKS.flatMap((deck) => [
    { id: `play:${deck}`, label: `Deck ${deck} play` },
    { id: `cue:${deck}`, label: `Deck ${deck} cue` },
    { id: `cueset:${deck}`, label: `Deck ${deck} set cue` },
    { id: `sync:${deck}`, label: `Deck ${deck} sync` },
    { id: `master:${deck}`, label: `Deck ${deck} master` },
    { id: `mastersync:${deck}`, label: `Deck ${deck} master sync` },
    { id: `pfl:${deck}`, label: `Deck ${deck} cue/PFL` },
    { id: `slip:${deck}`, label: `Deck ${deck} slip` },
    { id: `key:${deck}`, label: `Deck ${deck} key lock` },
    { id: `fx:${deck}`, label: `Deck ${deck} channel FX` },
    { id: `fxoff:${deck}`, label: `Deck ${deck} channel FX off` },
    { id: `load:${deck}`, label: `Load track to deck ${deck}` },
    { id: `padmodecycle:${deck}`, label: `Deck ${deck} next pad mode` },
    ...PAD_MODE_LIST.map((mode) => ({ id: `padmode:${deck}:${mode}`, label: `Deck ${deck} pad mode ${mode}` })),
    { id: `loopin:${deck}`, label: `Deck ${deck} loop in` },
    { id: `loopout:${deck}`, label: `Deck ${deck} loop out` },
    { id: `reloop:${deck}`, label: `Deck ${deck} reloop / exit` },
    { id: `beatloop:${deck}`, label: `Deck ${deck} 4 beat loop` },
    { id: `loophalf:${deck}`, label: `Deck ${deck} loop half` },
    { id: `loopdouble:${deck}`, label: `Deck ${deck} loop double` },
    { id: `assign:${deck}:A`, label: `Deck ${deck} crossfader A` },
    { id: `assign:${deck}:THRU`, label: `Deck ${deck} crossfader THRU` },
    { id: `assign:${deck}:B`, label: `Deck ${deck} crossfader B` },
    { id: `fader:${deck}`, label: `Deck ${deck} fader` },
    { id: `pitch:${deck}`, label: `Deck ${deck} pitch` },
    { id: `filter:${deck}`, label: `Deck ${deck} filter` },
    { id: `trim:${deck}`, label: `Deck ${deck} trim` },
    { id: `eqhi:${deck}`, label: `Deck ${deck} EQ high` },
    { id: `eqmid:${deck}`, label: `Deck ${deck} EQ mid` },
    { id: `eqlow:${deck}`, label: `Deck ${deck} EQ low` },
    { id: `jog:${deck}:side`, label: `Deck ${deck} jog bend (side)` },
    { id: `jog:${deck}:top`, label: `Deck ${deck} jog / scratch` },
    { id: `bend:${deck}:down`, label: `Deck ${deck} bend down` },
    { id: `bend:${deck}:up`, label: `Deck ${deck} bend up` },
    ...Array.from({ length: 8 }, (_, index) => ({ id: `hot:${deck}:${index}`, label: `Deck ${deck} pad ${index + 1}` })),
  ]),
];

export function DjWorkspace({ engine, desk, onQueue, showMaster = true, midi, feedback, midiOpen, onToggleMidi }: {
  engine: StudioEngine;
  desk: Desk;
  onQueue?: (track: Parameters<Desk['loadDeck']>[1]) => void;
  showMaster?: boolean;
  midi: UseMidi;
  feedback: MidiFeedback;
  midiOpen: boolean;
  onToggleMidi: () => void;
}) {
  const modes = desk.padModes;
  const [sampleNames, setSampleNames] = useState<(string | null)[]>(Array.from({ length: 8 }, () => null));
  const [sampleOn, setSampleOn] = useState<boolean[]>(Array.from({ length: 8 }, () => false));
  const [sampleLoop, setSampleLoop] = useState(false);
  const [waveZoom, setWaveZoom] = useState(1);
  const [libHeight, setLibHeight] = useState<number | null>(() => {
    try {
      const saved = Number(localStorage.getItem('freq.library.height'));
      return saved > 0 ? saved : null;
    } catch {
      return null;
    }
  });
  const [libCollapsed, setLibCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('freq.library.collapsed') === '1';
    } catch {
      return false;
    }
  });
  const screenRef = useRef<HTMLDivElement>(null);
  const resizeDrag = useRef<{ startY: number; startH: number } | null>(null);
  const toggleLibrary = useCallback(() => {
    setLibCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem('freq.library.collapsed', next ? '1' : '0');
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);
  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const el = screenRef.current;
    if (!el) return;
    const browser = el.querySelector('.dj2-browser') as HTMLElement | null;
    resizeDrag.current = { startY: event.clientY, startH: browser?.getBoundingClientRect().height ?? 220 };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* no capture */
    }
  };
  const moveResize = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDrag.current;
    if (!drag) return;
    const el = screenRef.current;
    const max = el ? Math.max(160, el.clientHeight - 190) : 420;
    const next = Math.max(140, Math.min(max, drag.startH + (drag.startY - event.clientY)));
    setLibHeight(next);
  };
  const endResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeDrag.current) return;
    resizeDrag.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* already released */
    }
    setLibHeight((current) => {
      if (current) {
        try {
          localStorage.setItem('freq.library.height', String(Math.round(current)));
        } catch {
          /* private mode */
        }
      }
      return current;
    });
  };
  useEffect(() => {
    const onResize = () => {
      const el = screenRef.current;
      if (!el) return;
      setLibHeight((current) => (current == null ? current : Math.min(current, Math.max(160, el.clientHeight - 190))));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const [connectRequest, setConnectRequest] = useState(() => (takeConnectRequest() ? 1 : 0));
  const [learnShift, setLearnShift] = useState(false);
  const online = useOnline();
  const link = useControllerLink(desk);
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const noteHardware = desk.noteHardware;
  const micDesk = readAppRole() === 'dj' ? 'dj' : 'host';

  useEffect(() => {
    if (!midi.inputs.length) return;
    noteHardware('midi', midi.inputs);
  }, [midi.inputs, noteHardware]);

  useEffect(() => onConnectOpen(() => setConnectRequest((value) => value + 1)), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      const map: Record<string, () => void> = {
        KeyZ: () => void deskRef.current.play('A'),
        KeyX: () => void deskRef.current.cueDown('A'),
        KeyN: () => void deskRef.current.play('B'),
        KeyM: () => void deskRef.current.cueDown('B'),
        Comma: () => { if (deskRef.current.activeDecks.includes('C')) void deskRef.current.play('C'); },
        Period: () => { if (deskRef.current.activeDecks.includes('D')) void deskRef.current.play('D'); },
      };
      const run = map[event.code];
      if (!run) return;
      event.preventDefault();
      run();
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.code === 'KeyX') deskRef.current.cueUp('A');
      if (event.code === 'KeyM') deskRef.current.cueUp('B');
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  const hitSample = (index: number) => {
    engine.toggleSample(index);
    setSampleOn((current) => current.map((_, i) => (i === index ? engine.sampleIsPlaying(index) : current[i])));
  };

  const loadSample = (index: number, file: File) => {
    const url = URL.createObjectURL(file);
    void engine.loadSample(index, url).then(() => {
      setSampleNames((current) => current.map((name, i) => (i === index ? file.name.replace(/\.[a-z0-9]+$/i, '') : name)));
    });
  };

  // MIDI/sampler pad presses arrive as a window event from Desk.
  useEffect(() => {
    const onSampler = (event: Event) => {
      const index = Number((event as CustomEvent<{ index?: number }>).detail?.index);
      if (!Number.isInteger(index) || index < 0 || index > 7) return;
      hitSample(index);
    };
    window.addEventListener('freq-sampler-pad', onSampler);
    return () => window.removeEventListener('freq-sampler-pad', onSampler);
    // hitSample uses the stable engine and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);

  const midiRows = MIDI_ROWS.filter((row) => {
    const deck = row.id.split(':')[1] as DeckId | undefined;
    return !deck || !DECKS.includes(deck) || desk.activeDecks.includes(deck);
  });

  const deckPanel = (id: DeckId, compact = false) => (
    <DeckPanel
      key={id}
      id={id}
      engine={engine}
      desk={desk}
      compact={compact}
      mode={modes[id]}
      setMode={(mode) => desk.setPadMode(id, mode)}
      sampleNames={sampleNames}
      sampleOn={sampleOn}
      onSample={hitSample}
      onLoadSample={loadSample}
    />
  );

  const overlay = (id: DeckId) => () => ({
    cues: desk.hotCues[id].flatMap((cue) => (cue ? [{ time: cue.time, color: cue.color }] : [])),
    memory: desk.memory[id],
    loop: desk.loops[id],
    bpm: desk.decks[id].bpm,
    downbeat: desk.decks[id].downbeat,
  });
  const deckProgress = (id: DeckId) => () => {
    const pos = engine.position(id);
    return pos.duration ? pos.time / pos.duration : 0;
  };
  const deckDuration = (id: DeckId) => () => {
    const fromDeck = engine.position(id).duration;
    if (fromDeck) return fromDeck;
    return desk.library.find((track) => track.id === desk.decks[id].trackId)?.duration ?? 0;
  };
  const deckArt = (id: DeckId) => {
    const state = desk.decks[id];
    const track = desk.library.find((item) => item.id === state.trackId);
    const palette = state.artPalette || track?.artPalette || null;
    return { palette, artColor: palette?.primary || DECK_COLOR[id], artist: track?.artist || '' };
  };
  // Small full-track overview bar for each deck.
  const lane = (id: DeckId, label: 'a' | 'b') => {
    const state = desk.decks[id];
    const loaded = Boolean(state.url);
    const dropTrack = (event: React.DragEvent) => {
      event.preventDefault();
      const trackId = event.dataTransfer.getData('application/x-freq-track');
      if (trackId) {
        desk.loadTrackById(id, trackId);
        return;
      }
      const added = desk.addFiles(event.dataTransfer.files);
      if (added[0]) desk.loadDeck(id, added[0]);
    };
    return (
      <div
        key={id}
        className={`dj2-lane dj2-lane-${label}`}
        style={{ ['--lane' as string]: DECK_COLOR[id] }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={dropTrack}
      >
        <div className="dj2-lane-head">
          <span className="dj2-lane-badge">{id}</span>
          <span className="dj2-lane-title">{loaded ? state.title : `DECK ${id} — EMPTY`}</span>
          <span className="dj2-lane-meta">{loaded ? `${state.bpm ? state.bpm.toFixed(1) : '—'} BPM${state.key ? ` · ${state.key}` : ''}` : 'OVERVIEW'}</span>
        </div>
        <StackWave
          peaks={state.peaks}
          quickWave={state.quickWave}
          pyramid={state.pyramid}
          color={DECK_COLOR[id]}
          progress={deckProgress(id)}
          duration={deckDuration(id)}
          overlay={overlay(id)}
          onSeek={(fraction) => desk.seek(id, fraction)}
          emptyLabel={state.loading ? 'ANALYZING…' : `DECK ${id} · DROP A TRACK HERE`}
        />
      </div>
    );
  };
  // Full-width scrolling detail lane with a fixed centre playhead.
  const zoom = (id: DeckId, label: 'a' | 'b') => {
    const state = desk.decks[id];
    const loaded = Boolean(state.url);
    const bands = state.low && state.mid && state.high ? { low: state.low, mid: state.mid, high: state.high } : null;
    const art = deckArt(id);
    return (
      <div key={id} className={`dj2-zoom dj2-zoom-${label}`} style={{ ['--lane' as string]: art.artColor, ['--deck-base' as string]: DECK_COLOR[id] }}>
        <ScrollWave
          peaks={state.peaks}
          quickWave={state.quickWave}
          bands={bands}
          pyramid={state.pyramid}
          zoom={waveZoom}
          color={DECK_COLOR[id]}
          artColor={art.artColor}
          progress={deckProgress(id)}
          duration={deckDuration(id)}
          overlay={overlay(id)}
          loadingProgress={state.loading ? null : null}
          onSeek={(fraction) => desk.seek(id, fraction)}
          emptyLabel={state.loading ? `DECK ${id} · ANALYZING…` : `DECK ${id} · DROP TRACK`}
        />
        <div className="dj2-zoom-label">
          <b>{id}</b>
          {loaded ? <span className="dj2-zoom-title">{state.title}</span> : <span>Empty deck</span>}
          {loaded && art.artist && <span className="dj2-zoom-artist">{art.artist}</span>}
          {loaded && state.bpm > 0 && <span className="dj2-zoom-bpm">{state.bpm.toFixed(1)} BPM{state.key ? ` · ${state.key}` : ''}</span>}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={screenRef}
      className={`dj-screen djv dj2 decks-${desk.deckCount} ${libHeight != null && !libCollapsed ? 'lib-resized' : ''} ${libCollapsed ? 'lib-collapsed' : ''}`}
      style={libHeight != null ? ({ ['--lib-h' as string]: `${Math.round(libHeight)}px` } as React.CSSProperties) : undefined}
    >
      <header className="dj2-bar">
        <div className="dj2-brand">
          <span className="dj2-mark">DJ</span>
          <div>
            <b>DJ</b>
            <small>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</small>
          </div>
        </div>
        <span className="dj2-bar-sep" />
        <ControllerDeck link={link} openSignal={connectRequest} midiActive={midiOpen} onMidiOpen={onToggleMidi} />
        <div className="dj2-bar-right">
          <span
            className={`dj2-pill ${online ? 'dj2-pill-on' : 'dj2-pill-off'}`}
            title={online ? 'Online. Account and station sync are available.' : 'Offline. Local playback, crates, analysis, and controllers still work.'}
          >
            <i />{online ? 'ONLINE' : 'OFFLINE · LOCAL OK'}
          </span>
          <div className="dj2-decks-ctl">
            <button type="button" className="dj2-chip" onClick={desk.removeDeck} disabled={desk.deckCount <= 2}>− DECK</button>
            <span className="dj2-deck-count">{desk.deckCount} DECKS</span>
            <button type="button" className="dj2-chip" onClick={desk.addDeck} disabled={desk.deckCount >= 4}>+ DECK</button>
          </div>
          <button
            type="button"
            className={`dj2-chip ${sampleLoop ? 'on' : ''}`}
            onClick={() => {
              const next = !sampleLoop;
              setSampleLoop(next);
              engine.setSampleLoop(next);
            }}
          >
            SAMPLER LOOP
          </button>
          <div className="dj2-wave-zoom" role="group" aria-label="Waveform zoom">
            <button type="button" onClick={() => setWaveZoom((value) => Math.max(0.5, Math.round((value / 1.5) * 100) / 100))} title="Zoom waveform out" aria-label="Zoom waveform out">−</button>
            <span>ZOOM {waveZoom.toFixed(1)}×</span>
            <button type="button" onClick={() => setWaveZoom((value) => Math.min(6, Math.round(value * 1.5 * 100) / 100))} title="Zoom waveform in" aria-label="Zoom waveform in">+</button>
          </div>
          <button type="button" className={`dj2-chip ${midiOpen ? 'on' : ''}`} onClick={onToggleMidi} title="Open the MIDI monitor and MIDI Learn">
            MIDI MONITOR
          </button>
        </div>
      </header>

      <section className="dj2-waves" aria-label="Deck waveforms">
        <div className="dj2-overviews">
          {lane('A', 'a')}
          {lane('B', 'b')}
        </div>
        <div className="dj2-zooms">
          {zoom('A', 'a')}
          {zoom('B', 'b')}
        </div>
      </section>

      <section className={`dj2-stage ${desk.deckCount > 2 ? 'dj2-stage-multi' : ''}`} aria-label="Decks and mixer">
        {deckPanel('A')}
        <Mixer engine={engine} desk={desk} showMaster={showMaster} />
        {deckPanel('B')}
      </section>

      {desk.activeDecks.includes('C') && (
        <section className="dj2-extra" aria-label="Extra decks">
          {deckPanel('C', true)}
          {desk.activeDecks.includes('D') && deckPanel('D', true)}
        </section>
      )}

      <div
        className="dj2-split"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the track list"
        title="Drag to resize the track list. Double-click to reset."
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={() => {
          setLibHeight(null);
          try {
            localStorage.removeItem('freq.library.height');
          } catch {
            /* private mode */
          }
        }}
      >
        <i />
      </div>

      <section className="dj2-browser" aria-label="Library">
        <LibraryView
          desk={desk}
          onQueue={onQueue}
          collapsed={libCollapsed}
          onCollapse={toggleLibrary}
          onExpand={toggleLibrary}
        />
      </section>

      {midiOpen && (
        <div className="djv-modal" role="dialog" aria-label="MIDI Monitor and Learn">
          <div className="djv-modal-card djv-midi-card">
            <header className="djv-modal-head">
              <div>
                <b>MIDI Monitor &amp; Learn</b>
                <small>
                  {midi.error
                    ? midi.error
                    : midi.inputs.length
                      ? `Input ports: ${midi.inputs.join(' · ')}`
                      : 'No MIDI input yet. Connect a controller, then Rescan.'}
                </small>
              </div>
              <div className="djv-modal-actions">
                <button type="button" className="djv-chip" onClick={() => midi.clearAll()} title="Remove custom MIDI Learn bindings. Built-in DDJ defaults stay on.">Clear custom map</button>
                <button type="button" className="djv-chip" onClick={onToggleMidi}>Close</button>
              </div>
            </header>

            <div className={`djv-midi-test ${midi.testOn ? 'on' : ''}`}>
              <i className="djv-midi-lamp" />
              <div className="djv-midi-test-text">
                <b>{midi.testOn ? 'MIDI received — the input port is working' : 'Test: move a knob, fader, or press PLAY / CUE'}</b>
                <span>
                  {midi.testOn
                    ? 'The lamp lights green for every message FREQ reads from your controller.'
                    : 'If this lamp stays dark while you move a control, FREQ is not reading the controller port. Check the input list and USB connection.'}
                </span>
              </div>
              <span className="djv-midi-stat">{midi.messageCount} {midi.messageCount === 1 ? 'message' : 'messages'}</span>
            </div>

            <section className="djv-midi-monitor" aria-label="Incoming MIDI messages">
              <header className="djv-midi-mon-head">
                <b>LIVE INPUT</b>
                <span>{midi.inputs.length ? midi.inputs.join(' · ') : 'No input port'}</span>
              </header>
              <div className="djv-midi-msgs">
                {midi.monitor.length === 0 && (
                  <div className="djv-midi-empty">
                    No messages yet. Move a control on the controller. Each CC or note appears here with the deck action it runs.
                  </div>
                )}
                {midi.monitor.map((row) => (
                  <div key={row.id} className={`djv-midi-msg ${row.action ? 'mapped' : ''}`}>
                    <span className="djv-midi-time">{new Date(row.at).toLocaleTimeString([], { hour12: false })}</span>
                    <code>{row.raw}</code>
                    <span className="djv-midi-desc">{row.text}</span>
                    <span className={`djv-midi-map ${row.action ? 'on' : ''}`}>{row.mapped || 'Not mapped'}</span>
                  </div>
                ))}
              </div>
            </section>

            <ControllerProfilePanel midi={midi} port={midi.activePort || midi.inputs[0] || ''} />

            <MidiOutPanel feedback={feedback} />

            <div className="djv-learn-layer">
              <button
                type="button"
                className={`djv-chip ${learnShift ? 'on' : ''}`}
                onClick={() => { setLearnShift((value) => !value); midi.setArmed(null); }}
                title="Learn the shifted function of a control (hold Shift on the controller, or hold your learned Shift key, then press the control)"
              >
                {learnShift ? 'Shift layer ON — next learned control is Shift + control' : 'Learn normal layer (click for Shift layer)'}
              </button>
              <span>Shift supports clear hot cue, master, loop half/double, reloop and next pad mode — and every control can be learned on the Shift layer.</span>
            </div>

            <p className="djv-modal-tip">
              {midi.armed
                ? `Now press or move the control you want for ${MIDI_ROWS.find((row) => row.id === midi.armed)?.label}${midi.armedShift ? ' on the Shift layer' : ''}. Press Esc or click the row again to cancel.`
                : `Any controller works: ${midi.profile.name} is active. Click any control below, then press or move it on the controller. For a shifted function turn on Shift layer first. Right-click a row to remove its custom binding.`}
            </p>
            <div className="djv-modal-grid">
              {midiRows.map((row) => {
                const isArmed = midi.armed === row.id && midi.armedShift === learnShift;
                return (
                  <button
                    key={row.id}
                    type="button"
                    className={`djv-midi-bind ${isArmed ? 'on' : ''}`}
                    onClick={() => midi.setArmed(isArmed ? null : row.id, learnShift)}
                    onContextMenu={(event) => { event.preventDefault(); midi.clear(row.id, learnShift); }}
                  >
                    <b>{row.label}</b>
                    <span>{midi.label(row.id, learnShift) || (learnShift ? 'Learn Shift + control' : 'Learn')}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
