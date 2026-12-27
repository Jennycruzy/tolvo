import { Keypair } from '@stellar/stellar-sdk';
import { signPass, type PassTerms, type PoolRef } from './messages.ts';

/** Everything a caller needs to ring free: the pass, its key, and the pool key's signature. */
export interface Invitation {
  pool: number;
  /** The pass's own key. It signs each second and never reaches a server. */
  key: Keypair;
  seconds: number;
  expires: number;
  signature: Uint8Array;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** Makes a pass. Nothing goes to the network: the signature is all there is to it. */
export function invite(ref: PoolRef, poolKey: Keypair, limits: Omit<PassTerms, 'pass'>): Invitation {
  const key = Keypair.random();
  return { pool: ref.pool, key, ...limits, signature: signPass(ref, { pass: key.publicKey(), ...limits }, poolKey) };
}

/** Text for the part of a link after the #, which a browser never sends to a server. */
export function toLink({ pool, key, seconds, expires, signature }: Invitation): string {
  return [pool, seconds, expires, key.secret(), toHex(signature)].join('.');
}

/** Null when the text is not an invitation. Whether it is a good one is for the pool to say. */
export function fromLink(text: string): Invitation | null {
  const match = /^#?(\d{1,10})\.(\d{1,10})\.(\d{1,12})\.(S[A-Z2-7]{55})\.([0-9a-f]{128})$/.exec(text);
  if (!match) return null;
  try {
    return { pool: Number(match[1]), seconds: Number(match[2]), expires: Number(match[3]), key: Keypair.fromSecret(match[4]!), signature: fromHex(match[5]!) };
  } catch {
    return null;
  }
}
