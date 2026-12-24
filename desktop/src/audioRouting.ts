/**
 * Audio output routing model. Pure functions only (no DOM, no React) so the
 * routing defaults, cue math and hot-plug fallback are testable in Node.
 *
 * Device ids come from Chromium's enumerateDevices() and are the ids accepted
 * by HTMLMediaElement.setSinkId() / AudioContext.setSinkId(). `''` is the
 * Windows system default output.
 */

export const ROUTE_AUTO = 'auto';
export const ROUTE_DEFAULT = 'default';
export const ROUTING_STORAGE_KEY = 'freq.audio.routing.v1';
export const ROUTING_EVENT = 'freq-audio-routing-changed';

export type WasapiMode = 'shared' | 'exclusive';
export type LatencyMode = 'low' | 'balanced' | 'stable';
export type BufferSize = 256 | 512 | 1024 | 2048;

export type AudioOutputDevice = {
  id: string;
  label: string;
  isDefault?: boolean;
  /** Name reported by Windows (PowerShell registry / PnP endpoint list). */
  nativeName?: string;
  /** Chromium listed it, so it can be chosen as a sink. */
  selectable?: boolean;
  controller?: string;
};

export type AudioRoutingSettings = {
  /** 'auto', 'default', or a Chromium audiooutput deviceId. */
  masterTarget: string;
  cueTarget: string;
  /** Last known labels, used in unplug / restore messages. */
  masterTargetName: string;
  cueTargetName: string;
  /** Cue mix: 0 = cue only, 1 = master only. */
  cueMix: number;
  /** Headphone / cue bus level (0..1.5). */
  cueLevel: number;
  splitCue: boolean;
  micToMaster: boolean;
  micToStream: boolean;
  micToCue: boolean;
  latencyMode: LatencyMode;
  bufferSize: BufferSize;
  wasapiMode: WasapiMode;
  /** Use the native WASAPI helper for 4-channel controller phones output when available. */
  nativeAudioEnabled: boolean;
  /** Master cue button: send master into the headphone/cue bus. */
  masterCue: boolean;
  /** Last non-controller output seen, used when a USB device disappears. */
  lastLaptopMasterId: string;
  lastLaptopMasterName: string;
  lastLaptopCueId: string;
  lastLaptopCueName: string;
};

export const DEFAULT_ROUTING_SETTINGS: AudioRoutingSettings = {
  masterTarget: ROUTE_AUTO,
  cueTarget: ROUTE_AUTO,
  masterTargetName: '',
  cueTargetName: '',
  cueMix: 0,
  cueLevel: 0.85,
  splitCue: false,
  micToMaster: true,
  micToStream: true,
  micToCue: false,
  // Sensible for a low-end laptop: stable latency hint, 512-sample request, WASAPI shared.
  latencyMode: 'balanced',
  bufferSize: 512,
  wasapiMode: 'shared',
  nativeAudioEnabled: true,
  masterCue: false,
  lastLaptopMasterId: '',
  lastLaptopMasterName: '',
  lastLaptopCueId: '',
  lastLaptopCueName: '',
};

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeRoutingSettings(raw: unknown): AudioRoutingSettings {
  const data = raw && typeof raw === 'object' ? (raw as Partial<AudioRoutingSettings>) : {};
  const bufferSize = [256, 512, 1024, 2048].includes(Number(data.bufferSize))
    ? (Number(data.bufferSize) as BufferSize)
    : DEFAULT_ROUTING_SETTINGS.bufferSize;
  const latencyMode: LatencyMode =
    data.latencyMode === 'low' || data.latencyMode === 'stable' || data.latencyMode === 'balanced'
      ? data.latencyMode
      : DEFAULT_ROUTING_SETTINGS.latencyMode;
  const wasapiMode: WasapiMode = data.wasapiMode === 'exclusive' ? 'exclusive' : 'shared';
  const text = (value: unknown, fallback: string) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : fallback;
  return {
    masterTarget: text(data.masterTarget, ROUTE_AUTO),
    cueTarget: text(data.cueTarget, ROUTE_AUTO),
    masterTargetName: text(data.masterTargetName, ''),
    cueTargetName: text(data.cueTargetName, ''),
    cueMix: clampNumber(data.cueMix, 0, 1, DEFAULT_ROUTING_SETTINGS.cueMix),
    cueLevel: clampNumber(data.cueLevel, 0, 1.5, DEFAULT_ROUTING_SETTINGS.cueLevel),
    splitCue: data.splitCue === true,
    micToMaster: data.micToMaster !== false,
    micToStream: data.micToStream !== false,
    micToCue: data.micToCue === true,
    latencyMode,
    bufferSize,
    wasapiMode,
    nativeAudioEnabled: data.nativeAudioEnabled !== false,
    masterCue: data.masterCue === true,
    lastLaptopMasterId: text(data.lastLaptopMasterId, ''),
    lastLaptopMasterName: text(data.lastLaptopMasterName, ''),
    lastLaptopCueId: text(data.lastLaptopCueId, ''),
    lastLaptopCueName: text(data.lastLaptopCueName, ''),
  };
}

