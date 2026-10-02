const TOKEN_KEY = 'freq.supabase.session';

type SavedSession = { access_token: string; user_id: string; email: string };

function supabaseUrl(): string {
  return import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL || '';
}

function supabaseKey(): string {
  return (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    || import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    || import.meta.env.VITE_SUPABASE_ANON_KEY
    || import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || ''
  );
}

export function studioAccountReady(): boolean {
  return Boolean(supabaseUrl() && supabaseKey());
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

function userIdFromToken(token: string): string {
  const payload = token.split('.')[1] || '';
  const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string };
  return json.sub || '';
}

export async function signInStudioAccount(email: string, password: string): Promise<SavedSession> {
  const url = supabaseUrl();
  const key = supabaseKey();
  if (!url || !key) throw new Error('FREQ account is not configured in this build.');
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = (await response.json()) as { access_token?: string; user?: { id?: string; email?: string }; error_description?: string; msg?: string };
  if (!response.ok || !body.access_token) throw new Error(body.error_description || body.msg || 'Sign in failed.');
  const session: SavedSession = {
    access_token: body.access_token,
    user_id: body.user?.id || userIdFromToken(body.access_token),
    email: body.user?.email || email.trim(),
  };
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
  const url = supabaseUrl();
  const key = supabaseKey();
  const session = readStudioAccount();
  if (!url || !key) return;
  if (!session) throw new Error('Sign in on Station.');
  const response = await fetch(`${url}/rest/v1/stations?on_conflict=owner_id`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify({
      owner_id: session.user_id,
      name: input.name.trim() || 'Station',
      host_name: input.host.trim(),
      is_live: input.isLive,
      listen_url: input.listenUrl || null,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Could not update the live catalog.');
  }
}
