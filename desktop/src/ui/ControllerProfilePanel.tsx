import React, { useEffect, useRef, useState } from 'react';
import {
  LIGHT_TARGETS,
  detectControllerProfile,
  type LightBinding,
} from '../../../shared/controllerProfiles.ts';
import type { UseMidi } from '../dj/midi';

type Props = {
  midi: UseMidi;
  port: string;
};

const DECKS = ['A', 'B'] as const;

/**
 * Shows the detected controller profile, what its lights can do, and the
 * Light Learn editor. Press Learn, press a button on the controller, done.
 */
export function ControllerProfilePanel({ midi, port }: Props) {
  const profile = detectControllerProfile(port);
  const [deck, setDeck] = useState<(typeof DECKS)[number]>('A');
  const [target, setTarget] = useState('play');
  const [name, setName] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const bindings = midi.lightBindings(port);
  const armedKey = midi.lightArmed;

  useEffect(() => {
    setName(midi.lightProfileName(port));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, midi.lightVersion]);

  const learn = () => {
    const key = `${deck}:${target}`;
    midi.setLightArmed(armedKey === key ? null : key);
  };

  const armedLabel = midi.lightArmed
    ? (() => {
        const [letter, ...rest] = midi.lightArmed.split(':');
        const t = rest.join(':');
        const found = LIGHT_TARGETS.find((item) => item.key === t);
        return `Deck ${letter} · ${found?.label ?? t}`;
      })()
    : '';

  const entries = Object.entries(bindings) as [string, LightBinding][];

  return (
    <section className="cprof" aria-label="Controller profile and light learn">
      <header className="cprof-head">
        <div className="cprof-id">
          <span className={`cprof-badge ${profile.verified ? 'on' : ''}`}>{profile.verified ? 'VERIFIED MAP' : 'DEFAULT MAP'}</span>
          <b>{profile.name}</b>
          <small>{port ? `Port: ${port}` : 'No MIDI port yet. Connect a controller to see its profile.'}</small>
        </div>
        <span className="cprof-decks">{profile.decks} decks</span>
      </header>

      <div className="cprof-limits">
        <span className="cprof-label">LIGHTS ON THIS MODEL</span>
        <ul>
          {profile.limits.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <small className="cprof-source">{profile.source}</small>
      </div>

      <div className="cprof-learn">
        <div className="cprof-learn-top">
          <span className="cprof-label">LIGHT LEARN</span>
          <span className="cprof-hint">Pick a light, press Learn, then press the button or move the control on the controller.</span>
        </div>
        <div className="cprof-controls">
          <div className="cprof-deck-pick" role="group" aria-label="Deck for light learn">
            {DECKS.map((item) => (
              <button key={item} type="button" className={deck === item ? 'on' : ''} onClick={() => setDeck(item)}>Deck {item}</button>
            ))}
          </div>
          <select className="input select" aria-label="Light to learn" value={target} onChange={(event) => setTarget(event.target.value)}>
            {LIGHT_TARGETS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select>
          <button type="button" className={`btn btn-sm ${armedKey ? 'btn-go' : 'btn-primary'}`} onClick={learn} disabled={!port}>
            {armedKey ? 'Cancel' : `Learn Deck ${deck} ${LIGHT_TARGETS.find((item) => item.key === target)?.label ?? target}`}
          </button>
        </div>
        {armedKey && (
          <div className="cprof-armed" role="status">
            <i />
            Waiting for a MIDI message for <b>{armedLabel}</b>. Press the matching button or move the control on the controller.
          </div>
        )}
        {entries.length > 0 && (
          <div className="cprof-list">
            {entries.map(([key, binding]) => (
              <div key={key} className="cprof-row">
                <b>{key.replace(':', ' · ')}</b>
                <span>{binding.label ?? `0x${binding.status.toString(16)} · ${binding.data1}`}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => midi.clearLight(port, key)}>Remove</button>
              </div>
            ))}
          </div>
        )}
        <div className="cprof-save">
          <input
            ref={nameRef}
            className="input"
            placeholder={`${profile.name} custom lights`}
            aria-label="Custom light profile name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={!port}
            onClick={() => midi.renameLightProfile(port, name || `${profile.name} custom lights`)}
          >
            Save profile name
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!entries.length}
            onClick={() => { midi.clearLightProfile(port); setName(''); }}
          >
            Clear custom lights
          </button>
        </div>
      </div>
    </section>
  );
}
