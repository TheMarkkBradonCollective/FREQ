import type { CrossCurve, DeskDeckId, EqBand, Loop, XfAssign } from '../shared/deskState';
import {
  deckOutputGain,
  eqKnobToDb,
  filterParams,
  tempoToRate,
  trimToGain,
  wrapLoopTime,
} from '../shared/deskState';

export type DeskFxType = 'echo' | 'delay' | 'reverb' | 'flanger';

type DeckNodes = {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  trim: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  filter: BiquadFilterNode;
  fader: GainNode;
  fxSend: GainNode;
  delay: DelayNode;
  feedback: GainNode;
  analyser: AnalyserNode;
  meterBuf: Float32Array;
};

export type DeskAudioOptions = {
  onMeta?: (deck: DeskDeckId, duration: number) => void;
  onEnded?: (deck: DeskDeckId) => void;
};

/**
 * Two-deck browser mixer: local audio file -> Web Audio graph.
 * Per deck: trim -> 3-band EQ -> filter -> channel fader (x crossfader) -> master.
 * Mirrors the Studio engine gain/EQ/filter maps but runs fully in the browser.
 */
export class DeskAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterBuf = new Float32Array(256);
  private decks: Record<DeskDeckId, DeckNodes>;
  private cross = 0.5;
  private curve: CrossCurve = 'smooth';
  private masterLevel = 0.85;
  private fader: Record<DeskDeckId, number> = { A: 1, B: 1 };
  private trim: Record<DeskDeckId, number> = { A: 1, B: 1 };
  private tempoPercent: Record<DeskDeckId, number> = { A: 0, B: 0 };
  private bend: Record<DeskDeckId, number> = { A: 1, B: 1 };
  private fxOn: Record<DeskDeckId, boolean> = { A: false, B: false };
  private assign: Record<DeskDeckId, XfAssign> = { A: 'A', B: 'B' };
  private fxType: DeskFxType = 'echo';
  private fxWet = 0.7;
  private fxBeats = 1;
  private eq: Record<DeskDeckId, Record<EqBand, number>> = {
    A: { low: 0.5, mid: 0.5, high: 0.5 },
    B: { low: 0.5, mid: 0.5, high: 0.5 },
  };
  private filterValue: Record<DeskDeckId, number> = { A: 0, B: 0 };
  private loops: Record<DeskDeckId, Loop | null> = { A: null, B: null };
  private ticker = 0;

  constructor(private readonly options: DeskAudioOptions = {}) {
    const makeAudio = (deck: DeskDeckId) => {
      const audio = new Audio();
      audio.preload = 'auto';
      (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
      audio.addEventListener('loadedmetadata', () => {
        if (Number.isFinite(audio.duration)) this.options.onMeta?.(deck, audio.duration);
      });
      audio.addEventListener('durationchange', () => {
        if (Number.isFinite(audio.duration)) this.options.onMeta?.(deck, audio.duration);
      });
      audio.addEventListener('ended', () => this.options.onEnded?.(deck));
      return audio;
    };
    this.decks = {
      A: this.makeDeck(makeAudio('A')),
      B: this.makeDeck(makeAudio('B')),
    };
  }

  private makeDeck(audio: HTMLAudioElement): DeckNodes {
    // Nodes are created for real when the AudioContext opens.
    return {
      audio,
      source: null,
      trim: null as unknown as GainNode,
      low: null as unknown as BiquadFilterNode,
      mid: null as unknown as BiquadFilterNode,
      high: null as unknown as BiquadFilterNode,
      filter: null as unknown as BiquadFilterNode,
      fader: null as unknown as GainNode,
      fxSend: null as unknown as GainNode,
      delay: null as unknown as DelayNode,
      feedback: null as unknown as GainNode,
      analyser: null as unknown as AnalyserNode,
      meterBuf: new Float32Array(256),
    };
  }

  private ensure(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.masterLevel;
    this.master.connect(ctx.destination);
    this.masterAnalyser = ctx.createAnalyser();
    this.masterAnalyser.fftSize = 256;
    this.master.connect(this.masterAnalyser);
    this.masterBuf = new Float32Array(this.masterAnalyser.fftSize);

    (['A', 'B'] as DeskDeckId[]).forEach((id) => {
      const deck = this.decks[id];
      const trim = ctx.createGain();
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.value = 1000;
      mid.Q.value = 0.9;
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 4200;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 0.7;
      const fader = ctx.createGain();
      const fxSend = ctx.createGain();
      fxSend.gain.value = 0;
      const delay = ctx.createDelay(2);
      const feedback = ctx.createGain();
      feedback.gain.value = 0.4;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      const source = ctx.createMediaElementSource(deck.audio);
      source.connect(trim);
      trim.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(filter);
      filter.connect(fader);
      filter.connect(fxSend);
      fxSend.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(fader);
      fader.connect(this.master!);
      fader.connect(analyser);
      deck.source = source;
      deck.trim = trim;
      deck.low = low;
      deck.mid = mid;
      deck.high = high;
      deck.filter = filter;
      deck.fader = fader;
      deck.fxSend = fxSend;
      deck.delay = delay;
      deck.feedback = feedback;
      deck.analyser = analyser;
      deck.meterBuf = new Float32Array(analyser.fftSize);
      this.applyDeck(id);
    });
    this.applyFx();
    return ctx;
  }

  private applyDeck(id: DeskDeckId) {
    const deck = this.decks[id];
    if (!this.ctx || !deck.fader) return;
    deck.trim.gain.value = trimToGain(this.trim[id]);
    deck.low.gain.value = eqKnobToDb(this.eq[id].low);
    deck.mid.gain.value = eqKnobToDb(this.eq[id].mid);
    deck.high.gain.value = eqKnobToDb(this.eq[id].high);
    const params = filterParams(this.filterValue[id]);
    deck.filter.type = params.type;
    deck.filter.frequency.value = params.frequency;
    deck.fader.gain.value = deckOutputGain(this.assign[id], this.fader[id], this.cross, this.curve);
  }

  private applyMix() {
    if (!this.ctx) return;
    this.applyDeck('A');
    this.applyDeck('B');
    if (this.master) this.master.gain.value = this.masterLevel;
  }

  setChannelFader(deck: DeskDeckId, value: number) {
    this.fader[deck] = value;
    this.applyDeck(deck);
  }

  setTrim(deck: DeskDeckId, percent: number) {
    this.trim[deck] = percent;
    this.applyDeck(deck);
  }

  setEq(deck: DeskDeckId, band: EqBand, knob: number) {
    this.eq[deck][band] = knob;
    this.applyDeck(deck);
  }

  setFilter(deck: DeskDeckId, value: number) {
    this.filterValue[deck] = value;
    this.applyDeck(deck);
  }

  setCrossfader(value: number) {
    this.cross = Math.max(0, Math.min(1, value));
    this.applyMix();
  }

  setCrossCurve(curve: CrossCurve) {
    this.curve = curve;
    this.applyMix();
  }

  setAssign(deck: DeskDeckId, assign: XfAssign) {
    this.assign[deck] = assign;
    this.applyDeck(deck);
  }

  setKeyLock(deck: DeskDeckId, on: boolean) {
    const audio = this.decks[deck].audio as HTMLAudioElement & { preservesPitch?: boolean };
    audio.preservesPitch = on;
  }

  setMaster(level: number) {
    this.masterLevel = Math.max(0, Math.min(1.5, level));
    if (this.master) this.master.gain.value = this.masterLevel;
  }

  load(deck: DeskDeckId, url: string) {
    this.ensure();
    this.clearLoop(deck);
    this.bend[deck] = 1;
    const audio = this.decks[deck].audio;
    audio.pause();
    audio.src = url;
    audio.load?.();
  }

  async play(deck: DeskDeckId) {
    const ctx = this.ensure();
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        /* user gesture required; play below will fail soft too */
      }
    }
    try {
      await this.decks[deck].audio.play();
    } catch {
      /* aborted load or blocked autoplay */
    }
  }

  pause(deck: DeskDeckId) {
    this.decks[deck].audio.pause();
  }

  async toggle(deck: DeskDeckId) {
    const audio = this.decks[deck].audio;
    if (audio.paused) await this.play(deck);
    else this.pause(deck);
  }

  cue(deck: DeskDeckId) {
    const audio = this.decks[deck].audio;
    audio.pause();
    audio.currentTime = 0;
  }

  seek(deck: DeskDeckId, seconds: number) {
    const audio = this.decks[deck].audio;
    const dur = audio.duration;
    if (!Number.isFinite(dur) || dur <= 0) {
      audio.currentTime = Math.max(0, seconds);
      return;
    }
    audio.currentTime = Math.max(0, Math.min(dur - 0.01, seconds));
  }

  seekFraction(deck: DeskDeckId, fraction: number) {
    const dur = this.decks[deck].audio.duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    this.seek(deck, Math.max(0, Math.min(1, fraction)) * dur);
  }

  private applyRate(deck: DeskDeckId) {
    const audio = this.decks[deck].audio as HTMLAudioElement & { preservesPitch?: boolean };
    audio.preservesPitch = true;
    audio.playbackRate = tempoToRate(this.tempoPercent[deck]) * this.bend[deck];
  }

  setTempo(deck: DeskDeckId, percent: number) {
    this.tempoPercent[deck] = percent;
    this.applyRate(deck);
  }

  /** Momentary pitch bend from the jog side wheel or bend buttons. */
  nudge(deck: DeskDeckId, factor: number) {
    this.bend[deck] = factor;
    this.applyRate(deck);
  }

  releaseBend(deck: DeskDeckId) {
    this.bend[deck] = 1;
    this.applyRate(deck);
  }

  currentRate(deck: DeskDeckId): number {
    return tempoToRate(this.tempoPercent[deck]) * this.bend[deck];
  }

  setFxOn(deck: DeskDeckId, on: boolean) {
    this.fxOn[deck] = on;
    this.applyFx();
  }

  setFxType(type: DeskFxType) {
    this.fxType = type;
    this.applyFx();
  }

  setFxWet(value: number) {
    this.fxWet = Math.max(0, Math.min(1, value));
    this.applyFx();
  }

  setFxBeats(beats: number) {
    if (Number.isFinite(beats) && beats > 0) this.fxBeats = beats;
    this.applyFx();
  }

  private applyFx() {
    if (!this.ctx) return;
    // Beat time assumes 120 BPM until BPM analysis lands.
    const beatSec = 60 / 120;
    const settings: Record<DeskFxType, { time: number; feedback: number }> = {
      echo: { time: beatSec * this.fxBeats * 0.75, feedback: 0.45 },
      delay: { time: beatSec * this.fxBeats * 0.5, feedback: 0.35 },
      reverb: { time: 0.11, feedback: 0.62 },
      flanger: { time: 0.008, feedback: 0.3 },
    };
    const fx = settings[this.fxType] ?? settings.echo;
    const time = Math.max(0.005, Math.min(1.8, fx.time));
    (['A', 'B'] as DeskDeckId[]).forEach((id) => {
      const deck = this.decks[id];
      if (!deck.delay) return;
      deck.fxSend.gain.value = this.fxOn[id] ? this.fxWet * 0.55 : 0;
      deck.delay.delayTime.value = time;
      deck.feedback.gain.value = fx.feedback;
    });
  }

  private rms(analyser: AnalyserNode | null, buffer: Float32Array): number {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    const rmsValue = Math.sqrt(sum / buffer.length);
    return Math.max(0, Math.min(1, rmsValue * 4));
  }

  level(deck: DeskDeckId): number {
    const nodes = this.decks[deck];
    return this.isPlaying(deck) ? this.rms(nodes.analyser, nodes.meterBuf) : 0;
  }

  masterLevelNow(): number {
    return this.rms(this.masterAnalyser, this.masterBuf);
  }

  setLoop(deck: DeskDeckId, loop: Loop | null) {
    this.loops[deck] = loop;
    this.syncTicker();
  }

  clearLoop(deck: DeskDeckId) {
    this.loops[deck] = null;
    this.syncTicker();
  }

  getLoop(deck: DeskDeckId): Loop | null {
    return this.loops[deck];
  }

  private syncTicker() {
    const needed = Boolean(this.loops.A || this.loops.B);
    if (needed && !this.ticker) {
      this.ticker = window.setInterval(() => this.enforceLoops(), 40);
    } else if (!needed && this.ticker) {
      window.clearInterval(this.ticker);
      this.ticker = 0;
    }
  }

  private enforceLoops() {
    (['A', 'B'] as DeskDeckId[]).forEach((id) => {
      const loop = this.loops[id];
      const audio = this.decks[id].audio;
      if (!loop || audio.paused) return;
      const next = wrapLoopTime(audio.currentTime, loop);
      if (next !== audio.currentTime) audio.currentTime = next;
    });
  }

  currentTime(deck: DeskDeckId): number {
    return this.decks[deck].audio.currentTime || 0;
  }

  duration(deck: DeskDeckId): number {
    const dur = this.decks[deck].audio.duration;
    return Number.isFinite(dur) ? dur : 0;
  }

  isPlaying(deck: DeskDeckId): boolean {
    const audio = this.decks[deck].audio;
    return !audio.paused && !audio.ended && Boolean(audio.src);
  }

  /**
   * Tap the master mix for browser broadcast. Returns a stop function, or
   * null when this browser cannot build the capture node.
   */
  beginBroadcast(onSamples: (left: Float32Array, right: Float32Array, sampleRate: number) => void): (() => void) | null {
    if (typeof window === 'undefined') return null;
    let ctx: AudioContext;
    try {
      ctx = this.ensure();
    } catch {
      return null;
    }
    if (!this.master) return null;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    let processor: ScriptProcessorNode;
    try {
      processor = ctx.createScriptProcessor(4096, 2, 2);
    } catch {
      return null;
    }
    const sink = ctx.createGain();
    sink.gain.value = 0;
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer;
      if (!input || input.numberOfChannels < 1) return;
      const left = new Float32Array(input.getChannelData(0));
      const right = input.numberOfChannels > 1 ? new Float32Array(input.getChannelData(1)) : left;
      onSamples(left, right, input.sampleRate || ctx.sampleRate);
    };
    this.master.connect(processor);
    processor.connect(sink);
    sink.connect(ctx.destination);
    let stopped = false;
    return () => {
      if (stopped) return;
      stopped = true;
      processor.onaudioprocess = null;
      try {
        this.master?.disconnect(processor);
      } catch {
        /* already disconnected */
      }
      try {
        processor.disconnect();
        sink.disconnect();
      } catch {
        /* already disconnected */
      }
    };
  }

  dispose() {
    if (this.ticker) window.clearInterval(this.ticker);
    this.ticker = 0;
    (['A', 'B'] as DeskDeckId[]).forEach((id) => {
      const audio = this.decks[id].audio;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    });
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
  }
}

