/** Tiny toast store: stacked messages, optional Undo, short auto-dismiss. */

export type ToastAction = { label: string; run: () => void };
export type ToastTone = 'default' | 'error';
export type ToastItem = { id: number; message: string; action?: ToastAction; tone: ToastTone };

const MAX_VISIBLE = 3;
let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<(list: ToastItem[]) => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const listener of listeners) listener([...items]);
}

export function subscribeToasts(listener: (list: ToastItem[]) => void): () => void {
  listeners.add(listener);
  listener([...items]);
  return () => { listeners.delete(listener); };
}

export function dismissToast(id: number): void {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

export function showToast(
  message: string,
  options: { action?: ToastAction; tone?: ToastTone; durationMs?: number } = {},
): number {
  const id = nextId++;
  const item: ToastItem = { id, message, action: options.action, tone: options.tone ?? 'default' };
  const overflow = items.length + 1 - MAX_VISIBLE;
  if (overflow > 0) {
    for (const old of items.slice(0, overflow)) {
      const oldTimer = timers.get(old.id);
      if (oldTimer) clearTimeout(oldTimer);
      timers.delete(old.id);
    }
  }
  items = [...items, item].slice(-MAX_VISIBLE);
  emit();
  const ttl = options.durationMs ?? (item.action ? 6500 : 3200);
  if (ttl > 0) {
    timers.set(id, setTimeout(() => dismissToast(id), ttl));
  }
  return id;
}
