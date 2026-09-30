import type { UserAccount } from '../types/user';
import { isLocalStudioSession } from './hostBase';

/** Listening and browsing are public; social / live-show actions need an account on the public site. */
export function canInteract(user: UserAccount | null, localStudio = isLocalStudioSession()): boolean {
  return Boolean(user) || localStudio;
}

export function gateInteraction(
  user: UserAccount | null,
  onNeedSignIn: () => void,
  options?: { localStudio?: boolean },
): boolean {
  const local = options?.localStudio ?? isLocalStudioSession();
  if (user || local) return true;
  onNeedSignIn();
  return false;
}
