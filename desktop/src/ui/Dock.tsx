import React, { useState } from 'react';

export function Dock({
  title,
  actions,
  children,
  className = '',
}: {
  title: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`dock ${className}`}>
      <header className="dock-title">
        <span>{title}</span>
        {actions && <div className="dock-actions">{actions}</div>}
      </header>
      <div className="dock-body">{children}</div>
    </section>
  );
}

export function PageTabs({ tabs, active, onChange }: { tabs: { id: string; label: string; badge?: number }[]; active: string; onChange: (id: string) => void }) {
  return (
    <div className="page-tabs" role="tablist" aria-label="Page tabs">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={tab.id === active}
          className={`page-tab ${tab.id === active ? 'on' : ''}`}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
          {tab.badge ? <span className="tab-badge">{tab.badge}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function DockTabs({ tabs }: { tabs: { id: string; label: string; badge?: number; content: React.ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  return (
    <section className="dock dock-tabs">
      <header className="tabbar" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === current.id}
            className={`tab ${tab.id === current.id ? 'tab-on' : ''}`}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
            {tab.badge ? <span className="tab-badge">{tab.badge}</span> : null}
          </button>
        ))}
      </header>
      <div className="dock-body">{current.content}</div>
    </section>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch-track">
        <span className="switch-knob" />
      </span>
      <span className="switch-label">{label}</span>
    </label>
  );
}

export function VFader({
  value,
  min,
  max,
  step,
  onChange,
  label,
  title,
  style,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  label: string;
  title?: string;
  style?: React.CSSProperties;
}) {
  return (
    <input
      className="vfader"
      style={style}
      type="range"
      aria-label={label}
      title={title}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}
