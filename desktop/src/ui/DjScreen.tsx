import React, { useEffect, useRef, useState } from 'react';
import { useMidi } from '../dj/midi';
import { readAppRole } from '../appRole';
import { connectMics, onConnectOpen, takeConnectRequest } from '../gear/access';
import { useControllerLink } from '../gear/autoConnect';
import { addShowMic, removeShowMic, setMicLevel, useMics } from '../mics';
import { useOnline } from '../offline';
import { formatClock } from '../dj/theory';
import type { DeckId, StudioEngine } from '../studioEngine';
import { DECKS, DECK_COLOR, HOT_COLORS, LibraryView, type Desk } from './Desk';
import { ControllerDeck } from './ControllerDeck';
import { Meter } from './Meter';
import { VFader } from './Dock';
import { Waveform } from './Waveform';

const PAD_MODES = [
  { id: 'cue', label: 'HOT CUE', short: 'HOT' },
  { id: 'loop', label: 'LOOP', short: 'LOOP' },
  { id: 'jump', label: 'JUMP', short: 'JUMP' },
  { id: 'sample', label: 'SAMPLER', short: 'SAMP' },
  { id: 'key', label: 'KEY', short: 'KEY' },
] as const;
type PadMode = (typeof PAD_MODES)[number]['id'];
const LOOP_BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const JUMPS = [-16, -8, -4, -1, 1, 4, 8, 16];
const KEYS = [-3, -2, -1, 0, 1, 2, 3, 4];

function padLabel(mode: PadMode, index: number) {
  if (mode === 'cue') return String(index + 1);
  if (mode === 'loop') return LOOP_BEATS[index] < 1 ? `1/${1 / LOOP_BEATS[index]}` : String(LOOP_BEATS[index]);
  if (mode === 'jump') return JUMPS[index] > 0 ? `+${JUMPS[index]}` : String(JUMPS[index]);
  if (mode === 'key') return KEYS[index] > 0 ? `+${KEYS[index]}` : String(KEYS[index]);
  return String(index + 1);
}

function Knob({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  const angle = ((value - min) / (max - min || 1)) * 270 - 135;
  return (
    <label className="djv-knob" title={`${label} ${value.toFixed(2)} — double-click to reset`}>
      <span className="djv-knob-dial" style={{ ['--angle' as string]: `${angle}deg` }}>
        <i />
      </span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} onDoubleClick={() => onChange((min + max) / 2)} />
      <span className="djv-knob-label">{label}</span>
    </label>
  );
}

