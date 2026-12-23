import { readBroadcast } from './broadcastSession';
import { readStationDetails } from './stationDetails';
import { readShowBug } from './showBug';
import { readStudioAccount } from './liveCatalog';
import { resolveStationIdentity } from '../../shared/stationIdentity';

/** Station name, handle, show title and description published to the public page. */
export function currentAirPublish() {
  const air = readBroadcast();
  const details = readStationDetails();
  const bug = readShowBug();
  const account = readStudioAccount();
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
  const showTitle = bug.title.trim() && !/^my station$/i.test(bug.title.trim()) ? bug.title.trim() : identity.name;
  return {
    name: identity.name,
    host: identity.host,
    genre: details.genre.trim(),
    description: details.description.trim() || bug.subtitle.trim(),
    showTitle: showTitle.slice(0, 120),
    showDescription: bug.subtitle.trim().slice(0, 600),
  };
}

export function currentStationHost(): string {
  return currentAirPublish().host;
}
