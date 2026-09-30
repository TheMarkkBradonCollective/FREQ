export type DeckId = 'A' | 'B' | 'C' | 'D';
export type MeterId = DeckId | 'MIC' | 'MASTER';

export class StudioEngine {
  private readonly analysers = {} as Record<MeterId, AnalyserNode>;
  private readonly meterBuffers = {} as Record<MeterId, Float32Array<ArrayBuffer>>;
  private readonly peakCache = new Map<string, Float32Array>();

  readonly ctx = new AudioContext();
  readonly decks: Record<DeckId, HTMLAudioElement> = {
    A: new Audio(),
    B: new Audio(),
    C: new Audio(),
    D: new Audio(),
  };
  private readonly gains: Record<DeckId, GainNode>;
  private readonly micGain: GainNode;
  private readonly callerGain: GainNode;
  private readonly djGain: GainNode;
  private readonly master: GainNode;
  private callerPlayhead = 0;
  private streaming = false;
  private decksLive = true;
  private micStream: MediaStream | null = null;
  private djStream: MediaStream | null = null;
  private djNode: MediaStreamAudioSourceNode | null = null;

  constructor() {
    this.gains = {
      A: this.ctx.createGain(),
      B: this.ctx.createGain(),
      C: this.ctx.createGain(),
      D: this.ctx.createGain(),
    };
    this.micGain = this.ctx.createGain();
    this.micGain.gain.value = 0;
    this.callerGain = this.ctx.createGain();
    this.callerGain.gain.value = 1;
    this.djGain = this.ctx.createGain();
    this.djGain.gain.value = 1;
    this.master = this.ctx.createGain();
    this.master.gain.value = 1;
    this.gains.C.gain.value = 0;
    this.gains.D.gain.value = 0;

    const mix = this.ctx.createGain();
    (Object.keys(this.decks) as DeckId[]).forEach((id) => {
      this.ctx.createMediaElementSource(this.decks[id]).connect(this.gains[id]);
      this.gains[id].connect(mix);
    });
    this.micGain.connect(mix);
    this.callerGain.connect(mix);
    this.djGain.connect(mix);
    mix.connect(this.master);
    this.master.connect(this.ctx.destination);

    const tap = (id: MeterId, node: AudioNode) => {
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.6;
      node.connect(analyser);
      this.analysers[id] = analyser;
      this.meterBuffers[id] = new Float32Array(analyser.fftSize);
    };
    (Object.keys(this.decks) as DeckId[]).forEach((id) => tap(id, this.gains[id]));
    tap('MIC', this.micGain);
    tap('MASTER', this.master);

    const processor = this.ctx.createScriptProcessor(4096, 2, 2);
    const silent = this.ctx.createGain();
    silent.gain.value = 0;
    mix.connect(processor);
    processor.connect(silent);
    silent.connect(this.ctx.destination);
    processor.onaudioprocess = (event) => {
      if (!this.streaming || !window.freqStream?.pushPcm) return;
      const left = event.inputBuffer.getChannelData(0);
      const right = event.inputBuffer.getChannelData(1);
      const pcm = new Int16Array(left.length * 2);
      for (let i = 0; i < left.length; i += 1) {
        const l = Math.max(-1, Math.min(1, left[i]));
        const r = Math.max(-1, Math.min(1, right[i] ?? left[i]));
        pcm[i * 2] = l * 0x7fff;
        pcm[i * 2 + 1] = r * 0x7fff;
      }
      window.freqStream.pushPcm(pcm.buffer);
    };

    this.setCrossfader(0.5);
  }

  get deckA() {
    return this.decks.A;
  }

  get deckB() {
    return this.decks.B;
  }

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  setCrossfader(value: number) {
    if (!this.decksLive) return;
    const x = Math.min(1, Math.max(0, value));
    this.gains.A.gain.value = Math.cos((x * Math.PI) / 2);
    this.gains.B.gain.value = Math.sin((x * Math.PI) / 2);
  }

  setChannelGain(deck: 'C' | 'D', value: number) {
    if (!this.decksLive) return;
    this.gains[deck].gain.value = value;
  }

  muteDecks() {
    this.decksLive = false;
    (Object.keys(this.decks) as DeckId[]).forEach((id) => {
      this.decks[id].pause();
      this.gains[id].gain.value = 0;
    });
  }

  enableDecks() {
    this.decksLive = true;
  }

  setMaster(value: number) {
    this.master.gain.value = value;
  }

  setDjMaster(value: number) {
    this.djGain.gain.value = value;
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
    this.decks[deck].src = url;
  }

  async toggle(deck: DeckId) {
    await this.resume();
    const audio = this.decks[deck];
    if (audio.paused) await audio.play();
    else audio.pause();
  }

  setPitch(deck: DeckId, rate: number) {
    this.decks[deck].playbackRate = rate;
  }

  async enableMic() {
    await this.resume();
    if (this.micStream) return;
    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.ctx.createMediaStreamSource(this.micStream).connect(this.micGain);
    this.micGain.gain.value = 0.8;
  }

  setMicGain(value: number) {
    this.micGain.gain.value = value;
  }

  pushCallerPcm(bytes: ArrayBuffer | Uint8Array, sampleRate: number) {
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
    source.connect(this.callerGain);
    const now = this.ctx.currentTime;
    if (this.callerPlayhead < now || this.callerPlayhead - now > 0.6) this.callerPlayhead = now + 0.04;
    source.start(this.callerPlayhead);
    this.callerPlayhead += buffer.duration;
  }

  setStreaming(on: boolean) {
    this.streaming = on;
  }

  /** 0..1 meter position for a channel (RMS mapped from -60 dB to 0 dB). */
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

  position(deck: DeckId) {
    const audio = this.decks[deck];
    const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
    return { time: audio.currentTime, duration, playing: !audio.paused && Boolean(audio.src) };
  }

  seek(deck: DeckId, fraction: number) {
    const audio = this.decks[deck];
    if (Number.isFinite(audio.duration)) audio.currentTime = Math.min(1, Math.max(0, fraction)) * audio.duration;
  }

  cue(deck: DeckId) {
    this.decks[deck].pause();
    this.decks[deck].currentTime = 0;
  }

  unload(deck: DeckId) {
    this.decks[deck].pause();
    this.decks[deck].removeAttribute('src');
    this.decks[deck].load();
  }

  async peaks(url: string, buckets = 4000): Promise<Float32Array> {
    const cached = this.peakCache.get(url);
    if (cached) return cached;
    const response = await fetch(url);
    const decoded = await this.ctx.decodeAudioData(await response.arrayBuffer());
    const data = decoded.getChannelData(0);
    const size = Math.max(1, Math.floor(data.length / buckets));
    const out = new Float32Array(buckets);
    for (let i = 0; i < buckets; i += 1) {
      let peak = 0;
      const start = i * size;
      const end = Math.min(data.length, start + size);
      for (let j = start; j < end; j += 8) peak = Math.max(peak, Math.abs(data[j]));
      out[i] = peak;
    }
    this.peakCache.set(url, out);
    return out;
  }
}
