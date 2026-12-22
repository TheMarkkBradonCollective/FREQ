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
    (self as unknown as Worker).postMessage({ id, result }, [
      result.peaks.buffer,
      result.low.buffer,
      result.mid.buffer,
      result.high.buffer,
    ]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, error: String(error) });
  }
};
