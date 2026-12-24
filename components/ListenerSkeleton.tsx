import React from 'react';

/** Calm skeleton for the listener home while the first catalog loads. */
const ListenerSkeleton: React.FC<{ label?: string }> = ({ label = 'Loading stations' }) => (
  <div className="mx-auto w-full max-w-[1180px] px-4 pb-10 pt-4 sm:px-6" aria-busy="true" aria-label={label}>
    <div className="freq-skeleton h-28 rounded-2xl" />
    <div className="mt-4 flex gap-2">
      <div className="freq-skeleton h-9 w-24 rounded-full" />
      <div className="freq-skeleton h-9 w-28 rounded-full" />
      <div className="freq-skeleton h-9 w-20 rounded-full" />
    </div>
    <div className="mt-5 freq-skeleton h-48 rounded-2xl sm:h-56" />
    <div className="mt-6 flex items-center justify-between">
      <div className="freq-skeleton h-6 w-36 rounded" />
      <div className="freq-skeleton h-4 w-16 rounded" />
    </div>
    <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3 rounded-2xl border border-[#1e251d] bg-[#0d100d] p-3">
          <div className="freq-skeleton h-14 w-14 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <div className="freq-skeleton h-4 w-3/5 rounded" />
            <div className="freq-skeleton mt-2 h-3 w-2/5 rounded" />
          </div>
          <div className="freq-skeleton h-9 w-9 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
    <span className="sr-only">{label}</span>
  </div>
);

export default ListenerSkeleton;
