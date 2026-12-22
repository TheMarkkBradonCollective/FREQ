import React, { useEffect, useRef, useState } from 'react';
import { gearKindLabel } from '../../../shared/gearConnect';
import type { ControllerLink } from '../gear/autoConnect';
import { detectControllerProfile } from '../../../shared/controllerProfiles.ts';

type Props = {
  link: ControllerLink;
  onMidiOpen?: () => void;
  midiActive?: boolean;
  /** Bump to open the picker, for example from the status bar Connect button. */
  openSignal?: number;
};

function toneOf(state: ControllerLink['state']): 'ok' | 'warn' | 'wait' | 'off' {
  if (state === 'connected') return 'ok';
  if (state === 'needs-port' || state === 'choose') return 'warn';
  if (state === 'searching') return 'wait';
  return 'off';
}

/**
 * Seamless controller status and a simple device picker.
 * No raw driver or MIDI port lists: only DJ devices that FREQ can connect.
 */
export function ControllerDeck({ link, onMidiOpen, midiActive, openSignal = 0 }: Props) {
  const [open, setOpen] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openSignal > 0) setOpen(true);
  }, [openSignal]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  const tone = toneOf(link.state);
  const live = link.devices.filter((device) => device.midiLive).length;

  return (
    <div className="djv-ctrl" ref={boxRef}>
      <button
        type="button"
        className={`djv-ctrl-pill djv-ctrl-${tone}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Controller status and device picker"
      >
        <i className="djv-ctrl-dot" />
        <span className="djv-ctrl-text">
          <b>{link.title}</b>
          <small>{link.detail}</small>
        </span>
        {link.devices.length > 1 && <span className="djv-ctrl-count">{live} connected</span>}
        <span className="djv-ctrl-caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="djv-ctrl-pop" role="dialog" aria-label="Controllers">
          <header className="djv-ctrl-head">
            <div>
              <b>Controllers</b>
              <small>FREQ finds DJ controllers on USB and reconnects the last one on its own.</small>
            </div>
            <button type="button" className={`djv-chip ${link.busy ? 'on' : ''}`} onClick={link.scan} disabled={link.busy}>
              {link.busy ? 'Scanning…' : 'Rescan'}
            </button>
          </header>

          <div className={`djv-ctrl-status djv-ctrl-status-${tone}`}>
            <i className="djv-ctrl-dot" />
            <div>
              <b>{link.title}</b>
              <span>{link.detail}</span>
            </div>
          </div>

          {link.state === 'not-found' && link.remembered && (
            <p className="djv-ctrl-tip">
              Last used: <b>{link.remembered}</b>. Plug it into any USB port and FREQ reconnects in a few seconds.
            </p>
          )}
          {link.state === 'needs-port' && (
            <p className="djv-ctrl-tip">
              Try another USB port (a rear port or a powered hub works best). Close rekordbox or Serato if it is holding the controller, then press Rescan.
            </p>
          )}

          <div className="djv-ctrl-list">
            {link.devices.length === 0 && (
              <div className="djv-ctrl-empty">
                No DJ controller found yet. Plug in a DDJ, CDJ, XDJ, or another common controller. It appears here and connects itself.
              </div>
            )}
            {link.devices.map((device) => {
              const active = link.selected?.id === device.id && link.state === 'connected';
              return (
                <button
                  key={device.id}
                  type="button"
                  className={`djv-ctrl-row ${active ? 'djv-ctrl-row-on' : ''}`}
                  onClick={() => link.select(device)}
                >
                  <span className="djv-ctrl-row-icon" aria-hidden="true">{device.kind === 'player' ? 'CDJ' : device.kind === 'mixer' ? 'MIX' : 'DJ'}</span>
                  <span className="djv-ctrl-row-main">
                    <b>{device.name}</b>
                    <small>
                      {gearKindLabel(device.kind)}
                      {device.decks && device.decks > 0 ? ` · ${device.decks} ${device.decks === 1 ? 'deck' : 'decks'}` : ''}
                      {device.driver ? ` · ${device.driver}` : ''}
                    </small>
                  </span>
                  <span className={`djv-ctrl-badge ${active ? 'on' : device.midiLive ? '' : 'warn'}`}>
                    {active ? 'Connected' : device.midiLive ? 'Use' : 'No MIDI input'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="djv-ctrl-foot">
            {onMidiOpen && (
              <button
                type="button"
                className={`djv-chip ${midiActive ? 'on' : ''}`}
                onClick={() => {
                  onMidiOpen();
                  setOpen(false);
                }}
              >
                MIDI Monitor & Learn
              </button>
            )}
            <button type="button" className="djv-chip" onClick={() => setAdvanced((value) => !value)}>
              {advanced ? 'Hide details' : 'Connection details'}
            </button>
          </div>

          {advanced && (
            <div className="djv-ctrl-detail">
              <p>
                {link.midiError
                  || (live > 0
                    ? 'MIDI input is open. Move a knob, fader, or pad. Open MIDI Monitor to see incoming messages and test the port.'
                    : 'No MIDI input is open yet.')}
              </p>
              {link.drivers.length > 0 && <p>Installed drivers: {link.drivers.join(', ')}</p>}
              {(() => { const profile = detectControllerProfile(link.selected?.name || link.remembered || ''); return <p>Light profile: <b>{profile.name}</b>. {profile.limits[0]}</p>; })()}
              <p>Works with no internet. Audio, analysis, hot cues, and crates stay on this computer.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
