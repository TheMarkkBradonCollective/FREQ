/**
 * Native multi-channel WASAPI routing model (pure, no Electron or DOM).
 *
 * A controller such as the Pioneer DDJ-RB or DDJ-1000 exposes one USB sound
 * card with two stereo pairs: channels 1/2 go to the main outputs and channels
 * 3/4 go to the PHONES jack. Chromium can only pick a stereo endpoint, so the
 * tiny native helper (native/freq-wasapi.exe) opens the device directly with
 * WASAPI and takes four interleaved float channels from Studio:
 *   packet frame = [master L, master R, cue L, cue R]
 * The helper writes master to the master channel pair and cue to the cue pair.
 *
 * This module decides whether that native path can run and what happens when
 * it cannot. It keeps the 1.4.17 stereo path as the fallback.
 */
import {
  ROUTE_AUTO,
  isControllerCueOutput,
  isControllerOutput,
  normalizeRoutingSettings,
  resolveRoutes,
  type AudioOutputDevice,
  type AudioRoutingSettings,
  type RouteResolution,
  type SoundCardController,
  type WasapiMode,
} from './audioRouting.ts';
import {
  parseNativeHelperLine,
  parseNativeListOutput,
  type NativeAudioBackend,
  type NativeAudioDeviceInfo,
  type NativeAudioRequest,
} from '../../shared/nativeAudioProtocol.ts';

export type { NativeAudioBackend, NativeAudioDeviceInfo, NativeAudioRequest } from '../../shared/nativeAudioProtocol.ts';
export { parseNativeHelperLine, parseNativeListOutput } from '../../shared/nativeAudioProtocol.ts';

export type NativeChannelMap = {
  master: [number, number];
  cue: [number, number];
  /** Zero-based output channel count used by the helper packet (4 = L,R,CueL,CueR). */
  channels: 4;
};

export type NativeRoutePlan = {
  active: boolean;
  controller: SoundCardController | null;
  device: NativeAudioDeviceInfo | null;
  mapping: NativeChannelMap | null;
  /** Plain reason the phones jack is not available (empty when native is active or no controller). */
  reason: string;
  /** Reason is only a note (feature switched off / manual selection), not a hardware failure. */
  optional?: boolean;
};

/** The DDJ-RB and DDJ-1000 both put master on 1/2 and headphones on 3/4. */
export const DEFAULT_NATIVE_CHANNEL_MAP: NativeChannelMap = {
  master: [0, 1],
  cue: [2, 3],
  channels: 4,
};

export function controllerModelId(name: string | undefined | null): string {
  const lower = (name || '').toLowerCase();
  if (lower.includes('ddj-1000') || lower.includes('ddj 1000') || lower.includes('ddj1000')) return 'ddj-1000';
  if (lower.includes('ddj-rb') || lower.includes('ddj rb') || lower.includes('ddjrb')) return 'ddj-rb';
  return '';
}

/** Map device channels to master/cue pairs. Returns null when the device has fewer than 4 channels. */
export function channelMapForDevice(
  device: NativeAudioDeviceInfo,
  wasapiMode: WasapiMode = 'shared',
  controller?: SoundCardController | null,
): NativeChannelMap | null {
  void controller;
  const channels = wasapiMode === 'exclusive'
    ? Math.max(Number(device.channels) || 0, Number(device.exclusiveChannels) || 0)
    : Number(device.channels) || 0;
  if (channels < 4) return null;
  return {
    master: [DEFAULT_NATIVE_CHANNEL_MAP.master[0], DEFAULT_NATIVE_CHANNEL_MAP.master[1]],
    cue: [DEFAULT_NATIVE_CHANNEL_MAP.cue[0], DEFAULT_NATIVE_CHANNEL_MAP.cue[1]],
    channels: 4,
  };
}

