import { readAccount } from '../_lib/accounts.js';
import { body, route, signSession, verifyPassword } from '../_lib/http.js';
import { findRow, HttpError } from '../_lib/sheets.js';

/** POST /api/auth/signin { email, password } -> { token, user } */
export default route(async (req, res) => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const input = body<{ email?: string; password?: string }>(req);
  const email = (input.email ?? '').trim().toLowerCase();
  const user = await findRow('Users', 'email', email);
  if (!user || !(await verifyPassword(input.password ?? '', user.data.password_hash))) {
    throw new HttpError(401, 'Wrong email or password.');
  }
  res.status(200).json({ token: signSession(user.data.id, email), user: await readAccount(user.data.id) });
});
