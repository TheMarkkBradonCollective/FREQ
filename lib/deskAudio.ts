import type { CrossCurve, DeskDeckId, EqBand, Loop } from '../shared/deskState';
import {
  deckOutputGain,
  eqKnobToDb,
  filterParams,
  tempoToRate,
  trimToGain,
  wrapLoopTime,
} from '../shared/deskState';

type DeckNodes = {
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode | null;
  trim: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  filter: BiquadFilterNode;
  fader: GainNode;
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
  private decks: Record<DeskDeckId, DeckNodes>;
  private cross = 0.5;
  private curve: CrossCurve = 'smooth';
  private masterLevel = 0.85;
  private fader: Record<DeskDeckId, number> = { A: 1, B: 1 };
  private trim: Record<DeskDeckId, number> = { A: 1, B: 1 };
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
      const source = ctx.createMediaElementSource(deck.audio);
      source.connect(trim);
      trim.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(filter);
      filter.connect(fader);
      fader.connect(this.master!);
      deck.source = source;
      deck.trim = trim;
      deck.low = low;
      deck.mid = mid;
      deck.high = high;
      deck.filter = filter;
      deck.fader = fader;
      this.applyDeck(id);
    });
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
    const assign = id === 'A' ? 'A' : 'B';
    deck.fader.gain.value = deckOutputGain(assign, this.fader[id], this.cross, this.curve);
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

  setMaster(level: number) {
    this.masterLevel = Math.max(0, Math.min(1.5, level));
    if (this.master) this.master.gain.value = this.masterLevel;
  }

  load(deck: DeskDeckId, url: string) {
    this.ensure();
    this.clearLoop(deck);
    const audio = this.decks[deck].audio;
    audio.pause();
    audio.src = url;
    audio.load();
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

  setTempo(deck: DeskDeckId, percent: number) {
    const audio = this.decks[deck].audio as HTMLAudioElement & { preservesPitch?: boolean };
    audio.preservesPitch = true;
    audio.playbackRate = tempoToRate(percent);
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

