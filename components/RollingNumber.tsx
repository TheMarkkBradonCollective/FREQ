import React, { useEffect, useRef, useState } from 'react';

interface RollingNumberProps {
  value: string | number;
  className?: string;
  ariaLabel?: string;
}

/** Number that rolls in when it changes, like a small odometer. */
const RollingNumber: React.FC<RollingNumberProps> = ({ value, className = '', ariaLabel }) => {
  const text = String(value);
  const [shown, setShown] = useState(text);
  const [roll, setRoll] = useState(0);
  const previous = useRef(text);

  useEffect(() => {
    if (previous.current === text) return;
    previous.current = text;
    setShown(text);
    setRoll((value) => value + 1);
  }, [text]);

  return (
    <span className={`freq-roll ${className}`.trim()} aria-label={ariaLabel}>
      <span key={roll} className="freq-roll-inner" aria-hidden={ariaLabel ? true : undefined}>
        {shown}
      </span>
    </span>
  );
};

export default RollingNumber;
