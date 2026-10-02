import React, { useEffect, useRef, useState } from 'react';
import { useMidi } from '../dj/midi';
import { readAppRole } from '../appRole';
import { connectMics, onConnectOpen, takeConnectRequest } from '../gear/access';
import { scanGear } from '../gear/scan';
import { addShowMic, removeShowMic, setMicLevel, useMics } from '../mics';
import { formatClock } from '../dj/theory';
import type { DeckId, StudioEngine } from '../studioEngine';
import { DECKS, DECK_COLOR, HOT_COLORS, LibraryView, type Desk } from './Desk';
import { Dock } from './Dock';
import { ConnectGear } from './ConnectGear';
import { MicRack } from './MicRack';
import { Meter } from './Meter';
import { VFader } from './Dock';
import { Waveform } from './Waveform';

const PAD_MODES = [
  { id: 'cue', label: 'HOT CUE' },
  { id: 'loop', label: 'LOOP' },
  { id: 'jump', label: 'JUMP' },
  { id: 'sample', label: 'SAMPLER' },
  { id: 'key', label: 'KEY' },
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
  return (
    <label className="knob" title={`${label} ${value.toFixed(2)}`}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(event) => onChange(Number(event.target.value))} onDoubleClick={() => onChange((min + max) / 2)} />
    </label>
  );
}

