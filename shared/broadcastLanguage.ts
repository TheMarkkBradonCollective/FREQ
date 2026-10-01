/** Words people see on the website, in FREQ Listener, and in every studio app. */

export const BROADCAST = {
  /** Producer Studio is open. The team rehearses. Listeners get static and fuzzy video. */
  preStream: 'Pre-stream',
  /** The producer has gone on air. Listeners hear and see the real stream. */
  onAir: 'On air',
  /** The public stream has stopped. The station returns to pre-stream. */
  offAir: 'Off air',
  goingOnAir: 'Going on air…',
  goOnAir: 'Go on air',
  goOffAir: 'Go off air',
  /** Station exists and is not on air. */
  offAirChannel: 'Off air',
  /** Video desk: the scene the producer is building before Transition. */
  preview: 'Preview',
  ready: 'Ready',
  /** Station is hidden from listeners and team join is blocked. */
  closedForDay: 'Closed for the day',
} as const;

export const SHOW_TERMS = {
  /** This producer’s channel. One station ID per producer. */
  station: 'Station',
  /** A saved production inside that station. */
  show: 'Show',
  shows: 'Shows',
  setupShow: 'Set up show',
  connectKey: 'Connect key',
  extended: 'Extended',
} as const;

/** Catalog and listener copy built from the words above. */
export const CATALOG = {
  stationsOnAir: 'Stations on air',
  stationsOnAirForYou: "Stations on air we think you'll like",
  allStationsOnAir: 'All stations on air',
  onAirOnline: 'On air online',
  onlineStationsOnAir: 'Stations on air online',
  recentlyOnAir: 'Recently on air',
  nobodyOnAirIn: (category: string) => `Nobody is on air in ${category}`,
  onAirIn: (category: string) => `On air in ${category}`,
  followAlertOnAir: 'Log in to follow stations and get an alert the moment they go on air. You can keep listening without an account.',
  followingWhenOnAir: 'Follow a station from its page and it will show up here when it is on air.',
  producerGoOnAirWifi:
    'People with this station link can watch pre-stream. They hear the real stream when the producer goes on air from FREQ Producer Studio.',
  noAudioUntilOnAir: 'Pre-stream is on. You hear static until the producer goes on air.',
  noAudioProducerMustGoOnAir: 'No audio yet. The producer has to go on air from FREQ Producer Studio.',
  preStreamStandby: 'Pre-stream — static until the producer goes on air',
  preStreamHint:
    'The team is rehearsing. You can watch this station. Registered listeners can comment. There is no alert for pre-stream comments.',
  closedForDay: 'This station is closed for the day.',
} as const;