function DeckColumn({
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
  const [playing, setPlaying] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const elapsed = useRef<HTMLSpanElement>(null);
  const remain = useRef<HTMLSpanElement>(null);
  const disc = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadSlot = useRef(0);
  const drag = useRef<{ x: number; time: number } | null>(null);
  const loaded = Boolean(state.url);
  const shownBpm = state.bpm ? state.bpm * engine.currentRate(id) : 0;
  const pct = (engine.currentRate(id) - 1) * 100;

  useEffect(() => {
    let raf = 0;
    let last = false;
    const tick = () => {
      const pos = engine.position(id);
      if (elapsed.current) elapsed.current.textContent = formatClock(pos.time);
      if (remain.current) remain.current.textContent = pos.duration ? `-${formatClock(Math.max(0, pos.duration - pos.time))}` : '-0:00.0';
      if (disc.current) disc.current.style.transform = `rotate(${(pos.time * 80) % 360}deg)`;
      if (pos.playing !== last) {
        last = pos.playing;
        setPlaying(pos.playing);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, id]);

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

  const onPad = (index: number, down: boolean) => {
    if (mode === 'cue') {
      if (down) desk.hotDown(id, index);
      else desk.hotUp(id, index);
      return;
    }
    if (!down) return;
    if (mode === 'loop') desk.setLoopBeats(id, LOOP_BEATS[index]);
    if (mode === 'jump') desk.beatJump(id, JUMPS[index]);
    if (mode === 'key') desk.setSemitones((current) => ({ ...current, [id]: KEYS[index] }));
    if (mode === 'sample') {
      if (!sampleNames[index]) {
        loadSlot.current = index;
        fileRef.current?.click();
        return;
      }
      onSample(index);
    }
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

  return (
    <div
      className={`djv-deck djv-deck-${id.toLowerCase()} ${compact ? 'djv-deck-compact' : ''} ${playing ? 'djv-deck-live' : ''}`}
      style={{ ['--deck' as string]: DECK_COLOR[id] }}
    >
      <div className="djv-deck-head">
        <span className="djv-deck-badge">{id}</span>
        <div className="djv-deck-title">
          <b title={state.title}>{state.loading ? 'Analyzing…' : loaded ? state.title : 'Load a track'}</b>
          <small>
            {state.keyName ? `${state.keyName} · ${state.key}` : loaded ? state.key || 'Key —' : 'Drop a track here or double-click the browser'}
          </small>
        </div>
        <span className={`djv-deck-state ${playing ? 'on' : ''}`}>{playing ? 'PLAYING' : loaded ? 'CUED' : 'EMPTY'}</span>
        <button type="button" className="djv-icon-btn" disabled={!loaded} onClick={() => desk.eject(id)} title="Eject track">⏏</button>
      </div>

      <div
        className="djv-wave-box"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          const trackId = event.dataTransfer.getData('application/x-freq-track');
          if (trackId) {
            desk.loadTrackById(id, trackId);
            return;
          }
          const added = desk.addFiles(event.dataTransfer.files);
          if (added[0]) desk.loadDeck(id, added[0]);
        }}
      >
        <Waveform
          peaks={state.peaks}
          bands={state.low && state.mid && state.high ? { low: state.low, mid: state.mid, high: state.high } : null}
          color={DECK_COLOR[id]}
          progress={progress}
          duration={duration}
          mode="scroll"
          overlay={overlay}
          emptyLabel={state.loading ? 'ANALYZING…' : 'DROP A TRACK HERE'}
        />
        <Waveform
          peaks={state.peaks}
          bands={state.low && state.mid && state.high ? { low: state.low, mid: state.mid, high: state.high } : null}
          color={DECK_COLOR[id]}
          progress={progress}
          duration={duration}
          mode="overview"
          onSeek={(fraction) => desk.seek(id, fraction)}
          overlay={overlay}
          emptyLabel=""
        />
      </div>

      <div className="djv-readouts">
        <div className="djv-readout djv-readout-bpm">
          <span>BPM</span>
          <b>{shownBpm ? shownBpm.toFixed(1) : '—.—'}</b>
        </div>
        <div className="djv-readout djv-readout-key">
          <span>KEY</span>
          <b>{state.key || '—'}</b>
        </div>
        <div className="djv-readout">
          <span>PITCH</span>
          <b>{pct >= 0 ? '+' : ''}{pct.toFixed(1)}%</b>
        </div>
        <div className="djv-readout">
          <span>ELAPSED</span>
          <b ref={elapsed}>0:00.0</b>
        </div>
        <div className="djv-readout">
          <span>REMAIN</span>
          <b ref={remain}>-0:00.0</b>
        </div>
      </div>

      <div className="djv-deck-main">
        <div className="djv-platter-wrap">
          <div
            className={`djv-platter ${playing ? 'djv-platter-live' : ''} ${scrubbing ? 'djv-platter-grab' : ''}`}
            onPointerDown={platterDown}
            onPointerMove={platterMove}
            onPointerUp={platterUp}
            onPointerCancel={platterUp}
            title="Platter: drag left or right to scrub"
          >
            <div className="djv-disc" ref={disc}>
              <div className="djv-disc-groove" />
              <div className="djv-disc-label"><span>{id}</span></div>
              <div className="djv-disc-marker" />
            </div>
            <div className="djv-platter-cap">{playing ? 'PLAY' : loaded ? 'CUE' : '—'}</div>
          </div>
          <div className="djv-platter-actions">
            <button type="button" className={`djv-play ${playing ? 'djv-play-on' : ''}`} disabled={!loaded} onClick={() => void desk.play(id)} title="Play / pause">{playing ? '❚❚' : '▶'}</button>
            <button
              type="button"
              className="djv-cue"
              disabled={!loaded}
              onPointerDown={() => void desk.cueDown(id)}
              onPointerUp={() => desk.cueUp(id)}
              onPointerLeave={() => desk.cueUp(id)}
              onContextMenu={(event) => { event.preventDefault(); desk.setCue(id); }}
              title="Cue. Hold to preview. Right-click sets the cue point."
            >
              CUE
            </button>
          </div>
        </div>

        <div className="djv-deck-right">
          <div className="djv-transport">
            <button type="button" className={`djv-btn djv-btn-sync ${desk.sync[id] ? 'on' : ''}`} onClick={() => desk.toggleSync(id)} title="Match BPM and beat phase to the master deck">SYNC</button>
            <button type="button" className={`djv-btn ${desk.masterDeck === id ? 'on' : ''}`} onClick={() => desk.toggleMaster(id)} title="Tempo master">MASTER</button>
            <button type="button" className={`djv-btn ${desk.keyLock[id] ? 'on' : ''}`} onClick={() => desk.setKeyLock((current) => ({ ...current, [id]: !current[id] }))} title="Key lock keeps the musical key while pitch changes tempo">KEY LOCK</button>
            <button type="button" className={`djv-btn ${desk.slip[id] ? 'on' : ''}`} onClick={() => desk.toggleSlip(id)} title="Slip: loops and hot cues return to the running playhead">SLIP</button>
            <button type="button" className={`djv-btn ${desk.pfl[id] ? 'on' : ''}`} onClick={() => desk.setPfl((current) => ({ ...current, [id]: !current[id] }))} title="Cue to headphones">PFL</button>
            <button type="button" className={`djv-btn ${desk.fxOn[id] ? 'on' : ''}`} onClick={() => desk.setFxOn((current) => ({ ...current, [id]: !current[id] }))} title="Send to beat FX">FX</button>
          </div>

          <div className="djv-pad-modes">
            {PAD_MODES.map((item) => (
              <button key={item.id} type="button" className={`djv-pad-mode ${mode === item.id ? 'on' : ''}`} onClick={() => setMode(item.id)} title={item.label}>{item.short}</button>
            ))}
          </div>

          <div className="djv-pads">
            {Array.from({ length: 8 }, (_, index) => {
              const cue = desk.hotCues[id][index];
              const active = (mode === 'cue' && cue) || (mode === 'loop' && desk.loops[id]?.beats === LOOP_BEATS[index]) || (mode === 'key' && desk.semitones[id] === KEYS[index]) || (mode === 'sample' && sampleOn[index]);
              const color = mode === 'cue' && cue ? cue.color : HOT_COLORS[index];
              return (
                <button
                  key={index}
                  type="button"
                  className={`djv-pad ${active ? 'on' : ''}`}
                  style={{ ['--pad' as string]: color }}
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
                  title={mode === 'sample' ? sampleNames[index] || 'Load a sample' : mode === 'cue' ? (cue ? 'Jump. Right-click clears.' : 'Set hot cue') : padLabel(mode, index)}
                >
                  {mode === 'sample' && sampleNames[index] ? sampleNames[index]!.slice(0, 8) : padLabel(mode, index)}
                </button>
              );
            })}
          </div>

          <div className="djv-loops">
            <button type="button" className="djv-loop-btn" onClick={() => desk.markLoopIn(id)}>LOOP IN</button>
            <button type="button" className="djv-loop-btn" onClick={() => desk.markLoopOut(id)}>LOOP OUT</button>
            <button type="button" className={`djv-loop-btn ${desk.loops[id] ? 'on' : ''}`} onClick={() => (desk.loops[id] ? desk.exitLoop(id) : desk.reloop(id))}>{desk.loops[id] ? 'EXIT LOOP' : 'RELOOP'}</button>
            <button type="button" className="djv-loop-btn" onClick={() => desk.scaleLoop(id, 0.5)} title="Halve loop">1/2</button>
            <button type="button" className="djv-loop-btn" onClick={() => desk.scaleLoop(id, 2)} title="Double loop">×2</button>
            <button type="button" className="djv-loop-btn" onClick={() => desk.addMemory(id)} title="Store a memory cue">MEM</button>
          </div>

          <div className="djv-deck-foot">
            <button type="button" className="djv-chip" onClick={() => desk.tap(id)} title="Tap tempo">TAP</button>
            <button type="button" className="djv-chip" onClick={() => desk.nudgeGrid(id, -0.01)} title="Nudge beat grid earlier">GRID ‹</button>
            <button type="button" className="djv-chip" onClick={() => desk.nudgeGrid(id, 0.01)} title="Nudge beat grid later">GRID ›</button>
            <span className="djv-shift mono">{desk.semitones[id] > 0 ? `+${desk.semitones[id]}` : desk.semitones[id]} st</span>
          </div>
        </div>

        <div className="djv-pitch-col" onDoubleClick={() => desk.setPitch((current) => ({ ...current, [id]: 0 }))}>
          <button type="button" className="djv-chip djv-bend" onPointerDown={() => engine.nudge(id, 0.97)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend down">−</button>
          <div className="djv-pitch">
            <span>PITCH ±{desk.pitchRange}%</span>
            <VFader
              value={desk.pitch[id]}
              min={-desk.pitchRange}
              max={desk.pitchRange}
              step={0.01}
              label={`Deck ${id} pitch`}
              onChange={(value) => desk.setPitch((current) => ({ ...current, [id]: value }))}
            />
          </div>
          <button type="button" className="djv-chip djv-bend" onPointerDown={() => engine.nudge(id, 1.03)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend up">+</button>
          <button type="button" className="djv-chip" onClick={() => desk.setPitch((current) => ({ ...current, [id]: 0 }))} title="Reset pitch">0</button>
        </div>
      </div>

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
    </div>
  );
}

function Mixer({ engine, desk, showMaster }: { engine: StudioEngine; desk: Desk; showMaster?: boolean }) {
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [recOn, setRecOn] = useState(false);
  const [hpDevice, setHpDevice] = useState('');
  const showMics = useMics();
  const djMic = showMics.mics.find((mic) => mic.team === 'dj');
  const micOwner = readAppRole() === 'dj' ? 'dj' : 'host';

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

  return (
    <div className="djv-mixer">
      <div className="djv-mixer-head">
        <b>MIXER</b>
        <button type="button" className={`djv-chip ${recOn ? 'djv-rec-on' : ''}`} onClick={() => void toggleRec()}>{recOn ? '■ STOP REC' : '● REC'}</button>
      </div>

      <div className="djv-strips">
        {desk.activeDecks.map((id, index) => (
          <div key={id} className="djv-strip" style={{ ['--deck' as string]: DECK_COLOR[id] }}>
            <div className="djv-strip-top">
              <span className="djv-strip-ch">CH {index + 1} · {id}</span>
              <div className="djv-strip-toggles">
                <button type="button" className={`djv-mini-btn ${desk.pfl[id] ? 'on' : ''}`} onClick={() => desk.setPfl((current) => ({ ...current, [id]: !current[id] }))} title="Cue to headphones">PFL</button>
                <button type="button" className={`djv-mini-btn ${desk.fxOn[id] ? 'on' : ''}`} onClick={() => desk.setFxOn((current) => ({ ...current, [id]: !current[id] }))} title="Beat FX send">FX</button>
              </div>
            </div>
            <div className="djv-knobs">
              <Knob label="HI" value={desk.eq[id].hi} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], hi: value } }))} />
              <Knob label="MID" value={desk.eq[id].mid} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], mid: value } }))} />
              <Knob label="LOW" value={desk.eq[id].low} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], low: value } }))} />
              <Knob label="FLT" value={desk.filter[id]} min={-1} max={1} step={0.01} onChange={(value) => desk.setFilter((current) => ({ ...current, [id]: value }))} />
            </div>
            <div className="djv-strip-fader">
              <Meter read={() => engine.level(id)} />
              <VFader value={desk.fader[id]} min={0} max={1} step={0.01} label={`Channel ${index + 1} fader`} onChange={(value) => desk.setFader((current) => ({ ...current, [id]: value }))} />
            </div>
            <div className="djv-assign">
              {(['A', 'THRU', 'B'] as const).map((side) => (
                <button key={side} type="button" className={`djv-mini-btn ${desk.assign[id] === side ? 'on' : ''}`} onClick={() => desk.setAssign((current) => ({ ...current, [id]: side }))} title={side === 'THRU' ? 'Bypass crossfader' : `Assign to crossfader ${side}`}>
                  {side === 'THRU' ? 'THRU' : `→${side}`}
                </button>
              ))}
            </div>
          </div>
        ))}

        <div className="djv-strip djv-strip-mic">
          <div className="djv-strip-top"><span className="djv-strip-ch">MIC</span></div>
          <div className="djv-strip-fader">
            <Meter read={() => engine.level('MIC')} />
            <VFader
              value={djMic?.gain ?? desk.micGain}
              min={0}
              max={1.5}
              step={0.01}
              label="Mic level"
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
            className={`djv-mini-btn ${djMic ? 'on' : ''}`}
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

        <div className="djv-strip djv-strip-master">
          <div className="djv-strip-top"><span className="djv-strip-ch">MASTER</span></div>
          <div className="djv-strip-fader">
            <Meter read={() => engine.level('MASTER')} />
            {showMaster && <VFader value={desk.master} min={0} max={1.5} step={0.01} label="Master" onChange={desk.setMaster} />}
          </div>
          <span className="djv-strip-val">{Math.round(desk.master * 100)}</span>
        </div>
      </div>

      <div className="djv-xfader">
        <span className="djv-xf-a">A</span>
        <input className="hfader" type="range" aria-label="Crossfader" min={0} max={1} step={0.01} value={desk.cross} onChange={(event) => desk.setCross(Number(event.target.value))} onDoubleClick={() => desk.setCross(0.5)} />
        <span className="djv-xf-b">B</span>
      </div>

      <div className="djv-fx-row">
        <span className="djv-fx-label">BEAT FX</span>
        <select className="input select djv-select" aria-label="Beat FX" value={desk.fxType} onChange={(event) => desk.setFxType(event.target.value as Desk['fxType'])}>
          <option value="off">OFF</option>
          <option value="echo">ECHO</option>
          <option value="delay">DELAY</option>
          <option value="reverb">REVERB</option>
          <option value="flanger">FLANGER</option>
          <option value="phaser">PHASER</option>
          <option value="crush">CRUSHER</option>
          <option value="filter">FILTER</option>
        </select>
        <div className="djv-fx-beats">
          {[0.25, 0.5, 1, 2, 4, 8].map((beats) => (
            <button key={beats} type="button" className={`djv-mini-btn ${desk.fxBeats === beats ? 'on' : ''}`} onClick={() => desk.setFxBeats(beats)}>{beats < 1 ? `1/${1 / beats}` : beats}</button>
          ))}
        </div>
        <label className="djv-fx-depth">
          <span>DEPTH</span>
          <input className="hslider" type="range" min={0} max={1} step={0.01} aria-label="FX depth" value={desk.fxWet} onChange={(event) => desk.setFxWet(Number(event.target.value))} />
        </label>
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
            <span>Crossfader</span>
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
    </div>
  );
}

