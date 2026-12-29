import React, { useEffect, useState } from 'react';

interface DecodeTextProps {
  text: string;
  className?: string;
}

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ#%&@0123456789';

/**
 * One-time heading decode: letters settle from scrambled glyphs in under half a
 * second. Screen readers get the real text, and reduced motion gets it at once.
 */
const DecodeText: React.FC<DecodeTextProps> = ({ text, className = '' }) => {
  const [shown, setShown] = useState(text);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(text);
      return undefined;
    }
    let raf = 0;
    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - started) / 420);
      const settled = Math.floor(progress * text.length);
      let next = '';
      for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (char === ' ') next += ' ';
        else if (index < settled) next += char;
        else next += GLYPHS[(frame + index * 7) % GLYPHS.length];
      }
      setShown(next);
      if (progress < 1) {
        frame += 1;
        raf = requestAnimationFrame(step);
      } else {
        setShown(text);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [text]);

  return (
    <span className={className} aria-label={text}>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
};

export default DecodeText;
