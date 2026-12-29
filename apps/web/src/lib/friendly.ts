import { isNodeRefusal } from '@tolvo/ledger';

/** An error in words a visitor can use. */
export function friendly(error: unknown): string {
  if (isNodeRefusal(error)) return "Stellar's public node didn't answer properly. Try again in a minute.";
  const text = error instanceof Error ? error.message : String(error);
  if (/NotAllowedError|not allowed|timed out or was not allowed|cancel/i.test(`${(error as Error)?.name} ${text}`)) {
    return 'Your device did not approve it, so nothing happened. You can try again.';
  }
  if (/found on-chain for credential|birth provenance|birth claim/.test(text)) return "That passkey didn't open an account here. Pick the one you made on this site.";
  return text;
}