/** Plain guidance when Windows gives fewer than 4 channels for a controller. */
export function channelShortageReason(
  controller: SoundCardController | null,
  device: NativeAudioDeviceInfo,
  wasapiMode: WasapiMode,
): string {
  const model = controllerModelId(controller?.name || device.name);
  const seen = Math.max(Number(device.channels) || 0, wasapiMode === 'exclusive' ? Number(device.exclusiveChannels) || 0 : 0);
  const head = `Windows reports ${seen || 'only 2'} channel${seen === 1 ? '' : 's'} for ${device.name || 'the controller sound card'}. The controller PHONES jack uses channels 3/4 (main is 1/2).`;
  if (model === 'ddj-rb') {
    return `${head} Install the Pioneer DDJ-RB driver (it provides the 4-channel USB audio path), then press Refresh. If the driver lists 4 channels only in exclusive mode, set WASAPI mode to Exclusive.`;
  }
  if (model === 'ddj-1000') {
    return `${head} Install the Pioneer DDJ-1000 driver and check that Windows exposes the 4-channel DDJ-1000 audio endpoint, then press Refresh. If the driver lists 4 channels only in exclusive mode, set WASAPI mode to Exclusive.`;
  }
  return `${head} Install the controller driver so Windows exposes 4 channels, or select WASAPI Exclusive if the driver allows 4-channel exclusive output, then press Refresh.`;
}

/** True when a native render endpoint belongs to this controller model. */
export function isControllerNativeDevice(device: NativeAudioDeviceInfo, controller: SoundCardController | null): boolean {
  if (!controller) return false;
  return isControllerOutput(device.name, controller) || isControllerOutput(device.id, controller);
}

function chooseControllerDevice(
  controller: SoundCardController,
  devices: NativeAudioDeviceInfo[],
): NativeAudioDeviceInfo | null {
  const matches = devices.filter((device) => isControllerNativeDevice(device, controller));
  if (!matches.length) return null;
  // Prefer the 4+ channel endpoint that is not a separate phone-only endpoint.
  const ranked = matches.slice().sort((a, b) => {
    const aCh = Math.max(Number(a.channels) || 0, Number(a.exclusiveChannels) || 0);
    const bCh = Math.max(Number(b.channels) || 0, Number(b.exclusiveChannels) || 0);
    if ((aCh >= 4) !== (bCh >= 4)) return aCh >= 4 ? -1 : 1;
    const aPhone = isControllerCueOutput(a.name, controller) ? 1 : 0;
    const bPhone = isControllerCueOutput(b.name, controller) ? 1 : 0;
    if (aPhone !== bPhone) return aPhone - bPhone;
    return bCh - aCh;
  });
  return ranked[0] ?? null;
}

/**
 * Decide whether the controller's PHONES jack can be driven through the
 * native WASAPI helper right now.
 */
export function chooseNativeRoute(
  settings: AudioRoutingSettings,
  controller: SoundCardController | null,
  backend: NativeAudioBackend,
): NativeRoutePlan {
  const idle = (reason: string, optional = false, device: NativeAudioDeviceInfo | null = null): NativeRoutePlan => ({
    active: false,
    controller,
    device,
    mapping: null,
    reason,
    optional,
  });
  if (!controller) return idle('', true);
  if (!settings.nativeAudioEnabled) {
    return idle('Native multi-channel controller output is turned off in Audio output.', true);
  }
  if (!backend.available) {
    return idle(backend.reason || 'The native WASAPI helper is not present in this build.', false);
  }
  if (settings.masterTarget !== ROUTE_AUTO || settings.cueTarget !== ROUTE_AUTO) {
    return idle('Manual Master or Cue output is selected, so Studio uses the stereo outputs. Choose Automatic for both to use the controller PHONES jack.', true);
  }
  const device = chooseControllerDevice(controller, backend.devices);
  if (!device) {
    return idle(`No active Windows render endpoint for ${controller.name} was found. Connect the controller with its USB cable and install its driver, then press Refresh.`, false);
  }
  const mapping = channelMapForDevice(device, settings.wasapiMode, controller);
  if (!mapping) {
    return idle(channelShortageReason(controller, device, settings.wasapiMode), false, device);
  }
  return {
    active: true,
    controller,
    device,
    mapping,
    reason: '',
  };
}

/**
 * Plain line for the Audio output panel when the phones jack is not active.
 * Returns '' when no controller is present or native is working.
 */
