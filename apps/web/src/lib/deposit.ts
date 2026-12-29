import { Address, Contract, Keypair, Operation, nativeToScVal, rpc, type xdr } from '@stellar/stellar-sdk';
import { OWN_CALLS, ownPass, poolAddress, readAddress, readHeld, readPass, signTalked, type Held, type PassState } from '@tolvo/collect';
import { signTotal } from '@tolvo/meter';
import { NoAnswer, type CallerAccount } from './account.ts';
import { api, type Currency, type DepositView, type Quote, type SiteConfig } from './api.ts';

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
export async function findSentDeposit(look: (address: string) => Promise<Held | null>, now = Date.now()): Promise<OpenDeposit | null> {
  for (const { address, secret, currency, at } of sentDeposits()) {
    const key = Keypair.fromSecret(secret);
    const there = await lookFrom(address, key.publicKey(), look);
    if (there && there.balance > 0n) {
      const deposit = { address: there.address, key, currency };
      remember(deposit);
      forgetSent(address);
      return deposit;
    }
    if (there || now - at > NEVER_COMING_MS) forgetSent(address);
  }
  return null;
}

/** How many deposits others may have opened in our contract in the few seconds before ours. */
const NUMBERS_TO_TRY = 8;

/** Deposits in our contract are numbered in order, so one opened at the same moment as another can get a later number than it was told. */
async function lookFrom(address: string, key: string, look: (address: string) => Promise<Held | null>): Promise<Held | null> {
  const at = readAddress(address);
  if (!at) return look(address);
  for (let tried = 0; tried < NUMBERS_TO_TRY; tried++) {
    const there = await look(poolAddress(at.contract, at.pool + tried));
    if (!there || there.payerKey === key) return there;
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

/** The request that puts money into Tolvo's own contract, behind a company's line or for the caller's own calls. */
export function openCall(owner: string, config: SiteConfig, currency: Currency, line: string, key: Keypair, amount: bigint): xdr.Operation {
  return new Contract(config.collect!.contract).call(
    'open',
    new Address(owner).toScVal(),
    new Address(currency.token).toScVal(),
    new Address(config.recipient).toScVal(),
    nativeToScVal(key.rawPublicKey(), { type: 'bytes' }),
    nativeToScVal(line, { type: 'string' }),
    nativeToScVal(BigInt(config.collect!.pricePerSecond), { type: 'i128' }),
    nativeToScVal(amount, { type: 'i128' }),
  );
}

/**
 * Dollars go into Tolvo's own contract, where a second always costs the same. The price of XLM moves, so XLM keeps a
 * deposit contract of its own, which takes each call at the price of the day.
 */
const inOurs = (config: SiteConfig, currency: Currency) => config.collect !== null && currency.code === 'USDC' && config.collect.currency === 'USDC';

/** Puts money into a contract that can pay us only for the seconds this browser signs. */
export async function openDeposit(account: CallerAccount, config: SiteConfig, amount: bigint, currency: Currency): Promise<OpenDeposit> {
  const caller = account.address;
  if (!caller) throw new Error('Make an account first.');
  const key = Keypair.random();
  const ours = inOurs(config, currency);
  let address = '';
  const sending = account.send(
    ours ? openCall(caller, config, currency, OWN_CALLS, key, amount) : Operation.createCustomContract({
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
      address = ours ? poolAddress(config.collect!.contract, Number(expected)) : String(expected);
      keepSent([...sentDeposits(), { address, secret: key.secret(), currency: currency.code, at: Date.now() }]);
    },
  );
  let opened = address;
  try {
    const { returned } = await sending;
    opened = ours && returned ? poolAddress(config.collect!.contract, Number(returned)) : address;
  } catch (error) {
    if (error instanceof NoAnswer) {
      const found = await eventually(() => findSentDeposit((one) => depositOnLedger(config, one).then(({ deposit }) => deposit)));
      if (found) return found;
    } else if (address) forgetSent(address);
    throw error;
  }
  const deposit = { address: opened, key, currency: currency.code };
  remember(deposit);
  forgetSent(address);
  return deposit;
}

export function addToDeposit(account: CallerAccount, deposit: string, amount: bigint): Promise<{ hash: string }> {
  const units = nativeToScVal(amount, { type: 'i128' });
  const at = readAddress(deposit);
  return account.send(at ? new Contract(at.contract).call('fund', u32(at.pool), new Address(account.address!).toScVal(), units) : new Contract(deposit).call('top_up', units));
}

const u32 = (value: number) => nativeToScVal(value, { type: 'u32' });

/** What signs each second of a call: a running total, or in our own contract the seconds of this very call. */
export function signerFor(config: { passphrase: string }, key: Keypair, { collect }: Quote): Keypair | ((second: number) => Uint8Array) {
  if (!collect) return key;
  return (second) => signTalked({ networkPassphrase: config.passphrase, ...collect }, collect.call, second, key);
}

/** What a deposit in our own contract shows before each call: its key's signature that it may start one. */
export function passFor(config: { passphrase: string }, { address, key }: Pick<OpenDeposit, 'address' | 'key'>): object | undefined {
  const at = readAddress(address);
  if (!at) return undefined;
  const { signature, ...terms } = ownPass({ networkPassphrase: config.passphrase, ...at }, key);
  return { ...terms, signature: bytesToHex(signature) };
}

/** Sends money from the visitor's account to any other Stellar address, such as their own wallet. */
export function sendOut(account: CallerAccount, token: string, to: string, units: bigint): Promise<{ hash: string }> {
  return account.send(new Contract(token).call(
    'transfer', new Address(account.address!).toScVal(), new Address(to).toScVal(), nativeToScVal(units, { type: 'i128' }),
  ));
}

/** Fast way out: everything no call is using comes back in one transaction, and we pay its fee. */
export async function closeNow(account: CallerAccount, deposit: OpenDeposit, config: SiteConfig): Promise<{ hash: string }> {
  if (readAddress(deposit.address)) return account.send(stopCall(deposit.address));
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
export async function depositOnLedger(config: SiteConfig, address: string): Promise<{ deposit: Held | null; ledger: number }> {
  const server = new rpc.Server(config.rpcUrl);
  const [deposit, latest] = await Promise.all([readHeld(server, config.passphrase, address), server.getLatestLedger()]);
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

const stopCall = (address: string) => {
  const { contract, pool } = readAddress(address)!;
  return new Contract(contract).call('stop', u32(pool));
};

/** The one step that returns money from our own contract, with nobody's help and no wait. */
export const takeAllBack = (account: CallerAccount, deposit: string) => account.sendAlone(stopCall(deposit));

/** Time the contract gives us to collect a call before anyone may free its money, in seconds. */
const GRACE_SECONDS = 300;

/** The call our own contract still holds money for after a stop, and when that can be freed without us, in seconds since 1970. */
export async function heldForCall(config: SiteConfig, { address, key }: Pick<OpenDeposit, 'address' | 'key'>, stoppedAt: number): Promise<{ freeFrom: number } | null> {
  const { contract, pool } = readAddress(address)!;
  const { live }: PassState = await readPass(new rpc.Server(config.rpcUrl), contract, pool, key.publicKey());
  return live && { freeFrom: Math.min(stoppedAt, live.startedAt + live.seconds) + GRACE_SECONDS };
}

/** Frees money set aside for a call that nobody collected, and sends it home. */
export async function takeHeldBack(account: CallerAccount, { address, key }: Pick<OpenDeposit, 'address' | 'key'>): Promise<{ hash: string }> {
  const { contract, pool } = readAddress(address)!;
  const ours = new Contract(contract);
  await account.sendAlone(ours.call('release', u32(pool), nativeToScVal(key.rawPublicKey(), { type: 'bytes' }), new Address(account.address!).toScVal()));
  return account.sendAlone(ours.call('give_back', u32(pool)));
}

/** The two steps that return the money from a deposit contract with nobody's help. */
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
