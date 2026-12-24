import type { TrackAnalysis } from './dj/analyze';
import { analyzeUrlInWorkers, setAnalysisPaused } from './dj/analysisClient';
import type { MicTeam } from './mics';
import { setTransportPlaying } from './ui/transportBus';
import {
  DEFAULT_ROUTING_SETTINGS,
  cueMixGains,
  effectiveWasapiMode,
  latencyHintFor,
  normalizeRoutingSettings,
  type AudioRoutingSettings,
} from './audioRouting';

export type DeckId = 'A' | 'B' | 'C' | 'D';
export type MeterId = DeckId | 'MIC' | 'MASTER';
export type EqBand = 'hi' | 'mid' | 'low';
export type FxType = 'off' | 'echo' | 'delay' | 'reverb' | 'flanger' | 'phaser' | 'crush' | 'filter';
export type CrossCurve = 'smooth' | 'linear' | 'cut';
export type XfAssign = 'A' | 'THRU' | 'B';

const DECKS: DeckId[] = ['A', 'B', 'C', 'D'];

/** Stereo s16le PCM capture on the audio thread. Posts 2048-frame chunks when full. */
const PCM_CAPTURE_WORKLET = `
class FreqPcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Int16Array(4096);
    this.fill = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) return true;
    const left = input[0];
    const right = input[1] || input[0];
    for (let i = 0; i < left.length; i += 1) {
      let l = left[i];
      let r = right[i];
      if (l > 1) l = 1; else if (l < -1) l = -1;
      if (r > 1) r = 1; else if (r < -1) r = -1;
      this.buf[this.fill++] = l < 0 ? l * 0x8000 : l * 0x7fff;
      this.buf[this.fill++] = r < 0 ? r * 0x8000 : r * 0x7fff;
      if (this.fill >= 4096) {
        const out = this.buf.buffer;
        this.port.postMessage(out, [out]);
        this.buf = new Int16Array(4096);
        this.fill = 0;
      }
    }
    return true;
  }
}
registerProcessor('freq-pcm-capture', FreqPcmCapture);
`;

/**
 * Four-channel PCM tap for the native WASAPI helper. Receives master L/R +
 * cue L/R from a ChannelMergerNode and posts 512-frame interleaved float
 * chunks to the main process. Only active while the native helper is running.
 */
const NATIVE_PCM_WORKLET = `
class FreqNativePcm extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 512;
    this.count = 0;
    this.buf = new Float32Array(512 * 4);
    this.port.onmessage = (event) => {
      if (event.data === 'flush' && this.count > 0) {
        const out = this.buf.slice(0, this.count * 4);
        this.port.postMessage(out.buffer, [out.buffer]);
        this.count = 0;
        this.buf = new Float32Array(512 * 4);
      }
    };
  }
  process(inputs) {
    const input = inputs[0];
    const frames = input && input[0] ? input[0].length : 128;
    const l = input[0], r = input[1], cl = input[2], cr = input[3];
    for (let i = 0; i < frames; i += 1) {
      const base = this.count * 4;
      const ml = l ? l[i] : 0;
      this.buf[base] = ml;
      this.buf[base + 1] = r ? r[i] : ml;
      const cue = cl ? cl[i] : 0;
      this.buf[base + 2] = cue;
      this.buf[base + 3] = cr ? cr[i] : cue;
      this.count += 1;
      if (this.count === this.size) {
        const out = this.buf;
        this.port.postMessage(out.buffer, [out.buffer]);
        this.buf = new Float32Array(512 * 4);
        this.count = 0;
      }
    }
    return true;
  }
}
registerProcessor('freq-native-pcm', FreqNativePcm);
`;

type SlipAnchor = { time: number; at: number; rate: number };

/**
 * Dual-delay Doppler shifter. Bypassed (bit-clean) at 0 semitones so key lock
 * without a shift sounds like the browser's own master-tempo.
 */
class DopplerPitch {
  readonly input: GainNode;
  readonly output: GainNode;
  private readonly dry: GainNode;
  private readonly wet: GainNode;
  private readonly delays: DelayNode[];
  private readonly depth: GainNode[];
  private readonly lfo: OscillatorNode;
  private readonly fade: OscillatorNode;
  private readonly phase: DelayNode;
  private readonly fadePhase: DelayNode;
  private started = false;
  private readonly windowSec = 0.045;

  constructor(private readonly ctx: AudioContext) {
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.input.connect(this.dry);
    this.dry.connect(this.output);
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'sawtooth';
    this.lfo.frequency.value = 1;
    this.fade = ctx.createOscillator();
    this.fade.type = 'sine';
    this.fade.frequency.value = 1;
    this.phase = ctx.createDelay(8);
    this.fadePhase = ctx.createDelay(8);
    this.delays = [ctx.createDelay(0.2), ctx.createDelay(0.2)];
    this.depth = [ctx.createGain(), ctx.createGain()];
    const bias = ctx.createConstantSource();
    bias.offset.value = this.windowSec / 2;
    this.lfo.connect(this.depth[0]);
    this.depth[0].connect(this.delays[0].delayTime);
    this.lfo.connect(this.phase);
    this.phase.connect(this.depth[1]);
    this.depth[1].connect(this.delays[1].delayTime);
    bias.connect(this.delays[0].delayTime);
    bias.connect(this.delays[1].delayTime);
    [0, 1].forEach((index) => {
      const amp = ctx.createGain();
      const amount = ctx.createGain();
      amount.gain.value = 0.5;
      const center = ctx.createConstantSource();
      center.offset.value = 0.5;
      const fade = index === 0 ? this.fade : this.fadePhase;
      if (index === 1) this.fade.connect(this.fadePhase);
      fade.connect(amount);
      amount.connect(amp.gain);
      center.connect(amp.gain);
      this.input.connect(this.delays[index]);
      this.delays[index].connect(amp);
      amp.connect(this.wet);
      center.start();
    });
    this.wet.connect(this.output);
    bias.start();
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.lfo.start();
    this.fade.start();
  }

  setSemitones(semitones: number) {
    const now = this.ctx.currentTime;
    if (Math.abs(semitones) < 0.05) {
      this.dry.gain.setTargetAtTime(1, now, 0.01);
      this.wet.gain.setTargetAtTime(0, now, 0.01);
      return;
    }
    this.dry.gain.setTargetAtTime(0, now, 0.015);
    this.wet.gain.setTargetAtTime(1, now, 0.015);
    const factor = 2 ** (semitones / 12);
    const hz = Math.max(0.15, Math.abs(1 - factor) / this.windowSec);
    const sign = factor >= 1 ? -1 : 1;
    this.lfo.frequency.setTargetAtTime(hz, now, 0.02);
    this.fade.frequency.setTargetAtTime(hz, now, 0.02);
    this.phase.delayTime.setTargetAtTime(Math.min(7.5, 0.5 / hz), now, 0.02);
    this.fadePhase.delayTime.setTargetAtTime(Math.min(7.5, 0.5 / hz), now, 0.02);
    this.depth.forEach((node) => node.gain.setTargetAtTime(sign * (this.windowSec / 2), now, 0.02));
  }
}

export class StudioEngine {
  private readonly analysers = {} as Record<MeterId, AnalyserNode>;
  private readonly meterBuffers = {} as Record<MeterId, Float32Array<ArrayBuffer>>;
  private readonly stereoMeters: { left: AnalyserNode; right: AnalyserNode; leftBuf: Float32Array<ArrayBuffer>; rightBuf: Float32Array<ArrayBuffer> } = { left: null as unknown as AnalyserNode, right: null as unknown as AnalyserNode, leftBuf: new Float32Array(512) as Float32Array<ArrayBuffer>, rightBuf: new Float32Array(512) as Float32Array<ArrayBuffer> };
  private readonly peakCache = new Map<string, Float32Array>();

