/** Product rules: the public website is listen + account management only. */
export const PLATFORM = {
  webCanBroadcast: false,
  /** WiFi / LAN hosting from FREQ Host Studio — no FREQ sign-in. Cloud relay needs stream settings. */
  localLanBroadcastWithoutAccount: true,
  broadcastClients: [
    {
      id: 'freq-stream-win',
      name: 'FREQ Studio (Windows)',
      description: 'Host from FREQ Studio on your laptop after staff approval. Optional Icecast for internet listeners.',
      href: 'https://github.com/TheMarkkBradonCollective/FREQ/releases/latest',
    },
    {
      id: 'freq-listener-android',
      name: 'FREQ Listener (Android)',
      description: 'Listen on phone and in-dash.',
      href: 'https://github.com/TheMarkkBradonCollective/FREQ/releases/latest',
    },
  ],
} as const;
