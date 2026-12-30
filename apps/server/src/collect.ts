import { createHmac } from 'node:crypto';
import { Address, Contract, Keypair, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { OWN_CALLS, poolAddress, readPass, readPool, signPass, verifyPass, type PassTerms, type Pool, type PoolRef } from '@tolvo/collect';
import { perSecond } from '@tolvo/meter';
import { againIfBeaten, type Chain, type Sent } from './chain.ts';
import { Refusal } from './codes.ts';
import type { ShownPass } from './desk.ts';
import { LINES, findLine, type Line } from './lines.ts';
import type { OwnLines } from './own-lines.ts';
import { FIRST_PRICE_PER_MINUTE, PRICE_PER_MINUTE } from './numbers.ts';
import { microDollarsToUnits, type Price } from './prices.ts';
import type { CallRow, Store } from './store.ts';

/** A pass from one of our own pools: one call's worth of seconds, for an hour. */
const PASS_LIVES_SECONDS = 3_600;
/** Too short to be worth ringing for. */
const SHORTEST_CALL = 20;
/** What we keep behind each of our own lines, in micro-dollars, unless told otherwise. We add to it below three tenths. */
const OWN_POOL = 500_000n;

/** A transaction we send is good for one minute. After this long, one that has not appeared never will. */
const START_LANDS_WITHIN_MS = 90_000;

/** Lines a visitor can put money behind, to see it from the company's side. Never a company we have no connection with. */
export const canSponsor = (line: string): boolean => {
  const found = findLine(line);
  return found !== undefined && !found.company && !found.hidden;
};

export interface CollectSettings {
  collectKey: Keypair;
  /** Funds our own pools. */
  sponsorKey: Keypair;
  /** Our own pools' keys come from this secret, so none has to be stored. */
  secret: string;
  price: (token: string) => Promise<Price>;
  accepts: (token: string) => boolean;
  /** What our own pools are held in. Dollars unless said otherwise. */
  ownToken?: string;
  /** How much we keep behind each of our own lines, in micro-dollars. */
  ownPool?: bigint;
  /** Lines companies added themselves. */
  ownLines?: OwnLines;
  now?: () => number;
}

/** What is left to write on a call's bill once it has been collected or released. */
export type Finished = Partial<Pick<CallRow, 'seconds' | 'total' | 'charge' | 'signature' | 'settle_hash' | 'settle_ledger'>>;

/** Everything the service does with the collect-calls contract. */
export class Collect {
  readonly contract: string;
  readonly #chain: Chain;
  readonly #store: Store;
  readonly #settings: CollectSettings;

  constructor(chain: Chain, store: Store, settings: CollectSettings) {
    if (!chain.network.collect) throw new Error('The collect-calls contract is not on this network');
    this.contract = chain.network.collect.contract;
    this.#chain = chain;
    this.#store = store;
    this.#settings = settings;
  }

  /** A line we list, or one its owner added. */
  lineOf(id: string): Line | undefined {
    return findLine(id) ?? this.#settings.ownLines?.find(id);
  }

  /** Whether this account may put money behind this line: a test line, or one it proved is its own. */
  mayFund(line: string, sponsor: string): boolean {
    return canSponsor(line) || (this.#settings.ownLines?.owns(line, sponsor) ?? false);
  }

  ref(pool: number): PoolRef {
    return { networkPassphrase: this.#chain.network.passphrase, contract: this.contract, pool };
  }

  read(pool: number): Promise<Pool | null> {
    return readPool(this.#chain.rpc, this.contract, pool);
  }

  /** What a second costs in a token right now. */
  async pricePerSecond(token: string): Promise<bigint> {
    return perSecond(microDollarsToUnits(PRICE_PER_MINUTE, await this.#settings.price(token)));
  }

  /** Reads a pool from the ledger and takes it only if calls on it would really pay us. `own`: it has to be a caller's own deposit. */
  async accept(pool: number, own = false): Promise<Pool> {
    if (!Number.isInteger(pool) || pool < 1 || pool > 0xffff_ffff) throw new Refusal('POOL_UNKNOWN');
    const found = await this.read(pool);
    if (!found) throw new Refusal('POOL_UNKNOWN');
    if (found.stoppedAt !== null) throw new Refusal('POOL_CLOSED');
    const ours = found.sponsor === this.#settings.sponsorKey.publicKey();
    if (found.collector !== this.#settings.collectKey.publicKey() || !this.#settings.accepts(found.token) || !(own ? found.line === OWN_CALLS : ours ? findLine(found.line) : this.mayFund(found.line, found.sponsor))) {
      throw new Refusal('POOL_REFUSED');
    }
    // The price was fixed when the pool opened, and one opened at our first price keeps it. A tenth below that is the market moving, not a trick.
    if (found.pricePerSecond * 10n * PRICE_PER_MINUTE < (await this.pricePerSecond(found.token)) * 9n * FIRST_PRICE_PER_MINUTE) throw new Refusal('POOL_REFUSED');
    this.#store.addDeposit({
      address: poolAddress(this.contract, pool), caller: found.sponsor, token: found.token, payer_key: found.passKey, opened_at: this.#now(),
    });
    return found;
  }

  /** Checks a pass and says how long its next call may last. */
  async judge(shown: ShownPass, pool: Pool, longest: number): Promise<{ call: number; seconds: number }> {
    if (shown.expires * 1000 <= this.#now()) throw new Refusal('PASS_EXPIRED');
    if (!verifyPass(this.ref(shown.pool), shown, shown.signature, pool.passKey)) throw new Refusal('PASS_REFUSED');
    const used = await readPass(this.#chain.rpc, this.contract, shown.pool, shown.pass);
    if (used.live) throw new Refusal('PASS_IN_CALL');
    const left = shown.seconds - used.used;
    if (left < SHORTEST_CALL) throw new Refusal('PASS_USED_UP');
    const affordable = Number(pool.free / pool.pricePerSecond);
    if (affordable < SHORTEST_CALL) throw new Refusal('POOL_EMPTY');
    return { call: used.calls + 1, seconds: Math.min(longest, left, affordable) };
  }

  /** Sets a call's largest possible price aside. The phone may ring only after this. */
  async start(shown: ShownPass, seconds: number): Promise<{ hash: string; call: number }> {
    const sent = await this.#send('start', [
      u32(shown.pool), passBytes(shown.pass), u32(shown.seconds), nativeToScVal(shown.expires, { type: 'u64' }),
      nativeToScVal(Buffer.from(shown.signature), { type: 'bytes' }), u32(seconds),
    ]);
    return { hash: sent.hash, call: Number(sent.returned) };
  }

  release(pool: number, pass: string): Promise<Sent> {
    return this.#send('release', [u32(pool), passBytes(pass), new Address(this.#settings.collectKey.publicKey()).toScVal()]);
  }

  /**
   * Collects a finished call. Safe to repeat: the contract pays for a call once. If the company stopped the
   * line while the call was ending, only the seconds before the stop are billed. Null means it is too early to say:
   * the money may still be on its way to being set aside, and would then need freeing.
   */
  async finish(pool: number, row: CallRow, signed: (second: number) => string | null): Promise<Finished | null> {
    const hold = row.hold ?? (row.start_hash ? 'held' : 'none');
    if (!row.pass || hold === 'none') return {};
    const [open, state] = await Promise.all([this.read(pool), readPass(this.#chain.rpc, this.contract, pool, row.pass)]);
    if (!open) throw new Error('The pool cannot be read');
    if (state.calls !== row.pass_call || !state.live) {
      if (hold === 'sending' && this.#now() - (row.ended_at ?? 0) < START_LANDS_WITHIN_MS) return null;
      if (hold === 'held' && state.calls < row.pass_call!) throw new Error('The node has not seen the call yet');
      // Already collected or released by an attempt whose answer never reached us. The ledger says which, and how much.
      const paid = state.calls === row.pass_call ? Math.min(state.used - this.#store.passSecondsBefore(row), row.seconds ?? 0) : 0;
      if (paid <= 0) return nothing;
      const charge = (open.pricePerSecond * BigInt(paid)).toString();
      return { seconds: paid, signature: paid === row.seconds ? row.signature : signed(paid), charge, total: charge };
    }

    let seconds = Math.min(row.seconds ?? 0, state.live.seconds);
    if (open.stoppedAt !== null) seconds = Math.min(seconds, Math.max(0, open.stoppedAt - state.live.startedAt));
    const signature = seconds === row.seconds ? row.signature : seconds > 0 ? signed(seconds) : null;
    let done: Finished = nothing;
    if (seconds > 0 && signature) {
      const sent = await this.#send('collect', [
        u32(pool), passBytes(row.pass), u32(seconds), nativeToScVal(Buffer.from(signature, 'hex'), { type: 'bytes' }),
      ]);
      const charge = (open.pricePerSecond * BigInt(seconds)).toString();
      done = { seconds, signature, charge, total: charge, settle_hash: sent.hash, settle_ledger: sent.ledger };
    } else {
      await this.release(pool, row.pass);
    }
    // The sponsor should not have to come back for what this call did not use.
    if (open.stoppedAt !== null) await this.#send('give_back', [u32(pool)]).catch((error: Error) => console.error('giving back:', error.message));
    return done;
  }

  /** Signs a pass for one of our own pools. The caller keeps the pass's key and sends us only its public half. */
  invite(line: string, pass: string, seconds?: number): { pool: number; seconds: number; expires: number; signature: string } {
    const own = this.#store.ownPool(line);
    const found = findLine(line);
    if (!own || !found) throw new Refusal('POOL_UNKNOWN');
    const terms: PassTerms = { pass, seconds: Math.min(found.maxSeconds, Math.max(SHORTEST_CALL, seconds ?? found.maxSeconds)), expires: Math.floor(this.#now() / 1000) + PASS_LIVES_SECONDS };
    return { pool: own.pool, seconds: terms.seconds, expires: terms.expires, signature: Buffer.from(signPass(this.ref(own.pool), terms, this.#keyFor(line))).toString('hex') };
  }

  /** Lines that can be rung free right now, because we put test money behind them ourselves. */
  freeLines(): string[] {
    return LINES.filter((line) => !line.hidden && this.#store.ownPool(line.id)?.pass_key === this.#keyFor(line.id).publicKey()).map((line) => line.id);
  }

  /** Puts money behind our own lines, and more when they run low. One at a time; failures wait for the next round. */
  async stock(lines: Line[]): Promise<void> {
    const { sponsorKey, collectKey } = this.#settings;
    const token = this.#settings.ownToken ?? this.#chain.network.tokens.USDC;
    const most = this.#settings.ownPool ?? OWN_POOL;
    for (const line of lines) {
      try {
        const worth = await this.#settings.price(token);
        const full = microDollarsToUnits(most, worth);
        const key = this.#keyFor(line.id);
        const own = this.#store.ownPool(line.id);
        const pool = own?.pass_key === key.publicKey() ? await this.read(own.pool) : null;
        const sponsor = new Address(sponsorKey.publicKey()).toScVal();
        const price = await this.pricePerSecond(token);
        // A pool's price never changes. When ours has moved by more than a tenth, close it and open another; a call on it goes first.
        const stale = pool !== null && (pool.pricePerSecond * 10n < price * 9n || pool.pricePerSecond * 9n > price * 10n);
        if (own && pool && pool.stoppedAt === null && stale && pool.held === 0n) {
          await this.#send('stop', [u32(own.pool)], sponsorKey);
        } else if (own && pool && pool.stoppedAt === null) {
          if (pool.free + pool.held >= microDollarsToUnits(most * 3n / 10n, worth)) continue;
          await this.#send('fund', [u32(own.pool), sponsor, i128(full - pool.free)], sponsorKey);
          continue;
        }
        const sent = await againIfBeaten(() => this.#send('open', [
          sponsor, new Address(token).toScVal(), new Address(collectKey.publicKey()).toScVal(), passBytes(key.publicKey()),
          nativeToScVal(line.id, { type: 'string' }), i128(price), i128(full),
        ], sponsorKey));
        this.#store.setOwnPool(line.id, Number(sent.returned), key.publicKey());
      } catch (error) {
        console.error(`money behind ${line.id}:`, (error as Error).message);
      }
    }
  }

  #send(fn: string, args: xdr.ScVal[], payer = this.#settings.collectKey): Promise<Sent> {
    return this.#chain.send(new Contract(this.contract).call(fn, ...args), payer);
  }

  #keyFor(line: string): Keypair {
    return Keypair.fromRawEd25519Seed(createHmac('sha256', this.#settings.secret).update(`pool:${this.contract}:${line}`).digest());
  }

  #now(): number {
    return this.#settings.now?.() ?? Date.now();
  }
}

const nothing: Finished = { seconds: 0, total: '0', charge: '0', signature: null };
const u32 = (value: number) => nativeToScVal(value, { type: 'u32' });
const i128 = (value: bigint) => nativeToScVal(value, { type: 'i128' });
const passBytes = (publicKey: string) => nativeToScVal(Keypair.fromPublicKey(publicKey).rawPublicKey(), { type: 'bytes' });