  readonly ctx: AudioContext;
  readonly decks: Record<DeckId, HTMLAudioElement> = {
    A: new Audio(),
    B: new Audio(),
    C: new Audio(),
    D: new Audio(),
  };

  private readonly gains: Record<DeckId, GainNode>;
  private readonly trims: Record<DeckId, GainNode>;
  private readonly dry: Record<DeckId, GainNode>;
  private readonly sends: Record<DeckId, GainNode>;
  private readonly cues: Record<DeckId, GainNode>;
  private readonly filters: Record<DeckId, BiquadFilterNode>;
  private readonly eqs: Record<DeckId, { hi: BiquadFilterNode; mid: BiquadFilterNode; low: BiquadFilterNode }>;
  private readonly shifters: Record<DeckId, DopplerPitch>;
  private readonly micGain: GainNode;
  private readonly hostBus: GainNode;
  private readonly cohostBus: GainNode;
  private readonly productionBus: GainNode;
  private readonly djMicBus: GainNode;
  private readonly micSum: GainNode;
  private readonly micMasterFader: GainNode;
  private readonly micStreamFader: GainNode;
  private readonly micCueSend: GainNode;
  private readonly masterFader: GainNode;
  private readonly streamBus: GainNode;
  private readonly masterHardware: GainNode;
  private readonly masterOutGain: GainNode;
  private readonly callerGain: GainNode;
  private readonly deckBus: GainNode;
  private readonly djGain: GainNode;
  private readonly master: GainNode;
  private readonly fxInput: GainNode;
  private readonly fxReturn: GainNode;
  private readonly fxUnits: Record<Exclude<FxType, 'off'>, { input: GainNode; apply: (bpm: number, beats: number, wet: number) => void }>;
  private readonly hpAudio = new Audio();
  private readonly hpCue: GainNode;
  private readonly hpMasterSend: GainNode;
  private readonly hpLevel: GainNode;
  private readonly hpOut: GainNode;
  private readonly cueNormalGain: GainNode;
  private readonly cueSplitGain: GainNode;
  private readonly sampleGain: GainNode;
  private readonly sampleBuffers: (AudioBuffer | null)[] = Array.from({ length: 8 }, () => null);
  private readonly sampleSources: (AudioBufferSourceNode | null)[] = Array.from({ length: 8 }, () => null);
  private sampleLoop = false;
  private recDest: MediaStreamAudioDestinationNode;
  private recorder: MediaRecorder | null = null;
  private recChunks: Blob[] = [];
  private readonly playheads = { caller: 0, dj: 0 };
  /** Send the master mix to a linked host instead of a capture card. */
  private linkTapValue = false;
  private linkProcessor: ScriptProcessorNode | null = null;
  onLinkPcm: ((mono: Int16Array, sampleRate: number) => void) | null = null;

  get linkTap() {
    return this.linkTapValue;
  }

