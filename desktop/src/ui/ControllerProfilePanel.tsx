import React, { useEffect, useRef, useState } from 'react';
import {
  LIGHT_TARGETS,
  detectControllerProfile,
  type LightBinding,
} from '../../../shared/controllerProfiles.ts';
import type { UseMidi } from '../dj/midi';
import {
  CALIBRATION_KINDS,
  DEFAULT_CALIBRATION,
  clampCalibrationRange,
  formatCalibrationValue,
  type CalibrationKind,
  type CalibrationRange,
  type ControllerCalibration,
} from '../../../shared/controllerCalibration.ts';

type Props = {
  midi: UseMidi;
  port: string;
};

const DECKS = ['A', 'B', 'C', 'D'] as const;
const CAL_LABELS: Record<CalibrationKind, string> = { jog: 'Jog wheel', fader: 'Faders & pitch', knob: 'Knobs & filters' };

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
  const [calKind, setCalKind] = useState<CalibrationKind>('fader');
  const [calDraft, setCalDraft] = useState<ControllerCalibration>(() => midi.calibration(port));
  const [calSeen, setCalSeen] = useState<{ min: number; max: number } | null>(null);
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

  useEffect(() => {
    setCalDraft(midi.calibration(port));
    setCalSeen(null);
    midi.startCalibrationListen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [port, midi.lightVersion]);

  useEffect(() => {
    const live = midi.calLive;
    if (!live || live.kind !== calKind) return;
    setCalSeen((prev) => (prev ? { min: Math.min(prev.min, live.value), max: Math.max(prev.max, live.value) } : { min: live.value, max: live.value }));
  }, [midi.calLive, calKind]);

  const calRange = calDraft[calKind];
  const calLive = midi.calLive && midi.calLive.kind === calKind ? midi.calLive : null;
  const calListening = midi.calListening === calKind;
  const setCalRange = (patch: Partial<CalibrationRange>) => {
    setCalDraft((prev) => ({ ...prev, [calKind]: clampCalibrationRange({ ...prev[calKind], ...patch }, prev[calKind]) }));
  };
  const captureCal = (field: 'low' | 'high' | 'center') => {
    if (!calLive) {
      setStatus('Start listening and move the control before capturing a value.');
      return;
    }
    setCalDraft((prev) => ({ ...prev, [calKind]: clampCalibrationRange({ ...prev[calKind], [field]: calLive.value }, prev[calKind]) }));
  };
  const saveCal = () => {
    const saved = midi.saveCalibration(port, calDraft);
    setCalDraft(saved);
    midi.startCalibrationListen(null);
    setStatus(`Calibration saved with the ${profile.name} mapping profile.`);
  };
  const resetCal = () => {
    setCalDraft((prev) => ({ ...prev, [calKind]: { ...DEFAULT_CALIBRATION[calKind] } }));
    setCalSeen(null);
    midi.startCalibrationListen(null);
    setStatus(`${CAL_LABELS[calKind]} calibration reset. Press Save calibration to keep it.`);
  };
  const calMapped = calLive ? formatCalibrationValue(calKind, calLive.value, calRange) : '';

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

      <div className="cprof-learn cprof-calibration">
        <div className="cprof-learn-top">
          <span className="cprof-label">CONTROLLER CALIBRATION — JOG, FADERS, KNOBS</span>
          <span className="cprof-hint">Optional. Check the real range of a control, capture low / centre / high, then save it with this controller profile. Values are applied to the mapped controls and travel with Export mapping.</span>
        </div>
        <div className="cprof-controls">
          <div className="cprof-deck-pick" role="group" aria-label="Calibration control type">
            {CALIBRATION_KINDS.map((kind) => (
              <button
                key={kind}
                type="button"
                className={calKind === kind ? 'on' : ''}
                onClick={() => {
                  setCalKind(kind);
                  setCalSeen(null);
                  midi.startCalibrationListen(null);
                }}
              >
                {CAL_LABELS[kind]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={`btn btn-sm ${calListening ? 'btn-go' : 'btn-primary'}`}
            disabled={!port}
            onClick={() => {
              if (calListening) {
                midi.startCalibrationListen(null);
              } else {
                setCalSeen(null);
                midi.startCalibrationListen(calKind);
              }
            }}
          >
            {calListening ? 'Stop listening' : 'Listen to control'}
          </button>
        </div>
        {calListening && (
          <div className="cprof-armed" role="status">
            <i />
            Listening for {CAL_LABELS[calKind].toLowerCase()} MIDI. Move a control on the controller.
            {calLive && <b style={{ marginLeft: 4 }}>{calMapped}</b>}
          </div>
        )}
        <div className="cprof-cal-live" role="status">
          <b>{calLive ? calMapped : calListening ? 'Waiting for a MIDI move…' : 'Press Listen to control, then move a control to see raw and mapped values.'}</b>
          <span>
            {calSeen
              ? `Range check: sees ${calSeen.min} to ${calSeen.max} (span ${calSeen.max - calSeen.min})`
              : 'Range check: no movement seen yet'}
          </span>
        </div>
        <div className="cprof-cal-grid">
          <label>
            <span>Low <output>{calRange.low}</output></span>
            <input type="range" min={0} max={127} step={1} value={calRange.low} aria-label="Calibration low" onChange={(event) => setCalRange({ low: Number(event.target.value) })} />
          </label>
          <label>
            <span>High <output>{calRange.high}</output></span>
            <input type="range" min={0} max={127} step={1} value={calRange.high} aria-label="Calibration high" onChange={(event) => setCalRange({ high: Number(event.target.value) })} />
          </label>
          <label>
            <span>Centre <output>{calRange.center}</output></span>
            <input type="range" min={calRange.low} max={calRange.high} step={1} value={calRange.center} aria-label="Calibration centre" onChange={(event) => setCalRange({ center: Number(event.target.value) })} />
          </label>
          <label>
            <span>Deadzone <output>{calRange.deadzone}</output></span>
            <input type="range" min={0} max={16} step={1} value={calRange.deadzone} aria-label="Calibration deadzone" onChange={(event) => setCalRange({ deadzone: Number(event.target.value) })} />
          </label>
        </div>
        <div className="cprof-controls">
          <button type="button" className="btn btn-sm" disabled={!calLive} onClick={() => captureCal('low')}>Capture low{calLive ? ` (${calLive.value})` : ''}</button>
          <button type="button" className="btn btn-sm" disabled={!calLive} onClick={() => captureCal('high')}>Capture high{calLive ? ` (${calLive.value})` : ''}</button>
          <button type="button" className="btn btn-sm" disabled={!calLive} onClick={() => captureCal('center')}>Capture centre{calLive ? ` (${calLive.value})` : ''}</button>
          <label className="cprof-cal-check">
            <input type="checkbox" checked={calRange.invert} onChange={(event) => setCalRange({ invert: event.target.checked })} />
            Invert direction
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={!port} onClick={saveCal}>Save calibration</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetCal}>Reset {CAL_LABELS[calKind].toLowerCase()}</button>
        </div>
        <p className="cprof-hint">
          Values are clamped: low 0–127, high at least 2 steps above low, centre between low and high, deadzone 0–16 raw steps. The jog centre is normally 64. Saved per controller profile.
        </p>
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
