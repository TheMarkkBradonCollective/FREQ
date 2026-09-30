export class StudioEngine {
  readonly ctx = new AudioContext();
  readonly deckA = new Audio();
  readonly deckB = new Audio();
  private readonly gainA: GainNode;
  private readonly gainB: GainNode;
  private readonly micGain: GainNode;
  private streaming = false;
  private micStream: MediaStream | null = null;

  constructor() {
    this.gainA = this.ctx.createGain();
    this.gainB = this.ctx.createGain();
    this.micGain = this.ctx.createGain();
    this.micGain.gain.value = 0;

    const mix = this.ctx.createGain();
    this.ctx.createMediaElementSource(this.deckA).connect(this.gainA);
    this.ctx.createMediaElementSource(this.deckB).connect(this.gainB);
    this.gainA.connect(mix);
    this.gainB.connect(mix);
    this.micGain.connect(mix);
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

  async resume() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  setCrossfader(value: number) {
    const x = Math.min(1, Math.max(0, value));
    this.gainA.gain.value = Math.cos((x * Math.PI) / 2);
    this.gainB.gain.value = Math.sin((x * Math.PI) / 2);
  }

  load(deck: 'A' | 'B', url: string) {
    const audio = deck === 'A' ? this.deckA : this.deckB;
    audio.src = url;
  }

  async toggle(deck: 'A' | 'B') {
    await this.resume();
    const audio = deck === 'A' ? this.deckA : this.deckB;
    if (audio.paused) await audio.play();
    else audio.pause();
  }

  setPitch(deck: 'A' | 'B', rate: number) {
    (deck === 'A' ? this.deckA : this.deckB).playbackRate = rate;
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

  setStreaming(on: boolean) {
    this.streaming = on;
  }
}
