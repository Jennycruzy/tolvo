import { Address, Contract, Keypair, nativeToScVal, rpc } from '@stellar/stellar-sdk';
import { invite, readPool, toLink, type Invitation, type Pool } from '@tolvo/collect';
import { NoAnswer, type CallerAccount } from './account.ts';
import { api, type Currency, type SiteConfig } from './api.ts';
import { eventually, hexToBytes, sendEitherWay } from './deposit.ts';
import { centsIn } from './format.ts';

const STORED = 'tolvo:pool';

/** A pass is good for one call of any length we allow, or a few short ones. */
const LEAST_PASS_SECONDS = 180;
const PASS_LIVES = 86_400;

/** A line this visitor put money behind. The key signs passes and never leaves this browser. */
export interface OwnPool { pool: number; key: Keypair; line: string; currency: string; opened: string; /** The last digits of a number the company added itself. */ ending?: string; /** Seconds one pass is good for. Without it, a whole call. */ each?: number }

export function rememberedPool(): OwnPool | null {
  try {
    const { secret, ...rest } = JSON.parse(localStorage.getItem(STORED) ?? '') as Omit<OwnPool, 'key'> & { secret: string };
    return { ...rest, key: Keypair.fromSecret(secret) };
  } catch {
    return null;
  }
}

export const forgetPool = () => localStorage.removeItem(STORED);

const SENT = 'tolvo:pool-sent';
const NEVER_COMING_MS = 10 * 60_000;
type Sent = Pick<OwnPool, 'line' | 'currency' | 'ending' | 'each'> & { secret: string; at: number };

function remember({ key, ...own }: OwnPool): OwnPool {
  localStorage.setItem(STORED, JSON.stringify({ ...own, secret: key.secret() }));
  localStorage.removeItem(SENT);
  return { ...own, key };
}

/** Finds a line that was paid for without the answer ever reaching this browser. Its key was kept before the money left. */
export async function findSentPool(ask = (key: string) => api<{ pool: number | null }>(`/pools/with-key/${key}`), now = Date.now()): Promise<OwnPool | null> {
  const kept = localStorage.getItem(SENT);
  if (!kept) return null;
  const { secret, at, ...rest } = JSON.parse(kept) as Sent;
  const key = Keypair.fromSecret(secret);
  const { pool } = await ask(key.publicKey());
  if (pool !== null) return remember({ ...rest, pool, key, opened: '' });
  if (now - at > NEVER_COMING_MS) localStorage.removeItem(SENT);
  return null;
}

/** Puts money behind a line, in our own contract. */
export async function openPool(account: CallerAccount, config: SiteConfig, line: string, cents: number, currency: Currency, { ending, each }: Pick<OwnPool, 'ending' | 'each'> = {}): Promise<OwnPool> {
  const { contract, pricePerSecond } = config.collect!;
  const key = Keypair.random();
  const rest = { line, currency: currency.code, ending, each };
  try {
    const { hash, returned } = await account.send(new Contract(contract).call(
      'open',
      new Address(account.address!).toScVal(),
      new Address(currency.token).toScVal(),
      new Address(config.recipient).toScVal(),
      nativeToScVal(key.rawPublicKey(), { type: 'bytes' }),
      nativeToScVal(line, { type: 'string' }),
      nativeToScVal(BigInt(pricePerSecond), { type: 'i128' }),
      nativeToScVal(centsIn(cents, currency.price!), { type: 'i128' }),
    ), () => localStorage.setItem(SENT, JSON.stringify({ ...rest, secret: key.secret(), at: Date.now() } satisfies Sent)));
    if (!returned) throw new NoAnswer();
    return remember({ ...rest, pool: Number(returned), key, opened: hash });
  } catch (error) {
    if (!(error instanceof NoAnswer)) {
      localStorage.removeItem(SENT);
      throw error;
    }
    const found = await eventually(() => findSentPool());
    if (found) return found;
    throw error;
  }
}

/** Stops the line for good. If our service won't pass it on, the browser sends it to Stellar itself. */
export const stopPool = (account: CallerAccount, config: SiteConfig, pool: number): Promise<{ hash: string }> =>
  sendEitherWay(account, () => new Contract(config.collect!.contract).call('stop', nativeToScVal(pool, { type: 'u32' })));

/** Read from Stellar directly, never from our service. */
export const poolOnLedger = (config: SiteConfig, pool: number): Promise<Pool | null> =>
  readPool(new rpc.Server(config.rpcUrl), config.collect!.contract, pool);

/** A new pass for one caller. It costs nothing and touches no network. */
export function newPass(config: SiteConfig, own: OwnPool): Invitation {
  const ref = { networkPassphrase: config.passphrase, contract: config.collect!.contract, pool: own.pool };
  return invite(ref, own.key, { seconds: own.each ?? Math.max(LEAST_PASS_SECONDS, config.longestCall), expires: Math.floor(Date.now() / 1000) + PASS_LIVES });
}

export const linkFor = (invitation: Invitation) => `${location.origin}/app/free#${toLink(invitation)}`;

/** A pass for a line Tolvo put money behind, for a whole call or only its first seconds. The key is made here; only its public half is sent. */
export async function askForPass(line: string, only?: number): Promise<Invitation> {
  const key = Keypair.random();
  const { signature, ...rest } = await api<{ pool: number; seconds: number; expires: number; signature: string }>('/passes', { line, pass: key.publicKey(), seconds: only });
  return { ...rest, key, signature: hexToBytes(signature) };
}

