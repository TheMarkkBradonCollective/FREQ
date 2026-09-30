/** Shared listener- and studio-facing words for broadcast phase and show setup. */

export const BROADCAST = {
  /** Pre-stream: team rehearses; listeners may see preview (static/fuzzy) if enabled. */
  greenRoom: 'Green room',
  /** Public stream is live. */
  onAir: 'On air',
  /** Public stream stopped; back to green room. */
  offAir: 'Off air',
  goingOnAir: 'Going on air…',
  goOnAir: 'Go on air',
  goOffAir: 'Go off air',
  /** Channel exists but not on air (catalog, cards). */
  offAirChannel: 'Off air',
  preview: 'Preview',
  ready: 'Ready',
} as const;

export const SHOW_TERMS = {
  /** Producer’s permanent channel on FREQ. */
  channel: 'Channel',
  /** Saved production under a channel. */
  show: 'Show',
  setupShow: 'Set up show',
} as const;

/** Catalog and listener copy built from broadcast terms. */
export const CATALOG = {
  channelsOnAir: 'Channels on air',
  channelsOnAirForYou: "Channels on air we think you'll like",
  allChannelsOnAir: 'All channels on air',
  onAirOnline: 'On air online',
  onlineChannelsOnAir: 'Channels on air online',
  recentlyOnAir: 'Recently on air',
  nobodyOnAirIn: (category: string) => `Nobody is on air in ${category}`,
  onAirIn: (category: string) => `On air in ${category}`,
  followAlertOnAir: 'Log in to follow channels and get an alert the moment they go on air. You can keep listening without an account.',
  followingWhenOnAir: 'Follow a channel from its page and it will show up here when it is on air.',
  hostGoOnAirWifi:
    'People on your local network can listen as soon as you go on air from FREQ Host Studio. Sign-in is only needed for internet stations and cloud settings.',
  noAudioHostMustGoOnAir: 'No audio yet. The host has to go on air from FREQ Host Studio.',
  noAudioHostMustGoOnAirWifi: 'No audio yet. The host has to go on air from FREQ Host Studio on this WiFi.',
  greenRoomShowNotStarted: 'Green room — show not started yet',
  greenRoomShowHint:
    'When the host runs FREQ Host Studio on your WiFi, the voice line, polls, song requests, and set list show up here before and during the show.',
} as const;
