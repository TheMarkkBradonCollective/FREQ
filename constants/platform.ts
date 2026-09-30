/** Product rules: the public website is listen + account management only. */
export const PLATFORM = {
  webCanBroadcast: false,
  broadcastClients: [
    {
      id: 'freq-stream-win',
      name: 'FREQ Stream (Windows)',
      description: 'DJ controller audio → Icecast. Required to go live from your PC.',
      href: 'https://github.com/TheMarkkBradonCollective/FREQ/tree/main/desktop',
    },
    {
      id: 'freq-listener-android',
      name: 'FREQ Listener (Android)',
      description: 'Listen on phone and in-dash; not a broadcast client.',
      href: 'https://github.com/TheMarkkBradonCollective/FREQ/tree/main/android',
    },
  ],
} as const;
