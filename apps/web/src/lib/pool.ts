import { Address, Contract, Keypair, nativeToScVal, rpc } from '@stellar/stellar-sdk';
import { invite, readPool, toLink, type Invitation, type Pool } from '@tolvo/collect';
import type { CallerAccount } from './account.ts';
import { api, type Currency, type SiteConfig } from './api.ts';
import { hexToBytes } from './deposit.ts';
import { centsIn } from './format.ts';

const STORED = 'tolvo:pool';

/** Longest a pass can be used for, and how long it lasts. Our calls end after 90 seconds or so anyway. */
const PASS_SECONDS = 180;
const PASS_LIVES = 86_400;

/** A line this visitor put money behind. The key signs passes and never leaves this browser. */
export interface OwnPool { pool: number; key: Keypair; line: string; currency: string; opened: string; /** The last digits of a number the company added itself. */ ending?: string }

export function rememberedPool(): OwnPool | null {
  try {
    const { secret, ...rest } = JSON.parse(localStorage.getItem(STORED) ?? '') as Omit<OwnPool, 'key'> & { secret: string };
    return { ...rest, key: Keypair.fromSecret(secret) };
  } catch {
    return null;
  }
}

export const forgetPool = () => localStorage.removeItem(STORED);

/** Puts money behind a line, in our own contract. */
export async function openPool(account: CallerAccount, config: SiteConfig, line: string, cents: number, currency: Currency, ending?: string): Promise<OwnPool> {
  const { contract, pricePerSecond } = config.collect!;
  const key = Keypair.random();
  const { hash, returned } = await account.send(new Contract(contract).call(
    'open',
    new Address(account.address!).toScVal(),
    new Address(currency.token).toScVal(),
    new Address(config.recipient).toScVal(),
    nativeToScVal(key.rawPublicKey(), { type: 'bytes' }),
    nativeToScVal(line, { type: 'string' }),
    nativeToScVal(BigInt(pricePerSecond), { type: 'i128' }),
    nativeToScVal(centsIn(cents, currency.price!), { type: 'i128' }),
  ));
  if (!returned) throw new Error('The money is behind the line, but its number did not come back.');
  const own = { pool: Number(returned), key, line, currency: currency.code, opened: hash, ending };
  localStorage.setItem(STORED, JSON.stringify({ ...own, key: undefined, secret: key.secret() }));
  return own;
}

/** Stops the line for good. If our service won't pass it on, the browser sends it to Stellar itself. */
export async function stopPool(account: CallerAccount, config: SiteConfig, pool: number): Promise<{ hash: string }> {
  const stop = () => new Contract(config.collect!.contract).call('stop', nativeToScVal(pool, { type: 'u32' }));
  try {
    return await account.send(stop());
  } catch (error) {
    if (error instanceof TypeError || /not a line we know|broke on our side/.test((error as Error).message)) return account.sendAlone(stop());
    throw error;
  }
}

/** Read from Stellar directly, never from our service. */
export const poolOnLedger = (config: SiteConfig, pool: number): Promise<Pool | null> =>
  readPool(new rpc.Server(config.rpcUrl), config.collect!.contract, pool);

/** A new pass for one caller. It costs nothing and touches no network. */
export function newPass(config: SiteConfig, own: OwnPool): Invitation {
  const ref = { networkPassphrase: config.passphrase, contract: config.collect!.contract, pool: own.pool };
  return invite(ref, own.key, { seconds: PASS_SECONDS, expires: Math.floor(Date.now() / 1000) + PASS_LIVES });
}

export const linkFor = (invitation: Invitation) => `${location.origin}/app/free#${toLink(invitation)}`;

/** A pass for a line Tolvo put test money behind. The key is made here; only its public half is sent. */
export async function askForPass(line: string): Promise<Invitation> {
  const key = Keypair.random();
  const { signature, ...rest } = await api<{ pool: number; seconds: number; expires: number; signature: string }>('/passes', { line, pass: key.publicKey() });
  return { ...rest, key, signature: hexToBytes(signature) };
}