  /** Build the PCM tap only while a team desk is actually linked (saves playback CPU). */
  set linkTap(on: boolean) {
    if (this.linkTapValue === on) return;
    this.linkTapValue = on;
    if (on) {
      if (this.linkProcessor) return;
      const tapProcessor = this.ctx.createScriptProcessor(4096, 2, 2);
      tapProcessor.onaudioprocess = (event) => {
        if (!this.linkTapValue || !this.onLinkPcm) return;
        const left = event.inputBuffer.getChannelData(0);
        const right = event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : left;
        const mono = new Int16Array(left.length);
        for (let i = 0; i < left.length; i += 1) {
          const sample = Math.max(-1, Math.min(1, (left[i] + right[i]) / 2));
          mono[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        this.onLinkPcm(mono, this.ctx.sampleRate);
      };
      this.streamBus.connect(tapProcessor);
      tapProcessor.connect(this.ctx.destination);
      this.linkProcessor = tapProcessor;
    } else if (this.linkProcessor) {
      this.linkProcessor.onaudioprocess = null;
      try { this.streamBus.disconnect(this.linkProcessor); } catch { /* already gone */ }
      try { this.linkProcessor.disconnect(); } catch { /* already gone */ }
      this.linkProcessor = null;
    }
  }
  private streaming = false;
  private captureNode: AudioWorkletNode | null = null;
  private captureFallback: ScriptProcessorNode | null = null;
  private captureSilent: GainNode | null = null;
  private captureReady: Promise<void> | null = null;
  private captureConnected = false;
  private readonly streamingListeners = new Set<(live: boolean) => void>();
  private decksLive = true;
  private readonly micInputs = new Map<string, { stream: MediaStream; source: MediaStreamAudioSourceNode; gain: GainNode; team: MicTeam }>();
  private readonly micPending = new Set<string>();
  private readonly micWanted = new Map<string, { deviceId: string; team: MicTeam; level: number }>();
  private readonly micFailed = new Map<string, string>();
  private djStream: MediaStream | null = null;
  private djNode: MediaStreamAudioSourceNode | null = null;
  private fader: Record<DeckId, number> = { A: 1, B: 1, C: 0, D: 0 };
  private assign: Record<DeckId, XfAssign> = { A: 'A', B: 'B', C: 'THRU', D: 'THRU' };
  private cross = 0.5;
  private curve: CrossCurve = 'smooth';
  private fxType: FxType = 'echo';
  private fxWet = 0;
  private fxBeats = 1;
  private tempoBpm = 120;
  private fxOn: Record<DeckId, boolean> = { A: false, B: false, C: false, D: false };
  private keyLock: Record<DeckId, boolean> = { A: true, B: true, C: true, D: true };
  private readonly rate: Record<DeckId, number> = { A: 1, B: 1, C: 1, D: 1 };
  private readonly bend: Record<DeckId, number> = { A: 1, B: 1, C: 1, D: 1 };
  private readonly loops: Record<DeckId, { inn: number; out: number } | null> = { A: null, B: null, C: null, D: null };
  private readonly slipAnchor: Record<DeckId, SlipAnchor | null> = { A: null, B: null, C: null, D: null };
  private cueMix = 0;
  private splitCue = false;
  private masterCue = false;
  private masterLevel = 1;
  private nativeActive = false;
  private nativeTapNode: AudioWorkletNode | ScriptProcessorNode | null = null;
  private nativeSilent: GainNode | null = null;
  private nativeTapReady: Promise<void> | null = null;
  private nativeChain: { masterSplit: ChannelSplitterNode; cueSplit: ChannelSplitterNode; merger: ChannelMergerNode } | null = null;
  private micRoutes = { master: true, stream: true, cue: false };
  private masterDeviceId = '';
  private masterAudio: HTMLAudioElement | null = null;
  private masterDest: MediaStreamAudioDestinationNode | null = null;
  private cueDeviceId = '';
  private latencySettings: Pick<AudioRoutingSettings, 'latencyMode' | 'bufferSize' | 'wasapiMode'> = {
    latencyMode: DEFAULT_ROUTING_SETTINGS.latencyMode,
    bufferSize: DEFAULT_ROUTING_SETTINGS.bufferSize,
    wasapiMode: DEFAULT_ROUTING_SETTINGS.wasapiMode,
  };
  private timer = 0;
  private audioStarted = false;

  constructor(routingSettings: Partial<AudioRoutingSettings> = DEFAULT_ROUTING_SETTINGS) {
    const routing = normalizeRoutingSettings(routingSettings);
    this.latencySettings = {
      latencyMode: routing.latencyMode,
      bufferSize: routing.bufferSize,
      wasapiMode: routing.wasapiMode,
    };
    try {
      this.ctx = new AudioContext({ latencyHint: latencyHintFor(routing) });
    } catch {
      this.ctx = new AudioContext();
    }
    this.micRoutes = { master: routing.micToMaster, stream: routing.micToStream, cue: routing.micToCue };
    this.cueMix = routing.cueMix;
    this.splitCue = routing.splitCue;
    this.masterCue = routing.masterCue;
    this.gains = { A: this.ctx.createGain(), B: this.ctx.createGain(), C: this.ctx.createGain(), D: this.ctx.createGain() };
    this.trims = { A: this.ctx.createGain(), B: this.ctx.createGain(), C: this.ctx.createGain(), D: this.ctx.createGain() };
    this.dry = { A: this.ctx.createGain(), B: this.ctx.createGain(), C: this.ctx.createGain(), D: this.ctx.createGain() };
    this.sends = { A: this.ctx.createGain(), B: this.ctx.createGain(), C: this.ctx.createGain(), D: this.ctx.createGain() };
    this.cues = { A: this.ctx.createGain(), B: this.ctx.createGain(), C: this.ctx.createGain(), D: this.ctx.createGain() };
    this.filters = {
      A: this.ctx.createBiquadFilter(),
      B: this.ctx.createBiquadFilter(),
      C: this.ctx.createBiquadFilter(),
      D: this.ctx.createBiquadFilter(),
    };
    this.eqs = {
      A: this.makeEq(),
      B: this.makeEq(),
      C: this.makeEq(),
      D: this.makeEq(),
    };
    this.shifters = {
      A: new DopplerPitch(this.ctx),
      B: new DopplerPitch(this.ctx),
      C: new DopplerPitch(this.ctx),
      D: new DopplerPitch(this.ctx),
    };
    this.micGain = this.ctx.createGain();
    this.micGain.gain.value = 1;
    this.hostBus = this.ctx.createGain();
    this.hostBus.gain.value = 1;
    this.cohostBus = this.ctx.createGain();
    this.cohostBus.gain.value = 1;
    this.productionBus = this.ctx.createGain();
    this.productionBus.gain.value = 1;
    this.djMicBus = this.ctx.createGain();
    this.djMicBus.gain.value = 1;
    this.micSum = this.ctx.createGain();
    this.micMasterFader = this.ctx.createGain();
    this.micStreamFader = this.ctx.createGain();
    this.micCueSend = this.ctx.createGain();
    this.micCueSend.gain.value = routing.micToCue ? 1 : 0;
    this.masterFader = this.ctx.createGain();
    this.masterFader.gain.value = 1;
    this.streamBus = this.ctx.createGain();
    this.masterHardware = this.ctx.createGain();
    this.masterOutGain = this.ctx.createGain();
    this.masterOutGain.gain.value = 1;
    this.cueNormalGain = this.ctx.createGain();
    this.cueNormalGain.gain.value = 1;
    this.cueSplitGain = this.ctx.createGain();
    this.cueSplitGain.gain.value = 0;
    this.callerGain = this.ctx.createGain();
    this.callerGain.gain.value = 1;
    this.deckBus = this.ctx.createGain();
    this.deckBus.gain.value = 1;
    this.djGain = this.ctx.createGain();
    this.djGain.gain.value = 1;
    this.master = this.ctx.createGain();
    this.master.gain.value = 1;
    this.fxInput = this.ctx.createGain();
    this.fxReturn = this.ctx.createGain();
    this.sampleGain = this.ctx.createGain();
    this.sampleGain.gain.value = 0.9;
    this.hpCue = this.ctx.createGain();
    this.hpMasterSend = this.ctx.createGain();
    this.hpMasterSend.gain.value = 0;
    this.hpLevel = this.ctx.createGain();
    this.hpLevel.gain.value = 0.85;
    // Post-level headphone node: test cue tone and the native cue tap connect
    // here so the tone stays audible even when the Cue level slider is low.
    this.hpOut = this.ctx.createGain();
    this.hpOut.gain.value = 1;

    const mix = this.ctx.createGain();
    DECKS.forEach((id) => {
      this.decks[id].preservesPitch = true;
      this.decks[id].preload = 'auto';
      this.cues[id].gain.value = 0;
      this.sends[id].gain.value = 0;
      const audio = this.decks[id];
      const sync = () => this.syncTransport();
      ['play', 'playing', 'pause', 'ended', 'emptied', 'abort', 'error'].forEach((name) => audio.addEventListener(name, sync));
      this.ctx.createMediaElementSource(audio).connect(this.shifters[id].input);
      this.shifters[id].output.connect(this.trims[id]);
      const eq = this.eqs[id];
      this.trims[id].connect(eq.low);
      eq.low.connect(eq.mid);
      eq.mid.connect(eq.hi);
      eq.hi.connect(this.filters[id]);
      this.filters[id].connect(this.dry[id]);
      this.filters[id].connect(this.sends[id]);
      this.filters[id].connect(this.cues[id]);
      this.dry[id].connect(this.gains[id]);
      this.sends[id].connect(this.fxInput);
      this.cues[id].connect(this.hpCue);
      this.gains[id].connect(this.deckBus);
    });
    // Non-mic program mix -> master fader. Microphones have their own buses so
    // master, stream and cue can each include or exclude them by choice.
    this.deckBus.connect(mix);
    this.callerGain.connect(mix);
    this.djGain.connect(mix);
    this.sampleGain.connect(mix);
    this.fxReturn.connect(mix);
    this.hostBus.connect(this.micSum);
    this.cohostBus.connect(this.micSum);
    this.productionBus.connect(this.micSum);
    this.djMicBus.connect(this.micSum);
    this.micSum.connect(this.micMasterFader);
    this.micSum.connect(this.micStreamFader);
    this.micSum.connect(this.micCueSend);
    this.micCueSend.connect(this.hpCue);
    this.micMasterFader.connect(this.master);
    mix.connect(this.masterFader);
    this.masterFader.connect(this.master);
    this.masterFader.connect(this.streamBus);
    this.micStreamFader.connect(this.streamBus);
    this.master.connect(this.masterHardware);
    this.masterHardware.connect(this.masterOutGain);
    this.masterOutGain.connect(this.ctx.destination);
    // Backward compatible: setMaster() drives both faders and mic sends.
    this.master.gain.value = 1;
    this.applyMicRouting();
    void 0;

    this.fxUnits = {
      echo: this.makeDelayFx(0.48),
      delay: this.makeDelayFx(0.32),
      reverb: this.makeReverb(),
      flanger: this.makeFlanger(),
      phaser: this.makePhaser(),
      crush: this.makeCrush(),
      filter: this.makeFilterFx(),
    };
    this.fxInput.connect(this.fxUnits.echo.input);

    const cueSum = this.ctx.createGain();
    this.hpCue.connect(cueSum);
    this.master.connect(this.hpMasterSend);
    this.hpMasterSend.connect(cueSum);
    cueSum.connect(this.cueNormalGain);
    this.cueNormalGain.connect(this.hpLevel);
    // Split cue: cue bus mono to left, master bus mono to right.
    const cueMono = this.ctx.createGain();
    cueMono.channelCount = 1;
    cueMono.channelCountMode = 'explicit';
    cueMono.channelInterpretation = 'speakers';
    const masterMono = this.ctx.createGain();
    masterMono.channelCount = 1;
    masterMono.channelCountMode = 'explicit';
    masterMono.channelInterpretation = 'speakers';
    const splitMerger = this.ctx.createChannelMerger(2);
    this.hpCue.connect(cueMono);
    cueMono.connect(splitMerger, 0, 0);
    this.master.connect(masterMono);
    masterMono.connect(splitMerger, 0, 1);
    splitMerger.connect(this.cueSplitGain);
    this.cueSplitGain.connect(this.hpLevel);
    this.hpLevel.connect(this.hpOut);
    const hpDest = this.ctx.createMediaStreamDestination();
    this.hpOut.connect(hpDest);
    this.hpAudio.srcObject = hpDest.stream;
    this.setCueMix(routing.cueMix);
    this.setHeadphoneLevel(routing.cueLevel);
    this.setSplitCue(routing.splitCue);
    this.setMasterCue(routing.masterCue);

    this.recDest = this.ctx.createMediaStreamDestination();
    this.master.connect(this.recDest);

    const tap = (id: MeterId, node: AudioNode) => {
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      node.connect(analyser);
      this.analysers[id] = analyser;
      this.meterBuffers[id] = new Float32Array(analyser.fftSize);
    };
    DECKS.forEach((id) => tap(id, this.filters[id]));
    tap('MIC', this.micGain);
    tap('MASTER', this.master);

    // Real stereo split of the master bus for the L/R master meters.
    const splitter = this.ctx.createChannelSplitter(2);
    this.master.connect(splitter);
    const left = this.ctx.createAnalyser();
    const right = this.ctx.createAnalyser();
    left.fftSize = 512;
    right.fftSize = 512;
    left.smoothingTimeConstant = 0.6;
    right.smoothingTimeConstant = 0.6;
    splitter.connect(left, 0);
    splitter.connect(right, 1);
    this.stereoMeters.left = left;
    this.stereoMeters.right = right;
    this.stereoMeters.leftBuf = new Float32Array(left.fftSize);
    this.stereoMeters.rightBuf = new Float32Array(right.fftSize);

    this.setMaster(1);
    this.applyMix();
    this.applyFilter('A', 0);
    this.applyFilter('B', 0);
    this.applyFilter('C', 0);
    this.applyFilter('D', 0);
  }

  private makeEq() {
    const low = this.ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 180;
    const mid = this.ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1000;
    mid.Q.value = 0.9;
    const hi = this.ctx.createBiquadFilter();
    hi.type = 'highshelf';
    hi.frequency.value = 4200;
    return { hi, mid, low };
  }

  private makeDelayFx(feedback: number) {
    const input = this.ctx.createGain();
    const delay = this.ctx.createDelay(8);
    const fb = this.ctx.createGain();
    fb.gain.value = feedback;
    const tone = this.ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 4500;
    const out = this.ctx.createGain();
    input.connect(delay);
    delay.connect(out);
    delay.connect(tone);
    tone.connect(fb);
    fb.connect(delay);
    out.connect(this.fxReturn);
    return {
      input,
      apply: (bpm: number, beats: number) => {
        delay.delayTime.value = Math.min(7.5, (60 / Math.max(40, bpm)) * beats);
      },
    };
  }

  private makeReverb() {
    const input = this.ctx.createGain();
    const convolver = this.ctx.createConvolver();
    const seconds = 1.8;
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const impulse = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.4;
    }
    convolver.buffer = impulse;
    input.connect(convolver);
    convolver.connect(this.fxReturn);
    return { input, apply: () => {} };
  }

  private makeFlanger() {
    const input = this.ctx.createGain();
    const delay = this.ctx.createDelay(0.05);
    delay.delayTime.value = 0.005;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.28;
    const depth = this.ctx.createGain();
    depth.gain.value = 0.003;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.35;
    const out = this.ctx.createGain();
    lfo.connect(depth);
    depth.connect(delay.delayTime);
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(out);
    out.connect(this.fxReturn);
    return {
      input,
      apply: () => {
        if (lfo.context.currentTime >= 0 && (lfo as OscillatorNode & { __on?: boolean }).__on !== true) {
          try {
            lfo.start();
            (lfo as OscillatorNode & { __on?: boolean }).__on = true;
          } catch {
            /* already started */
          }
        }
      },
    };
  }

  private makePhaser() {
    const input = this.ctx.createGain();
    const stages = [0, 1, 2, 3].map(() => {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'allpass';
      filter.frequency.value = 800;
      return filter;
    });
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.35;
    const depth = this.ctx.createGain();
    depth.gain.value = 700;
    const offset = this.ctx.createConstantSource();
    offset.offset.value = 900;
    lfo.connect(depth);
    stages.forEach((filter) => {
      depth.connect(filter.frequency);
      offset.connect(filter.frequency);
    });
    let node: AudioNode = input;
    stages.forEach((filter) => {
      node.connect(filter);
      node = filter;
    });
    const out = this.ctx.createGain();
    node.connect(out);
    out.connect(this.fxReturn);
    return {
      input,
      apply: () => {
        try {
          lfo.start();
          offset.start();
        } catch {
          /* already started */
        }
      },
    };
  }

  private makeCrush() {
    const input = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    const steps = 7;
    const curve = new Float32Array(256);
    for (let i = 0; i < curve.length; i += 1) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    shaper.curve = curve;
    input.connect(shaper);
    shaper.connect(this.fxReturn);
    return { input, apply: () => {} };
  }

  private makeFilterFx() {
    const input = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    filter.Q.value = 6;
    input.connect(filter);
    filter.connect(this.fxReturn);
    return {
      input,
      apply: (_bpm: number, _beats: number, wet: number) => {
        filter.frequency.value = 280 + (1 - wet) * 7200;
      },
    };
  }

  private started = false;

  /** Loop watchdog runs only while a loop is set; idle decks use no timer at all. */
  private syncLoopTimer() {
    const need = this.started && DECKS.some((id) => Boolean(this.loops[id]));
    if (need && !this.timer) {
      this.timer = window.setInterval(() => this.serviceDecks(), 50);
    } else if (!need && this.timer) {
      window.clearInterval(this.timer);
      this.timer = 0;
    }
  }

  start() {
    this.started = true;
    this.syncLoopTimer();
  }

  stop() {
    this.started = false;
    this.syncLoopTimer();
  }

  private serviceDecks() {
    DECKS.forEach((id) => {
      const audio = this.decks[id];
      const loop = this.loops[id];
      if (!loop || !audio.src || audio.paused) return;
      if (audio.currentTime >= loop.out - 0.02) audio.currentTime = loop.inn;
    });
  }

  get deckA() {
    return this.decks.A;
  }

  get deckB() {
    return this.decks.B;
  }

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (!this.audioStarted) {
      this.audioStarted = true;
      DECKS.forEach((id) => this.shifters[id].start());
      void this.hpAudio.play().catch(() => undefined);
      if (this.masterAudio) void this.masterAudio.play().catch(() => undefined);
    }
  }

