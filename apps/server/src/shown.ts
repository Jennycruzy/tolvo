import { StrKey } from '@stellar/stellar-sdk';
import { readAddress } from '@tolvo/collect';
import { Refusal } from './codes.ts';
import type { ShownPass } from './desk.ts';

const whole = (value: unknown, most: number): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= most;

/** A pass as a browser sends it. Whether it is a good one is for the pool's key and the contract to say. */
export function readPassFrom(sent: unknown): ShownPass {
  const { pool, pass, seconds, expires, signature } = (sent ?? {}) as Record<string, unknown>;
  if (!whole(pool, 0xffff_ffff) || !whole(seconds, 0xffff_ffff) || !whole(expires, Number.MAX_SAFE_INTEGER)
    || typeof pass !== 'string' || !StrKey.isValidEd25519PublicKey(pass) || typeof signature !== 'string' || !/^[0-9a-f]{128}$/.test(signature)) {
    throw new Refusal('BAD_REQUEST');
  }
  return { pool, pass, seconds, expires, signature: Buffer.from(signature, 'hex') };
}

/** The pass that comes with a caller's own deposit. Only a deposit in our own contract has one. */
export function readShown(deposit: string, sent: unknown): ShownPass | undefined {
  const at = readAddress(deposit);
  if (!at) return undefined;
  return readPassFrom({ ...(sent as object), pool: at.pool });
}
