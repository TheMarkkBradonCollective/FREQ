import React from 'react';
import { ROUTE_AUTO, ROUTE_DEFAULT, optionLabelFor, routingOptions, type AudioRoutingSettings, type BufferSize, type LatencyMode, type WasapiMode } from '../audioRouting';
import {
  refreshAudioOutputs,
  resetAudioRouting,
  setAudioLatency,
  setCueLevel,
  setCueMix,
  setMicRouting,
  setRouteTarget,
  setSplitCue,
  setWasapiMode,
  useAudioRouting,
} from '../audioRoutingStore';
import { Switch } from './Dock';

function withMissingOption(
  options: { value: string; label: string; selectable: boolean }[],
  target: string,
  fallbackName: string,
) {
  if (options.some((option) => option.value === target)) return options;
  return [
    ...options,
    {
      value: target,
      label: `${fallbackName || 'Selected output'} (not connected)`,
      selectable: true,
    },
  ];
}

/**
 * Audio output routing panel. Shown in Settings → Audio output and in the DJ
 * mixer's Output drawer so both places use one saved state.
 */
export function AudioRoutingPanel({ compact = false }: { compact?: boolean }) {
  const state = useAudioRouting();
  const { settings, outputs, resolution, wasapi, latency, message, messageTone } = state;
  const baseOptions = routingOptions(outputs);
  const masterOptions = withMissingOption(baseOptions, settings.masterTarget, resolution?.masterFallbackName || settings.masterTargetName);
  const cueOptions = withMissingOption(baseOptions, settings.cueTarget, resolution?.cueFallbackName || settings.cueTargetName);
  const controllerLine = resolution?.controller
    ? `${resolution.controller.name}${resolution.controllerSoundCard ? ' · sound card found' : ' · no sound card seen yet'}`
    : state.controllerPort
      ? `${state.controllerPort} · no controller sound card in the output list`
      : 'No controller MIDI yet';
  const status = resolution?.status || 'Choose outputs below. Automatic uses the controller sound card when it is plugged in.';
  const notice = resolution?.notices.find((line) => line !== resolution.status);
  const selectedOutputs = resolution
    ? `Master: ${resolution.masterLabel} · Cue: ${resolution.cueLabel}`
    : 'Master and cue are not set yet.';

  return (
    <div className={`arouting ${compact ? 'arouting-compact' : ''}`}>
      <div className="arouting-statusline" role="status">
        <b>{controllerLine}</b>
        <span>{selectedOutputs}</span>
      </div>

      {message && (
        <p className={`arouting-msg ${messageTone === 'warn' ? 'warn' : 'ok'}`} role="alert">
          {message}
        </p>
      )}
      {!message && <p className="arouting-msg">{status}</p>}
      {notice && !message && <p className="hint">{notice}</p>}

      <div className="arouting-grid">
        <label className="arouting-field">
          <span>Master output</span>
          <select
            className="input select"
            aria-label="Master output"
            value={settings.masterTarget}
            onChange={(event) => setRouteTarget('master', event.target.value)}
          >
            {masterOptions.map((option) => (
              <option key={option.value} value={option.value} disabled={!option.selectable}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="arouting-field">
          <span>Headphone / cue output</span>
          <select
            className="input select"
            aria-label="Headphone cue output"
            value={settings.cueTarget}
            onChange={(event) => setRouteTarget('cue', event.target.value)}
          >
            {cueOptions.map((option) => (
              <option key={option.value} value={option.value} disabled={!option.selectable}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="arouting-row">
        <Switch
          checked={settings.splitCue}
          onChange={setSplitCue}
          label="Split cue (cue left, master right)"
        />
        <span className="arouting-value">{settings.splitCue ? 'LEFT cue · RIGHT master' : 'Stereo cue blend'}</span>
      </div>

      <div className="arouting-grid">
        <label className="arouting-field">
          <span>
            Cue mix <b>{Math.round(settings.cueMix * 100)}%</b> <small>{settings.splitCue ? 'blend off in split' : settings.cueMix <= 0.01 ? 'cue only' : settings.cueMix >= 0.99 ? 'master only' : 'cue ↔ master'}</small>
          </span>
          <input
            className="hslider"
            type="range"
            min={0}
            max={1}
            step={0.01}
            aria-label="Cue mix"
            value={settings.cueMix}
            disabled={settings.splitCue}
            onChange={(event) => setCueMix(Number(event.target.value))}
          />
        </label>
        <label className="arouting-field">
          <span>
            Cue level <b>{Math.round(settings.cueLevel * 100)}%</b>
          </span>
          <input
            className="hslider"
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            aria-label="Cue level"
            value={settings.cueLevel}
            onChange={(event) => setCueLevel(Number(event.target.value))}
          />
        </label>
      </div>
      <p className="hint">PFL buttons on each deck send that channel to the cue bus. Cue mix blends the cue bus with master on the headphone output. Cue never goes into the broadcast.</p>

      <div className="arouting-mic">
        <div className="arouting-section-title">Microphone routing <small>mic level stays on the mixer MIC fader and controller MIC knob</small></div>
        <div className="arouting-toggles">
          <Switch checked={settings.micToMaster} onChange={(on) => setMicRouting({ micToMaster: on })} label="Mic to master and recording" />
          <Switch checked={settings.micToStream} onChange={(on) => setMicRouting({ micToStream: on })} label="Mic to stream (broadcast)" />
          <Switch checked={settings.micToCue} onChange={(on) => setMicRouting({ micToCue: on })} label="Mic to cue / headphones" />
        </div>
        <p className="hint">Each mic keeps its own level. Turn stream off to keep the mic on the room speakers only; cue never feeds the stream.</p>
      </div>

      <div className="arouting-grid arouting-grid-3">
        <label className="arouting-field">
          <span>Latency mode</span>
          <select
            className="input select"
            aria-label="Latency mode"
            value={settings.latencyMode}
            onChange={(event) => setAudioLatency({ latencyMode: event.target.value as LatencyMode })}
          >
            <option value="low">Low latency</option>
            <option value="balanced">Balanced (default)</option>
            <option value="stable">Stable (low-end laptop)</option>
          </select>
        </label>
        <label className="arouting-field">
          <span>Buffer size</span>
          <select
            className="input select"
            aria-label="Buffer size"
            value={settings.bufferSize}
            onChange={(event) => setAudioLatency({ bufferSize: Number(event.target.value) as BufferSize })}
          >
            {[256, 512, 1024, 2048].map((size) => (
              <option key={size} value={size}>{size} samples</option>
            ))}
          </select>
        </label>
        <label className="arouting-field">
          <span>WASAPI mode</span>
          <select
            className="input select"
            aria-label="WASAPI mode"
            value={settings.wasapiMode}
            onChange={(event) => setWasapiMode(event.target.value as WasapiMode)}
          >
            <option value="shared">Shared (works with all outputs)</option>
            <option value="exclusive">Exclusive (where the device allows it)</option>
          </select>
        </label>
      </div>
      <p className="hint">
        Latency and buffer are requested when Studio starts; the phone-safe default is Balanced · 512 samples on WASAPI shared, which suits a low-end laptop.
        {wasapi.note ? ` ${wasapi.note}` : ' Current engine: WASAPI shared.'}
        {latency.sampleRate > 0 && (
          <>
            {' '}Audio engine: {latency.sampleRate} Hz
            {latency.baseLatency > 0 ? ` · base ${Math.round(latency.baseLatency * 1000)} ms` : ''}
            {latency.outputLatency > 0 ? ` · output ${Math.round(latency.outputLatency * 1000)} ms` : ''}.
          </>
        )}
      </p>
      {settings.wasapiMode === 'exclusive' && wasapi.requested === 'exclusive' && wasapi.effective !== 'exclusive' && (
        <p className="arouting-msg warn">Exclusive mode is not supported by this audio engine, so shared mode stays on and your sound keeps playing.</p>
      )}

      <div className="arouting-actions">
        <button type="button" className="btn btn-sm" onClick={() => void refreshAudioOutputs(true)}>Refresh output list</button>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => resetAudioRouting()}>Reset to automatic</button>
        <span className="hint">
          {settings.masterTarget === ROUTE_AUTO || settings.cueTarget === ROUTE_AUTO
            ? `Automatic: ${optionLabelFor(ROUTE_AUTO, masterOptions)}`
            : settings.cueTarget === ROUTE_DEFAULT
              ? 'Windows default selected'
              : ''}
        </span>
      </div>
    </div>
  );
}
