import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface GlideDetailsProps {
  summary: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/** Accessible disclosure whose body glides open and closed. */
const GlideDetails: React.FC<GlideDetailsProps> = ({ summary, children, className = '' }) => {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <div className={`freq-accordion ${open ? 'is-open' : ''} ${className}`.trim()}>
      <button
        type="button"
        className="freq-accordion-btn"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{summary}</span>
        <ChevronDown className={`freq-accordion-chev h-4 w-4 ${open ? 'is-open' : ''}`} aria-hidden="true" />
      </button>
      <div id={bodyId} className="freq-accordion-body" role="region">
        <div className="freq-accordion-inner">{children}</div>
      </div>
    </div>
  );
};

export default GlideDetails;
