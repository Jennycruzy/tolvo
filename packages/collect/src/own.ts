import type { rpc } from '@stellar/stellar-sdk';
import { readDeposit, type Deposit } from '@tolvo/ledger';
import { signPass, type PassTerms, type PoolRef } from './messages.ts';
import { readPool, type Pool } from './pool.ts';
import type { Keypair } from '@stellar/stellar-sdk';

/**
 * A caller's own deposit in this contract is a pool like a company's, with this in place of a phone line. The caller
 * is its sponsor, so only they can take money out. One key, kept in their browser, is both the pool's key and
 * the only pass it ever signs.
 */
export const OWN_CALLS = 'caller';

/** The pass covers every call the deposit will ever make. Its money is the limit, not its seconds. */
const EVERY_SECOND = 0xffff_ffff;
/** Long enough for one call to start. A new one is signed for each. */
const LIVES_SECONDS = 3_600;

/** How a deposit in this contract is written wherever a deposit's address goes. */
export const poolAddress = (contract: string, pool: number): string => `${contract}:${pool}`;

/** Null for a deposit that is a contract of its own. */
export function readAddress(address: string): { contract: string; pool: number } | null {
  const match = /^(C[A-Z2-7]{55}):([1-9]\d{0,9})$/.exec(address);
  return match && { contract: match[1]!, pool: Number(match[2]) };
}

/** The pass a caller's own deposit pays with. It names the very key that signs it. */
export function ownPass(ref: PoolRef, key: Keypair, now = Date.now()): PassTerms & { signature: Uint8Array } {
  const terms = { pass: key.publicKey(), seconds: EVERY_SECOND, expires: Math.floor(now / 1000) + LIVES_SECONDS };
  return { ...terms, signature: signPass(ref, terms, key) };
}

/** A deposit of either kind. `pool` is set when it is held by this contract, where there is no wait to take it back. */
export type Held = Deposit & { pool: Pool | null };

/** Reads a deposit of either kind straight from the ledger. */
export async function readHeld(server: rpc.Server, passphrase: string, address: string): Promise<Held | null> {
  const at = readAddress(address);
  if (!at) {
    const deposit = await readDeposit(server, passphrase, address);
    return deposit && { ...deposit, pool: null };
  }
  const pool = await readPool(server, at.contract, at.pool);
  return pool && {
    address, codeHash: '', token: pool.token, caller: pool.sponsor, payerKey: pool.passKey, recipient: pool.collector,
    refundWait: 0, settled: pool.paid, balance: pool.free + pool.held, closesAt: null, pool,
  };
}
