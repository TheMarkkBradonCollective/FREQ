import React, { useCallback, useEffect, useRef, useState } from 'react';

interface HoldButtonProps {
  onConfirm: () => void;
  children: React.ReactNode;
  /** Accessible name that says what a press and hold will do. */
  label: string;
  className?: string;
  holdMs?: number;
  disabled?: boolean;
}

/**
 * Destructive action with press-and-hold and a fill ring. Holding for ~650 ms
 * confirms, so a stray tap cannot remove or dismiss anything.
 */
const HoldButton: React.FC<HoldButtonProps> = ({
  onConfirm,
  children,
  label,
  className = '',
  holdMs = 650,
  disabled = false,
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const rafRef = useRef<number | null>(null);
  const startedAt = useRef(0);
  const fired = useRef(false);
  const [holding, setHolding] = useState(false);

  const cancelFrame = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const reset = useCallback(() => {
    cancelFrame();
    fired.current = false;
    setHolding(false);
    buttonRef.current?.style.setProperty('--hold', '0');
  }, [cancelFrame]);

  const tick = useCallback((now: number) => {
    const progress = Math.min(1, Math.max(0, (now - startedAt.current) / holdMs));
    buttonRef.current?.style.setProperty('--hold', progress.toFixed(3));
    if (progress >= 1) {
      if (!fired.current) {
        fired.current = true;
        cancelFrame();
        setHolding(false);
        onConfirm();
      }
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [cancelFrame, holdMs, onConfirm]);

  const begin = useCallback(() => {
    if (disabled || fired.current) return;
    cancelFrame();
    fired.current = false;
    startedAt.current = performance.now();
    setHolding(true);
    buttonRef.current?.style.setProperty('--hold', '0');
    rafRef.current = requestAnimationFrame(tick);
  }, [cancelFrame, disabled, tick]);

  const release = useCallback(() => {
    if (fired.current) {
      reset();
      return;
    }
    reset();
  }, [reset]);

  useEffect(() => () => cancelFrame(), [cancelFrame]);

  return (
    <button
      ref={buttonRef}
      type="button"
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`freq-hold ${holding ? 'is-holding' : ''} ${className}`}
      onPointerDown={(event) => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        event.preventDefault();
        begin();
      }}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
          event.preventDefault();
          begin();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === ' ' || event.key === 'Enter') release();
      }}
      onBlur={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      {children}
    </button>
  );
};

export default HoldButton;
