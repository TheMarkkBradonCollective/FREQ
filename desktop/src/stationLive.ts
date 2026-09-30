const listeners = new Set<() => void>();

/** Same-window notice that station, show, or crew storage changed. */
export function notifyStationLive() {
  listeners.forEach((fn) => fn());
}

export function subscribeStationLive(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
