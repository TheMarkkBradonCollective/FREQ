import React, { useCallback, useEffect, useRef, useState } from 'react';
import FreqMark from './FreqMark';
import { DeskAudioEngine } from '../lib/deskAudio';
import { parseAudioTags } from '../shared/audioTags';
import { quickWaveformFromBytes } from '../shared/quickWaveform';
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
} from '../shared/deskState';

const GREEN = '#8fae7b';
const GREEN_BRIGHT = '#adc899';
const GREEN_DIM = '#6e8a5e';

type LocalTrack = {
  id: string;
  title: string;
  artist: string;
  bpm: number | null;
  url: string;
  peaks: Float32Array;
};

type QueueEntry = { id: string };

type DeckUi = {
  loadedId: string | null;
  currentId: string | null;
  title: string;
  artist: string;
  bpm: number | null;
  duration: number;
  peaks: Float32Array | null;
  tempo: number;
  loopLength: number;
  loop: Loop | null;
  hotCues: (number | null)[];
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
  duration: 0,
  peaks: null,
  tempo: 0,
  loopLength: 4,
  loop: null,
  hotCues: emptyHotCues(),
  playing: false,
});

const EMPTY_CHANNEL = (): ChannelMix => ({ fader: 1, trim: 100, low: 0.5, mid: 0.5, high: 0.5, filter: 0 });

/* ---------------- Waveform canvas (capped frame rate) ---------------- */

type WaveProps = {
  peaks: Float32Array | null;
  duration: number;
  loop: Loop | null;
  hotCues: (number | null)[];
  color: string;
  getPosition: () => number;
  onSeek: (fraction: number) => void;
};

