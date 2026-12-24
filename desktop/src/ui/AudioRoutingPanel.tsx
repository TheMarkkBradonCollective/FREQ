import React from 'react';
import { ROUTE_AUTO, ROUTE_DEFAULT, optionLabelFor, routingOptions, type BufferSize, type LatencyMode, type WasapiMode } from '../audioRouting';
import {
  refreshAudioOutputs,
  resetAudioRouting,
  setAudioLatency,
  setCueLevel,
  setCueMix,
  setMasterCue,
  setMicRouting,
  setNativeAudioEnabled,
  setRouteTarget,
  setSplitCue,
  setWasapiMode,
  testTone,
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
 * mixer's Output drawer so both places use one saved state. Automatic uses the
 * native 4-channel WASAPI helper for the controller PHONES jack when Windows
 * exposes 4 channels; otherwise it falls back to the 1.4.17 stereo path.
 */
export function AudioRoutingPanel({ compact = false }: { compact?: boolean }) {
  const state = useAudioRouting();
  const { settings, outputs, resolution, wasapi, latency, message, messageTone, nativeStatus, nativePlan, nativeBackend } = state;
  const baseOptions = routingOptions(outputs);
  const masterOptions = withMissingOption(baseOptions, settings.masterTarget, resolution?.masterFallbackName || settings.masterTargetName);
  const cueOptions = withMissingOption(baseOptions, settings.cueTarget, resolution?.cueFallbackName || settings.cueTargetName);
  const nativeOn = Boolean(resolution?.native);
  const phoneReason = resolution?.phoneReason || '';
  const controllerLine = nativeOn
    ? `${resolution?.controller?.name || 'Controller'} · PHONES jack · native WASAPI ${nativeStatus.mode || settings.wasapiMode}`
    : resolution?.controller
      ? `${resolution.controller.name}${resolution.controllerSoundCard ? ' · sound card found' : ' · no sound card seen yet'}`
      : state.controllerPort
        ? `${state.controllerPort} · no controller sound card in the output list`
        : 'No controller MIDI yet';
  const status = resolution?.status || 'Choose outputs below. Automatic uses the controller sound card when it is plugged in.';
  const notice = resolution?.notices.find((line) => line !== resolution.status && line !== phoneReason);
  const selectedOutputs = resolution
    ? `Master: ${resolution.masterLabel} · Cue: ${resolution.cueLabel}`
    : 'Master and cue are not set yet.';
  const phoneLine = phoneReason && !(message && message.includes(phoneReason)) ? phoneReason : '';
  const nativeDevice = nativePlan?.device;
  const nativeChannels = nativePlan?.mapping;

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
      {phoneLine && (
        <p className="arouting-msg warn" role="status">
          {phoneLine}
        </p>
      )}
      {!message && !phoneLine && <p className="arouting-msg">{status}</p>}
      {notice && !message && !phoneLine && <p className="hint">{notice}</p>}

      {nativeOn && (
        <p className="arouting-msg ok" role="status">
          {nativeDevice ? `${nativeDevice.name} · ` : ''}
          WASAPI {nativeStatus.mode || settings.wasapiMode} · master channels {nativeChannels ? `${nativeChannels.master[0] + 1}/${nativeChannels.master[1] + 1}` : '1/2'} · cue channels {nativeChannels ? `${nativeChannels.cue[0] + 1}/${nativeChannels.cue[1] + 1}` : '3/4'} · {nativeStatus.bufferFrames || settings.bufferSize} frames.
          {nativeStatus.note ? ` ${nativeStatus.note}` : ''} The stereo Web Audio outputs stay muted while the controller PHONES jack is active; stream, recording and the stereo fallback are unchanged.
        </p>
      )}

      <div className="arouting-row">
        <Switch
          checked={settings.nativeAudioEnabled}
          onChange={setNativeAudioEnabled}
          label="Use controller PHONES jack (native 4-channel WASAPI)"
        />
        <span className="arouting-value">{nativeOn ? `NATIVE · ${nativeStatus.mode || settings.wasapiMode}` : 'STEREO FALLBACK'}</span>
      </div>
      {!nativeOn && resolution?.controller && settings.nativeAudioEnabled && nativeBackend.available === false && !phoneReason && (
        <p className="arouting-msg warn" role="status">
          Controller PHONES jack not available: {nativeBackend.reason || 'native multi-channel output is not ready.'}
        </p>
      )}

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
      <p className="hint">
        Automatic routes the controller sound card to master and the controller PHONES jack to cue when the native 4-channel WASAPI helper can open it. If you pick a manual output, Studio uses the stereo path for that pick.
      </p>

      <div className="arouting-row">
        <Switch
          checked={settings.splitCue}
          onChange={setSplitCue}
          label="Split cue (cue left, master right)"
        />
        <span className="arouting-value">{settings.splitCue ? 'LEFT cue · RIGHT master' : 'Stereo cue blend'}</span>
      </div>
      <div className="arouting-row">
        <Switch
          checked={settings.masterCue}
          onChange={setMasterCue}
          label="Master cue (send master into headphones)"
        />
        <span className="arouting-value">{settings.masterCue ? 'MASTER in cue bus' : 'Master cue off'}</span>
      </div>

      <div className="arouting-grid">
        <label className="arouting-field">
          <span>
            Cue mix <b>{Math.round(settings.cueMix * 100)}%</b> <small>{settings.splitCue ? 'split cue active' : settings.cueMix <= 0.01 ? 'cue only' : settings.cueMix >= 0.99 ? 'master only' : 'cue ↔ master'}</small>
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
      <p className="hint">PFL buttons on each deck send that channel to the cue bus. Cue mix blends cue with master on the headphone output. Master cue adds the master bus to headphones without changing the cue mix knob. Cue never goes into the broadcast.</p>

      <div className="arouting-actions">
        <button type="button" className="btn btn-sm" disabled={!state.bound} onClick={() => testTone('master')}>Test master</button>
        <button type="button" className="btn btn-sm" disabled={!state.bound} onClick={() => testTone('cue')}>Test cue</button>
        <span className="hint">Plays a short tone only on that output: 440 Hz master, 880 Hz cue. The tone never goes into the stream or a recording.</span>
      </div>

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
            <option value="exclusive">Exclusive (native phones path, where allowed)</option>
          </select>
        </label>
      </div>
      <p className="hint">
        The native controller PHONES path uses the WASAPI mode above and the buffer size above (default Balanced · 512 samples for a low-end laptop). The stereo Web Audio fallback always uses Windows shared mode.
        {nativeOn
          ? ` Active native output: WASAPI ${nativeStatus.mode || settings.wasapiMode}.${nativeStatus.note ? ` ${nativeStatus.note}` : ''}`
          : wasapi.note
            ? ` ${wasapi.note}`
            : ''}
        {latency.sampleRate > 0 && (
          <>
            {' '}Web Audio engine: {latency.sampleRate} Hz
            {latency.baseLatency > 0 ? ` · base ${Math.round(latency.baseLatency * 1000)} ms` : ''}
            {latency.outputLatency > 0 ? ` · output ${Math.round(latency.outputLatency * 1000)} ms` : ''}.
          </>
        )}
      </p>
      {settings.wasapiMode === 'exclusive' && !nativeOn && (
        <p className="hint">
          WASAPI exclusive is used only by the native controller PHONES path. While that path is not active, the stereo fallback stays in Windows shared mode so sound keeps playing.
        </p>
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