function DeckPanel({
  id,
  engine,
  desk,
  compact,
  mode,
  setMode,
  sampleNames,
  sampleOn,
  onSample,
  onLoadSample,
}: {
  id: DeckId;
  engine: StudioEngine;
  desk: Desk;
  compact?: boolean;
  mode: PadMode;
  setMode: (mode: PadMode) => void;
  sampleNames: (string | null)[];
  sampleOn: boolean[];
  onSample: (index: number) => void;
  onLoadSample: (index: number, file: File) => void;
}) {
  const state = desk.decks[id];
  const elapsed = useRef<HTMLSpanElement>(null);
  const remain = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadSlot = useRef(0);
  const loaded = Boolean(state.url);
  const pct = (engine.currentRate(id) - 1) * 100;
  const shownBpm = state.bpm ? state.bpm * engine.currentRate(id) : 0;

  useEffect(() => {
    let raf = 0;
    let last = false;
    const tick = () => {
      const pos = engine.position(id);
      if (elapsed.current) elapsed.current.textContent = formatClock(pos.time);
      if (remain.current) remain.current.textContent = pos.duration ? `-${formatClock(Math.max(0, pos.duration - pos.time))}` : '-0:00.0';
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

  return (
    <div
      className={`deck ${compact ? 'deck-compact' : ''} ${playing ? 'deck-playing' : ''}`}
      style={{ ['--deck' as string]: DECK_COLOR[id] }}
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
      <div className="deck-head">
        <span className="deck-badge">{id}</span>
        <div className="deck-meta">
          <div className="deck-title" title={state.title}>{state.loading ? 'Analyzing…' : state.title}</div>
          <div className="deck-sub">
            {loaded ? (playing ? 'PLAYING' : 'PAUSED') : 'EJECTED'}
            {state.key ? ` · ${state.key}${state.keyName ? ` ${state.keyName}` : ''}` : ''}
          </div>
        </div>
        <div className="deck-bpm">
          <b className="mono">{shownBpm ? shownBpm.toFixed(1) : '—.—'}</b>
          <span>BPM</span>
        </div>
        <div className="deck-time">
          <span ref={elapsed} className="deck-elapsed">0:00.0</span>
          <span ref={remain} className="deck-remain">-0:00.0</span>
        </div>
      </div>
      <div className="deck-body">
        <div className="deck-waves">
          <Waveform
            peaks={state.peaks}
            bands={state.low && state.mid && state.high ? { low: state.low, mid: state.mid, high: state.high } : null}
            color={DECK_COLOR[id]}
            progress={progress}
            duration={duration}
            mode="scroll"
            overlay={overlay}
            emptyLabel={state.loading ? 'ANALYZING…' : 'DROP A TRACK FROM THE LIBRARY'}
          />
          {!compact && (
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
          )}
          <div className="transport">
            <button type="button" className="t-btn" disabled={!loaded} onPointerDown={() => void desk.cueDown(id)} onPointerUp={() => desk.cueUp(id)} onPointerLeave={() => desk.cueUp(id)} onContextMenu={(event) => { event.preventDefault(); desk.setCue(id); }} title="Cue. Right-click sets the cue. Hold previews while paused.">CUE</button>
            <button type="button" className={`t-btn t-play ${playing ? 't-on' : ''}`} disabled={!loaded} onClick={() => void desk.play(id)}>{playing ? '❚❚' : '▶'}</button>
            <button type="button" className="t-btn" disabled={!loaded} onClick={() => desk.eject(id)} title="Eject">⏏</button>
            <button type="button" className={`t-btn ${desk.sync[id] ? 't-on' : ''}`} onClick={() => desk.toggleSync(id)} title="Match BPM and phase to the master deck">SYNC</button>
            <button type="button" className={`t-btn ${desk.masterDeck === id ? 't-on' : ''}`} onClick={() => desk.toggleMaster(id)} title="Tempo master">MST</button>
            <button type="button" className={`t-btn ${desk.keyLock[id] ? 't-on' : ''}`} onClick={() => desk.setKeyLock((current) => ({ ...current, [id]: !current[id] }))} title="Key lock keeps the musical key while the pitch fader changes tempo">KEY</button>
            <button type="button" className={`t-btn ${desk.slip[id] ? 't-on' : ''}`} onClick={() => desk.toggleSlip(id)} title="Slip: loops and hot cues return to the running playhead">SLIP</button>
            <button type="button" className="t-btn t-mini" onPointerDown={() => engine.nudge(id, 0.97)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend down">−</button>
            <button type="button" className="t-btn t-mini" onPointerDown={() => engine.nudge(id, 1.03)} onPointerUp={() => engine.nudge(id, 1)} onPointerLeave={() => engine.nudge(id, 1)} title="Pitch bend up">+</button>
            <div className="pitch-readout">
              <span>PITCH</span>
              <b>{pct >= 0 ? '+' : ''}{pct.toFixed(1)}%</b>
            </div>
          </div>
          <div className="deck-tools">
            <button type="button" className="t-btn t-mini" onClick={() => desk.tap(id)} title="Tap tempo">TAP</button>
            <button type="button" className="t-btn t-mini" onClick={() => desk.nudgeGrid(id, -0.01)} title="Nudge beat grid earlier">‹</button>
            <button type="button" className="t-btn t-mini" onClick={() => desk.nudgeGrid(id, 0.01)} title="Nudge beat grid later">›</button>
            <button type="button" className="t-btn" onClick={() => desk.markLoopIn(id)}>IN</button>
            <button type="button" className="t-btn" onClick={() => desk.markLoopOut(id)}>OUT</button>
            <button type="button" className="t-btn t-mini" onClick={() => desk.scaleLoop(id, 0.5)} title="Halve loop">1/2</button>
            <button type="button" className="t-btn t-mini" onClick={() => desk.scaleLoop(id, 2)} title="Double loop">×2</button>
            <button type="button" className={`t-btn ${desk.loops[id] ? 't-on' : ''}`} onClick={() => (desk.loops[id] ? desk.exitLoop(id) : desk.reloop(id))}>{desk.loops[id] ? 'EXIT' : 'RELOOP'}</button>
            <button type="button" className="t-btn" onClick={() => desk.addMemory(id)} title="Store a memory cue">MEM</button>
            <span className="deck-shift mono">{desk.semitones[id] > 0 ? `+${desk.semitones[id]}` : desk.semitones[id]} st</span>
          </div>
          <div className="pad-modes">
            {PAD_MODES.map((item) => (
              <button key={item.id} type="button" className={`pad-mode ${mode === item.id ? 'pad-mode-on' : ''}`} onClick={() => setMode(item.id)}>{item.label}</button>
            ))}
          </div>
          <div className="pads">
            {Array.from({ length: 8 }, (_, index) => {
              const cue = desk.hotCues[id][index];
              const active = (mode === 'cue' && cue) || (mode === 'loop' && desk.loops[id]?.beats === LOOP_BEATS[index]) || (mode === 'key' && desk.semitones[id] === KEYS[index]) || (mode === 'sample' && sampleOn[index]);
              const color = mode === 'cue' && cue ? cue.color : HOT_COLORS[index];
              return (
                <button
                  key={index}
                  type="button"
                  className={`pad ${active ? 'pad-on' : ''}`}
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
        <div className="deck-pitch" onDoubleClick={() => desk.setPitch((current) => ({ ...current, [id]: 0 }))}>
          <VFader
            value={desk.pitch[id]}
            min={-desk.pitchRange}
            max={desk.pitchRange}
            step={0.01}
            label={`Deck ${id} pitch`}
            onChange={(value) => desk.setPitch((current) => ({ ...current, [id]: value }))}
          />
        </div>
      </div>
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
    <div className="mixer mixer-pro">
      <div className="mixer-title">
        <span>MIXER</span>
        <button type="button" className={`btn btn-sm ${recOn ? 'btn-stop' : ''}`} onClick={() => void toggleRec()}>{recOn ? 'STOP REC' : 'REC'}</button>
      </div>
      <div className="strips">
        {desk.activeDecks.map((id, index) => (
          <div key={id} className="strip strip-pro" style={{ ['--deck' as string]: DECK_COLOR[id] }}>
            <button type="button" className={`mic-btn ${desk.pfl[id] ? 'mic-on' : ''}`} onClick={() => desk.setPfl((current) => ({ ...current, [id]: !current[id] }))}>CUE</button>
            <div className="strip-label">CH {index + 1}</div>
            <div className="strip-body">
              <Meter read={() => engine.level(id)} />
              <VFader value={desk.fader[id]} min={0} max={1} step={0.01} label={`Channel ${index + 1} fader`} onChange={(value) => desk.setFader((current) => ({ ...current, [id]: value }))} />
            </div>
            <div className="eqs">
              <Knob label="HI" value={desk.eq[id].hi} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], hi: value } }))} />
              <Knob label="MID" value={desk.eq[id].mid} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], mid: value } }))} />
              <Knob label="LOW" value={desk.eq[id].low} min={0} max={1} step={0.01} onChange={(value) => desk.setEq((current) => ({ ...current, [id]: { ...current[id], low: value } }))} />
            </div>
            <Knob label="FILT" value={desk.filter[id]} min={-1} max={1} step={0.01} onChange={(value) => desk.setFilter((current) => ({ ...current, [id]: value }))} />
            <div className="assign">
              {(['A', 'THRU', 'B'] as const).map((side) => (
                <button key={side} type="button" className={`assign-btn ${desk.assign[id] === side ? 'assign-on' : ''}`} onClick={() => desk.setAssign((current) => ({ ...current, [id]: side }))}>{side === 'THRU' ? 'T' : side}</button>
              ))}
            </div>
            <button type="button" className={`mic-btn ${desk.fxOn[id] ? 'mic-on' : ''}`} onClick={() => desk.setFxOn((current) => ({ ...current, [id]: !current[id] }))}>FX</button>
          </div>
        ))}
        <div className="strip strip-pro">
          <div className="strip-label">MIC</div>
          <div className="strip-body">
            <Meter read={() => engine.level('MIC')} />
            <VFader value={djMic?.gain ?? desk.micGain} min={0} max={1.5} step={0.01} label="Mic level" onChange={(value) => { if (djMic) setMicLevel(djMic.id, value); else { desk.setMicGain(value); engine.setMicGain(value); } }} />
          </div>
          <button
            type="button"
            className={`mic-btn ${djMic ? 'mic-on' : ''}`}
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
            {djMic ? 'ON' : 'ADD'}
          </button>
        </div>
        <div className="strip strip-pro">
          <div className="strip-label">MST</div>
          <div className="strip-body">
            <Meter read={() => engine.level('MASTER')} />
            {showMaster && <VFader value={desk.master} min={0} max={1.5} step={0.01} label="Master" onChange={desk.setMaster} />}
          </div>
          <span className="strip-val">{Math.round(desk.master * 100)}</span>
        </div>
      </div>
      <div className="xfader">
        <span className="xf-a">A</span>
        <input className="hfader" type="range" aria-label="Crossfader" min={0} max={1} step={0.01} value={desk.cross} onChange={(event) => desk.setCross(Number(event.target.value))} onDoubleClick={() => desk.setCross(0.5)} />
        <span className="xf-b">B</span>
      </div>
      <div className="mixer-extra">
        <MicRack desk={micOwner} teams={['dj']} />
        <label className="field">
          <span>Cross curve</span>
          <select className="input select" value={desk.curve} onChange={(event) => desk.setCurve(event.target.value as Desk['curve'])}>
            <option value="smooth">Smooth</option>
            <option value="linear">Linear</option>
            <option value="cut">Cut</option>
          </select>
        </label>
        <label className="field">
          <span>Pitch range ±{desk.pitchRange}%</span>
          <select className="input select" value={desk.pitchRange} onChange={(event) => desk.setPitchRange(Number(event.target.value) as Desk['pitchRange'])}>
            {[6, 8, 10, 16, 50].map((range) => <option key={range} value={range}>±{range}%</option>)}
          </select>
        </label>
        <button type="button" className={`btn btn-sm ${desk.quantize ? 'btn-on' : ''}`} onClick={() => desk.setQuantize((on) => !on)}>Quantize</button>
        <label className="field">
          <span>Beat FX</span>
          <select className="input select" value={desk.fxType} onChange={(event) => desk.setFxType(event.target.value as Desk['fxType'])}>
            <option value="off">Off</option>
            <option value="echo">Echo</option>
            <option value="delay">Delay</option>
            <option value="reverb">Reverb</option>
            <option value="flanger">Flanger</option>
            <option value="phaser">Phaser</option>
            <option value="crush">Crusher</option>
            <option value="filter">Filter sweep</option>
          </select>
        </label>
        <div className="beats">
          {[0.25, 0.5, 1, 2, 4, 8].map((beats) => (
            <button key={beats} type="button" className={`t-btn t-mini ${desk.fxBeats === beats ? 't-on' : ''}`} onClick={() => desk.setFxBeats(beats)}>{beats < 1 ? `1/${1 / beats}` : beats}</button>
          ))}
        </div>
        <label className="field grow">
          <span>FX depth {Math.round(desk.fxWet * 100)}%</span>
          <input className="hslider" type="range" min={0} max={1} step={0.01} value={desk.fxWet} onChange={(event) => desk.setFxWet(Number(event.target.value))} />
        </label>
        <label className="field">
          <span>Headphones</span>
          <select className="input select" value={hpDevice} onChange={(event) => { setHpDevice(event.target.value); void engine.setHeadphoneDevice(event.target.value); }}>
            <option value="">Same output</option>
            {outputs.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label || 'Output'}</option>)}
          </select>
        </label>
        <label className="field grow">
          <span>Cue mix</span>
          <input className="hslider" type="range" min={0} max={1} step={0.01} defaultValue={0} onChange={(event) => engine.setCueMix(Number(event.target.value))} />
        </label>
        <label className="field grow">
          <span>Cue level</span>
          <input className="hslider" type="range" min={0} max={1.5} step={0.01} defaultValue={0.85} onChange={(event) => engine.setHeadphoneLevel(Number(event.target.value))} />
        </label>
      </div>
    </div>
  );
}