  private crossLaw(value: number, curve: CrossCurve) {
    const t = Math.min(1, Math.max(0, value));
    if (curve === 'linear') return { a: 1 - t, b: t };
    if (curve === 'cut') {
      const a = t < 0.47 ? 1 : t > 0.53 ? 0 : 1 - (t - 0.47) / 0.06;
      const b = t > 0.53 ? 1 : t < 0.47 ? 0 : (t - 0.47) / 0.06;
      return { a, b };
    }
    return { a: Math.cos((t * Math.PI) / 2), b: Math.sin((t * Math.PI) / 2) };
  }

  private applyMix() {
    if (!this.decksLive) {
      DECKS.forEach((id) => {
        this.gains[id].gain.value = 0;
      });
      return;
    }
    const law = this.crossLaw(this.cross, this.curve);
    DECKS.forEach((id) => {
      const side = this.assign[id] === 'A' ? law.a : this.assign[id] === 'B' ? law.b : 1;
      this.gains[id].gain.value = this.fader[id] * side;
    });
  }

  setCrossfader(value: number) {
    this.cross = Math.min(1, Math.max(0, value));
    this.applyMix();
  }

  setCrossCurve(curve: CrossCurve) {
    this.curve = curve;
    this.applyMix();
  }

  setChannelGain(deck: DeckId, value: number) {
    this.fader[deck] = value;
    this.applyMix();
  }

  setAssign(deck: DeckId, assign: XfAssign) {
    this.assign[deck] = assign;
    this.applyMix();
  }

  muteDecks() {
    this.decksLive = false;
    DECKS.forEach((id) => {
      this.decks[id].pause();
      this.gains[id].gain.value = 0;
    });
  }

  enableDecks() {
    this.decksLive = true;
    this.applyMix();
  }

  setMaster(value: number) {
    const level = Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 1;
    this.masterLevel = level;
    this.applyMicRouting();
  }

