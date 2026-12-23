import { readBroadcast } from './broadcastSession';
import { readStationDetails } from './stationDetails';
import { readShowBug } from './showBug';
import { readStudioAccount } from './liveCatalog';
import { resolveStationIdentity } from '../../shared/stationIdentity';
import { currentChannel } from './channels';

/**
 * Station name, handle, channel identity, show title and description published
 * to the public page. The selected channel is the source of truth for name,
 * genre and description; the account handle stays the public owner handle.
 */
export function currentAirPublish() {
  const air = readBroadcast();
  const details = readStationDetails();
  const bug = readShowBug();
  const account = readStudioAccount();
  const channel = currentChannel();
  const identity = resolveStationIdentity({
    name: details.name,
    showTitle: bug.title,
    sessionName: air.stationName,
    sessionHandle: air.handle,
    accountHandle: account?.handle,
    accountStationName: account?.stationName,
    displayName: account?.displayName,
    email: account?.email,
  });
  const name = channel?.name?.trim() || identity.name;
  const showTitle = bug.title.trim() && !/^my station$/i.test(bug.title.trim()) ? bug.title.trim() : name;
  return {
    name,
    host: identity.host,
    genre: (channel ? channel.genre : details.genre).trim(),
    description: (channel ? channel.description : details.description).trim() || bug.subtitle.trim(),
    showTitle: showTitle.slice(0, 120),
    showDescription: bug.subtitle.trim().slice(0, 600),
    channelId: channel?.id,
    relayKey: channel?.relayKey || identity.host,
    channelName: channel?.name,
    channelRelayKey: channel?.relayKey,
  };
}

export function currentStationHost(): string {
  return currentAirPublish().host;
}

/** Relay key for the selected channel; falls back to the account handle. */
export function currentStationRelayKey(): string {
  return currentAirPublish().relayKey || currentAirPublish().host;
}
