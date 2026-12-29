import React, { useEffect, useState } from 'react';

interface RetryButtonProps {
  onRetry: () => void;
  /** Seconds the button stays disabled so the retry cannot be mashed. */
  countdown?: number;
  label?: string;
  busy?: boolean;
  busyLabel?: string;
  className?: string;
  children?: React.ReactNode;
}

/** Error retry button with an honest countdown before it enables again. */
const RetryButton: React.FC<RetryButtonProps> = ({
  onRetry,
  countdown = 4,
  label = 'Try again',
  busy = false,
  busyLabel = 'Trying again…',
  className = '',
  children,
}) => {
  const [seconds, setSeconds] = useState(countdown);

  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = window.setTimeout(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  const waiting = seconds > 0;
  const disabled = waiting || busy;
  return (
    <button
      type="button"
      onClick={onRetry}
      disabled={disabled}
      title={waiting ? `You can try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.` : undefined}
      className={className}
    >
      {children}
      {busy ? busyLabel : waiting ? `${label} in ${seconds}s` : label}
    </button>
  );
};

export default RetryButton;
