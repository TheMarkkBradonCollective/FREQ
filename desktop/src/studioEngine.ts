type DeckId = 'A' | 'B' | 'C' | 'D';

export class StudioEngine {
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
  private callerPlayhead = 0;
  private streaming = false;
  private micStream: MediaStream | null = null;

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
    this.gains.C.gain.value = 0;
    this.gains.D.gain.value = 0;

    const mix = this.ctx.createGain();
    (Object.keys(this.decks) as DeckId[]).forEach((id) => {
      this.ctx.createMediaElementSource(this.decks[id]).connect(this.gains[id]);
      this.gains[id].connect(mix);
    });
    this.micGain.connect(mix);
    this.callerGain.connect(mix);
    mix.connect(this.ctx.destination);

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
    const x = Math.min(1, Math.max(0, value));
    this.gains.A.gain.value = Math.cos((x * Math.PI) / 2);
    this.gains.B.gain.value = Math.sin((x * Math.PI) / 2);
  }

  setChannelGain(deck: 'C' | 'D', value: number) {
    this.gains[deck].gain.value = value;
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
}