/** Read saved routing settings. Safe in private mode and in Node tests. */
export function readRoutingSettings(): AudioRoutingSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_ROUTING_SETTINGS };
    const stored = localStorage.getItem(ROUTING_STORAGE_KEY);
    if (!stored) return { ...DEFAULT_ROUTING_SETTINGS };
    return normalizeRoutingSettings(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_ROUTING_SETTINGS };
  }
}

/* ------------------------------------------------------------------ controller sound cards */

export type SoundCardController = {
  id: string;
  name: string;
  /** Lowercase tokens that identify this controller in Windows output names. */
  tokens: string[];
};

const CONTROLLER_MODELS: { id: string; name: string; tokens: string[] }[] = [
  { id: 'ddj-1000', name: 'Pioneer DDJ-1000', tokens: ['ddj-1000', 'ddj 1000', 'ddj_1000', 'ddj1000'] },
  { id: 'ddj-rb', name: 'Pioneer DDJ-RB', tokens: ['ddj-rb', 'ddj rb', 'ddj_rb', 'ddjrb'] },
  { id: 'ddj-800', name: 'Pioneer DDJ-800', tokens: ['ddj-800', 'ddj 800', 'ddj_800', 'ddj800'] },
  { id: 'ddj-flx10', name: 'Pioneer DDJ-FLX10', tokens: ['ddj-flx10', 'ddj flx10', 'ddj_flx10'] },
  { id: 'ddj-flx6', name: 'Pioneer DDJ-FLX6', tokens: ['ddj-flx6', 'ddj flx6', 'ddj_flx6'] },
  { id: 'ddj-flx4', name: 'Pioneer DDJ-FLX4', tokens: ['ddj-flx4', 'ddj flx4', 'ddj_flx4'] },
  { id: 'ddj-400', name: 'Pioneer DDJ-400', tokens: ['ddj-400', 'ddj 400', 'ddj_400', 'ddj400'] },
  { id: 'ddj-sx', name: 'Pioneer DDJ-SX', tokens: ['ddj-sx', 'ddj sx', 'ddj_sx'] },
  { id: 'ddj-rx', name: 'Pioneer DDJ-RX', tokens: ['ddj-rx', 'ddj rx', 'ddj_rx'] },
  { id: 'ddj-sz', name: 'Pioneer DDJ-SZ', tokens: ['ddj-sz', 'ddj sz', 'ddj_sz'] },
  { id: 'ddj-rev7', name: 'Pioneer DDJ-REV7', tokens: ['ddj-rev7', 'ddj rev7', 'ddj_rev7'] },
];

