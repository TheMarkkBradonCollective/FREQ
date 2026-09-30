export interface StreamIngestSettings {
  mount: string;
  bitrateKbps: number;
  publicListenUrl: string;
  /** Shown once; in production issued by API */
  streamKey: string;
  icecastHost: string;
  icecastPort: number;
}

export interface BillingSummary {
  planId: 'free' | 'creator' | 'pro';
  planLabel: string;
  status: 'active' | 'past_due' | 'canceled' | 'trialing';
  renewsAt?: string;
  paymentMethodLast4?: string;
}

export interface UserAccount {
  id: string;
  email: string;
  displayName: string;
  handle: string;
  createdAt: string;
  hasStation: boolean;
  stationName?: string;
  stream: StreamIngestSettings;
  billing: BillingSummary;
}

export interface AuthSession {
  token: string;
  user: UserAccount;
}
