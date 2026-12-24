import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FreqMark from './FreqMark';
import { DeskAudioEngine, type DeskFxType } from '../lib/deskAudio';
import { useDeskMidi, type UseDeskMidi } from '../lib/useDeskMidi';
import { FeedbackEngine, feedbackModelFor, messageBytes, type DeckFeedbackState, type FeedbackState } from '../desktop/src/dj/midiOut';
import { DESK_LEARN_TARGETS, jogBendFactor, jogKind, jogSeekOffset, profileHasLights } from '../shared/deskMidi';
import { parseAudioTags } from '../shared/audioTags';
import { quickWaveformFromBytes } from '../shared/quickWaveform';
import DeskLibraryPanel from './DeskLibraryPanel';
import DeskLivePanel from './DeskLivePanel';
import DeskInstallButton from './DeskInstallButton';
import { useOnline } from '../lib/useOnline';
import { useDeskLibrary } from '../lib/useDeskLibrary';
import { useDeskGoLive } from '../lib/useDeskGoLive';
import { useDeskCohostBridge, type CohostBridgeInfo } from '../lib/useDeskCohostBridge';
import { currentAirTrack } from '../shared/deskLive';
import {
  applyDeskCohostCommand,
  buildDeskCohostSnapshot,
  deskLibraryItems,
  type DeskCohostActions,
} from '../shared/deskCohost';
import type { CohostStateSnapshot } from '../shared/cohost';
import { canUseDeck, type TeamRole } from '../shared/channelTeam';
import { fetchChannelTeam } from '../services/teamService';
import {
  analysisFromRecord,
  formatLoudness,
  syncTempoPercent,
  type LibraryTrack,
  type StoredDeskAnalysis,
} from '../shared/deskLibrary';
import {
  LOOP_LENGTHS,
  addToPlaylist,
  bpmLabel,
  clamp,
  clearHotCue,
  emptyHotCues,
  formatTime,
  describeTrack,
  loopFromPosition,
  shouldDrawFrame,
  stepPlaylist,
  tempoToRate,
  triggerHotCue,
  xToFraction,
  type DeskDeckId,
  type Loop,
  type XfAssign,
} from '../shared/deskState';

const GREEN = '#8fae7b';
const GREEN_BRIGHT = '#adc899';
const GREEN_DIM = '#6e8a5e';

const PAD_MODE_ORDER = ['cue', 'loop', 'jump', 'fx', 'sampler', 'roller', 'key'];
const PAD_MODE_SHORT: Record<string, string> = {
  cue: 'CUE', loop: 'LOOP', jump: 'JUMP', fx: 'FX', sampler: 'SMP', roller: 'ROL', key: 'KEY',
};
const PAD_LOOP_SECONDS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
const PAD_JUMPS_BEATS = [-16, -8, -4, -1, 1, 4, 8, 16];
const PAD_FX_TYPES: DeskFxType[] = ['echo', 'delay', 'reverb', 'flanger'];
const FX_BEAT_OPTIONS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
// Beat length from the track BPM (120 BPM fallback until analysis lands).
function beatSecondsFor(bpm: number | null | undefined): number {
  return 60 / (bpm && bpm > 0 ? bpm : 120);
}

/** C/D hardware controls fall back to the two browser decks. */
function mapDeckLetter(letter: string): DeskDeckId | null {
  if (letter === 'A' || letter === 'C') return 'A';
  if (letter === 'B' || letter === 'D') return 'B';
  return null;
}

type LocalTrack = {
  id: string;
  title: string;
  artist: string;
  bpm: number | null;
  url: string;
  peaks: Float32Array;
  key?: string;
  keyName?: string;
  downbeat?: number;
  loudnessDb?: number | null;
};

type QueueEntry = { id: string };

type DeckUi = {
  loadedId: string | null;
  currentId: string | null;
  title: string;
  artist: string;
  bpm: number | null;
  key: string;
  keyName: string;
  downbeat: number;
  loudnessDb: number | null;
  duration: number;
  peaks: Float32Array | null;
  tempo: number;
  loopLength: number;
  loop: Loop | null;
  lastLoop: Loop | null;
  loopInMark: number | null;
  hotCues: (number | null)[];
  padMode: string;
  pfl: boolean;
  sync: boolean;
  master: boolean;
  keyLock: boolean;
  slip: boolean;
  fxOn: boolean;
  cuePoint: number;
  playing: boolean;
};

type ChannelMix = {
  fader: number;
  trim: number;
  low: number;
  mid: number;
  high: number;
  filter: number;
};

const EMPTY_DECK = (): DeckUi => ({
  loadedId: null,
  currentId: null,
  title: '',
  artist: '',
  bpm: null,
  key: '',
  keyName: '',
  downbeat: 0,
  loudnessDb: null,
  duration: 0,
  peaks: null,
  tempo: 0,
  loopLength: 4,
  loop: null,
  lastLoop: null,
  loopInMark: null,
  hotCues: emptyHotCues(),
  padMode: 'cue',
  pfl: false,
  sync: false,
  master: false,
  keyLock: true,
  slip: false,
  fxOn: false,
  cuePoint: 0,
  playing: false,
});

const EMPTY_CHANNEL = (): ChannelMix => ({ fader: 1, trim: 100, low: 0.5, mid: 0.5, high: 0.5, filter: 0 });

/* ---------------- Waveform canvas (capped frame rate) ---------------- */

type WaveProps = {
  peaks: Float32Array | null;
  duration: number;
  bpm: number | null;
  downbeat: number;
  loop: Loop | null;
  hotCues: (number | null)[];
  getPosition: () => number;
  onSeek: (fraction: number) => void;
};

const WaveCanvas: React.FC<WaveProps> = ({ peaks, duration, bpm, downbeat, loop, hotCues, getPosition, onSeek }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ peaks, duration, bpm, downbeat, loop, hotCues, getPosition });
  live.current = { peaks, duration, bpm, downbeat, loop, hotCues, getPosition };

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const draw = (now: number) => {
      if (shouldDrawFrame(now, last, 30)) {
        last = now;
        const el = canvasRef.current;
        if (el) {
          const ratio = window.devicePixelRatio || 1;
          const w = el.clientWidth;
          const h = el.clientHeight;
          if (w > 0 && h > 0) {
            if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
              el.width = Math.round(w * ratio);
              el.height = Math.round(h * ratio);
            }
            const ctx = el.getContext('2d');
            if (ctx) {
              ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
              paintWave(ctx, w, h, live.current);
            }
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="h-24 w-full cursor-pointer rounded-lg border border-tw-border bg-black"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek(xToFraction(event.clientX - rect.left, rect.width));
      }}
    />
  );
};

function paintWave(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: {
    peaks: Float32Array | null;
    duration: number;
    bpm: number | null;
    downbeat: number;
    loop: Loop | null;
    hotCues: (number | null)[];
    getPosition: () => number;
  },
) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#050705';
  ctx.fillRect(0, 0, w, h);
  const mid = h / 2;
  ctx.strokeStyle = 'rgba(143,174,123,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mid + 0.5);
  ctx.lineTo(w, mid + 0.5);
  ctx.stroke();

  const peaks = s.peaks;
  if (!peaks || peaks.length === 0) {
    ctx.fillStyle = 'rgba(154,163,148,0.55)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('LOAD A LOCAL AUDIO FILE', w / 2, mid);
    return;
  }

  const dur = s.duration;
  const pos = dur > 0 ? clamp(s.getPosition() / dur, 0, 1) : 0;

  if (s.loop && dur > 0) {
    const x1 = clamp(s.loop.inn / dur, 0, 1) * w;
    const x2 = clamp(s.loop.out / dur, 0, 1) * w;
    ctx.fillStyle = 'rgba(143,174,123,0.16)';
    ctx.fillRect(x1, 0, Math.max(1, x2 - x1), h);
  }

  const barW = 2;
  const gap = 1;
  const count = Math.max(1, Math.floor(w / (barW + gap)));
  for (let i = 0; i < count; i += 1) {
    const from = Math.floor((i / count) * peaks.length);
    const to = Math.min(peaks.length, Math.max(from + 1, Math.floor(((i + 1) / count) * peaks.length)));
    let peak = 0;
    for (let j = from; j < to; j += 1) if (peaks[j] > peak) peak = peaks[j];
    const amp = Math.max(0.04, Math.min(1, peak));
    const barH = Math.max(2, amp * (h - 12));
    const x = i * (barW + gap);
    const played = i / count <= pos;
    ctx.fillStyle = played ? GREEN_BRIGHT : GREEN_DIM;
    ctx.globalAlpha = played ? 0.95 : 0.55;
    ctx.fillRect(x, mid - barH / 2, barW, barH);
  }
  ctx.globalAlpha = 1;

  // Beat grid from the stored analysis (BPM + first beat).
  if (dur > 0 && s.bpm && s.bpm > 0) {
    const beat = 60 / s.bpm;
    if ((beat / dur) * w >= 6) {
      const first = Math.max(0, s.downbeat || 0);
      ctx.lineWidth = 1;
      let n = 0;
      for (let t = first; t < dur && n < 4000; t += beat, n += 1) {
        const x = Math.round((t / dur) * w) + 0.5;
        ctx.strokeStyle = n % 4 === 0 ? 'rgba(173,200,153,0.34)' : 'rgba(143,174,123,0.16)';
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }
  }

  if (dur > 0) {
    s.hotCues.forEach((cue, index) => {
      if (cue == null) return;
      const x = clamp(cue / dur, 0, 1) * w;
      ctx.fillStyle = GREEN;
      ctx.fillRect(Math.round(x), 0, 2, h);
      ctx.fillStyle = '#0b100a';
      ctx.fillRect(Math.round(x), 2, 11, 11);
      ctx.fillStyle = GREEN_BRIGHT;
      ctx.font = '700 9px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(index + 1), Math.round(x) + 3, 3);
    });
  }

  ctx.fillStyle = '#e7ece4';
  ctx.fillRect(Math.round(pos * w), 0, 2, h);
}