const WaveCanvas: React.FC<WaveProps> = ({ peaks, duration, loop, hotCues, color, getPosition, onSeek }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ peaks, duration, loop, hotCues, getPosition });
  live.current = { peaks, duration, loop, hotCues, getPosition };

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
  s: { peaks: Float32Array | null; duration: number; loop: Loop | null; hotCues: (number | null)[]; getPosition: () => number },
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
  onSeek: (fraction: number) => void;
  onSelectQueue: (trackId: string) => void;
  onRemoveQueue: (trackId: string) => void;
  onStep: (dir: 1 | -1) => void;
  getPosition: () => number;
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
        </div>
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
      </header>

      <div className="min-w-0">
        <p className="truncate text-base font-bold text-white">{state.title || 'No track loaded'}</p>
        <p className="truncate text-xs text-tw-muted">{state.artist || 'Load a local file to start'}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-tw-muted">
          <span>
            {formatTime(pos)} / {formatTime(state.duration)}
          </span>
          <span className="text-freq-neon">{bpmLabel(state.bpm)}</span>
          {state.bpm != null && (
            <span>
              rate {(tempoToRate(state.tempo) * 100).toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      <WaveCanvas
        peaks={state.peaks}
        duration={state.duration}
        loop={state.loop}
        hotCues={state.hotCues}
        color={GREEN}
        getPosition={props.getPosition}
        onSeek={props.onSeek}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={props.onPlay}
          disabled={!state.loadedId}
          className="freq-btn freq-btn-primary min-w-[84px] justify-center text-sm font-bold disabled:opacity-40"
        >
          {state.playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" onClick={props.onCue} disabled={!state.loadedId} className="freq-btn text-xs disabled:opacity-40">
          Cue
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
              disabled={!state.loadedId}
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
          {state.hotCues.map((cue, index) => (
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
                  onClick={() => props.onSelectQueue(item.id)}
                  className={`min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-xs ${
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

/* ---------------- Desk page ---------------- */

const DeskPage: React.FC = () => {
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

  const [mix, setMix] = useState({
    cross: 0.5,
    master: 0.85,
    A: EMPTY_CHANNEL(),
    B: EMPTY_CHANNEL(),
  });

  const loadRef = useRef<(deck: DeskDeckId, trackId: string) => void>(() => undefined);

  const patchDeck = useCallback((deck: DeskDeckId, patch: Partial<DeckUi>) => {
    setDecks((prev) => ({ ...prev, [deck]: { ...prev[deck], ...patch } }));
  }, []);

  const loadTrack = useCallback(
    (deck: DeskDeckId, trackId: string) => {
      const track = libraryRef.current.find((item) => item.id === trackId);
      const engine = engineRef.current;
      if (!track || !engine) return;
      engine.setTempo(deck, 0);
      engine.load(deck, track.url);
      patchDeck(deck, {
        loadedId: track.id,
        currentId: track.id,
        title: track.title,
        artist: track.artist,
        bpm: track.bpm,
        duration: 0,
        peaks: track.peaks,
        tempo: 0,
        loop: null,
        hotCues: emptyHotCues(),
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
    void engine.toggle(deck);
  }, []);

  const cue = useCallback((deck: DeskDeckId) => {
    const engine = engineRef.current;
    if (!engine || !decksRef.current[deck].loadedId) return;
    engine.cue(deck);
  }, []);

  const changeTempo = useCallback(
    (deck: DeskDeckId, percent: number) => {
      engineRef.current?.setTempo(deck, percent);
      patchDeck(deck, { tempo: percent });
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
        engine.clearLoop(deck);
        patchDeck(deck, { loop: null });
        return;
      }
      const duration = engine.duration(deck) || current.duration;
      const loop = loopFromPosition(duration, engine.currentTime(deck), current.loopLength);
      if (!loop) return;
      engine.setLoop(deck, loop);
      patchDeck(deck, { loop });
    },
    [patchDeck],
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
      engine.setLoop(deck, loop);
      patchDeck(deck, { loop });
    },
    [patchDeck],
  );

  const pressHotCue = useCallback(
    (deck: DeskDeckId, index: number) => {
      const engine = engineRef.current;
      if (!engine || !decksRef.current[deck].loadedId) return;
      const result = triggerHotCue(decksRef.current[deck].hotCues, index, engine.currentTime(deck));
      if (result.seekTo != null) engine.seek(deck, result.seekTo);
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

  const queueView = (deck: DeskDeckId) =>
    queues[deck].map((entry) => {
      const track = library.find((item) => item.id === entry.id);
      return { id: entry.id, title: track?.title || 'Track', artist: track?.artist || 'Unknown artist' };
    });

  const deckProps = (deck: DeskDeckId): DeckPanelProps => ({
    id: deck,
    state: decks[deck],
    queue: queueView(deck),
    onFiles: (files) => void addFiles(deck, files),
    onPlay: () => togglePlay(deck),
    onCue: () => cue(deck),
    onTempo: (percent) => changeTempo(deck, percent),
    onLoopToggle: () => toggleLoop(deck),
    onLoopLength: (length) => changeLoopLength(deck, length),
    onHotCue: (index) => pressHotCue(deck, index),
    onHotCueClear: (index) => clearCue(deck, index),
    onSeek: (fraction) => seek(deck, fraction),
    onSelectQueue: (trackId) => selectQueue(deck, trackId),
    onRemoveQueue: (trackId) => removeQueue(deck, trackId),
    onStep: (dir) => stepQueue(deck, dir),
    getPosition: () => engineRef.current?.currentTime(deck) ?? 0,
  });

  return (
    <div className="min-h-screen w-full bg-freq-black text-tw-text">
      <header className="flex flex-wrap items-center gap-3 border-b border-tw-border px-4 py-3">
        <FreqMark size={34} />
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-black tracking-tight text-white">FREQ DESK</h1>
          <p className="text-[11px] text-tw-muted">Local two-deck mix. Files stay on this machine. No upload.</p>
        </div>
        <a href="./" className="freq-btn text-xs">
          Back to FREQ
        </a>
      </header>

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

          <p className="text-[11px] leading-relaxed text-tw-muted">
            Web MIDI and controller support come in a later slice. This desk plays with the mouse and keyboard
            only.
          </p>
        </section>

        <DeckPanel {...deckProps('B')} />
      </main>
    </div>
  );
};

export default DeskPage;
