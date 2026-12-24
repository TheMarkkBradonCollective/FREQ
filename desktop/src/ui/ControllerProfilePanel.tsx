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

const DECKS = ['A', 'B', 'C', 'D'] as const;

/**
 * Controller profile, mapping profile save/rename/export/import, and Light Learn.
 * Works for known controllers and for any unknown MIDI controller.
 */
export function ControllerProfilePanel({ midi, port }: Props) {
  const profile = detectControllerProfile(port);
  const [deck, setDeck] = useState<(typeof DECKS)[number]>('A');
  const [target, setTarget] = useState('play');
  const [name, setName] = useState('');
  const [status, setStatus] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const bindings = midi.lightBindings(port);
  const armedKey = midi.lightArmed;
  const selectedTarget = LIGHT_TARGETS.find((item) => item.key === target) ?? LIGHT_TARGETS[0];
  const lookupKey = selectedTarget.global ? selectedTarget.key : `${deck}:${selectedTarget.key}`;
  const activeInputs = midi.inputs;

  useEffect(() => {
    setName(midi.lightProfileName(port));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, midi.lightVersion]);

  useEffect(() => {
    if (!midi.lightVersion) return;
    setName(midi.lightProfileName(port));
  }, [midi.lightVersion, port, midi]);

  const learn = () => {
    midi.setLightArmed(armedKey === lookupKey ? null : lookupKey);
  };

  const armedLabel = midi.lightArmed ? midi.lightTargetLabel(midi.lightArmed) : '';

  const entries = Object.entries(bindings) as [string, LightBinding][];

  const exportMap = () => {
    try {
      const json = midi.exportMap();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `freq-${profile.id}-midi-map.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setStatus(`Exported ${profile.name} mapping profile.`);
    } catch {
      setStatus('Could not export the mapping profile.');
    }
  };

  const importFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 512 * 1024) {
      setStatus('That file is too big for a MIDI mapping.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = midi.importMap(String(reader.result ?? ''));
      if (!result.ok) {
        setStatus(result.error);
        return;
      }
      setStatus(`Imported “${result.profile.name}” with ${result.profile.bindings.length} inputs and ${Object.keys(result.profile.lights).length} lights.${result.warnings.length ? ` ${result.warnings.join(' ')}` : ''}`);
      setName(result.profile.name);
    };
    reader.onerror = () => setStatus('Could not read that file.');
    reader.readAsText(file);
  };

  return (
    <section className="cprof" aria-label="Controller profile and MIDI Learn">
      <header className="cprof-head">
        <div className="cprof-id">
          <span className={`cprof-badge ${profile.verified ? 'on' : ''}`}>{profile.verified ? 'VERIFIED MAP' : profile.id === 'generic' ? 'LEARN ANY CONTROL' : 'BUILT-IN DEFAULT MAP'}</span>
          <b>{profile.name}</b>
          <small>
            {port ? `Active port: ${port}` : 'No MIDI port yet. Connect a controller; FREQ picks it up and remembers it.'}
            {activeInputs.length > 1 ? ` · ${activeInputs.length} ports open` : ''}
          </small>
        </div>
        <span className="cprof-decks">{profile.decks} decks · {profile.vendor}</span>
      </header>
      {activeInputs.length > 1 && (
        <label className="cprof-port-pick">
          <span className="cprof-label">ACTIVE CONTROLLER</span>
          <select className="input select" value={port} onChange={(event) => midi.selectPort(event.target.value)} aria-label="Active controller port">
            {activeInputs.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
      )}

      <div className="cprof-limits">
        <span className="cprof-label">THIS CONTROLLER</span>
        <ul>
          {profile.limits.map((line) => <li key={line}>{line}</li>)}
        </ul>
        <small className="cprof-source">{profile.source} · Encoder: {profile.encoderMode === 'twos' ? 'two’s complement' : 'signed centre 64'} · Pads: {profile.padChannels.length ? profile.padChannels.map((channel) => channel + 1).join(', ') : 'learn in Controls'} · Saved inputs: {midi.bindings.length} · Saved lights: {entries.length}</small>
      </div>

      <div className="cprof-learn">
        <div className="cprof-learn-top">
          <span className="cprof-label">LIGHT LEARN — OUTPUT LEDS</span>
          <span className="cprof-hint">Pick a light, press Learn, then press the button or move the LED control on the controller. Every light can be taught, including pad modes, loaded/queued and master meter.</span>
        </div>
        <div className="cprof-controls">
          {!selectedTarget.global && (
            <div className="cprof-deck-pick" role="group" aria-label="Deck for light learn">
              {DECKS.slice(0, profile.decks).map((item) => (
                <button key={item} type="button" className={deck === item ? 'on' : ''} onClick={() => setDeck(item)}>Deck {item}</button>
              ))}
            </div>
          )}
          <select className="input select" aria-label="Light to learn" value={target} onChange={(event) => setTarget(event.target.value)}>
            {LIGHT_TARGETS.map((item) => <option key={item.key} value={item.key}>{item.global ? `${item.label} (master)` : item.label}</option>)}
          </select>
          <button type="button" className={`btn btn-sm ${armedKey ? 'btn-go' : 'btn-primary'}`} onClick={learn} disabled={!port}>
            {armedKey ? 'Cancel light learn' : `Learn ${selectedTarget.global ? selectedTarget.label : `Deck ${deck} ${selectedTarget.label}`}`}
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
                <b>{midi.lightTargetLabel(key)}</b>
                <span>{binding.label ?? `0x${binding.status.toString(16).toUpperCase()} · ${binding.data1}`}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => midi.clearLight(port, key)}>Remove</button>
              </div>
            ))}
          </div>
        )}
        <div className="cprof-save">
          <input
            ref={nameRef}
            className="input"
            placeholder={`${profile.name} mapping`}
            aria-label="Mapping profile name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={!port}
            onClick={() => {
              midi.renameMapping(name || `${profile.name} mapping`);
              setStatus('Mapping profile name saved.');
            }}
          >
            Save name
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!port}
            onClick={exportMap}
          >
            Export mapping
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!port}
            onClick={() => fileRef.current?.click()}
          >
            Import mapping
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={(event) => {
              importFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn btn-sm"
            disabled={!port}
            onClick={() => {
              midi.clearAll();
              midi.clearLightProfile(port);
              setName('');
              setStatus('Started a blank mapping for this controller. Learn each control in MIDI Monitor, learn its light here, then Save name and Export mapping.');
            }}
          >
            New mapping
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!entries.length}
            onClick={() => { midi.clearLightProfile(port); setName(midi.lightProfileName(port)); }}
          >
            Clear custom lights
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!midi.bindings.length}
            onClick={() => { midi.clearAll(); setStatus('Custom input bindings cleared. Built-in profile stays active.'); }}
          >
            Clear custom inputs
          </button>
        </div>
        {status && <p className="cprof-status" role="status">{status}</p>}
      </div>
    </section>
  );
}