/* ---------------- Deck panel ---------------- */

type DeckPanelProps = {
  id: DeskDeckId;
  state: DeckUi;
  queue: { id: string; title: string; artist: string }[];
  onFiles: (files: FileList) => void;
  onPlay: () => void;
  onCue: () => void;
  onTempo: (percent: number) => void;
  onLoopToggle: () => void;
  onLoopLength: (length: number) => void;
  onHotCue: (index: number) => void;
  onHotCueClear: (index: number) => void;
  onPadMode: (mode: string) => void;
  onPadDown: (index: number) => void;
  onPadUp: (index: number) => void;
  onToggleSync: () => void;
  onTogglePfl: () => void;
  onSeek: (fraction: number) => void;
  onSelectQueue: (trackId: string) => void;
  onRemoveQueue: (trackId: string) => void;
  onStep: (dir: 1 | -1) => void;
  getPosition: () => number;
  locked?: boolean;
  lockNote?: string;
};

const DeckPanel: React.FC<DeckPanelProps> = (props) => {
  const { id, state, queue } = props;
  const [pos, setPos] = useState(0);
  const posRef = useRef(props.getPosition);
  posRef.current = props.getPosition;
  useEffect(() => {
    const timer = window.setInterval(() => setPos(posRef.current()), 200);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="freq-panel flex min-w-0 flex-col gap-3 p-4">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded border border-freq-neon/60 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-freq-neon">
            DECK {id}
          </span>
          <span className="font-mono text-[11px] text-tw-muted">{state.playing ? 'PLAYING' : 'STOPPED'}</span>
          {state.master && <span className="font-mono text-[10px] text-freq-neon">MASTER</span>}
        </div>
        {props.locked ? (
          <span className="rounded border border-tw-border px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Deck locked</span>
        ) : (
          <label className="freq-btn cursor-pointer text-xs">
            Load audio
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,.webm"
              multiple
              className="hidden"
              onChange={(event) => {
                if (event.target.files && event.target.files.length) props.onFiles(event.target.files);
                event.target.value = '';
              }}
            />
          </label>
        )}
      </header>

      {props.locked && props.lockNote && (
        <p className="rounded border border-freq-neon/30 bg-freq-neon/5 px-2 py-1.5 text-[11px] font-semibold text-freq-neon">{props.lockNote}</p>
      )}

      <div className="min-w-0">
        <p className="truncate text-base font-bold text-white">{state.title || 'No track loaded'}</p>
        <p className="truncate text-xs text-tw-muted">{state.artist || 'Load a local file to start'}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-tw-muted">
          <span>
            {formatTime(pos)} / {formatTime(state.duration)}
          </span>
          <span className="text-freq-neon">{bpmLabel(state.bpm)}</span>
          {(state.key || state.keyName) && (
            <span className="text-freq-neon">
              {state.key}
              {state.keyName ? ` ${state.keyName}` : ''}
            </span>
          )}
          {state.loudnessDb != null && <span>{formatLoudness(state.loudnessDb)}</span>}
          <span>rate {(tempoToRate(state.tempo) * 100).toFixed(1)}%</span>
        </div>
      </div>

      <WaveCanvas
        peaks={state.peaks}
        duration={state.duration}
        bpm={state.bpm}
        downbeat={state.downbeat}
        loop={state.loop}
        hotCues={state.hotCues}
        getPosition={props.getPosition}
        onSeek={props.onSeek}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={props.onPlay}
          disabled={!state.loadedId || props.locked}
          className="freq-btn freq-btn-primary min-w-[84px] justify-center text-sm font-bold disabled:opacity-40"
        >
          {state.playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={props.onCue} disabled={!state.loadedId || props.locked} className="freq-btn text-xs disabled:opacity-40">
          Cue
        </button>
        <button
          type="button"
          onClick={props.onToggleSync}
          disabled={!state.loadedId}
          className={`freq-btn text-xs disabled:opacity-40 ${state.sync ? 'freq-btn-primary' : ''}`}
        >
          Sync
        </button>
        <button
          type="button"
          onClick={props.onTogglePfl}
          disabled={!state.loadedId}
          className={`freq-btn text-xs disabled:opacity-40 ${state.pfl ? 'freq-btn-primary' : ''}`}
        >
          PFL
        </button>
        <button type="button" onClick={() => props.onStep(-1)} disabled={!queue.length} className="freq-btn text-xs disabled:opacity-40">
          Prev
        </button>
        <button type="button" onClick={() => props.onStep(1)} disabled={!queue.length} className="freq-btn text-xs disabled:opacity-40">
          Next
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-tw-muted">
            <span>Tempo</span>
            <span className="font-mono text-freq-neon">
              {state.tempo > 0 ? '+' : ''}
              {state.tempo.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={-16}
              max={16}
              step={0.1}
              value={state.tempo}
              disabled={!state.loadedId || props.locked}
              onChange={(event) => props.onTempo(Number(event.target.value))}
              className="desk-range w-full"
              style={{ accentColor: GREEN }}
            />
            <button type="button" onClick={() => props.onTempo(0)} className="freq-btn px-2 py-1 text-[10px]">
              0
            </button>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-tw-muted">
            <span>Loop</span>
            <span className="font-mono text-freq-neon">{state.loop ? 'ON' : 'OFF'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={props.onLoopToggle}
              disabled={!state.loadedId}
              className={`freq-btn px-2 py-1 text-[10px] ${state.loop ? 'freq-btn-primary' : ''}`}
            >
              Loop
            </button>
            <select
              value={state.loopLength}
              onChange={(event) => props.onLoopLength(Number(event.target.value))}
              className="rounded border border-tw-border bg-tw-card px-2 py-1 text-xs text-tw-text"
            >
              {LOOP_LENGTHS.map((len) => (
                <option key={len} value={len}>
                  {len}s
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <div>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Hot cues (shift-click clears)</p>
        <div className="grid grid-cols-4 gap-2">
          {state.hotCues.slice(0, 4).map((cue, index) => (
            <button
              key={index}
              type="button"
              disabled={!state.loadedId}
              onClick={(event) => {
                if (event.shiftKey) props.onHotCueClear(index);
                else props.onHotCue(index);
              }}
              className={`freq-btn justify-center px-2 py-2 font-mono text-xs disabled:opacity-40 ${
                cue != null ? 'border-freq-neon text-freq-neon' : ''
              }`}
              title={cue != null ? `Hot cue ${index + 1} at ${formatTime(cue)}` : `Set hot cue ${index + 1}`}
            >
              {index + 1}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex flex-wrap items-center gap-1">
          <p className="mr-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Pads · {state.padMode}</p>
          {PAD_MODE_ORDER.map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => props.onPadMode(mode)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                state.padMode === mode ? 'border-freq-neon text-freq-neon' : 'border-tw-border text-tw-muted hover:text-tw-text'
              }`}
            >
              {PAD_MODE_SHORT[mode]}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 8 }, (_, index) => (
            <button
              key={index}
              type="button"
              disabled={!state.loadedId}
              onPointerDown={(event) => {
                event.preventDefault();
                props.onPadDown(index);
              }}
              onPointerUp={() => props.onPadUp(index)}
              onPointerLeave={() => props.onPadUp(index)}
              className="freq-btn justify-center px-2 py-1.5 font-mono text-xs disabled:opacity-40"
            >
              {index + 1}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Playlist ({queue.length})</p>
        {queue.length === 0 ? (
          <p className="rounded border border-dashed border-tw-border px-2 py-2 text-[11px] text-tw-muted">
            Load audio files to build this deck's playlist.
          </p>
        ) : (
          <ul className="max-h-28 space-y-1 overflow-y-auto pr-1">
            {queue.map((item) => (
              <li key={item.id} className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={props.locked}
                  onClick={() => props.onSelectQueue(item.id)}
                  className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs disabled:opacity-40 ${
                    state.currentId === item.id ? 'bg-freq-neon/15 text-freq-neon' : 'text-tw-text hover:bg-tw-hover'
                  }`}
                >
                  {item.title}
                  <span className="text-tw-muted"> · {item.artist}</span>
                </button>
                <button
                  type="button"
                  onClick={() => props.onRemoveQueue(item.id)}
                  className="px-1.5 py-1 text-xs text-tw-muted hover:text-freq-neon"
                  title="Remove from playlist"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

/* ---------------- Mixer strip ---------------- */

type StripProps = {
  deck: DeskDeckId;
  mix: ChannelMix;
  onChange: (deck: DeskDeckId, patch: Partial<ChannelMix>) => void;
};

const MixerStrip: React.FC<StripProps> = ({ deck, mix, onChange }) => {
  const knob = (band: 'low' | 'mid' | 'high', label: string) => (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={mix[band]}
        onChange={(event) => onChange(deck, { [band]: Number(event.target.value) })}
        className="desk-range w-full"
        style={{ accentColor: GREEN }}
      />
    </label>
  );
  return (
    <div className="rounded-lg border border-tw-border bg-black/40 p-3">
      <p className="mb-2 font-mono text-xs font-bold tracking-widest text-freq-neon">CH {deck}</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Trim</span>
          <input
            type="range"
            min={0}
            max={150}
            step={1}
            value={mix.trim}
            onChange={(event) => onChange(deck, { trim: Number(event.target.value) })}
            className="desk-range w-full"
            style={{ accentColor: GREEN }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Fader</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={mix.fader}
            onChange={(event) => onChange(deck, { fader: Number(event.target.value) })}
            className="desk-range w-full"
            style={{ accentColor: GREEN }}
          />
        </label>
        {knob('low', 'Low')}
        {knob('mid', 'Mid')}
        {knob('high', 'High')}
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">Filter</span>
          <input
            type="range"
            min={-1}
            max={1}
            step={0.01}
            value={mix.filter}
            onChange={(event) => onChange(deck, { filter: Number(event.target.value) })}
            className="desk-range w-full"
            style={{ accentColor: GREEN }}
          />
        </label>
      </div>
    </div>
  );
};

/* ---------------- MIDI Learn panel ---------------- */

type LearnPanelProps = {
  midi: UseDeskMidi;
  shift: boolean;
  onShift: (value: boolean) => void;
  onClose: () => void;
};

const MidiLearnPanel: React.FC<LearnPanelProps> = ({ midi, shift, onShift, onClose }) => {
  const [note, setNote] = useState('');
  const groups = useMemo(() => {
    const map = new Map<string, typeof DESK_LEARN_TARGETS>();
    for (const target of DESK_LEARN_TARGETS) {
      const list = map.get(target.group) ?? [];
      list.push(target);
      map.set(target.group, list);
    }
    return Array.from(map.entries());
  }, []);

  const download = () => {
    const json = midi.exportMap();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `freq-desk-${midi.profile.id}-mapping.json`;
    link.click();
    URL.revokeObjectURL(url);
    setNote('Mapping profile exported.');
  };

  return (
    <section className="freq-panel mx-4 mt-4 flex flex-col gap-3 p-4" aria-label="MIDI Learn">
      <header className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-white">MIDI Learn</h2>
          <p className="text-[11px] text-tw-muted">
            {midi.armed
              ? `Now press or move the control for ${DESK_LEARN_TARGETS.find((item) => item.action === midi.armed)?.label ?? midi.armed}${midi.armedShift ? ' on the Shift layer' : ''}. Press Esc or click the control again to cancel.`
              : 'Click a control below, then press the button or move the fader on the controller. Right-click a control to clear its custom binding.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onShift(!shift)}
          className={`freq-btn text-xs ${shift ? 'freq-btn-primary' : ''}`}
        >
          {shift ? 'Shift layer ON' : 'Shift layer off'}
        </button>
        <button type="button" onClick={download} className="freq-btn text-xs">
          Export profile
        </button>
        <label className="freq-btn cursor-pointer text-xs">
          Import profile
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              void file.text().then((text) => {
                const result = midi.importMap(text);
                if (result.ok) {
                  setNote(`Imported ${result.profile.name}.${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`);
                } else {
                  setNote(result.error);
                }
              });
            }}
          />
        </label>
        <button type="button" onClick={() => { midi.clearAllBindings(); setNote('Custom map cleared. Built-in defaults stay on.'); }} className="freq-btn text-xs">
          Clear custom map
        </button>
        <button type="button" onClick={onClose} className="freq-btn text-xs">
          Close
        </button>
      </header>
      {note && <p className="text-[11px] text-freq-neon">{note}</p>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-tw-muted">
        <span>
          Profile: <b className="text-tw-text">{midi.profile.name}</b>
        </span>
        <span>
          Learned controls: <b className="text-tw-text">{midi.mapping.bindings.length}</b>
        </span>
        <span>Press Esc to cancel learn.</span>
      </div>
      <div className="grid max-h-[50vh] grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
        {groups.map(([group, targets]) => (
          <div key={group} className="rounded-lg border border-tw-border bg-black/40 p-2">
            <p className="mb-1 font-mono text-[10px] font-bold tracking-widest text-freq-neon">{group.toUpperCase()}</p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {targets.map((target) => {
                const isArmed = midi.armed === target.action && midi.armedShift === shift;
                const custom = midi.mapping.bindings.some(
                  (item) => item.action === target.action && Boolean(item.shift) === shift,
                );
                return (
                  <button
                    key={target.action}
                    type="button"
                    onClick={() => midi.setArmed(isArmed ? null : target.action, shift)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      midi.clearBinding(target.action, shift);
                    }}
                    className={`rounded border px-2 py-1 text-left text-[11px] ${
                      isArmed ? 'border-freq-neon bg-freq-neon/15 text-freq-neon' : 'border-tw-border text-tw-text hover:bg-tw-hover'
                    }`}
                  >
                    <b className="block truncate">{target.label}</b>
                    <span className={`block truncate font-mono text-[10px] ${custom ? 'text-freq-neon' : 'text-tw-muted'}`}>
                      {midi.bindingText(target.action, shift) || (shift ? 'Learn Shift + control' : 'Learn')}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};

/* ---------------- Desk page ---------------- */

const DeskPage: React.FC = () => {
  const online = useOnline();
  const engineRef = useRef<DeskAudioEngine | null>(null);
  const [decks, setDecks] = useState<Record<DeskDeckId, DeckUi>>({ A: EMPTY_DECK(), B: EMPTY_DECK() });
  const decksRef = useRef(decks);
  decksRef.current = decks;

  const [queues, setQueues] = useState<Record<DeskDeckId, QueueEntry[]>>({ A: [], B: [] });
  const queuesRef = useRef(queues);
  queuesRef.current = queues;

  const [library, setLibrary] = useState<LocalTrack[]>([]);
  const libraryRef = useRef(library);
  libraryRef.current = library;
  const [browseId, setBrowseId] = useState<string | null>(null);
  const browseIdRef = useRef<string | null>(browseId);
  browseIdRef.current = browseId;

  const [mix, setMix] = useState({
    cross: 0.5,
    master: 0.85,
    A: EMPTY_CHANNEL(),
    B: EMPTY_CHANNEL(),
  });
  const mixRef = useRef(mix);
  mixRef.current = mix;

  const [fx, setFx] = useState<{ type: DeskFxType; wet: number; beats: number }>({ type: 'echo', wet: 0.7, beats: 1 });
  const fxRef = useRef(fx);
  fxRef.current = fx;

  const [masterDeck, setMasterDeck] = useState<DeskDeckId>('A');
  const masterDeckRef = useRef(masterDeck);
  masterDeckRef.current = masterDeck;

  const [quantize, setQuantize] = useState(true);
  const quantizeRef = useRef(quantize);
  quantizeRef.current = quantize;

  const [phones, setPhones] = useState({ cueMix: 0, cueLevel: 0.85, mic: 0 });
  const phonesRef = useRef(phones);
  phonesRef.current = phones;

  const [showLearn, setShowLearn] = useState(false);
  const [learnShift, setLearnShift] = useState(false);
  // Channel team deck locks: the owner or DJ holding a deck is the only one who can load or play it.
  type DeskTeamAccess = {
    role: TeamRole;
    userId: string;
    deckA: string;
    deckB: string;
    deckAName: string;
    deckBName: string;
  };
  const [teamAccess, setTeamAccess] = useState<DeskTeamAccess | null>(null);
  const teamAccessRef = useRef<DeskTeamAccess | null>(null);
  teamAccessRef.current = teamAccess;
  const remoteBypassRef = useRef(0);
  const jogTimers = useRef<Record<DeskDeckId, number>>({ A: 0, B: 0 });
  const padRollRef = useRef<Record<DeskDeckId, { prevLoop: Loop | null; start: number; at: number } | null>>({ A: null, B: null });
  const mirrorRef = useRef<FeedbackEngine | null>(null);

  const loadRef = useRef<(deck: DeskDeckId, trackId: string) => void>(() => undefined);

  const patchDeck = useCallback((deck: DeskDeckId, patch: Partial<DeckUi>) => {
    decksRef.current = { ...decksRef.current, [deck]: { ...decksRef.current[deck], ...patch } };
    setDecks((prev) => ({ ...prev, [deck]: { ...prev[deck], ...patch } }));
  }, []);

  const localDeckAllowed = useCallback((deck: DeskDeckId): boolean => {
    if (remoteBypassRef.current > 0) return true;
    const access = teamAccessRef.current;
    if (!access) return true;
    return canUseDeck({
      role: access.role,
      userId: access.userId,
      deck,
      holders: { deckAUserId: access.deckA || null, deckBUserId: access.deckB || null },
    });
  }, []);

  const loadTrack = useCallback(
    (deck: DeskDeckId, trackId: string) => {
      if (!localDeckAllowed(deck)) return;
      const track = libraryRef.current.find((item) => item.id === trackId);
      const engine = engineRef.current;
      if (!track || !engine) return;
      engine.setTempo(deck, 0);
      engine.setFxOn(deck, false);
      engine.setKeyLock(deck, true);
      engine.load(deck, track.url);
      patchDeck(deck, {
        loadedId: track.id,
        currentId: track.id,
        title: track.title,
        artist: track.artist,
        bpm: track.bpm,
        key: track.key ?? '',
        keyName: track.keyName ?? '',
        downbeat: track.downbeat ?? 0,
        loudnessDb: track.loudnessDb ?? null,
        duration: 0,
        peaks: track.peaks,
        tempo: 0,
        loop: null,
        lastLoop: null,
        loopInMark: null,
        hotCues: emptyHotCues(),
        padMode: 'cue',
        pfl: false,
        sync: false,
        keyLock: true,
        slip: false,
        fxOn: false,
        cuePoint: 0,
        playing: false,
      });
    },
    [patchDeck],
  );
  loadRef.current = loadTrack;

  useEffect(() => {
    const engine = new DeskAudioEngine({
      onMeta: (deck, duration) => patchDeck(deck, { duration }),
      onEnded: (deck) => {
        const next = stepPlaylist(queuesRef.current[deck], decksRef.current[deck].currentId, 1);
        if (next) loadRef.current(deck, next.id);
      },
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [patchDeck]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const engine = engineRef.current;
      if (!engine) return;
      setDecks((prev) => {
        const playingA = engine.isPlaying('A');
        const playingB = engine.isPlaying('B');
        if (prev.A.playing === playingA && prev.B.playing === playingB) return prev;
        return { ...prev, A: { ...prev.A, playing: playingA }, B: { ...prev.B, playing: playingB } };
      });
    }, 150);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(
    () => () => {
      libraryRef.current.forEach((track) => URL.revokeObjectURL(track.url));
    },
    [],
  );

  const addFiles = useCallback(
    async (deck: DeskDeckId, files: FileList) => {
      if (!localDeckAllowed(deck)) return;
      const list = Array.from(files).filter(
        (file) => file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac|opus|webm)$/i.test(file.name),
      );
      if (!list.length) return;
      const addedIds: string[] = [];
      for (const file of list) {
        const id = `${file.name}:${file.size}:${file.lastModified}`;
        let track = libraryRef.current.find((item) => item.id === id);
        if (!track) {
          const buffer = await file.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          const tags = parseAudioTags(bytes);
          const meta = describeTrack(tags, file.name);
          track = {
            id,
            title: meta.title,
            artist: meta.artist,
            bpm: meta.bpm,
            url: URL.createObjectURL(file),
            peaks: quickWaveformFromBytes(bytes),
          };
          libraryRef.current = [...libraryRef.current, track];
          setLibrary(libraryRef.current);
        }
        addedIds.push(id);
      }
      if (!addedIds.length) return;
      if (!browseIdRef.current) {
        browseIdRef.current = addedIds[0];
        setBrowseId(addedIds[0]);
      }
      let nextQueue: QueueEntry[] = queuesRef.current[deck];
      for (const id of addedIds) nextQueue = addToPlaylist(nextQueue, { id });
      queuesRef.current = { ...queuesRef.current, [deck]: nextQueue };
      setQueues(queuesRef.current);
      if (!decksRef.current[deck].loadedId) loadTrack(deck, addedIds[0]);
    },
    [loadTrack],
  );

  const togglePlay = useCallback((deck: DeskDeckId) => {
    const engine = engineRef.current;
    if (!engine || !decksRef.current[deck].loadedId) return;
    if (!localDeckAllowed(deck)) return;
    void engine.toggle(deck);
  }, [localDeckAllowed]);

  const cue = useCallback((deck: DeskDeckId) => {
    const engine = engineRef.current;
    if (!engine || !decksRef.current[deck].loadedId) return;
    if (!localDeckAllowed(deck)) return;
    engine.pause(deck);
    engine.seek(deck, decksRef.current[deck].cuePoint || 0);
  }, []);

  const changeTempo = useCallback(
    (deck: DeskDeckId, percent: number) => {
      engineRef.current?.setTempo(deck, percent);
      patchDeck(deck, { tempo: percent });
    },
    [patchDeck],
  );

  const setDeckLoop = useCallback(
    (deck: DeskDeckId, loop: Loop | null, keepLast = true) => {
      const engine = engineRef.current;
      if (engine) {
        if (loop) engine.setLoop(deck, loop);
        else engine.clearLoop(deck);
      }
      patchDeck(deck, loop ? { loop, lastLoop: loop } : { loop, ...(keepLast ? {} : { lastLoop: null }) });
    },
    [patchDeck],
  );

  const toggleLoop = useCallback(
    (deck: DeskDeckId) => {
      const engine = engineRef.current;
      if (!engine) return;
      const current = decksRef.current[deck];
      if (!current.loadedId) return;
      if (current.loop) {
        setDeckLoop(deck, null);
        return;
      }
      const duration = engine.duration(deck) || current.duration;
      const loop = loopFromPosition(duration, engine.currentTime(deck), current.loopLength);
      if (!loop) return;
      setDeckLoop(deck, loop);
    },
    [setDeckLoop],
  );

  const changeLoopLength = useCallback(
    (deck: DeskDeckId, length: number) => {
      const engine = engineRef.current;
      const current = decksRef.current[deck];
      patchDeck(deck, { loopLength: length });
      if (!engine || !current.loadedId || !current.loop) return;
      const duration = engine.duration(deck) || current.duration;
      const loop = loopFromPosition(duration, engine.currentTime(deck), length);
      if (!loop) return;
      setDeckLoop(deck, loop);
    },
    [patchDeck, setDeckLoop],
  );

  const pressHotCue = useCallback(
    (deck: DeskDeckId, index: number) => {
      const engine = engineRef.current;
      if (!engine || !decksRef.current[deck].loadedId) return;
      const result = triggerHotCue(decksRef.current[deck].hotCues, index, engine.currentTime(deck));
      if (result.seekTo != null) {
        engine.seek(deck, result.seekTo);
        void engine.play(deck);
      }
      patchDeck(deck, { hotCues: result.cues });
    },
    [patchDeck],
  );

  const clearCue = useCallback(
    (deck: DeskDeckId, index: number) => {
      patchDeck(deck, { hotCues: clearHotCue(decksRef.current[deck].hotCues, index) });
    },
    [patchDeck],
  );

  const seek = useCallback((deck: DeskDeckId, fraction: number) => {
    engineRef.current?.seekFraction(deck, fraction);
  }, []);

  const selectQueue = useCallback(
    (deck: DeskDeckId, trackId: string) => {
      loadTrack(deck, trackId);
    },
    [loadTrack],
  );

  const removeQueue = useCallback(
    (deck: DeskDeckId, trackId: string) => {
      const queue = queuesRef.current[deck].filter((item) => item.id !== trackId);
      queuesRef.current = { ...queuesRef.current, [deck]: queue };
      setQueues(queuesRef.current);
      if (decksRef.current[deck].currentId === trackId) patchDeck(deck, { currentId: null });
    },
    [patchDeck],
  );

  const stepQueue = useCallback(
    (deck: DeskDeckId, dir: 1 | -1) => {
      const next = stepPlaylist(queuesRef.current[deck], decksRef.current[deck].currentId, dir);
      if (next) loadTrack(deck, next.id);
    },
    [loadTrack],
  );

  const changeChannel = useCallback((deck: DeskDeckId, patch: Partial<ChannelMix>) => {
    const engine = engineRef.current;
    setMix((prev) => {
      const channel = { ...prev[deck], ...patch };
      if (engine) {
        if (patch.fader !== undefined) engine.setChannelFader(deck, channel.fader);
        if (patch.trim !== undefined) engine.setTrim(deck, channel.trim);
        if (patch.low !== undefined) engine.setEq(deck, 'low', channel.low);
        if (patch.mid !== undefined) engine.setEq(deck, 'mid', channel.mid);
        if (patch.high !== undefined) engine.setEq(deck, 'high', channel.high);
        if (patch.filter !== undefined) engine.setFilter(deck, channel.filter);
      }
      return { ...prev, [deck]: channel };
    });
  }, []);

  const changeCross = useCallback((value: number) => {
    setMix((prev) => ({ ...prev, cross: value }));
    engineRef.current?.setCrossfader(value);
  }, []);

  const changeMaster = useCallback((value: number) => {
    setMix((prev) => ({ ...prev, master: value }));
    engineRef.current?.setMaster(value);
  }, []);

  const changePadMode = useCallback(
    (deck: DeskDeckId, mode: string) => {
      const normalized = mode === 'sample' ? 'sampler' : mode;
      if (!PAD_MODE_ORDER.includes(normalized)) return;
      patchDeck(deck, { padMode: normalized });
    },
    [patchDeck],
  );

  const setFxType = useCallback((type: DeskFxType) => {
    engineRef.current?.setFxType(type);
    setFx((prev) => ({ ...prev, type }));
  }, []);

  const changeFxWet = useCallback((wet: number) => {
    engineRef.current?.setFxWet(wet);
    setFx((prev) => ({ ...prev, wet }));
  }, []);

  const changeFxBeats = useCallback((beats: number) => {
    engineRef.current?.setFxBeats(beats);
    setFx((prev) => ({ ...prev, beats }));
  }, []);

  const toggleFxDeck = useCallback(
    (deck: DeskDeckId) => {
      const next = !decksRef.current[deck].fxOn;
      engineRef.current?.setFxOn(deck, next);
      patchDeck(deck, { fxOn: next });
    },
    [patchDeck],
  );

  const toggleSync = useCallback(
    (deck: DeskDeckId) => {
      const current = decksRef.current[deck];
      const otherId: DeskDeckId = deck === 'A' ? 'B' : 'A';
      const other = decksRef.current[otherId];
      const next = !current.sync;
      let percent = current.tempo;
      if (next) {
        const synced = syncTempoPercent(current.bpm, other.bpm);
        percent = synced ?? other.tempo;
        engineRef.current?.setTempo(deck, percent);
      }
      patchDeck(deck, { sync: next, tempo: percent });
    },
    [patchDeck],
  );

  const makeMaster = useCallback(
    (deck: DeskDeckId) => {
      setMasterDeck(deck);
      masterDeckRef.current = deck;
      setDecks((prev) => ({
        A: { ...prev.A, master: deck === 'A', sync: deck === 'A' ? prev.A.sync : false },
        B: { ...prev.B, master: deck === 'B', sync: deck === 'B' ? prev.B.sync : false },
      }));
    },
    [],
  );

  const togglePfl = useCallback(
    (deck: DeskDeckId) => {
      patchDeck(deck, { pfl: !decksRef.current[deck].pfl });
    },
    [patchDeck],
  );

  /* ---------------- Pad modes (screen + controller pads) ---------------- */

  const padDown = useCallback(
    (deck: DeskDeckId, rawIndex: number) => {
      const index = Math.max(0, Math.min(7, Math.trunc(rawIndex)));
      const engine = engineRef.current;
      const current = decksRef.current[deck];
      if (!engine || !current.loadedId) return;
      const pad = current.padMode || 'cue';
      if (pad === 'cue' || pad === 'key') {
        pressHotCue(deck, index);
        return;
      }
      if (pad === 'loop') {
        const length = PAD_LOOP_SECONDS[index];
        if (current.loop && Math.abs(current.loop.out - current.loop.inn - length) < 0.05) {
          setDeckLoop(deck, null);
          return;
        }
        const loop = loopFromPosition(engine.duration(deck), engine.currentTime(deck), length);
        if (loop) setDeckLoop(deck, loop);
        return;
      }
      if (pad === 'jump') {
        const seconds = PAD_JUMPS_BEATS[index] * beatSecondsFor(current.bpm);
        const duration = engine.duration(deck);
        const target = Math.max(0, Math.min(Math.max(0, duration - 0.05), engine.currentTime(deck) + seconds));
        engine.seek(deck, target);
        return;
      }
      if (pad === 'fx') {
        const type = PAD_FX_TYPES[index % PAD_FX_TYPES.length];
        engine.setFxType(type);
        engine.setFxOn(deck, true);
        setFx((prev) => ({ ...prev, type }));
        patchDeck(deck, { fxOn: true });
        return;
      }
      if (pad === 'sampler' || pad === 'roller') {
        const length = PAD_LOOP_SECONDS[index];
        const start = engine.currentTime(deck);
        const loop = loopFromPosition(engine.duration(deck), start, length);
        if (!loop) return;
        padRollRef.current[deck] = { prevLoop: current.loop, start, at: performance.now() };
        engine.setLoop(deck, loop);
        patchDeck(deck, { loop });
      }
    },
    [patchDeck, pressHotCue, setDeckLoop],
  );

  const padUp = useCallback(
    (deck: DeskDeckId, rawIndex: number) => {
      const index = Math.max(0, Math.min(7, Math.trunc(rawIndex)));
      const engine = engineRef.current;
      const current = decksRef.current[deck];
      if (!engine) return;
      const pad = current.padMode || 'cue';
      if (pad === 'fx') {
        engine.setFxOn(deck, false);
        patchDeck(deck, { fxOn: false });
        return;
      }
      if (pad === 'sampler' || pad === 'roller') {
        const roll = padRollRef.current[deck];
        if (!roll) return;
        padRollRef.current[deck] = null;
        if (roll.prevLoop) engine.setLoop(deck, roll.prevLoop);
        else engine.clearLoop(deck);
        if (pad === 'roller') {
          const elapsed = Math.max(0, (performance.now() - roll.at) / 1000);
          const duration = engine.duration(deck);
          const target = duration > 0 ? Math.min(duration - 0.05, roll.start + elapsed) : roll.start + elapsed;
          engine.seek(deck, Math.max(0, target));
        }
        patchDeck(deck, { loop: roll.prevLoop });
      }
      void index;
    },
    [patchDeck],
  );

  /* ---------------- Web MIDI actions ---------------- */

  const handleMidiAction = (
    action: string,
    value: number,
    edge: 'cc' | 'note-on' | 'note-off',
    raw: number,
    relative: boolean,
  ) => {
    const engine = engineRef.current;
    const [kind, a, b] = action.split(':');
    const deck = mapDeckLetter(a);
    if (kind === 'shift') return;
    if (!engine) return;

    if (kind === 'cross' && edge === 'cc') {
      changeCross(clamp(value, 0, 1));
      return;
    }
    if (kind === 'mastergain' && edge === 'cc') {
      changeMaster(clamp(value * 1.5, 0, 1.5));
      return;
    }
    if (kind === 'fxwet' && edge === 'cc') {
      changeFxWet(clamp(value, 0, 1));
      return;
    }
    if (kind === 'fxbeats' && edge === 'cc') {
      const index = Math.round(clamp(value, 0, 1) * (FX_BEAT_OPTIONS.length - 1));
      changeFxBeats(FX_BEAT_OPTIONS[index]);
      return;
    }
    if (kind === 'fxselect' && edge === 'note-on') {
      const index = clamp(Number(a) - 1, 0, PAD_FX_TYPES.length - 1);
      setFxType(PAD_FX_TYPES[index]);
      return;
    }
    if ((kind === 'fxnext' || kind === 'fxprev') && edge === 'note-on') {
      const dir = kind === 'fxnext' ? 1 : -1;
      const current = fxRef.current.type;
      setFxType(PAD_FX_TYPES[(PAD_FX_TYPES.indexOf(current) + dir + PAD_FX_TYPES.length) % PAD_FX_TYPES.length]);
      return;
    }
    if ((kind === 'fxbeatnext' || kind === 'fxbeatprev') && edge === 'note-on') {
      const dir = kind === 'fxbeatnext' ? 1 : -1;
      const current = fxRef.current.beats;
      const idx = FX_BEAT_OPTIONS.indexOf(current);
      const next = FX_BEAT_OPTIONS[(Math.max(0, idx) + dir + FX_BEAT_OPTIONS.length) % FX_BEAT_OPTIONS.length];
      changeFxBeats(next);
      return;
    }
    if (kind === 'beatfx' && edge === 'note-on') {
      const target = masterDeckRef.current;
      const next = !decksRef.current[target].fxOn;
      engine.setFxOn(target, next);
      patchDeck(target, { fxOn: next });
      return;
    }
    if (kind === 'browse' && edge === 'cc') {
      const list = libraryRef.current;
      if (!list.length) return;
      const delta = relative ? raw - 64 : value - 0.5;
      if (!delta) return;
      const currentIndex = list.findIndex((item) => item.id === browseIdRef.current);
      const step = delta > 0 ? 1 : -1;
      const startIndex = currentIndex < 0 ? (step > 0 ? -1 : 0) : currentIndex;
      const next = list[(startIndex + step + list.length) % list.length];
      browseIdRef.current = next.id;
      setBrowseId(next.id);
      return;
    }
    if (kind === 'quantize' && edge === 'note-on') {
      setQuantize((on) => !on);
      return;
    }
    if (kind === 'mic' && edge === 'cc') {
      const next = { ...phonesRef.current, mic: value };
      phonesRef.current = next;
      setPhones(next);
      return;
    }
    if (kind === 'cuemix' && edge === 'cc') {
      const next = { ...phonesRef.current, cueMix: value };
      phonesRef.current = next;
      setPhones(next);
      return;
    }
    if (kind === 'cuelevel' && edge === 'cc') {
      const next = { ...phonesRef.current, cueLevel: value };
      phonesRef.current = next;
      setPhones(next);
      return;
    }
    if (!deck) return;
    const current = decksRef.current[deck];

    if (kind === 'jog' && edge === 'cc') {
      if (!current.loadedId) return;
      const jog = jogKind(action);
      const delta = raw - 64;
      if (!delta) return;
      if (jog === 'side') {
        engine.nudge(deck, jogBendFactor(delta));
        if (jogTimers.current[deck]) window.clearTimeout(jogTimers.current[deck]);
        jogTimers.current[deck] = window.setTimeout(() => {
          engine.releaseBend(deck);
          jogTimers.current[deck] = 0;
        }, 120);
      } else {
        const duration = engine.duration(deck);
        const target = engine.currentTime(deck) + jogSeekOffset(delta);
        engine.seek(deck, Math.max(0, duration > 0 ? Math.min(duration - 0.05, target) : target));
      }
      return;
    }
    if (kind === 'bend') {
      if (edge === 'note-on') engine.nudge(deck, b === 'down' ? 0.96 : 1.04);
      if (edge === 'note-off') engine.releaseBend(deck);
      return;
    }
    if (edge === 'cc') {
      if (kind === 'fader') changeChannel(deck, { fader: clamp(value, 0, 1) });
      else if (kind === 'trim') changeChannel(deck, { trim: clamp(value * 150, 0, 150) });
      else if (kind === 'filter') changeChannel(deck, { filter: clamp(value * 2 - 1, -1, 1) });
      else if (kind === 'eqhi') changeChannel(deck, { high: clamp(value, 0, 1) });
      else if (kind === 'eqmid') changeChannel(deck, { mid: clamp(value, 0, 1) });
      else if (kind === 'eqlow') changeChannel(deck, { low: clamp(value, 0, 1) });
      else if (kind === 'pitch') {
        const percent = clamp((value * 2 - 1) * 16, -16, 16);
        engine.setTempo(deck, percent);
        patchDeck(deck, { tempo: percent });
      }
      return;
    }

    // Note buttons: run on note-on, release actions on note-off.
    if (kind === 'hot') {
      const pad = Number(b);
      if (edge === 'note-on') padDown(deck, pad);
      else if (edge === 'note-off') padUp(deck, pad);
      return;
    }
    if (edge === 'note-off') return;

    switch (kind) {
      case 'play':
        if (current.loadedId) void engine.toggle(deck);
        break;
      case 'cue':
        if (current.loadedId) {
          engine.pause(deck);
          engine.seek(deck, current.cuePoint || 0);
        }
        break;
      case 'cueset':
        if (current.loadedId) patchDeck(deck, { cuePoint: engine.currentTime(deck) });
        break;
      case 'sync':
        toggleSync(deck);
        break;
      case 'master':
      case 'mastersync':
        makeMaster(deck);
        break;
      case 'pfl':
        togglePfl(deck);
        break;
      case 'slip':
        patchDeck(deck, { slip: !current.slip });
        break;
      case 'key': {
        const next = !current.keyLock;
        engine.setKeyLock(deck, next);
        patchDeck(deck, { keyLock: next });
        break;
      }
      case 'fx':
        toggleFxDeck(deck);
        break;
      case 'fxoff':
        engine.setFxOn(deck, false);
        patchDeck(deck, { fxOn: false });
        break;
      case 'padmode':
        changePadMode(deck, b);
        break;
      case 'padmodecycle': {
        const idx = PAD_MODE_ORDER.indexOf(current.padMode);
        changePadMode(deck, PAD_MODE_ORDER[(Math.max(0, idx) + 1) % PAD_MODE_ORDER.length]);
        break;
      }
      case 'clearhot':
        clearCue(deck, Number(b));
        break;
      case 'loopin':
        if (current.loadedId) patchDeck(deck, { loopInMark: engine.currentTime(deck) });
        break;
      case 'loopout': {
        if (!current.loadedId || current.loopInMark == null) break;
        const inn = current.loopInMark;
        const duration = engine.duration(deck);
        const out = duration > 0 ? Math.min(duration, engine.currentTime(deck)) : engine.currentTime(deck);
        if (out > inn + 0.05) setDeckLoop(deck, { inn, out });
        break;
      }
      case 'reloop': {
        if (!current.loadedId) break;
        if (current.loop) {
          setDeckLoop(deck, null);
        } else if (current.lastLoop) {
          setDeckLoop(deck, current.lastLoop);
          engine.seek(deck, current.lastLoop.inn);
          void engine.play(deck);
        } else {
          const loop = loopFromPosition(engine.duration(deck), engine.currentTime(deck), current.loopLength);
          if (loop) setDeckLoop(deck, loop);
        }
        break;
      }
      case 'beatloop': {
        if (!current.loadedId) break;
        const length = 4 * beatSecondsFor(current.bpm);
        if (current.loop && Math.abs(current.loop.out - current.loop.inn - length) < 0.05) {
          setDeckLoop(deck, null);
        } else {
          const loop = loopFromPosition(engine.duration(deck), engine.currentTime(deck), length);
          if (loop) setDeckLoop(deck, loop);
        }
        break;
      }
      case 'loophalf':
      case 'loopdouble': {
        if (!current.loop) break;
        const factor = kind === 'loophalf' ? 0.5 : 2;
        const inn = current.loop.inn;
        const length = (current.loop.out - inn) * factor;
        const duration = engine.duration(deck);
        const out = duration > 0 ? Math.min(duration, inn + length) : inn + length;
        if (out > inn + 0.05) setDeckLoop(deck, { inn, out });
        break;
      }
      case 'assign':
        if (b === 'A' || b === 'THRU' || b === 'B') engine.setAssign(deck, b as XfAssign);
        break;
      case 'load': {
        const target = browseIdRef.current ?? libraryRef.current[0]?.id ?? null;
        if (!target) break;
        const nextQueue = addToPlaylist(queuesRef.current[deck], { id: target });
        if (nextQueue !== queuesRef.current[deck]) {
          queuesRef.current = { ...queuesRef.current, [deck]: nextQueue };
          setQueues(queuesRef.current);
        }
        loadTrack(deck, target);
        break;
      }
      default:
        break;
    }
  };

  const midi = useDeskMidi(handleMidiAction);

  /* ---------------- Controller light feedback ---------------- */

  useEffect(() => {
    mirrorRef.current = new FeedbackEngine(feedbackModelFor(midi.activePort), 8, 64);
    mirrorRef.current.setCustom(midi.mapping.lights);
    mirrorRef.current.reset();
    return () => {
      mirrorRef.current?.reset();
      mirrorRef.current = null;
    };
  }, [midi.activePort, midi.mappingVersion, midi.mapping.lights]);

  const buildFeedbackState = (): FeedbackState => {
    const engine = engineRef.current;
    const decksOut: Partial<Record<'A' | 'B', DeckFeedbackState>> = {};
    if (!engine) return { decks: decksOut, beatFxOn: false, masterMeter: 0 };
    (['A', 'B'] as DeskDeckId[]).forEach((letter) => {
      const d = decksRef.current[letter];
      const loaded = Boolean(d.loadedId);
      const time = engine.currentTime(letter);
      const duration = engine.duration(letter) || d.duration;
      const playing = loaded && engine.isPlaying(letter);
      const channel = mixRef.current[letter];
      const loopBeats = d.loop ? (d.loop.out - d.loop.inn) / beatSecondsFor(d.bpm) : null;
      decksOut[letter] = {
        loaded,
        playing,
        cuePreview: false,
        atCue: loaded && !playing && Math.abs(time - (d.cuePoint || 0)) < 0.25,
        sync: d.sync,
        master: letter === masterDeckRef.current,
        pfl: d.pfl,
        slip: d.slip,
        keyLock: d.keyLock,
        fxOn: d.fxOn,
        quantize: quantizeRef.current,
        loopActive: Boolean(d.loop),
        loopIn: false,
        loopOut: false,
        reloopReady: Boolean(d.lastLoop),
        pitchRange: 16,
        hot: Array.from({ length: 8 }, (_, index) => {
          const cue = d.hotCues[index];
          return { stored: cue != null, playing: cue != null && playing && Math.abs(time - cue) < 0.25 };
        }),
        bpm: d.bpm ? d.bpm * engine.currentRate(letter) : 0,
        duration,
        time,
        pitchPct: d.tempo,
        cueTime: d.cuePoint || 0,
        keyIndex: null,
        channelLive: loaded && channel.fader > 0.001,
        meter: engine.level(letter),
        padMode: d.padMode === 'sampler' ? 'sample' : d.padMode,
        queued: false,
        fxType: fxRef.current.type,
        fxBeats: fxRef.current.beats,
        loopBeats,
        semitones: 0,
      };
    });
    return {
      decks: decksOut,
      beatFxOn: decksRef.current.A.fxOn || decksRef.current.B.fxOn,
      masterMeter: engine.masterLevelNow(),
    };
  };

  useEffect(() => {
    if (!midi.outputs.length) return;
    if (!profileHasLights(midi.profile)) return;
    const timer = window.setInterval(() => {
      const engine = engineRef.current;
      const mirror = mirrorRef.current;
      if (!engine || !mirror) return;
      const now = performance.now();
      const blinkOn = Math.floor(now / 500) % 2 === 0;
      const result = mirror.update(buildFeedbackState(), blinkOn, now);
      for (const message of result.messages) {
        midi.sendMidi(messageBytes(message), midi.activePort);
      }
    }, 50);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [midi.outputs.length, midi.activePort, midi.profile, midi.sendMidi]);

  /* ---------------- Escape cancels learn ---------------- */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && midi.armed) midi.setArmed(null, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [midi.armed, midi.setArmed]);

  /* ---------------- Local music library ---------------- */

  const onAnalysisReady = useCallback(
    (track: LibraryTrack, record: StoredDeskAnalysis) => {
      const analysis = analysisFromRecord(record);
      const peaks = analysis?.peaks && analysis.peaks.length ? analysis.peaks : null;
      const patch = {
        bpm: record.cached.bpm,
        key: record.cached.key,
        keyName: record.cached.keyName,
        downbeat: record.cached.downbeat,
        duration: record.cached.duration,
        loudnessDb: record.loudnessDb,
      };
      const index = libraryRef.current.findIndex((item) => item.id === track.id);
      if (index >= 0) {
        const next = libraryRef.current.map((item, i) =>
          i === index ? { ...item, ...patch, peaks: peaks ?? item.peaks } : item,
        );
        libraryRef.current = next;
        setLibrary(next);
      }
      (['A', 'B'] as DeskDeckId[]).forEach((deck) => {
        if (decksRef.current[deck].loadedId === track.id) {
          patchDeck(deck, { ...patch, ...(peaks ? { peaks } : {}) });
        }
      });
    },
    [patchDeck],
  );

  const deskLib = useDeskLibrary({ onAnalysisReady });

  const loadFromLibrary = useCallback(
    async (deck: DeskDeckId, track: LibraryTrack) => {
      const payload = await deskLib.getTrackForDeck(track);
      if (!payload) return;
      const existing = libraryRef.current.findIndex((item) => item.id === payload.id);
      const local: LocalTrack = {
        id: payload.id,
        title: payload.title,
        artist: payload.artist,
        bpm: payload.bpm,
        url: payload.url,
        peaks: payload.peaks && payload.peaks.length ? payload.peaks : new Float32Array(0),
        key: payload.key,
        keyName: payload.keyName,
        downbeat: payload.downbeat,
        loudnessDb: payload.loudnessDb,
      };
      const nextLibrary =
        existing >= 0
          ? libraryRef.current.map((item, i) => (i === existing ? local : item))
          : [...libraryRef.current, local];
      libraryRef.current = nextLibrary;
      setLibrary(nextLibrary);
      browseIdRef.current = track.id;
      setBrowseId(track.id);
      let nextQueue = queuesRef.current[deck];
      if (!nextQueue.some((entry) => entry.id === track.id)) nextQueue = addToPlaylist(nextQueue, { id: track.id });
      queuesRef.current = { ...queuesRef.current, [deck]: nextQueue };
      setQueues(queuesRef.current);
      loadTrack(deck, track.id);
    },
    [deskLib, loadTrack],
  );

  const removeLibraryTrack = useCallback(
    async (id: string) => {
      await deskLib.removeTrack(id);
      const strip = (list: QueueEntry[]) => list.filter((entry) => entry.id !== id);
      queuesRef.current = { A: strip(queuesRef.current.A), B: strip(queuesRef.current.B) };
      setQueues(queuesRef.current);
      libraryRef.current = libraryRef.current.filter((item) => item.id !== id);
      setLibrary(libraryRef.current);
      if (decksRef.current.A.currentId === id) patchDeck('A', { currentId: null });
      if (decksRef.current.B.currentId === id) patchDeck('B', { currentId: null });
      if (browseIdRef.current === id) {
        browseIdRef.current = libraryRef.current[0]?.id ?? null;
        setBrowseId(browseIdRef.current);
      }
    },
    [deskLib, patchDeck],
  );

  const clearLibraryAll = useCallback(async () => {
    await deskLib.clearLibrary();
    queuesRef.current = { A: [], B: [] };
    setQueues(queuesRef.current);
    libraryRef.current = [];
    setLibrary([]);
    browseIdRef.current = null;
    setBrowseId(null);
  }, [deskLib]);

  /* ---------------- Browser Go Live + co-host bridge ---------------- */

  const deskLibTracksRef = useRef(deskLib.tracks);
  deskLibTracksRef.current = deskLib.tracks;

  const getAirTrack = useCallback(() => {
    const air = currentAirTrack([
      { id: 'A', loadedId: decksRef.current.A.loadedId, title: decksRef.current.A.title, artist: decksRef.current.A.artist, playing: decksRef.current.A.playing },
      { id: 'B', loadedId: decksRef.current.B.loadedId, title: decksRef.current.B.title, artist: decksRef.current.B.artist, playing: decksRef.current.B.playing },
    ]);
    const libTrack = air.artworkTrackId ? deskLibTracksRef.current.find((track) => track.id === air.artworkTrackId) : undefined;
    return { line: air.line, artwork: libTrack?.artwork ?? null };
  }, []);

  const live = useDeskGoLive({ engineRef, getAirTrack });

  useEffect(() => {
    if (!live.signedIn || !live.selectedChannelId) {
      setTeamAccess(null);
      return;
    }
    let alive = true;
    const load = () => {
      void fetchChannelTeam(live.selectedChannelId)
        .then((team) => {
          if (!alive) return;
          setTeamAccess({
            role: team.me.role,
            userId: team.me.userId,
            deckA: team.deckPositions.A?.userId || '',
            deckB: team.deckPositions.B?.userId || '',
            deckAName: team.deckPositions.A?.name || '',
            deckBName: team.deckPositions.B?.name || '',
          });
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [live.signedIn, live.selectedChannelId]);

  useEffect(() => {
    if (live.state.phase !== 'live') return;
    const air = getAirTrack();
    live.updateTrack(air.line, air.artwork);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    live.state.phase,
    decks.A.title,
    decks.A.artist,
    decks.A.playing,
    decks.A.loadedId,
    decks.B.title,
    decks.B.artist,
    decks.B.playing,
    decks.B.loadedId,
    deskLib.tracks,
  ]);

  const [cohostInfo, setCohostInfo] = useState<CohostBridgeInfo>({
    studioOnline: false,
    activeCohosts: 0,
    driver: null,
    lastError: '',
  });

  const cohostSnapshot = useCallback((): CohostStateSnapshot => {
    const engine = engineRef.current;
    const deckSnap = (deck: DeskDeckId) => {
      const d = decksRef.current[deck];
      const rate = engine ? engine.currentRate(deck) : 1;
      return {
        id: deck,
        trackId: d.loadedId,
        title: d.title,
        artist: d.artist,
        positionSec: engine?.currentTime(deck) ?? 0,
        durationSec: d.duration || engine?.duration(deck) || 0,
        playing: d.playing || Boolean(engine?.isPlaying(deck)),
        bpm: d.bpm ? d.bpm * rate : 0,
        key: d.key || d.keyName ? `${d.key}${d.keyName ? ` ${d.keyName}` : ''}`.trim() : '',
        fxOn: d.fxOn,
        hasTrack: Boolean(d.loadedId),
      };
    };
    return buildDeskCohostSnapshot({
      live: live.state.phase === 'live',
      streamState: live.state.phase === 'live' ? 'live' : live.state.phase === 'connecting' ? 'starting' : 'idle',
      showTitle: live.selectedChannel?.name || '',
      currentTrack: getAirTrack().line,
      decks: { A: deckSnap('A'), B: deckSnap('B') },
      fader: { A: mixRef.current.A.fader, B: mixRef.current.B.fader },
      crossfader: mixRef.current.cross,
      assign: { A: 'A', B: 'B' },
      fx: { type: fxRef.current.type, beats: fxRef.current.beats, wet: fxRef.current.wet },
      controller: {
        name: midi.activePort || midi.profile?.name || '',
        connected: midi.status === 'ready' && midi.inputs.length > 0,
      },
      library: deskLibraryItems([
        ...deskLib.tracks.map((track) => ({
          id: track.id,
          title: track.title,
          artist: track.artist,
          bpm: track.bpm,
          key: track.key,
          keyName: track.keyName,
          duration: track.duration,
        })),
        ...libraryRef.current
          .filter((item) => !deskLib.tracks.some((track) => track.id === item.id))
          .map((item) => ({
            id: item.id,
            title: item.title,
            artist: item.artist,
            bpm: item.bpm,
            key: item.key,
            keyName: item.keyName,
            duration: 0,
          })),
      ]),
    });
  }, [deskLib.tracks, getAirTrack, live.selectedChannel, live.state.phase, midi]);

  const cohostActions = useMemo<DeskCohostActions>(
    () => ({
      loadTrack: async (deck, trackId) => {
        remoteBypassRef.current += 1;
        try {
          const libTrack = deskLib.tracks.find((track) => track.id === trackId);
          if (libTrack) {
            await loadFromLibrary(deck, libTrack);
            return { ok: true };
          }
          if (libraryRef.current.some((item) => item.id === trackId)) {
            loadTrack(deck, trackId);
            return { ok: true };
          }
          return { ok: false, error: 'That track is not in the desk library.' };
        } finally {
          remoteBypassRef.current -= 1;
        }
      },
      play: async (deck) => {
        if (!decksRef.current[deck].loadedId) return { ok: false, error: `Load a track on Deck ${deck} first.` };
        await engineRef.current?.play(deck);
        return { ok: true };
      },
      pause: async (deck) => {
        engineRef.current?.pause(deck);
        return { ok: true };
      },
      cue: async (deck) => {
        remoteBypassRef.current += 1;
        try {
          cue(deck);
          return { ok: true };
        } finally {
          remoteBypassRef.current -= 1;
        }
      },
      setTempo: async (deck, percent) => {
        changeTempo(deck, percent);
        return { ok: true };
      },
      setFxOn: async (deck, on) => {
        engineRef.current?.setFxOn(deck, on);
        patchDeck(deck, { fxOn: on });
        return { ok: true };
      },
      setFx: async (type, beats, wet) => {
        if (type) setFxType(type as DeskFxType);
        if (beats !== null) changeFxBeats(beats);
        if (wet !== null) changeFxWet(wet);
        return { ok: true };
      },
      setFader: async (deck, value) => {
        changeChannel(deck, { fader: clamp(value, 0, 1) });
        return { ok: true };
      },
      setCrossfader: async (value) => {
        changeCross(clamp(value, 0, 1));
        return { ok: true };
      },
      setAssign: async (deck, value) => {
        engineRef.current?.setAssign(deck, value as XfAssign);
        return { ok: true };
      },
      relayStart: async () => live.goLive(),
      relayStop: async () => {
        await live.stop();
        return { ok: true };
      },
    }),
    [deskLib.tracks, loadFromLibrary, loadTrack, cue, changeTempo, patchDeck, changeChannel, changeCross, setFxType, changeFxBeats, changeFxWet, live],
  );

  useDeskCohostBridge({
    token: live.token,
    stationId: live.selectedChannelId,
    getSnapshot: cohostSnapshot,
    execute: (command) => applyDeskCohostCommand('cohost', command, cohostActions),
    onInfo: setCohostInfo,
  });

  const loadSongRequestOnDesk = useCallback(
    async (request: { trackId: string }): Promise<{ ok: boolean; error?: string }> => {
      const libTrack = deskLib.tracks.find((track) => track.id === request.trackId);
      if (libTrack) {
        await loadFromLibrary('A', libTrack);
        return { ok: true };
      }
      if (libraryRef.current.some((item) => item.id === request.trackId)) {
        loadTrack('A', request.trackId);
        return { ok: true };
      }
      return { ok: false, error: 'That song is not in this desk library. Add it to the desk library first.' };
    },
    [deskLib.tracks, loadFromLibrary, loadTrack],
  );

  const queueView = (deck: DeskDeckId) =>
    queues[deck].map((entry) => {
      const track = library.find((item) => item.id === entry.id);
      return { id: entry.id, title: track?.title || 'Track', artist: track?.artist || 'Unknown artist' };
    });

  const deckLockNote = (deck: DeskDeckId): string => {
    const access = teamAccess;
    if (!access) return '';
    const holder = deck === 'A' ? access.deckA : access.deckB;
    const holderName = deck === 'A' ? access.deckAName : access.deckBName;
    if (holder && holder !== access.userId) return `Locked to ${holderName || 'the deck holder'}. Only the deck holder can load or play this deck.`;
    if (!holder && access.role !== 'owner') return 'No one holds this deck yet. Ask the channel owner to assign it to you.';
    return '';
  };

  const deckProps = (deck: DeskDeckId): DeckPanelProps => ({
    id: deck,
    state: decks[deck],
    queue: queueView(deck),
    locked: Boolean(teamAccess) && !localDeckAllowed(deck),
    lockNote: deckLockNote(deck),
    onFiles: (files) => {
      if (!localDeckAllowed(deck)) return;
      void addFiles(deck, files);
    },
    onPlay: () => togglePlay(deck),
    onCue: () => cue(deck),
    onTempo: (percent) => changeTempo(deck, percent),
    onLoopToggle: () => toggleLoop(deck),
    onLoopLength: (length) => changeLoopLength(deck, length),
    onHotCue: (index) => pressHotCue(deck, index),
    onHotCueClear: (index) => clearCue(deck, index),
    onPadMode: (mode) => changePadMode(deck, mode),
    onPadDown: (index) => padDown(deck, index),
    onPadUp: (index) => padUp(deck, index),
    onToggleSync: () => toggleSync(deck),
    onTogglePfl: () => togglePfl(deck),
    onSeek: (fraction) => seek(deck, fraction),
    onSelectQueue: (trackId) => selectQueue(deck, trackId),
    onRemoveQueue: (trackId) => removeQueue(deck, trackId),
    onStep: (dir) => stepQueue(deck, dir),
    getPosition: () => engineRef.current?.currentTime(deck) ?? 0,
  });

  const statusLine = () => {
    if (midi.status === 'unsupported' || midi.status === 'denied') return midi.error;
    if (midi.status === 'connecting') return 'Waiting for Chrome MIDI permission...';
    if (midi.status === 'idle') return 'Connect a USB MIDI controller. Chrome asks for MIDI permission once and remembers it.';
    if (!midi.inputs.length) return 'No controller found. Plug in a USB MIDI controller; it reconnects on its own.';
    return `Connected: ${midi.activePort} · profile ${midi.profile.name}`;
  };

  return (
    <div className="min-h-screen w-full bg-freq-black text-tw-text">
      <header className="flex flex-wrap items-center gap-3 border-b border-tw-border px-4 py-3">
        <FreqMark size={34} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-black tracking-tight text-white">FREQ DESK</h1>
          <p className="text-[11px] text-tw-muted">FREQ Studio for Chromebook: two-deck DJ and host desk. Files stay on this machine. No upload.</p>
        </div>
        {!online && (
          <span
            role="status"
            className="rounded border border-freq-neon/40 bg-freq-neon/10 px-2 py-1 text-[11px] font-semibold text-freq-neon"
          >
            Offline — local mixing works. Go Live waits for the network.
          </span>
        )}
        <DeskInstallButton />
        <a href="./" className="freq-btn text-xs">
          Back to FREQ
        </a>
      </header>

      <section className="flex flex-wrap items-center gap-2 border-b border-tw-border px-4 py-2" aria-label="Controller">
        <button
          type="button"
          onClick={() => void midi.connect()}
          className={`freq-btn text-xs ${midi.status === 'ready' ? '' : 'freq-btn-primary'}`}
          disabled={midi.status === 'connecting'}
        >
          {midi.status === 'ready' ? 'Reconnect controller' : 'Connect controller'}
        </button>
        <span
          className={`inline-block h-2.5 w-2.5 rounded-full ${midi.pulse ? 'bg-freq-neon' : 'bg-tw-border'}`}
          style={midi.pulse ? { boxShadow: `0 0 6px ${GREEN_BRIGHT}` } : undefined}
          title="MIDI activity"
          aria-label="MIDI activity"
        />
        <span className="font-mono text-[10px] uppercase tracking-wider text-tw-muted">MIDI</span>
        <span className="min-w-0 flex-1 truncate text-xs text-tw-text">{statusLine()}</span>
        {midi.hasMapping && (
          <span className="freq-chip freq-chip-on font-mono text-[10px] font-bold" title="This controller has learned controls saved in this browser">
            MAPPING · {midi.mapping.bindings.length} learned
          </span>
        )}
        <button
          type="button"
          onClick={() => setShowLearn((open) => !open)}
          className={`freq-btn text-xs ${showLearn ? 'freq-btn-primary' : ''}`}
        >
          MIDI Learn
        </button>
        {midi.lastAction && (
          <span className="hidden max-w-[260px] truncate font-mono text-[10px] text-freq-neon sm:inline" title={midi.lastAction}>
            {midi.lastAction}
          </span>
        )}
      </section>
      {(midi.lightNote || (showLearn && midi.armed)) && (
        <p className="border-b border-tw-border px-4 py-1 text-[11px] text-tw-muted">
          {midi.lightNote}
          {showLearn && midi.armed && midi.lightNote ? ' ' : ''}
          {showLearn && midi.armed && (
            <span className="text-freq-neon">
              Learning {DESK_LEARN_TARGETS.find((item) => item.action === midi.armed)?.label ?? midi.armed}
              {midi.armedShift ? ' on the Shift layer' : ''}. Press Esc to cancel.
            </span>
          )}
        </p>
      )}

      {showLearn && (
        <MidiLearnPanel
          midi={midi}
          shift={learnShift}
          onShift={setLearnShift}
          onClose={() => {
            midi.setArmed(null, false);
            setShowLearn(false);
          }}
        />
      )}

      <DeskLibraryPanel
        api={deskLib}
        onLoad={(deck, track) => void loadFromLibrary(deck, track)}
        onRemove={(id) => void removeLibraryTrack(id)}
        onClear={() => void clearLibraryAll()}
      />

      <DeskLivePanel api={live} bridgeInfo={cohostInfo} onLoadSongRequest={loadSongRequestOnDesk} />

      <main className="mx-auto grid w-full max-w-[1500px] grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px_minmax(0,1fr)]">
        <DeckPanel {...deckProps('A')} />

        <section className="freq-panel flex flex-col gap-3 p-4">
          <h2 className="text-sm font-bold text-white">Mixer</h2>
          <MixerStrip deck="A" mix={mix.A} onChange={changeChannel} />
          <MixerStrip deck="B" mix={mix.B} onChange={changeChannel} />

          <div className="rounded-lg border border-tw-border bg-black/40 p-3">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-tw-muted">
              <span>Deck A</span>
              <span>Crossfader</span>
              <span>Deck B</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={mix.cross}
              onChange={(event) => changeCross(Number(event.target.value))}
              className="desk-range w-full"
              style={{ accentColor: GREEN_BRIGHT }}
            />
          </div>

          <div className="rounded-lg border border-tw-border bg-black/40 p-3">
            <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-tw-muted">
              <span>Master</span>
              <span className="font-mono text-freq-neon">{Math.round(mix.master * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={mix.master}
              onChange={(event) => changeMaster(Number(event.target.value))}
              className="desk-range w-full"
              style={{ accentColor: GREEN_BRIGHT }}
            />
          </div>

          <div className="rounded-lg border border-tw-border bg-black/40 p-3">
            <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-tw-muted">
              <span>Beat FX</span>
              <span className="font-mono text-freq-neon">{fx.type}</span>
            </div>
            <div className="mb-2 grid grid-cols-2 gap-1">
              {PAD_FX_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFxType(type)}
                  className={`rounded border px-1.5 py-1 font-mono text-[10px] ${
                    fx.type === type ? 'border-freq-neon text-freq-neon' : 'border-tw-border text-tw-muted hover:text-tw-text'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>
            <div className="mb-2 flex gap-2">
              <button
                type="button"
                onClick={() => toggleFxDeck('A')}
                className={`freq-btn flex-1 justify-center text-[11px] ${decks.A.fxOn ? 'freq-btn-primary' : ''}`}
              >
                CH A FX
              </button>
              <button
                type="button"
                onClick={() => toggleFxDeck('B')}
                className={`freq-btn flex-1 justify-center text-[11px] ${decks.B.fxOn ? 'freq-btn-primary' : ''}`}
              >
                CH B FX
              </button>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">FX level {Math.round(fx.wet * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={fx.wet}
                onChange={(event) => changeFxWet(Number(event.target.value))}
                className="desk-range w-full"
                style={{ accentColor: GREEN }}
              />
            </label>
            <label className="mt-1 flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-tw-muted">FX beats {fx.beats}</span>
              <select
                value={fx.beats}
                onChange={(event) => changeFxBeats(Number(event.target.value))}
                className="rounded border border-tw-border bg-tw-card px-2 py-1 text-xs text-tw-text"
              >
                {FX_BEAT_OPTIONS.map((beats) => (
                  <option key={beats} value={beats}>
                    {beats}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="font-mono text-[10px] text-tw-muted">
            Phones mix {Math.round(phones.cueMix * 100)}% · level {Math.round(phones.cueLevel * 100)}% · mic {Math.round(phones.mic * 100)}%
          </p>
          <p className="text-[11px] leading-relaxed text-tw-muted">
            Web MIDI uses the controller profile for the connected device. Other controllers can be bound in MIDI Learn.
          </p>
        </section>

        <DeckPanel {...deckProps('B')} />
      </main>
    </div>
  );
};

export default DeskPage;