export function phonesJackNotice(plan: NativeRoutePlan): string {
  if (plan.active || !plan.controller || !plan.reason) return '';
  return `Controller PHONES jack not available: ${plan.reason}`;
}

/**
 * Full route resolution used by the runtime: the existing stereo resolution
 * (always kept for fallback and for the browser build) plus the native plan.
 * When native is active, master/cue labels say where sound really goes. When
 * it is not, the stereo resolution is returned unchanged with a plain
 * `phoneReason` line attached.
 */
export function resolveAudioRoute(
  settingsInput: Partial<AudioRoutingSettings> | AudioRoutingSettings,
  devices: AudioOutputDevice[],
  controllerName: string | undefined,
  nativeOutputNames: string[],
  backend: NativeAudioBackend,
  nativeDevices: NativeAudioDeviceInfo[] = backend.devices,
): { stereo: RouteResolution; plan: NativeRoutePlan; resolution: RouteResolution } {
  const settings = normalizeRoutingSettings(settingsInput);
  const stereo = resolveRoutes(settings, devices, controllerName, nativeOutputNames);
  const effectiveBackend: NativeAudioBackend = { ...backend, devices: nativeDevices };
  const plan = chooseNativeRoute(settings, stereo.controller, effectiveBackend);
  if (!plan.active || !plan.device || !plan.mapping || !plan.controller) {
    const notice = phonesJackNotice(plan);
    const resolution: RouteResolution = {
      ...stereo,
      notices: notice
        ? [notice, ...stereo.notices.filter((line) => !/channels 3\/4|cannot address directly/i.test(line))]
        : stereo.notices,
      status: notice || stereo.status,
      phoneReason: notice || undefined,
    };
    return { stereo, plan, resolution };
  }
  const name = plan.controller.name;
  const notice = `${name} PHONES jack on native WASAPI: master channels ${plan.mapping.master[0] + 1}/${plan.mapping.master[1] + 1}, cue channels ${plan.mapping.cue[0] + 1}/${plan.mapping.cue[1] + 1}.`;
  const resolution: RouteResolution = {
    ...stereo,
    masterId: `native:${plan.device.id}`,
    cueId: `native:${plan.device.id}`,
    masterLabel: `${name} main outputs (channels ${plan.mapping.master[0] + 1}/${plan.mapping.master[1] + 1})`,
    cueLabel: `${name} PHONES jack (channels ${plan.mapping.cue[0] + 1}/${plan.mapping.cue[1] + 1})`,
    masterSource: 'native',
    cueSource: 'native',
    controllerSoundCard: true,
    fallback: {},
    masterFallbackName: '',
    cueFallbackName: '',
    outputsSeparate: true,
    notices: [notice],
    status: notice,
    phoneReason: '',
    native: true,
  };
  return { stereo, plan, resolution };
}

export function nativeAudioRequest(
  plan: NativeRoutePlan,
  settings: Pick<AudioRoutingSettings, 'wasapiMode' | 'bufferSize'>,
  sampleRate = 48000,
): NativeAudioRequest | null {
  if (!plan.active || !plan.device || !plan.mapping) return null;
  return {
    deviceId: plan.device.id,
    deviceName: plan.device.name,
    masterChannels: plan.mapping.master,
    cueChannels: plan.mapping.cue,
    mode: settings.wasapiMode,
    bufferSize: settings.bufferSize,
    sampleRate,
  };
}

/** Human line for the WASAPI mode the helper really opened. */
export function wasapiModeNotice(requested: WasapiMode, actual: string | undefined, note?: string): string {
  const used = actual === 'exclusive' ? 'exclusive' : actual === 'shared' ? 'shared' : '';
  if (!used) return note || '';
  if (requested === 'exclusive' && used === 'shared') {
    return note || 'WASAPI exclusive was not allowed by the device; Studio uses WASAPI shared mode.';
  }
  if (used === 'exclusive') return note || 'WASAPI exclusive mode is active on the controller sound card.';
  return note || 'WASAPI shared mode is active on the controller sound card.';
}