const MIDI_ROWS: { id: string; label: string }[] = [
  { id: 'cross', label: 'Crossfader' },
  { id: 'fxwet', label: 'FX depth' },
  { id: 'mic', label: 'Mic level' },
  { id: 'mastergain', label: 'Master' },
  { id: 'browse', label: 'Browse / select track' },
  { id: 'quantize', label: 'Quantize' },
  ...DECKS.flatMap((deck) => [
    { id: `play:${deck}`, label: `Deck ${deck} play` },
    { id: `cue:${deck}`, label: `Deck ${deck} cue` },
    { id: `sync:${deck}`, label: `Deck ${deck} sync` },
    { id: `master:${deck}`, label: `Deck ${deck} master` },
    { id: `pfl:${deck}`, label: `Deck ${deck} cue/PFL` },
    { id: `slip:${deck}`, label: `Deck ${deck} slip` },
    { id: `key:${deck}`, label: `Deck ${deck} key lock` },
    { id: `fx:${deck}`, label: `Deck ${deck} FX` },
    { id: `load:${deck}`, label: `Load track to deck ${deck}` },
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

export function DjWorkspace({ engine, desk, onQueue, showMaster = true }: { engine: StudioEngine; desk: Desk; onQueue?: (track: Parameters<Desk['loadDeck']>[1]) => void; showMaster?: boolean }) {
  const [modes, setModes] = useState<Record<DeckId, PadMode>>({ A: 'cue', B: 'cue', C: 'cue', D: 'cue' });
  const [sampleNames, setSampleNames] = useState<(string | null)[]>(Array.from({ length: 8 }, () => null));
  const [sampleOn, setSampleOn] = useState<boolean[]>(Array.from({ length: 8 }, () => false));
  const [sampleLoop, setSampleLoop] = useState(false);
  const [midiOpen, setMidiOpen] = useState(false);
  const [connectRequest, setConnectRequest] = useState(() => (takeConnectRequest() ? 1 : 0));
  const online = useOnline();
  const link = useControllerLink(desk);
  const midi = useMidi((action, value, edge, raw) => desk.midi(action, value, edge, raw));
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

  const midiRows = MIDI_ROWS.filter((row) => {
    const deck = row.id.split(':')[1] as DeckId | undefined;
    return !deck || !DECKS.includes(deck) || desk.activeDecks.includes(deck);
  });
  const deckPanel = (id: DeckId, compact = false) => (
    <DeckColumn
      key={id}
      id={id}
      engine={engine}
      desk={desk}
      compact={compact}
      mode={modes[id]}
      setMode={(mode) => setModes((current) => ({ ...current, [id]: mode }))}
      sampleNames={sampleNames}
      sampleOn={sampleOn}
      onSample={hitSample}
      onLoadSample={loadSample}
    />
  );

  return (
    <div className={`dj-screen djv decks-${desk.deckCount}`}>
      <header className="djv-bar">
        <div className="djv-brand">
          <span className="djv-mark">DJ</span>
          <div>
            <b>DJ DECK</b>
            <small>{desk.hardwareLabel ? `${desk.hardwareLabel} · ${desk.deckCount} decks` : `Laptop · ${desk.deckCount} decks`}</small>
          </div>
        </div>

        <ControllerDeck link={link} openSignal={connectRequest} midiActive={midiOpen} onMidiOpen={() => setMidiOpen((open) => !open)} />

        <div className="djv-bar-actions">
          <span
            className={`djv-net ${online ? 'djv-net-on' : 'djv-net-off'}`}
            title={online ? 'Online. Account and station sync are available.' : 'Offline. Local playback, crates, analysis, and controllers still work.'}
          >
            <i />{online ? 'ONLINE' : 'OFFLINE · LOCAL OK'}
          </span>
          <div className="djv-decks-ctl">
            <button type="button" className="djv-chip" onClick={desk.removeDeck} disabled={desk.deckCount <= 2}>− DECK</button>
            <span className="djv-deck-count">{desk.deckCount} DECKS</span>
            <button type="button" className="djv-chip" onClick={desk.addDeck} disabled={desk.deckCount >= 4}>+ DECK</button>
          </div>
          <button
            type="button"
            className={`djv-chip ${sampleLoop ? 'on' : ''}`}
            onClick={() => {
              const next = !sampleLoop;
              setSampleLoop(next);
              engine.setSampleLoop(next);
            }}
          >
            SAMPLER LOOP
          </button>
          <button type="button" className={`djv-chip ${midiOpen ? 'on' : ''}`} onClick={() => setMidiOpen((open) => !open)} title="Open the MIDI monitor and MIDI Learn">MIDI MONITOR</button>
        </div>
      </header>

      <section className={`djv-stage ${desk.deckCount > 2 ? 'djv-stage-multi' : ''}`}>
        {deckPanel('A')}
        <Mixer engine={engine} desk={desk} showMaster={showMaster} />
        {deckPanel('B')}
        {desk.activeDecks.includes('C') && deckPanel('C', true)}
        {desk.activeDecks.includes('D') && deckPanel('D', true)}
      </section>

      <section className="djv-browser">
        <LibraryView desk={desk} onQueue={onQueue} />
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
                <button type="button" className="djv-chip" onClick={() => setMidiOpen(false)}>Close</button>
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

            <p className="djv-modal-tip">
              {midi.armed
                ? `Now move the knob, fader, or pad you want for ${MIDI_ROWS.find((row) => row.id === midi.armed)?.label}. Press Esc or click the row again to cancel.`
                : 'DDJ-1000, DDJ-RB, DDJ-400 and similar Pioneer models work automatically. Click a control below, then move the matching knob, fader, or pad to bind a control FREQ does not map yet. Right-click a row to remove a custom binding.'}
            </p>
            <div className="djv-modal-grid">
              {midiRows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  className={`djv-midi-bind ${midi.armed === row.id ? 'on' : ''}`}
                  onClick={() => midi.setArmed(midi.armed === row.id ? null : row.id)}
                  onContextMenu={(event) => { event.preventDefault(); midi.clear(row.id); }}
                >
                  <b>{row.label}</b>
                  <span>{midi.label(row.id) || 'Learn'}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
