/// <reference lib="webworker" />
import { analyzePcm } from './analyze';

type Request = {
  id: number;
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  buckets: number;
};

self.onmessage = (event: MessageEvent<Request>) => {
  const { id, channels, sampleRate, duration, buckets } = event.data;
  try {
    const result = analyzePcm(channels, sampleRate, duration, buckets);
    const transfer: ArrayBuffer[] = [
      result.peaks.buffer,
      result.low.buffer,
      result.mid.buffer,
      result.high.buffer,
      result.rms.buffer,
    ];
    for (const level of result.pyramid.levels) {
      transfer.push(
        level.min.buffer,
        level.max.buffer,
        level.rms.buffer,
        level.low.buffer,
        level.mid.buffer,
        level.high.buffer,
      );
    }
    (self as unknown as Worker).postMessage({ id, result }, transfer as Transferable[]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, error: String(error) });
  }
};
