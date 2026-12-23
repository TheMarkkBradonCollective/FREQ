import React from 'react';

/** FREQ mark: black tile, faded-green ring and signal bars. Shared by site and Studio web views. */
export const FreqMark: React.FC<{ size?: number; className?: string; title?: string }> = ({ size = 32, className = '', title = 'FREQ' }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label={title}>
    <rect width="64" height="64" rx="14" fill="#0b0d0b" />
    <rect x="1" y="1" width="62" height="62" rx="13" fill="none" stroke="#adc899" strokeOpacity="0.5" strokeWidth="1.5" />
    <circle cx="32" cy="32" r="21" fill="none" stroke="#adc899" strokeWidth="2.5" />
    <rect x="19" y="28" width="4" height="10" rx="2" fill="#adc899" />
    <rect x="26" y="22" width="4" height="22" rx="2" fill="#adc899" />
    <rect x="33" y="17" width="4" height="30" rx="2" fill="#adc899" />
    <rect x="40" y="24" width="4" height="16" rx="2" fill="#adc899" />
  </svg>
);

export default FreqMark;
