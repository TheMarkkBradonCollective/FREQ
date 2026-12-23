/**
 * Instant preview waveform from raw file bytes (about 180 bars).
 * WAV files use the real PCM samples; compressed formats use a fast byte-energy
 * silhouette so the deck shows a waveform at once while full analysis runs.
 */
export function quickWaveformFromBytes(input: Uint8Array | ArrayBuffer, bars = 180): Float32Array {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const out = new Float32Array(Math.max(8, bars));
  if (bytes.length < 64) return out;
  // WAV: parse the data chunk and read int16 samples directly.
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    let offset = 12;
    let dataStart = -1;
    let dataLen = 0;
    while (offset + 8 <= bytes.length) {
      const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
      const size = bytes[offset + 4] | (bytes[offset + 5] << 8) | (bytes[offset + 6] << 16) | (bytes[offset + 7] << 24);
      if (id === 'data') { dataStart = offset + 8; dataLen = Math.min(Math.max(0, size), bytes.length - dataStart); break; }
      offset += 8 + Math.max(0, size);
    }
    if (dataStart >= 0 && dataLen > 4) {
      const samples = Math.floor(dataLen / 2);
      const view = new DataView(bytes.buffer, bytes.byteOffset + dataStart, dataLen);
      const stride = Math.max(1, Math.floor(samples / 4_000_000));
      for (let i = 0; i < samples; i += stride) {
        const bar = Math.min(out.length - 1, Math.floor((i / samples) * out.length));
        const value = Math.abs(view.getInt16(i * 2, true)) / 32768;
        if (value > out[bar]) out[bar] = value;
      }
      let peak = 0.01;
      for (let i = 0; i < out.length; i += 1) if (out[i] > peak) peak = out[i];
      for (let i = 0; i < out.length; i += 1) out[i] = Math.min(1, (out[i] / peak) * 0.94);
      return out;
    }
  }
  // Compressed audio: fast byte-energy preview over about 2.5 MB, evenly sampled.
  const span = Math.min(bytes.length, 2_600_000);
  const step = Math.max(1, Math.floor(span / Math.max(out.length * 24, 4096)));
  const sums = new Float32Array(out.length);
  const counts = new Uint32Array(out.length);
  for (let i = 0; i < span; i += step) {
    const bar = Math.min(out.length - 1, Math.floor((i / span) * out.length));
    sums[bar] += Math.abs(bytes[i] - 128);
    counts[bar] += 1;
  }
  let peak = 0.01;
  for (let i = 0; i < out.length; i += 1) {
    const value = counts[i] ? sums[i] / counts[i] : 0;
    out[i] = value;
    if (value > peak) peak = value;
  }
  for (let i = 0; i < out.length; i += 1) out[i] = Math.max(0.06, Math.min(0.94, 0.08 + (out[i] / peak) * 0.86));
  // Light smoothing so the quick preview reads as a waveform, not noise.
  const smooth = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 1) {
    const a = out[Math.max(0, i - 1)];
    const b = out[i];
    const c = out[Math.min(out.length - 1, i + 1)];
    smooth[i] = (a + b * 2 + c) / 4;
  }
  return smooth;
}
