import { newId, provisionAccount, readAccount } from '../_lib/accounts.js';
import { body, hashPassword, route, signSession } from '../_lib/http.js';
import { appendRow, findRow, HttpError } from '../_lib/sheets.js';

/** POST /api/auth/signup { email, password, displayName } -> { token, user } */
export default route(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const input = body<{ email?: string; password?: string; displayName?: string }>(req);
  const email = (input.email ?? '').trim().toLowerCase();
  const password = input.password ?? '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email.');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters.');
  if (await findRow('Users', 'email', email)) throw new HttpError(409, 'An account with that email already exists.');
  const id = newId();
  await appendRow('Users', { id, email, password_hash: await hashPassword(password), created_at: new Date().toISOString() });
  await provisionAccount(id, email, (input.displayName ?? '').trim());
  res.status(200).json({ token: signSession(id, email), user: await readAccount(id) });
});
