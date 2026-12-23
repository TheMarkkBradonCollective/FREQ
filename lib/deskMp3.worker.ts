/// <reference lib="webworker" />
/**
 * Browser desk MP3 encoder worker: turns raw desk PCM into MP3 chunks so the
 * main thread stays smooth while a show is on air. Uses lamejs (pure JS).
 */
import { Mp3Encoder } from '@breezystack/lamejs';

let encoder: Mp3Encoder | null = null;
let pending: Uint8Array[] = [];
let pendingBytes = 0;
const CHUNK_BYTES = 8192;
const KBPS = 128;

function toInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    out[i] = sample < 0 ? Math.round(sample * 32768) : Math.round(sample * 32767);
  }
  return out;
}

function emit() {
  if (!pendingBytes) return;
  const out = new Uint8Array(pendingBytes);
  let offset = 0;
  for (const part of pending) {
    out.set(part, offset);
    offset += part.length;
  }
  pending = [];
  pendingBytes = 0;
  (self as unknown as Worker).postMessage({ type: 'chunk', data: out }, [out.buffer as ArrayBuffer]);
}

type Incoming =
  | { type: 'pcm'; left: Float32Array; right: Float32Array; sampleRate: number }
  | { type: 'flush' };

self.onmessage = (event: MessageEvent<Incoming>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'pcm') {
    const sampleRate = message.sampleRate > 0 ? message.sampleRate : 44100;
    if (!encoder) encoder = new Mp3Encoder(2, sampleRate, KBPS);
    try {
      const left = toInt16(message.left);
      const right = toInt16(message.right);
      const encoded = encoder.encodeBuffer(left, right);
      if (encoded && encoded.length) {
        pending.push(encoded);
        pendingBytes += encoded.length;
        if (pendingBytes >= CHUNK_BYTES) emit();
      }
    } catch {
      /* drop one bad block; the next one continues the stream */
    }
    return;
  }
  if (message.type === 'flush') {
    if (encoder) {
      try {
        const tail = encoder.flush();
        if (tail && tail.length) {
          pending.push(tail);
          pendingBytes += tail.length;
        }
      } catch {
        /* nothing left to flush */
      }
      emit();
      encoder = null;
    }
    (self as unknown as Worker).postMessage({ type: 'flushed' });
  }
};