  /** Route the master output to a Windows output device ('' = system default). */
  async setMasterDevice(deviceId: string): Promise<'context' | 'element' | 'default'> {
    const id = typeof deviceId === 'string' ? deviceId : '';
    if (!this.nativeActive) this.masterOutGain.gain.value = 1;
    const ctx = this.ctx as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> };
    if (typeof ctx.setSinkId === 'function') {
      try {
        await ctx.setSinkId(id);
        this.stopMasterElement();
        if (!this.nativeActive) {
          this.masterHardware.gain.value = 1;
          this.masterOutGain.gain.value = 1;
        }
        this.masterDeviceId = id;
        return 'context';
      } catch (err) {
        if (!id) throw err;
        // Older/custom engines may not allow context sink selection; try the <audio> fallback.
      }
    }
    if (!id) {
      this.stopMasterElement();
      if (!this.nativeActive) {
        this.masterHardware.gain.value = 1;
        this.masterOutGain.gain.value = 1;
      }
      this.masterDeviceId = '';
      return 'default';
    }
    const audio = this.ensureMasterElement();
    const element = audio as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
    if (typeof element.setSinkId !== 'function') {
      throw new Error('This build cannot pick a separate master output device.');
    }
    await element.setSinkId(id);
    // Keep masterHardware as the one post-master split point: mute the local
    // context destination and let the element carry master + master test tone.
    if (!this.nativeActive) {
      this.masterHardware.gain.value = 1;
      this.masterOutGain.gain.value = 0;
    }
    this.masterDeviceId = id;
    try {
      await audio.play();
    } catch {
      /* autoplay unlocks on the first click via resume() */
    }
    return 'element';
  }

  private ensureMasterElement(): HTMLAudioElement {
    if (this.masterAudio) return this.masterAudio;
    const dest = this.ctx.createMediaStreamDestination();
    this.masterHardware.connect(dest);
    this.masterDest = dest;
    const audio = new Audio();
    audio.srcObject = dest.stream;
    this.masterAudio = audio;
    return audio;
  }

  private stopMasterElement() {
    if (this.masterAudio) {
      try {
        this.masterAudio.pause();
      } catch {
        /* already paused */
      }
      this.masterAudio.srcObject = null;
      this.masterAudio = null;
    }
    if (this.masterDest) {
      try {
        this.masterHardware.disconnect(this.masterDest);
      } catch {
        /* not connected */
      }
      this.masterDest = null;
    }
  }

  setDjMaster(value: number) {
    const level = Math.max(0, Math.min(1.5, value));
    this.djGain.gain.value = level;
    this.deckBus.gain.value = level;
  }

  setTrim(deck: DeckId, value: number) {
    this.trims[deck].gain.value = value;
  }

  setEq(deck: DeckId, band: EqBand, knob: number) {
    const db = knob <= 0.001 ? -80 : knob < 0.5 ? -36 * (1 - knob / 0.5) : 12 * ((knob - 0.5) / 0.5);
    this.eqs[deck][band].gain.value = db;
  }

  private applyFilter(deck: DeckId, value: number) {
    const filter = this.filters[deck];
    if (Math.abs(value) < 0.03) {
      filter.type = 'lowpass';
      filter.frequency.value = 20000;
      filter.Q.value = 0.7;
      return;
    }
    const amount = Math.abs(value);
    const freq = 80 * 10 ** ((1 - amount) * 2.35);
    filter.Q.value = 0.7;
    if (value < 0) {
      filter.type = 'lowpass';
      filter.frequency.value = Math.max(80, Math.min(18000, freq));
    } else {
      filter.type = 'highpass';
      filter.frequency.value = Math.max(80, Math.min(12000, 80 * 10 ** (amount * 2.15)));
    }
  }

  setFilter(deck: DeckId, value: number) {
    this.applyFilter(deck, Math.max(-1, Math.min(1, value)));
  }

  setCue(deck: DeckId, on: boolean) {
    this.cues[deck].gain.value = on ? 1 : 0;
  }

  setCueMix(value: number) {
    this.cueMix = Math.max(0, Math.min(1, value));
    const gains = cueMixGains(this.cueMix, this.splitCue);
    this.hpCue.gain.value = gains.cue;
    // Master Cue button adds the full master bus to the headphone cue bus
    // even when the cue mix knob is at cue only.
    this.hpMasterSend.gain.value = this.masterCue ? 1 : gains.master;
    this.cueNormalGain.gain.value = this.splitCue ? 0 : 1;
    this.cueSplitGain.gain.value = this.splitCue ? 1 : 0;
  }

  setMasterCue(on: boolean) {
    this.masterCue = Boolean(on);
    this.setCueMix(this.cueMix);
  }

  setSplitCue(on: boolean) {
    this.splitCue = Boolean(on);
    this.setCueMix(this.cueMix);
  }

  setHeadphoneLevel(value: number) {
    this.hpLevel.gain.value = Math.max(0, value);
  }

  async setHeadphoneDevice(deviceId: string) {
    const id = typeof deviceId === 'string' ? deviceId : '';
    const audio = this.hpAudio as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (typeof audio.setSinkId !== 'function') {
      if (id) throw new Error('This build cannot pick a separate headphone output device.');
      this.cueDeviceId = '';
      return;
    }
    await audio.setSinkId(id);
    this.cueDeviceId = id;
    if (!this.nativeActive) audio.muted = false;
    this.setCueMix(this.cueMix);
    try {
      await audio.play();
    } catch {
      /* unlocked by the first click via resume() */
    }
  }

  /**
   * Native multi-channel output: master (with master test tone) and cue (with
   * cue test tone) are tapped into a four-channel worklet and sent to the
   * WASAPI helper. Local stereo output is muted while this is active.
   */
  async setNativeOutput(active: boolean): Promise<void> {
    const on = Boolean(active);
    if (on === this.nativeActive) return;
    if (on) {
      await this.ensureNativeTap();
      const node = this.nativeTapNode;
      const silent = this.nativeSilent;
      if (!node || !silent) throw new Error('The native multi-channel tap could not start.');
      const masterSplit = this.ctx.createChannelSplitter(2);
      const cueSplit = this.ctx.createChannelSplitter(2);
      const merger = this.ctx.createChannelMerger(4);
      this.masterHardware.connect(masterSplit);
      masterSplit.connect(merger, 0, 0);
      masterSplit.connect(merger, 1, 1);
      this.hpOut.connect(cueSplit);
      cueSplit.connect(merger, 0, 2);
      cueSplit.connect(merger, 1, 3);
      merger.connect(node);
      node.connect(silent);
      this.nativeChain = { masterSplit, cueSplit, merger };
      this.nativeActive = true;
      this.stopMasterElement();
      this.masterHardware.gain.value = 1;
      this.masterOutGain.gain.value = 0;
      this.hpAudio.muted = true;
      this.masterDeviceId = 'native';
      this.cueDeviceId = 'native';
      try { await this.ctx.resume(); } catch { /* first click unlocks audio */ }
      return;
    }
    this.nativeActive = false;
    const chain = this.nativeChain;
    if (chain) {
      try { this.masterHardware.disconnect(chain.masterSplit); } catch { /* not connected */ }
      try { this.hpOut.disconnect(chain.cueSplit); } catch { /* not connected */ }
      try { chain.masterSplit.disconnect(); } catch { /* not connected */ }
      try { chain.cueSplit.disconnect(); } catch { /* not connected */ }
      try { chain.merger.disconnect(); } catch { /* not connected */ }
      this.nativeChain = null;
    }
    if (this.nativeTapNode && this.nativeSilent) {
      try { this.nativeTapNode.disconnect(this.nativeSilent); } catch { /* not connected */ }
    }
    this.masterHardware.gain.value = 1;
    this.masterOutGain.gain.value = 1;
    this.hpAudio.muted = false;
    this.masterDeviceId = '';
    this.cueDeviceId = '';
    try {
      await this.hpAudio.play();
    } catch {
      /* unlocked by the first click via resume() */
    }
  }

  private ensureNativeTap(): Promise<void> {
    if (this.nativeTapReady) return this.nativeTapReady;
    this.nativeTapReady = (async () => {
      const silent = this.ctx.createGain();
      silent.gain.value = 0;
      silent.connect(this.ctx.destination);
      this.nativeSilent = silent;
      if (this.ctx.audioWorklet) {
        try {
          const url = URL.createObjectURL(new Blob([NATIVE_PCM_WORKLET], { type: 'application/javascript' }));
          try {
            await this.ctx.audioWorklet.addModule(url);
          } finally {
            URL.revokeObjectURL(url);
          }
          const node = new AudioWorkletNode(this.ctx, 'freq-native-pcm', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [4],
            channelCount: 4,
            channelCountMode: 'explicit',
            channelInterpretation: 'speakers',
          });
          node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
            if (this.nativeActive && window.freqStream?.nativeAudio?.push) window.freqStream.nativeAudio.push(event.data);
          };
          this.nativeTapNode = node;
          return;
        } catch (err) {
          console.error('[engine] native AudioWorklet tap unavailable, using fallback:', err);
        }
      }
      const processor = this.ctx.createScriptProcessor(2048, 4, 4);
      processor.onaudioprocess = (event) => {
        if (!this.nativeActive || !window.freqStream?.nativeAudio?.push) return;
        const out = new Float32Array(2048 * 4);
        for (let c = 0; c < 4; c += 1) {
          const data = event.inputBuffer.getChannelData(c);
          for (let i = 0; i < data.length; i += 1) out[i * 4 + c] = data[i];
        }
        window.freqStream.nativeAudio.push(out.buffer);
      };
      this.nativeTapNode = processor;
    })();
    return this.nativeTapReady;
  }

  /** Short test tone on the master output or the cue/headphone output only. */
  testTone(kind: 'master' | 'cue'): void {
    void this.resume();
    const now = this.ctx.currentTime;
    const duration = 0.65;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = kind === 'master' ? 440 : 880;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.02);
    gain.gain.setValueAtTime(0.22, now + duration - 0.1);
    gain.gain.linearRampToValueAtTime(0, now + duration);
    osc.connect(gain);
    // Master tap is after the broadcast/recording split, so the test tone never
    // enters the stream or a recording. Cue tone goes only into the cue bus.
    gain.connect(kind === 'master' ? this.masterHardware : this.hpOut);
    osc.start(now);
    osc.stop(now + duration + 0.05);
    osc.onended = () => {
      try { osc.disconnect(); } catch { /* already gone */ }
      try { gain.disconnect(); } catch { /* already gone */ }
    };
  }

  setFxType(type: FxType) {
    this.fxType = type;
    this.fxInput.disconnect();
    if (type !== 'off') this.fxInput.connect(this.fxUnits[type].input);
    this.applyFx();
  }

  setFxWet(value: number) {
    this.fxWet = Math.max(0, Math.min(1, value));
    this.applyFx();
  }

  setFxBeats(beats: number) {
    this.fxBeats = beats;
    this.applyFx();
  }

  setFxAssign(deck: DeckId, on: boolean) {
    this.fxOn[deck] = on;
    this.applyFx();
  }

  setTempo(bpm: number) {
    if (bpm > 40) this.tempoBpm = bpm;
    this.applyFx();
  }

  private applyFx() {
    const active = this.fxType !== 'off' && this.fxWet > 0.001;
    DECKS.forEach((id) => {
      const on = active && this.fxOn[id];
      this.dry[id].gain.value = on ? 1 - this.fxWet : 1;
      this.sends[id].gain.value = on ? this.fxWet : 0;
    });
    if (this.fxType !== 'off') this.fxUnits[this.fxType].apply(this.tempoBpm, this.fxBeats, this.fxWet);
  }

  private rebaseSlip(deck: DeckId) {
    const anchor = this.slipAnchor[deck];
    if (!anchor) return;
    const now = this.ctx.currentTime;
    anchor.time += (now - anchor.at) * anchor.rate;
    anchor.at = now;
    anchor.rate = this.decks[deck].playbackRate;
  }

  private ghostTime(deck: DeckId) {
    const anchor = this.slipAnchor[deck];
    if (!anchor) return this.decks[deck].currentTime;
    const dur = this.decks[deck].duration;
    let time = anchor.time + (this.ctx.currentTime - anchor.at) * anchor.rate;
    if (Number.isFinite(dur) && dur > 0) time = ((time % dur) + dur) % dur;
    return time;
  }

  setSlip(deck: DeckId, on: boolean) {
    if (on) {
      if (!this.slipAnchor[deck]) {
        this.slipAnchor[deck] = { time: this.decks[deck].currentTime || 0, at: this.ctx.currentTime, rate: this.decks[deck].playbackRate || 1 };
      }
      return;
    }
    if (!this.slipAnchor[deck]) return;
    const time = this.ghostTime(deck);
    this.slipAnchor[deck] = null;
    this.seekSeconds(deck, time);
    const loop = this.loops[deck];
    if (loop && (time < loop.inn || time >= loop.out)) this.loops[deck] = null;
  }

  slipOn(deck: DeckId) {
    return Boolean(this.slipAnchor[deck]);
  }

  releaseSlip(deck: DeckId) {
    if (!this.slipAnchor[deck]) return;
    const time = this.ghostTime(deck);
    this.seekSeconds(deck, time);
    this.slipAnchor[deck] = { time, at: this.ctx.currentTime, rate: this.decks[deck].playbackRate || 1 };
    const loop = this.loops[deck];
    if (loop && (time < loop.inn || time >= loop.out)) this.loops[deck] = null;
  }

  setLoop(deck: DeckId, inn: number, out: number) {
    if (!(out > inn + 0.01)) return;
    this.loops[deck] = { inn, out };
    this.syncLoopTimer();
  }

  clearLoop(deck: DeckId) {
    this.loops[deck] = null;
    this.syncLoopTimer();
  }

  getLoop(deck: DeckId) {
    return this.loops[deck];
  }

  async attachDjInput(deviceId: string) {
    await this.resume();
    this.detachDjInput();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    this.djStream = stream;
    this.djNode = this.ctx.createMediaStreamSource(stream);
    this.djNode.connect(this.djGain);
  }

  detachDjInput() {
    this.djNode?.disconnect();
    this.djStream?.getTracks().forEach((track) => track.stop());
    this.djNode = null;
    this.djStream = null;
  }

  load(deck: DeckId, url: string) {
    this.loops[deck] = null;
    this.slipAnchor[deck] = null;
    this.decks[deck].src = url;
    this.decks[deck].preservesPitch = this.keyLock[deck];
  }

  private syncTransport() {
    const any = DECKS.some((id) => {
      const audio = this.decks[id];
      return !audio.paused && !audio.ended && Boolean(audio.getAttribute('src'));
    });
    setTransportPlaying(any);
  }

  async play(deck: DeckId) {
    await this.resume();
    if (this.decks[deck].paused) await this.decks[deck].play();
    this.syncTransport();
  }

  pause(deck: DeckId) {
    this.decks[deck].pause();
    this.syncTransport();
  }

  async toggle(deck: DeckId) {
    await this.resume();
    const audio = this.decks[deck];
    if (audio.paused) await audio.play();
    else audio.pause();
  }

  currentRate(deck: DeckId) {
    return this.rate[deck];
  }

  setPitch(deck: DeckId, next: number) {
    const rate = Math.max(0.25, Math.min(4, next));
    if (Math.abs(rate - this.rate[deck]) < 0.0001 && Math.abs(this.decks[deck].playbackRate - rate * this.bend[deck]) < 0.0001) return;
    this.rebaseSlip(deck);
    this.rate[deck] = rate;
    const applied = rate * this.bend[deck];
    this.decks[deck].playbackRate = applied;
    if (this.slipAnchor[deck]) this.slipAnchor[deck]!.rate = applied;
  }

  /** Momentary bend. `factor` of 1 restores the pitched rate. */
  nudge(deck: DeckId, factor: number) {
    this.rebaseSlip(deck);
    this.bend[deck] = factor;
    const applied = this.rate[deck] * factor;
    this.decks[deck].playbackRate = applied;
    if (this.slipAnchor[deck]) this.slipAnchor[deck]!.rate = applied;
  }

  setKeyLock(deck: DeckId, on: boolean) {
    this.keyLock[deck] = on;
    this.decks[deck].preservesPitch = on;
    if (!on) this.shifters[deck].setSemitones(0);
  }

  setKeyShift(deck: DeckId, semitones: number) {
    this.shifters[deck].setSemitones(this.keyLock[deck] ? semitones : 0);
  }

  async enableMic() {
    await this.openMic('dj-arm', '', 'dj', 0.8);
  }

  setMicGain(value: number) {
    this.setMicLevel('dj-arm', value);
  }

  private micBus(team: MicTeam): GainNode {
    if (team === 'host') return this.hostBus;
    if (team === 'cohost') return this.cohostBus;
    if (team === 'dj') return this.djMicBus;
    return this.productionBus;
  }

  /** Route microphones to master/record, to the stream, and/or to cue. Cue never goes to the stream. */
  setMicRouting(routes: Partial<{ master: boolean; stream: boolean; cue: boolean }>) {
    this.micRoutes = {
      master: routes.master ?? this.micRoutes.master,
      stream: routes.stream ?? this.micRoutes.stream,
      cue: routes.cue ?? this.micRoutes.cue,
    };
    this.applyMicRouting();
  }

  private applyMicRouting() {
    const level = this.masterLevel;
    this.masterFader.gain.value = level;
    this.micMasterFader.gain.value = level * (this.micRoutes.master ? 1 : 0);
    this.micStreamFader.gain.value = level * (this.micRoutes.stream ? 1 : 0);
    this.micCueSend.gain.value = this.micRoutes.cue ? 1 : 0;
  }

  /** Read-only snapshot for the routing UI and support. */
  routingInfo() {
    const ctx = this.ctx as AudioContext & { outputLatency?: number };
    const wasapi = effectiveWasapiMode(this.latencySettings.wasapiMode);
    return {
      sampleRate: ctx.sampleRate,
      baseLatency: Number(ctx.baseLatency) || 0,
      outputLatency: Number(ctx.outputLatency) || 0,
      bufferSize: this.latencySettings.bufferSize,
      latencyMode: this.latencySettings.latencyMode,
      wasapiRequested: this.latencySettings.wasapiMode,
      wasapiEffective: wasapi.effective,
      wasapiNote: wasapi.note,
      masterDeviceId: this.masterDeviceId,
      cueDeviceId: this.cueDeviceId,
      cueMix: this.cueMix,
      splitCue: this.splitCue,
      masterCue: this.masterCue,
      nativeActive: this.nativeActive,
      micRoutes: { ...this.micRoutes },
    };
  }

  setMicGroups(groups: { host: number; cohost: number; production: number }) {
    this.hostBus.gain.value = Math.max(0, Math.min(1.5, groups.host));
    this.cohostBus.gain.value = Math.max(0, Math.min(1.5, groups.cohost));
    this.productionBus.gain.value = Math.max(0, Math.min(1.5, groups.production));
  }

  /** Capture the microphones this desk owns. */
  syncMics(mics: { id: string; deviceId: string; team: MicTeam; gain: number }[], groups: { host: number; cohost: number; production: number }) {
    this.setMicGroups(groups);
    const live = new Set(mics.map((mic) => mic.id));
    for (const id of [...this.micInputs.keys()]) {
      if (!live.has(id)) this.closeMic(id);
    }
    for (const mic of mics) {
      const level = mic.gain;
      this.micWanted.set(mic.id, { deviceId: mic.deviceId, team: mic.team, level });
      if (this.micInputs.has(mic.id)) this.retargetMic(mic.id, mic.team, level);
      else void this.openMic(mic.id, mic.deviceId, mic.team, level);
    }
  }

  setMicLevel(id: string, value: number) {
    const level = Math.max(0, Math.min(1.5, value));
    const wanted = this.micWanted.get(id);
    if (wanted) wanted.level = level;
    const input = this.micInputs.get(id);
    if (input) input.gain.gain.value = level;
  }

  private retargetMic(id: string, team: MicTeam, level: number) {
    const input = this.micInputs.get(id);
    if (!input) return;
    if (input.team !== team) {
      try {
        input.gain.disconnect();
      } catch {
        /* already disconnected */
      }
      input.gain.connect(this.micBus(team));
      input.gain.connect(this.micGain);
      input.team = team;
    }
    input.gain.gain.value = level;
  }

  private async openMic(id: string, deviceId: string, team: MicTeam, level: number) {
    if (this.micInputs.has(id) || this.micPending.has(id)) return;
    if (this.micFailed.get(id) === deviceId) return;
    this.micPending.add(id);
    try {
      await this.resume();
      const audio: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      };
      if (deviceId) audio.deviceId = { exact: deviceId };
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
      } catch {
        if (!deviceId) throw new Error('mic');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
          video: false,
        });
      }
      if (!this.micWanted.has(id)) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const source = this.ctx.createMediaStreamSource(stream);
      const gain = this.ctx.createGain();
      const wanted = this.micWanted.get(id)!;
      gain.gain.value = wanted.level;
      source.connect(gain);
      gain.connect(this.micBus(wanted.team));
      gain.connect(this.micGain);
      this.micInputs.set(id, { stream, source, gain, team: wanted.team });
      this.micFailed.delete(id);
    } catch {
      this.micFailed.set(id, deviceId);
    } finally {
      this.micPending.delete(id);
    }
  }

  private closeMic(id: string) {
    this.micWanted.delete(id);
    this.micFailed.delete(id);
    const input = this.micInputs.get(id);
    if (!input) return;
    try {
      input.gain.disconnect();
      input.source.disconnect();
    } catch {
      /* already disconnected */
    }
    input.stream.getTracks().forEach((track) => track.stop());
    this.micInputs.delete(id);
  }

  pushCallerPcm(bytes: ArrayBuffer | Uint8Array, sampleRate: number) {
    this.playPcm(bytes, sampleRate, this.callerGain, 'caller');
  }

  pushDjPcm(bytes: ArrayBuffer | Uint8Array, sampleRate: number) {
    this.playPcm(bytes, sampleRate, this.djGain, 'dj');
  }

  private playPcm(bytes: ArrayBuffer | Uint8Array, sampleRate: number, target: GainNode, bus: 'caller' | 'dj') {
    void this.ctx.resume();
    const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const count = Math.floor(view.byteLength / 2);
    if (count < 1) return;
    const samples = new Int16Array(view.buffer, view.byteOffset, count);
    const floats = new Float32Array(count);
    for (let i = 0; i < count; i += 1) floats[i] = samples[i] / 0x8000;
    const rate = sampleRate > 0 ? sampleRate : 44100;
    const buffer = this.ctx.createBuffer(1, count, rate);
    buffer.copyToChannel(floats, 0);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(target);
    const now = this.ctx.currentTime;
    if (this.playheads[bus] < now || this.playheads[bus] - now > 0.6) this.playheads[bus] = now + 0.04;
    source.start(this.playheads[bus]);
    this.playheads[bus] += buffer.duration;
  }

  /** Sample rate of the PCM sent to FFmpeg (the AudioContext rate). */
  captureRate(): number {
    return this.ctx.sampleRate;
  }

  isStreaming(): boolean {
    return this.streaming;
  }

  /** Other screens can pause background work (analysis) while a show is live. */
  onStreamingChange(listener: (live: boolean) => void): () => void {
    this.streamingListeners.add(listener);
    return () => this.streamingListeners.delete(listener);
  }

  setStreaming(on: boolean) {
    if (this.streaming === on) return;
    this.streaming = on;
    if (on) {
      void this.ensureCapture().then(() => {
        if (this.streaming) this.connectCapture();
      });
    } else {
      this.disconnectCapture();
    }
    // Background analysis waits until the show ends. Explicit track loads still work.
    setAnalysisPaused(on);
    this.streamingListeners.forEach((fn) => fn(on));
  }

  /** Build the PCM capture once. AudioWorklet keeps the conversion off the UI thread. */
  private ensureCapture(): Promise<void> {
    if (this.captureReady) return this.captureReady;
    this.captureReady = (async () => {
      const silent = this.ctx.createGain();
      silent.gain.value = 0;
      silent.connect(this.ctx.destination);
      this.captureSilent = silent;
      try {
        if (this.ctx.audioWorklet) {
          const url = URL.createObjectURL(new Blob([PCM_CAPTURE_WORKLET], { type: 'application/javascript' }));
          try {
            await this.ctx.audioWorklet.addModule(url);
          } finally {
            URL.revokeObjectURL(url);
          }
          const node = new AudioWorkletNode(this.ctx, 'freq-pcm-capture', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            outputChannelCount: [2],
            channelCount: 2,
            channelCountMode: 'explicit',
            channelInterpretation: 'speakers',
          });
          node.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
            if (this.streaming && window.freqStream?.pushPcm) window.freqStream.pushPcm(event.data);
          };
          node.connect(silent);
          this.captureNode = node;
          return;
        }
      } catch (err) {
        console.error('[engine] AudioWorklet capture unavailable, using fallback:', err);
      }
      // Fallback for engines without AudioWorklet.
      const processor = this.ctx.createScriptProcessor(2048, 2, 2);
      processor.onaudioprocess = (event) => {
        if (!this.streaming) return;
        const left = event.inputBuffer.getChannelData(0);
        const right = event.inputBuffer.numberOfChannels > 1 ? event.inputBuffer.getChannelData(1) : left;
        if (!window.freqStream?.pushPcm) return;
        const pcm = new Int16Array(left.length * 2);
        for (let i = 0; i < left.length; i += 1) {
          const l = Math.max(-1, Math.min(1, left[i]));
          const r = Math.max(-1, Math.min(1, right[i]));
          pcm[i * 2] = l < 0 ? l * 0x8000 : l * 0x7fff;
          pcm[i * 2 + 1] = r < 0 ? r * 0x8000 : r * 0x7fff;
        }
        window.freqStream.pushPcm(pcm.buffer);
      };
      processor.connect(silent);
      this.captureFallback = processor;
    })();
    return this.captureReady;
  }

  private connectCapture() {
    if (this.captureConnected) return;
    const node = this.captureNode ?? this.captureFallback;
    if (!node) return;
    this.streamBus.connect(node);
    this.captureConnected = true;
  }

  private disconnectCapture() {
    if (!this.captureConnected) return;
    const node = this.captureNode ?? this.captureFallback;
    try {
      this.streamBus.disconnect(node as AudioNode);
    } catch {
      /* not connected */
    }
    this.captureConnected = false;
  }

  level(id: MeterId): number {
    const analyser = this.analysers[id];
    const buffer = this.meterBuffers[id];
    if (!analyser || !buffer) return 0;
    analyser.getFloatTimeDomainData(buffer);
    let sum = 0;
    for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
    const rms = Math.sqrt(sum / buffer.length);
    if (rms < 0.00001) return 0;
    const db = 20 * Math.log10(rms);
    return Math.min(1, Math.max(0, (db + 60) / 60));
  }

  /** Real stereo RMS level of the master bus (0..1), left and right channels. */
  stereoLevel(): { left: number; right: number } {
    const { left, right, leftBuf, rightBuf } = this.stereoMeters;
    if (!left || !right) return { left: 0, right: 0 };
    left.getFloatTimeDomainData(leftBuf);
    right.getFloatTimeDomainData(rightBuf);
    const rms = (buffer: Float32Array) => {
      let sum = 0;
      for (let i = 0; i < buffer.length; i += 1) sum += buffer[i] * buffer[i];
      const value = Math.sqrt(sum / buffer.length);
      if (value < 0.00001) return 0;
      return Math.min(1, Math.max(0, (20 * Math.log10(value) + 60) / 60));
    };
    return { left: rms(leftBuf), right: rms(rightBuf) };
  }

  position(deck: DeckId) {
    const audio = this.decks[deck];
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    return { time: audio.currentTime, duration, playing: !audio.paused && Boolean(audio.src) };
  }

  seek(deck: DeckId, fraction: number) {
    const audio = this.decks[deck];
    if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(1, Math.max(0, fraction)) * audio.duration;
  }

  seekSeconds(deck: DeckId, time: number) {
    const audio = this.decks[deck];
    const dur = audio.duration;
    if (!Number.isFinite(dur) || dur <= 0) {
      audio.currentTime = Math.max(0, time);
      return;
    }
    audio.currentTime = Math.max(0, Math.min(dur - 0.01, time));
  }

  cue(deck: DeckId) {
    this.decks[deck].pause();
    this.decks[deck].currentTime = 0;
  }

  unload(deck: DeckId) {
    this.loops[deck] = null;
    this.slipAnchor[deck] = null;
    this.decks[deck].pause();
    this.decks[deck].removeAttribute('src');
    this.decks[deck].load();
  }

  async loadSample(slot: number, url: string) {
    await this.resume();
    const decoded = await this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    this.sampleBuffers[slot] = decoded;
    return decoded.duration;
  }

  setSampleLoop(on: boolean) {
    this.sampleLoop = on;
  }

  setSampleGain(value: number) {
    this.sampleGain.gain.value = value;
  }

  sampleIsPlaying(slot: number) {
    return Boolean(this.sampleSources[slot]);
  }

  triggerSample(slot: number) {
    const buffer = this.sampleBuffers[slot];
    if (!buffer) return false;
    void this.resume();
    this.stopSample(slot);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = this.sampleLoop;
    source.connect(this.sampleGain);
    source.onended = () => {
      if (this.sampleSources[slot] === source) this.sampleSources[slot] = null;
    };
    source.start();
    this.sampleSources[slot] = source;
    return true;
  }

  stopSample(slot: number) {
    const source = this.sampleSources[slot];
    if (!source) return;
    try {
      source.stop();
    } catch {
      /* already stopped */
    }
    this.sampleSources[slot] = null;
  }

  toggleSample(slot: number) {
    if (this.sampleSources[slot]) this.stopSample(slot);
    else this.triggerSample(slot);
  }

  startRecording() {
    if (this.recorder && this.recorder.state === 'recording') return;
    this.recChunks = [];
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    this.recorder = new MediaRecorder(this.recDest.stream, { mimeType: mime });
    this.recorder.ondataavailable = (event) => {
      if (event.data.size) this.recChunks.push(event.data);
    };
    this.recorder.start(1000);
  }

  stopRecording() {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') return Promise.resolve(new Blob());
    return new Promise<Blob>((resolve) => {
      recorder.onstop = () => resolve(new Blob(this.recChunks, { type: recorder.mimeType || 'audio/webm' }));
      recorder.stop();
    });
  }

  recording() {
    return this.recorder?.state === 'recording';
  }

  async analyze(url: string): Promise<TrackAnalysis> {
    // Low-rate decode + worker pool (never decodes at full rate on the audio thread).
    const result = await analyzeUrlInWorkers(url, 'high');
    this.peakCache.set(url, result.peaks);
    return result;
  }

  async peaks(url: string): Promise<Float32Array> {
    const cached = this.peakCache.get(url);
    if (cached) return cached;
    const result = await this.analyze(url);
    return result.peaks;
  }
}
