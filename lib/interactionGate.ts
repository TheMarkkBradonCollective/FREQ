import type { UserAccount } from '../types/user';

/** Listening and browsing are public; social / live-show actions need an account. */
export function canInteract(user: UserAccount | null): boolean {
  return Boolean(user);
}

export function gateInteraction(user: UserAccount | null, onNeedSignIn: () => void): boolean {
  if (user) return true;
  onNeedSignIn();
  return false;
}
