const TOKEN_KEY = 'freq.session.studio';

type SavedSession = { access_token: string; user_id: string; email: string };

/** FREQ API base (the Cloudflare Pages deployment), e.g. https://freq.pages.dev. Baked in at build time. */
function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || '').replace(/\/+$/, '');
}

export function studioAccountReady(): boolean {
  return Boolean(apiBase());
}

export function readStudioAccount(): SavedSession | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(TOKEN_KEY) || '') as SavedSession;
    if (parsed?.access_token && parsed.user_id) return parsed;
  } catch {
    /* unsigned */
  }
  return null;
}

export async function signInStudioAccount(email: string, password: string): Promise<SavedSession> {
  const base = apiBase();
  if (!base) throw new Error('FREQ account is not configured in this build.');
  const response = await fetch(`${base}/api/auth/signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = (await response.json().catch(() => ({}))) as { token?: string; user?: { id?: string; email?: string }; error?: string };
  if (!response.ok || !body.token || !body.user?.id) throw new Error(body.error || 'Sign in failed.');
  const session: SavedSession = { access_token: body.token, user_id: body.user.id, email: body.user.email || email.trim() };
  localStorage.setItem(TOKEN_KEY, JSON.stringify(session));
  return session;
}

export function signOutStudioAccount() {
  localStorage.removeItem(TOKEN_KEY);
}

/** Puts this station on the same catalog the website and FREQ Listener read. */
export async function publishStudioAir(input: {
  name: string;
  host: string;
  isLive: boolean;
  listenUrl: string;
}): Promise<void> {
  const base = apiBase();
  const session = readStudioAccount();
  if (!base) return;
  if (!session) throw new Error('Sign in on Station.');
  const response = await fetch(`${base}/api/stations`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name.trim() || 'Station',
      host: input.host.trim(),
      isLive: input.isLive,
      listenUrl: input.listenUrl || null,
    }),
  });
  if (!response.ok) {
    if (response.status === 401) signOutStudioAccount();
    const text = await response.text();
    throw new Error(text || 'Could not update the live catalog.');
  }
}
