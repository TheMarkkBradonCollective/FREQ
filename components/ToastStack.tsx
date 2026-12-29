import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { dismissToast, subscribeToasts, type ToastItem } from '../lib/toast';

/** Stacked toasts with a short enter/exit and an optional Undo action. */
const ToastStack: React.FC = () => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [leaving, setLeaving] = useState<ToastItem[]>([]);
  const previous = useRef<ToastItem[]>([]);

  useEffect(() => subscribeToasts((next) => {
    const gone = previous.current.filter((old) => !next.some((item) => item.id === old.id));
    if (gone.length > 0) {
      setLeaving((current) => [...current, ...gone]);
      window.setTimeout(() => {
        setLeaving((current) => current.filter((item) => !gone.some((old) => old.id === item.id)));
      }, 160);
    }
    previous.current = next;
    setItems(next);
  }), []);

  const visible = [
    ...items,
    ...leaving.filter((item) => !items.some((live) => live.id === item.id)),
  ].slice(-4);
  if (visible.length === 0) return null;

  return (
    <div className="freq-toasts" role="region" aria-label="Notifications" aria-live="polite">
      {visible.map((toast) => {
        const isLeaving = !items.some((item) => item.id === toast.id);
        return (
          <div
            key={toast.id}
            className={`freq-toast ${toast.tone === 'error' ? 'is-error' : ''} ${isLeaving ? 'is-leaving' : ''}`}
          >
            <span className="freq-toast-icon" aria-hidden="true">
              <Check className="freq-check-draw h-3.5 w-3.5" />
            </span>
            <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug">{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                className="freq-toast-action"
                onClick={() => {
                  const run = toast.action?.run;
                  dismissToast(toast.id);
                  run?.();
                }}
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              className="freq-toast-close"
              onClick={() => dismissToast(toast.id)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default ToastStack;
