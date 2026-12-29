import React, { useState, type CSSProperties } from 'react';

export interface FanPerson {
  id?: string;
  name: string;
  role?: string;
}

interface AvatarFanProps {
  people: FanPerson[];
  /** Short visible label, also read before the names. */
  label: string;
  max?: number;
  className?: string;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function toneOf(name: string): number {
  let sum = 0;
  for (let index = 0; index < name.length; index += 1) sum += name.charCodeAt(index);
  return sum % 4;
}

/**
 * Grouped avatar control for hosts, co-hosts, team members or listeners.
 * Avatars sit overlapped by default and fan out on hover, keyboard focus or
 * tap (is-open). Under prefers-reduced-motion the stack opens with no slide.
 */
const AvatarFan: React.FC<AvatarFanProps> = ({ people, label, max = 5, className = '' }) => {
  const [open, setOpen] = useState(false);
  const unique: FanPerson[] = [];
  const seen = new Set<string>();
  for (const person of people) {
    const name = (person.name || '').trim();
    if (!name) continue;
    const key = (person.id || name).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ ...person, name });
  }
  if (unique.length === 0) return null;
  const shown = unique.slice(0, max);
  const rest = unique.length - shown.length;
  const fullList = unique.map((person) => `${person.name}${person.role ? ` (${person.role})` : ''}`).join(', ');

  return (
    <div className={`freq-avatar-fan ${open ? 'is-open' : ''} ${className}`.trim()}>
      <button
        type="button"
        className="freq-avatar-fan-btn"
        aria-expanded={open}
        aria-label={`${label}: ${fullList}`}
        title={`${label}: ${fullList}`}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="freq-avatar-fan-stack" role="list" aria-hidden="true">
          {shown.map((person, index) => (
            <span
              key={person.id || person.name}
              role="listitem"
              className="freq-avatar-fan-item"
              data-tone={toneOf(person.name)}
              style={{ '--fan-i': index, '--fan-n': shown.length } as CSSProperties}
            >
              <span className="freq-avatar-fan-face">{initialsOf(person.name)}</span>
            </span>
          ))}
        </span>
        {rest > 0 && <span className="freq-avatar-fan-more" aria-hidden="true">+{rest}</span>}
        <span className="freq-avatar-fan-label">{label}</span>
      </button>
    </div>
  );
};

export default AvatarFan;
