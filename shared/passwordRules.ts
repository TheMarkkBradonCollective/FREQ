/** Minimum password length for new FREQ accounts. Must match the API signup rule. */
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 200;

export const PASSWORD_MIN_ERROR = 'Use at least 8 characters for your password.';
export const PASSWORD_MIN_HINT = 'Use at least 8 characters.';
export const PASSWORD_MIN_PLACEHOLDER = 'At least 8 characters';

export interface PasswordRule {
  id: string;
  label: string;
  ok: boolean;
}

/** Live rules shown under the signup password field while the user types. */
export function passwordRules(value: string): PasswordRule[] {
  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: value.length >= MIN_PASSWORD_LENGTH },
    { id: 'max', label: `No more than ${MAX_PASSWORD_LENGTH} characters`, ok: value.length <= MAX_PASSWORD_LENGTH },
  ];
}