const MIDI_ROWS: { id: string; label: string }[] = [
  { id: 'cross', label: 'Crossfader' },
  { id: 'fxwet', label: 'FX depth' },
  { id: 'mic', label: 'Mic level' },
  { id: 'mastergain', label: 'Master' },
  ...DECKS.flatMap((deck) => [
    { id: `play:${deck}`, label: `Deck ${deck} play` },
    { id: `cue:${deck}`, label: `Deck ${deck} cue` },
    { id: `sync:${deck}`, label: `Deck ${deck} sync` },
    { id: `master:${deck}`, label: `Deck ${deck} master` },
    { id: `pfl:${deck}`, label: `Deck ${deck} cue/PFL` },
    { id: `slip:${deck}`, label: `Deck ${deck} slip` },
    { id: `key:${deck}`, label: `Deck ${deck} key lock` },
    { id: `fx:${deck}`, label: `Deck ${deck} FX` },
    { id: `fader:${deck}`, label: `Deck ${deck} fader` },
    { id: `pitch:${deck}`, label: `Deck ${deck} pitch` },
    { id: `filter:${deck}`, label: `Deck ${deck} filter` },
    { id: `trim:${deck}`, label: `Deck ${deck} trim` },
    { id: `eqhi:${deck}`, label: `Deck ${deck} EQ high` },
    { id: `eqmid:${deck}`, label: `Deck ${deck} EQ mid` },
    { id: `eqlow:${deck}`, label: `Deck ${deck} EQ low` },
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
  const [connectOpen, setConnectOpen] = useState(takeConnectRequest);
  const midi = useMidi((action, value, edge) => desk.midi(action, value, edge));
  const deskRef = useRef(desk);
  deskRef.current = desk;
  const noteHardware = desk.noteHardware;
  const micDesk = readAppRole() === 'dj' ? 'dj' : 'host';

  useEffect(() => {
    noteHardware('midi', midi.inputs);
  }, [midi.inputs, noteHardware]);

  useEffect(() => onConnectOpen(() => setConnectOpen(true)), []);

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
  const extraDecks = desk.activeDecks.filter((id) => id === 'C' || id === 'D');
  const auxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (extraDecks.length) auxRef.current?.scrollIntoView({ block: 'nearest' });
  }, [extraDecks.length]);

  return (
    <div className={`dj-screen ${desk.deckCount > 2 ? 'decks-extra' : ''}`}>
      <div className="deck-bar">
        <span>
          {desk.hardwareLabel
            ? `${desk.hardwareLabel} · ${desk.deckCount} decks`
            : `Laptop · ${desk.deckCount} decks`}
        </span>
        <span className="dim">{desk.hardwareLabel ? 'Controller connected.' : 'Plug in a DDJ, CDJ, or mic, then Connect.'}</span>
        <button type="button" className={`btn btn-sm ${connectOpen ? 'btn-on' : ''}`} onClick={() => { void scanGear(); setConnectOpen(true); }}>Connect</button>
        <button type="button" className="btn btn-sm" onClick={desk.removeDeck} disabled={desk.deckCount <= 2}>Remove deck</button>
        <button type="button" className="btn btn-sm" onClick={desk.addDeck} disabled={desk.deckCount >= 4}>Add deck</button>
      </div>
      {connectOpen && (
        <ConnectGear
          onMidi={(names) => noteHardware('midi', names)}
          onDevices={(names) => noteHardware('devices', names)}
          onClose={() => setConnectOpen(false)}
          micDesk={micDesk}
          micTeam="dj"
        />
      )}
      <div className="desk">
        <div className="desk-main">
          <DeckPanel id="A" engine={engine} desk={desk} compact={desk.deckCount > 2} mode={modes.A} setMode={(mode) => setModes((current) => ({ ...current, A: mode }))} sampleNames={sampleNames} sampleOn={sampleOn} onSample={hitSample} onLoadSample={loadSample} />
          <Mixer engine={engine} desk={desk} showMaster={showMaster} />
          <DeckPanel id="B" engine={engine} desk={desk} compact={desk.deckCount > 2} mode={modes.B} setMode={(mode) => setModes((current) => ({ ...current, B: mode }))} sampleNames={sampleNames} sampleOn={sampleOn} onSample={hitSample} onLoadSample={loadSample} />
        </div>
        {extraDecks.length > 0 && (
          <div className="desk-aux" ref={auxRef}>
            {extraDecks.map((id) => (
              <DeckPanel key={id} id={id} engine={engine} desk={desk} compact mode={modes[id]} setMode={(mode) => setModes((current) => ({ ...current, [id]: mode }))} sampleNames={sampleNames} sampleOn={sampleOn} onSample={hitSample} onLoadSample={loadSample} />
            ))}
          </div>
        )}
      </div>
      <div className="lower lower-single dj-lib">
        <Dock
          title="Collection"
          className="lower-lib"
          actions={(
            <>
              <button type="button" className={`btn btn-sm ${sampleLoop ? 'btn-on' : ''}`} onClick={() => { const next = !sampleLoop; setSampleLoop(next); engine.setSampleLoop(next); }}>Sampler loop</button>
              <button type="button" className={`btn btn-sm ${midiOpen ? 'btn-on' : ''}`} onClick={() => setMidiOpen((open) => !open)}>MIDI</button>
            </>
          )}
        >
          <div className="lib-wrap">
            {midiOpen && (
              <div className="midi-panel">
                <div className="midi-head">
                  <span>{midi.inputs.length ? midi.inputs.join(', ') : 'No MIDI input yet'}</span>
                  <span className="dim">{midi.error || (midi.armed ? `Move a control to bind ${MIDI_ROWS.find((row) => row.id === midi.armed)?.label}` : 'Click Learn, then move a knob, fader, or pad.')}</span>
                  <button type="button" className="btn btn-sm" onClick={() => midi.clearAll()}>Clear map</button>
                </div>
                <div className="midi-grid">
                  {midiRows.map((row) => (
                    <button key={row.id} type="button" className={`midi-bind ${midi.armed === row.id ? 'midi-arm' : ''}`} onClick={() => midi.setArmed(midi.armed === row.id ? null : row.id)} onContextMenu={(event) => { event.preventDefault(); midi.clear(row.id); }}>
                      <b>{row.label}</b>
                      <span>{midi.label(row.id) || 'Learn'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <LibraryView desk={desk} onQueue={onQueue} />
          </div>
        </Dock>
      </div>
    </div>
  );
}
