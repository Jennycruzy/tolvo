import { Address, Contract, Keypair, Operation, nativeToScVal, rpc, type xdr } from '@stellar/stellar-sdk';
import { readDeposit, type Deposit } from '@tolvo/ledger';
import { signTotal } from '@tolvo/meter';
import { NoAnswer, type CallerAccount } from './account.ts';
import { api, type Currency, type DepositView, type SiteConfig } from './api.ts';

const STORED = 'tolvo:deposit';
const KEYS = 'tolvo:deposits-sent';
/** A request to Stellar is good for one minute. Long after that, a deposit that is not there never will be. */
const NEVER_COMING_MS = 10 * 60_000;

/** A deposit and the key that signs each second. The key never leaves this browser. */
export interface OpenDeposit {
  address: string;
  key: Keypair;
  /** XLM or USDC. */
  currency: string;
}

export function rememberedDeposit(): OpenDeposit | null {
  try {
    const { address, secret, currency } = JSON.parse(localStorage.getItem(STORED) ?? '') as { address: string; secret: string; currency?: string };
    return { address, key: Keypair.fromSecret(secret), currency: currency ?? 'XLM' };
  } catch {
    return null;
  }
}

function remember({ address, key, currency }: OpenDeposit): void {
  localStorage.setItem(STORED, JSON.stringify({ address, secret: key.secret(), currency }));
}

export function forgetDeposit(): void {
  localStorage.removeItem(STORED);
}

type Sent = { address: string; secret: string; currency: string; at: number };

function sentDeposits(): Sent[] {
  try {
    return JSON.parse(localStorage.getItem(KEYS) ?? '[]') as Sent[];
  } catch {
    return [];
  }
}

const keepSent = (sent: Sent[]) => localStorage.setItem(KEYS, JSON.stringify(sent));
const forgetSent = (address: string) => keepSent(sentDeposits().filter((one) => one.address !== address));

/**
 * Looks on Stellar for a deposit that was sent for without an answer, and takes it up. Its key was kept before it
 * left, so money never sits behind a key nobody has.
 */
export async function findSentDeposit(look: (address: string) => Promise<Deposit | null>, now = Date.now()): Promise<OpenDeposit | null> {
  for (const { address, secret, currency, at } of sentDeposits()) {
    const there = await look(address);
    if (there && there.balance > 0n) {
      const deposit = { address, key: Keypair.fromSecret(secret), currency };
      remember(deposit);
      forgetSent(address);
      return deposit;
    }
    if (there || now - at > NEVER_COMING_MS) forgetSent(address);
  }
  return null;
}

/** Asks a few times, for as long as the request could still go through. */
export async function eventually<T>(look: () => Promise<T | null>, times = 15, waitMs = 4_000): Promise<T | null> {
  for (let i = 0; i < times; i++) {
    const found = await look().catch(() => null);
    if (found !== null) return found;
    await new Promise((next) => setTimeout(next, waitMs));
  }
  return null;
}

/** Puts money into a deposit contract that can pay us only what this browser signs. */
export async function openDeposit(account: CallerAccount, config: SiteConfig, amount: bigint, currency: Currency): Promise<OpenDeposit> {
  const caller = account.address;
  if (!caller) throw new Error('Make an account first.');
  const key = Keypair.random();
  let address = '';
  const sending = account.send(
    Operation.createCustomContract({
      address: new Address(caller),
      wasmHash: hexToBytes(config.depositCode),
      salt: crypto.getRandomValues(new Uint8Array(32)),
      constructorArgs: [
        new Address(currency.token).toScVal(),
        new Address(caller).toScVal(),
        nativeToScVal(key.rawPublicKey(), { type: 'bytes' }),
        new Address(config.recipient).toScVal(),
        nativeToScVal(amount, { type: 'i128' }),
        nativeToScVal(config.refundWait, { type: 'u32' }),
      ],
    }),
    (expected) => {
      address = String(expected);
      keepSent([...sentDeposits(), { address, secret: key.secret(), currency: currency.code, at: Date.now() }]);
    },
  );
  try {
    await sending;
  } catch (error) {
    if (error instanceof NoAnswer) {
      const found = await eventually(() => findSentDeposit((one) => depositOnLedger(config, one).then(({ deposit }) => deposit)));
      if (found) return found;
    } else if (address) forgetSent(address);
    throw error;
  }
  const deposit = { address, key, currency: currency.code };
  remember(deposit);
  forgetSent(address);
  return deposit;
}

export function addToDeposit(account: CallerAccount, deposit: string, amount: bigint): Promise<{ hash: string }> {
  return account.send(new Contract(deposit).call('top_up', nativeToScVal(amount, { type: 'i128' })));
}

/** Sends money from the visitor's account to any other Stellar address, such as their own wallet. */
export function sendOut(account: CallerAccount, token: string, to: string, units: bigint): Promise<{ hash: string }> {
  return account.send(new Contract(token).call(
    'transfer', new Address(account.address!).toScVal(), new Address(to).toScVal(), nativeToScVal(units, { type: 'i128' }),
  ));
}

/** Fast way out: we close it now and the rest arrives in the same transaction. */
export async function closeNow(deposit: OpenDeposit, config: SiteConfig): Promise<{ hash: string }> {
  const { settled } = await api<DepositView>(`/deposits/${deposit.address}`);
  const signature = signTotal({ networkPassphrase: config.passphrase, deposit: deposit.address }, BigInt(settled), deposit.key);
  return api(`/deposits/${deposit.address}/close`, { signature: bytesToHex(signature) });
}

/** Switches our service off for this deposit, for good. */
export function makeServiceVanish(deposit: OpenDeposit): Promise<{ gone: boolean }> {
  const signature = deposit.key.sign(new TextEncoder().encode(`tolvo: stop serving ${deposit.address}`) as Buffer);
  return api(`/deposits/${deposit.address}/vanish`, { signature: bytesToHex(signature) });
}

/** What the ledger itself says about a deposit. Never asks our service. */
export async function depositOnLedger(config: SiteConfig, address: string): Promise<{ deposit: Deposit | null; ledger: number }> {
  const server = new rpc.Server(config.rpcUrl);
  const [deposit, latest] = await Promise.all([readDeposit(server, config.passphrase, address), server.getLatestLedger()]);
  return { deposit, ledger: latest.sequence };
}

/** Asks us to pass a request on, and sends it to Stellar alone if we won't. */
export async function sendEitherWay(account: CallerAccount, make: () => xdr.Operation): Promise<{ hash: string }> {
  try {
    return await account.send(make());
  } catch (error) {
    if (error instanceof NoAnswer || /switched our service off|not a (line|deposit) we know/.test((error as Error).message)) return account.sendAlone(make());
    throw error;
  }
}

/** The two steps that return the money with nobody's help. */
export const startLeaving = (account: CallerAccount, deposit: string) =>
  account.sendAlone(new Contract(deposit).call('close_start'));
export const takeRest = (account: CallerAccount, deposit: string) =>
  account.sendAlone(new Contract(deposit).call('refund'));

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}
