type Listener = () => void;

const listeners = new Set<Listener>();
let playing = false;

/** True while any deck is producing audio. Drives waveform and meter wakeups. */
export function isTransportPlaying(): boolean {
  return playing;
}

export function setTransportPlaying(next: boolean): void {
  if (next === playing) return;
  playing = next;
  listeners.forEach((listener) => listener());
}

/** Subscribe to play/pause changes. Returns an unsubscribe function. */
export function subscribeTransport(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