/** Recognise a controller model from a MIDI port name, profile name or output label. */
export function controllerFromName(name: string | undefined | null): SoundCardController | null {
  const raw = (name || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  for (const model of CONTROLLER_MODELS) {
    if (model.tokens.some((token) => lower.includes(token))) return { ...model };
  }
  // Unknown DDJ / XDJ / CDJ model: keep its model token so its USB sound card can still be found.
  const match = /\b(ddj|xdj|cdj)[-_\s]?([a-z0-9]{1,8})\b/i.exec(raw);
  if (match) {
    const token = `${match[1]}-${match[2]}`.toLowerCase();
    return { id: token, name: raw.replace(/\s*(midi|audio|out|in|input|output)\s*/gi, ' ').trim() || raw, tokens: [token, token.replace('-', ' ')] };
  }
  return null;
}

/** True when an output label belongs to this controller's USB sound card. */
export function isControllerOutput(label: string, controller: SoundCardController | null): boolean {
  if (!controller) return false;
  const lower = (label || '').toLowerCase();
  return controller.tokens.some((token) => lower.includes(token));
}

/** Separate headphone / cue endpoint for a controller, when Windows exposes one. */
export function isControllerCueOutput(label: string, controller: SoundCardController | null): boolean {
  if (!isControllerOutput(label, controller)) return false;
  return /phone|headphone|cue|hp\b/i.test(label || '');
}

export function controllerOutputNotice(controller: SoundCardController, separator: boolean): string {
  if (separator) return '';
  if (controller.id === 'ddj-rb' || controller.id === 'ddj-1000') {
    return `${controller.name} USB audio has one stereo pair per Windows output. The controller PHONES jack uses USB channels 3/4, which Chromium cannot address directly. Plug headphones into the cue output shown here instead.`;
  }
  return `${controller.name} is detected, but Windows has no separate headphone output for it. Cue goes to the second output shown here.`;
}

/* ------------------------------------------------------------------ resolution */

export type RouteSource = 'auto' | 'manual' | 'default' | 'fallback' | 'native';

export type RouteResolution = {
  /** sink ids ('' = Windows system default). */
  masterId: string;
  cueId: string;
  masterLabel: string;
  cueLabel: string;
  masterSource: RouteSource;
  cueSource: RouteSource;
  controller: SoundCardController | null;
  controllerSoundCard: boolean;
  /** Present only while a wanted output is missing and a fallback is active. */
  fallback: { master?: string; cue?: string };
  masterFallbackName: string;
  cueFallbackName: string;
  outputsSeparate: boolean;
  notices: string[];
  status: string;
  /** Plain line when the controller PHONES jack is not available. */
  phoneReason?: string;
  /** True when master and cue go through the native multi-channel WASAPI helper. */
  native?: boolean;
};

export function outputLabel(id: string, devices: AudioOutputDevice[], kind: 'master' | 'cue'): string {
  const defaultDevice = devices.find((device) => device.isDefault) ?? null;
  if (!id) {
    return defaultDevice && defaultDevice.label
      ? `System default · ${defaultDevice.label}`
      : 'System default';
  }
  const found = devices.find((device) => device.id === id);
  if (found) return found.label || (kind === 'master' ? 'Master output' : 'Cue output');
  return kind === 'master' ? 'Master output' : 'Cue output';
}

function laptopFallbackId(
  devices: AudioOutputDevice[],
  controller: SoundCardController | null,
  savedId: string,
  excludeId = '',
): string {
  const isLaptop = (device: AudioOutputDevice) => !isControllerOutput(device.label, controller) && device.id !== excludeId;
  if (savedId) {
    const saved = devices.find((device) => device.id === savedId);
    if (saved && isLaptop(saved)) return saved.id;
  }
  const defaultDevice = devices.find((device) => device.isDefault);
  if (defaultDevice && isLaptop(defaultDevice)) return defaultDevice.id;
  const other = devices.find(isLaptop);
  if (other) return other.id;
  // Fall through to the system default. The caller labels it from the live default device.
  return '';
}

function emptyResolution(controller: SoundCardController | null): RouteResolution {
  return {
    masterId: '',
    cueId: '',
    masterLabel: 'System default',
    cueLabel: 'System default',
    masterSource: 'default',
    cueSource: 'default',
    controller,
    controllerSoundCard: false,
    fallback: {},
    masterFallbackName: '',
    cueFallbackName: '',
    outputsSeparate: false,
    notices: [],
    status: '',
  };
}

/**
 * Resolve what master and cue devices should be right now.
 *
 * - Auto: controller sound card detected -> master = controller main output,
 *   cue = controller headphone endpoint if Windows shows one, else the laptop /
 *   second output. No controller -> system default for both.
 * - Explicit device missing -> fall back to the last laptop output (or system
 *   default) and report it in `fallback`. When the device comes back the same
 *   call returns the original device again (restore).
 */
export function resolveRoutes(
  settingsInput: Partial<AudioRoutingSettings> | AudioRoutingSettings,
  devicesInput: AudioOutputDevice[],
  controllerName?: string,
  nativeOutputNames: string[] = [],
): RouteResolution {
  const settings = normalizeRoutingSettings(settingsInput);
  const devices = (devicesInput || []).filter((device) => device && typeof device.id === 'string');
  const deviceByName = (name: string) => devices.find((device) => device.label === name || device.nativeName === name);

  // Controller identity: explicit port/profile name first, then controller-like output labels.
  let controller = controllerFromName(controllerName);
  if (!controller) {
    for (const name of [...nativeOutputNames, ...devices.map((device) => device.label)]) {
      controller = controllerFromName(name);
      if (controller) break;
    }
  }
  const controllerDevice = controller
    ? devices.find((device) => isControllerOutput(device.label, controller))
    : undefined;
  const controllerInNative = controller
    ? nativeOutputNames.some((name) => isControllerOutput(name, controller)) ||
      devices.some((device) => device.nativeName && isControllerOutput(device.nativeName, controller))
    : false;
  const controllerSoundCard = Boolean(controller && (controllerDevice || controllerInNative));

  const resolution = emptyResolution(controller);
  resolution.controllerSoundCard = controllerSoundCard;
  const defaultDevice = devices.find((device) => device.isDefault) ?? null;

  // Auto pair for a detected controller.
  let autoMasterId = '';
  let autoCueId = '';
  let autoCueHasControllerPhones = false;
  if (controller && controllerDevice) {
    const main = devices.find(
      (device) => isControllerOutput(device.label, controller) && !isControllerCueOutput(device.label, controller),
    ) ?? controllerDevice;
    autoMasterId = main.id;
    const phones = devices.find(
      (device) => isControllerCueOutput(device.label, controller) && device.id !== main.id,
    );
    if (phones) {
      autoCueId = phones.id;
      autoCueHasControllerPhones = true;
    } else {
      autoCueId = laptopFallbackId(devices, controller, settings.lastLaptopCueId, main.id);
    }
  }

  const resolveOne = (kind: 'master' | 'cue', target: string): {
    id: string;
    source: RouteSource;
    missingName: string;
  } => {
    if (target === ROUTE_AUTO) {
      if (controller && controllerDevice && controllerSoundCard) {
        return { id: kind === 'master' ? autoMasterId : autoCueId, source: 'auto', missingName: '' };
      }
      return { id: '', source: 'auto', missingName: '' };
    }
    if (target === ROUTE_DEFAULT || target === '') {
      return { id: '', source: 'default', missingName: '' };
    }
    const device = devices.find((item) => item.id === target);
    if (device) return { id: device.id, source: 'manual', missingName: '' };
    // The chosen device is gone (USB unplugged, driver restarted). Fall back to laptop.
    const savedLaptop = kind === 'master' ? settings.lastLaptopMasterId : settings.lastLaptopCueId;
    const otherId = kind === 'master' ? settings.cueTarget : settings.masterTarget;
    void otherId;
    const fallbackId = laptopFallbackId(devices, controller, savedLaptop);
    const wantedName =
      (kind === 'master' ? settings.masterTargetName : settings.cueTargetName) ||
      (controller && controller.tokens.some((token) => target.toLowerCase().includes(token))
        ? `${controller.name} sound card`
        : 'Selected output');
    return { id: fallbackId, source: 'fallback', missingName: wantedName || (kind === 'master' ? 'Master output' : 'Cue output') };
  };

  const master = resolveOne('master', settings.masterTarget);
  const cue = resolveOne('cue', settings.cueTarget);

  // If cue auto fell back to the same device as master because no second output exists, keep it as-is
  // and tell the user plainly.
  resolution.masterId = master.id;
  resolution.cueId = cue.id;
  resolution.masterSource = master.source;
  resolution.cueSource = cue.source;
  resolution.masterLabel = outputLabel(master.id, devices, 'master');
  resolution.cueLabel = outputLabel(cue.id, devices, 'cue');
  resolution.masterFallbackName = master.missingName;
  resolution.cueFallbackName = cue.missingName;
  if (master.source === 'fallback') resolution.fallback.master = master.missingName;
  if (cue.source === 'fallback') resolution.fallback.cue = cue.missingName;
  resolution.outputsSeparate = resolution.masterId !== resolution.cueId;

  // Plain notices for controller auto routing.
  if (controller && controllerSoundCard && settings.masterTarget === ROUTE_AUTO && settings.cueTarget === ROUTE_AUTO) {
    if (autoCueHasControllerPhones) {
      resolution.notices.push(
        `${controller.name} sound card found. Master goes to ${resolution.masterLabel}. Cue goes to the controller headphone output (${resolution.cueLabel}).`,
      );
    } else if (controllerDevice) {
      resolution.notices.push(
        `Controller sound card found. Master goes to ${resolution.masterLabel}.`,
      );
      if (autoCueId && autoCueId !== autoMasterId) {
        resolution.notices.push(
          `Cue goes to ${resolution.cueLabel}. ${controllerOutputNotice(controller, false)}`,
        );
      } else {
        resolution.notices.push(controllerOutputNotice(controller, false));
      }
    }
  }
  if (controller && controllerSoundCard && !controllerDevice) {
    const nativeSeen = nativeOutputNames.find((name) => isControllerOutput(name, controller));
    if (nativeSeen) {
      resolution.notices.push(
        `Windows sees ${nativeSeen}, but the app's audio output list does not expose it yet. Master and cue stay on ${resolution.masterLabel}.`,
      );
    }
  }
  if (settings.cueTarget === settings.masterTarget && settings.cueTarget !== ROUTE_AUTO && resolution.outputsSeparate === false && !resolution.fallback.master && !resolution.fallback.cue) {
    // Not an error; just make sure the UI can explain cue monitoring when both share one device.
  }
  if (resolution.outputsSeparate === false && resolution.cueSource !== 'fallback' && resolution.masterSource !== 'fallback') {
    resolution.notices.push('Master and cue use the same output. Plug in a second output (laptop headphone jack or USB headphone adapter) to cue privately.');
  }

  // Status line.
  if (resolution.fallback.master || resolution.fallback.cue) {
    const parts: string[] = [];
    if (resolution.fallback.master) {
      parts.push(`Master moved to ${resolution.masterLabel}.`);
    }
    if (resolution.fallback.cue) {
      parts.push(`Cue moved to ${resolution.cueLabel}.`);
    }
    resolution.status = `${resolution.fallback.master || resolution.fallback.cue} was unplugged. ${parts.join(' ')} The show keeps running. Plug it back in and FREQ switches back.`.trim();
  } else if (resolution.notices.length) {
    resolution.status = resolution.notices[0];
  } else if (controllerSoundCard) {
    resolution.status = `Master: ${resolution.masterLabel}. Cue: ${resolution.cueLabel}.`;
  } else {
    resolution.status = `Master: ${resolution.masterLabel}. Cue: ${resolution.cueLabel}.`;
  }
  void deviceByName;
  return resolution;
}

/* ------------------------------------------------------------------ cue math */

export type CueMixGains = {
  /** Cue bus gain in the normal (blended) mode. */
  cue: number;
  /** Master bus gain in the normal (blended) mode. */
  master: number;
  /** Channel map when split cue is on: cue left, master right. */
  split: { left: 'cue'; right: 'master' } | null;
};

/**
 * Cue mix law.
 * - Normal: equal-power blend, 0 = cue only, 0.5 = -3 dB both, 1 = master only.
 * - Split: cue -> left channel, master -> right channel (full level on each).
 */
export function cueMixGains(mixInput: number, splitCue: boolean): CueMixGains {
  if (splitCue) {
    return { cue: 1, master: 1, split: { left: 'cue', right: 'master' } };
  }
  const mix = clampNumber(mixInput, 0, 1, 0);
  const angle = (mix * Math.PI) / 2;
  return {
    cue: Math.cos(angle),
    master: Math.sin(angle),
    split: null,
  };
}

/**
 * What feeds the broadcast (stream) and cue buses.
 * The cue bus is never an input of the broadcast bus, so PFL/cue can never
 * bleed into the stream. The mic is routed independently by choice.
 */
export function broadcastInputs(settings: Pick<AudioRoutingSettings, 'micToStream'>): string[] {
  return settings.micToStream ? ['decks', 'callers', 'fx', 'samples', 'mic'] : ['decks', 'callers', 'fx', 'samples'];
}

export function cueInputs(settings: Pick<AudioRoutingSettings, 'micToCue'>): string[] {
  return settings.micToCue ? ['pfl-decks', 'mic'] : ['pfl-decks'];
}

/* ------------------------------------------------------------------ latency / WASAPI */

export type AudioCapabilities = {
  /** Chromium exposes AudioContext.setSinkId and element.setSinkId. */
  sinkSelection: boolean;
  /** AudioContext.setSinkId is available (Chrome 110+). */
  contextSinkSelection: boolean;
  /** Web Audio has no WASAPI exclusive mode; native backend would be required. */
  wasapiExclusive: boolean;
};

export const DEFAULT_AUDIO_CAPABILITIES: AudioCapabilities = {
  sinkSelection: true,
  contextSinkSelection: true,
  wasapiExclusive: false,
};

export function effectiveWasapiMode(
  requested: WasapiMode,
  capabilities: Pick<AudioCapabilities, 'wasapiExclusive'> = DEFAULT_AUDIO_CAPABILITIES,
): { requested: WasapiMode; effective: WasapiMode; note: string } {
  if (requested === 'exclusive' && !capabilities.wasapiExclusive) {
    return {
      requested,
      effective: 'shared',
      note: 'WASAPI exclusive mode is not available in this build. FREQ uses WASAPI shared mode so sound keeps playing.',
    };
  }
  return { requested, effective: requested, note: '' };
}

/** AudioContext latencyHint from the routing settings. */
export function latencyHintFor(settings: Pick<AudioRoutingSettings, 'latencyMode' | 'bufferSize'>): AudioContextLatencyCategory | number {
  if (settings.latencyMode === 'low') return 'interactive';
  if (settings.latencyMode === 'stable') return 'playback';
  // Balanced: ask for a small stable buffer (seconds). Web Audio rounds this up per platform.
  return Math.max(0.005, settings.bufferSize / 48000);
}

export function latencyLabel(settings: Pick<AudioRoutingSettings, 'latencyMode' | 'bufferSize'>): string {
  const mode = settings.latencyMode === 'low' ? 'Low latency' : settings.latencyMode === 'stable' ? 'Stable (low-end laptop)' : 'Balanced';
  return `${mode} · ${settings.bufferSize} samples`;
}

/* ------------------------------------------------------------------ UI helpers */

export function routingOptions(devices: AudioOutputDevice[]): {
  value: string;
  label: string;
  selectable: boolean;
}[] {
  const options: { value: string; label: string; selectable: boolean }[] = [
    { value: ROUTE_AUTO, label: 'Automatic (controller sound card when plugged in)', selectable: true },
    { value: ROUTE_DEFAULT, label: 'Windows default output', selectable: true },
  ];
  for (const device of devices) {
    const extra = device.isDefault ? ' · default' : '';
    options.push({
      value: device.id,
      label: `${device.label || 'Output'}${extra}`,
      selectable: device.selectable !== false || !device.id.startsWith('native:'),
    });
  }
  return options;
}

export function optionLabelFor(target: string, options: { value: string; label: string }[]): string {
  const found = options.find((option) => option.value === target);
  if (found) return found.label;
  if (target === ROUTE_AUTO) return 'Automatic';
  if (target === ROUTE_DEFAULT || !target) return 'Windows default output';
  return target;
}
