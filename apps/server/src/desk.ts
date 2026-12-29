import { createHmac, randomBytes } from 'node:crypto';
import type { Keypair } from '@stellar/stellar-sdk';
import { Meter, type Bill, UNITS_PER_TOKEN, divideUp, perSecond, secondsAffordable, totalAt, verifyTotal } from '@tolvo/meter';
import type { Deposit } from '@tolvo/ledger';
import { verifyTalked, type PassTerms } from '@tolvo/collect';
import { ChainError, type Chain } from './chain.ts';
import { Refusal, SENTENCES, type Code } from './codes.ts';
import { poolName, type Collect } from './collect.ts';
import { Limits, type LimitSettings, type WantedCall } from './limits.ts';
import { ECHO, findLine, type Line } from './lines.ts';
import { readNumber } from './numbers.ts';
import type { CarrierRecord, PhoneCompany, PhoneEvents } from './phone/phone.ts';
import { dialName } from './phone/telnyx.ts';
import { currencyOf } from './network.ts';
import { microDollarsToUnits, type Price } from './prices.ts';
import type { CallRow, DepositRow, Store } from './store.ts';

/** Drop the line slightly early, so talking never runs past what was paid for. */
const HANG_UP_LEAD_MS = 300;
const QUOTE_LIVES_MS = 60_000;
const SECONDS_BEFORE_DIALLING = 5;
const SHORTEST_CALL = 60;
const HOUR_MS = 3_600_000;
/** How often one call may ask for a price to carry on at. */
const MOST_ASKS = 5;

export interface DeskSettings extends LimitSettings {
  collectKey: Keypair;
  /** Secret that turns a phone number into a mark nobody can turn back. */
  numberHashKey: string;
  /** How long the echo line may be kept, if not as long as the line itself says. */
  echoSeconds?: number;
  /** Says whether deposits in a token are taken. Without it, XLM only. */
  accepts?: (token: string) => boolean;
}

export type ToBrowser =
  | { type: 'setting_aside' }
  | { type: 'dial'; loginToken: string | null; dial: string }
  /** `again` lets this browser, and nobody else, pick the call up after its connection drops. */
  | { type: 'answered'; talkedMs: number; again: string }
  | { type: 'ended'; code: Code; sentence: string; seconds: number; charge: string }
  | { type: 'settled'; hash: string | null }
  /** The company's part is over and the caller's own deposit pays from here on, under this bill. */
  | { type: 'carried_on'; call: string };

export interface Quote {
  id: string;
  deposit: string;
  line: string;
  country: string;
  real: boolean;
  /** What the deposit is held in: XLM or USDC. */
  currency: string;
  ratePerSecond: string;
  /** Micro-dollars per minute, before converting to the deposit's currency. */
  dollarsPerMinute: string;
  settledBefore: string;
  deposited: string;
  maxSeconds: number;
  price: { value: string; at: number };
  expiresAt: number;
  /** Set when a company pays for the call. `call` is this call's number on the caller's pass. */
  collect?: { contract: string; pool: number; call: number };
}

/** A caller's pass, as the browser shows it to us. */
export interface ShownPass extends PassTerms {
  pool: number;
  signature: Uint8Array;
}

/** How often we look whether a company has stopped its line during a call. */
const LOOK_AT_POOL_MS = 2_000;

/** The caller's own part of a call that starts on a company's money. Nothing of it is written down until it begins. */
interface Next {
  row: Partial<CallRow> & { id: string; deposit: string; settled_before: string };
  meter: Meter;
  signed: { second: number; signature: string }[];
}

interface Live {
  /** What the phone company and the browser know the call by. */
  key: string;
  /** The bill being written: the same, until the caller carries on with their own money. */
  id: string;
  meter: Meter;
  number: string | null;
  phone: PhoneCompany;
  tell: (message: ToBrowser) => void;
  timer: NodeJS.Timeout | null;
  watch: NodeJS.Timeout | null;
  dialled: boolean;
  over: boolean;
  /** True while the company's pool is being read. */
  looking: boolean;
  again: string;
  /** Set when a company pays. The money is set aside on Stellar before the phone rings. */
  shown: ShownPass | null;
  /** The browser said before the phone rang that the caller has a deposit and may carry on with it. */
  mayCarryOn: boolean;
  asked: number;
  next: Next | null;
  /** When the phone was picked up, whoever pays now. */
  answeredAt: number;
}

export class Desk implements PhoneEvents {
  readonly #chain: Chain;
  readonly #store: Store;
  readonly #price: (token: string) => Promise<Price>;
  readonly #settings: DeskSettings;
  readonly #collectCalls: Collect | null;
  readonly #limits: Limits;
  #phones!: { echo: PhoneCompany; real: PhoneCompany | null };
  readonly #live = new Map<string, Live>();
  /** Typed numbers wait here between the quote and the call, and are never written down. */
  readonly #numbers = new Map<string, string>();
  /** Passes wait here between the quote and the call, like typed numbers. */
  readonly #passes = new Map<string, { shown: ShownPass; mayCarryOn: boolean }>();
  readonly #settling = new Map<string, Promise<void>>();
  /** Deposits being sent back right now. */
  readonly #closing = new Set<string>();

  constructor(chain: Chain, store: Store, price: (token: string) => Promise<Price>, settings: DeskSettings, collect: Collect | null = null) {
    this.#chain = chain;
    this.#store = store;
    this.#price = price;
    this.#settings = settings;
    this.#collectCalls = collect;
    this.#limits = new Limits(store, settings);
  }

  usePhones(phones: { echo: PhoneCompany; real: PhoneCompany | null }): void {
    this.#phones = phones;
  }

  /** The most seconds a dialled number or a company's line may be kept. */
  get longestCall(): number {
    return this.#limits.longestCall;
  }

  /** The most seconds one call to a line may last. */
  secondsOn(line: Line): number {
    return line.company ? this.longestCall : line.id === ECHO.id ? this.#settings.echoSeconds ?? line.maxSeconds : line.maxSeconds;
  }

  #asLong(line: Line | undefined): Line | undefined {
    return line && { ...line, maxSeconds: this.secondsOn(line) };
  }

  get realCallsLive(): number {
    return [...this.#live.values()].filter((call) => call.phone.real).length;
  }

  /** Reads the deposit from the ledger and takes it only if every setting is one we expect. */
  async acceptDeposit(address: string): Promise<Deposit> {
    const deposit = await this.#chain.readDeposit(address);
    if (!deposit) throw new Refusal('DEPOSIT_UNKNOWN');
    const { network } = this.#chain;
    if (
      deposit.codeHash !== network.depositCode ||
      deposit.recipient !== this.#settings.collectKey.publicKey() ||
      !(this.#settings.accepts?.(deposit.token) ?? deposit.token === network.tokens.XLM) ||
      deposit.refundWait !== network.refundWait
    ) {
      throw new Refusal('DEPOSIT_REFUSED');
    }
    this.#store.addDeposit({
      address, caller: deposit.caller, token: deposit.token, payer_key: deposit.payerKey, opened_at: Date.now(),
    });
    return deposit;
  }

  async quote(ask: { deposit: string; line?: string; number?: string }, visitor: string): Promise<Quote> {
    this.#mayPay(ask.deposit);
    const line = ask.line === undefined ? null : this.#asLong(findLine(ask.line));
    if (ask.line !== undefined && !line) throw new Refusal('BAD_REQUEST');
    const target = line ?? { ...readNumber(ask.number ?? ''), id: 'typed', maxSeconds: this.longestCall };
    const real = target.number !== null;
    const mark = line || !target.number ? null : this.markOf(target.number);
    if (real) this.#allow({ visitor, line: target.id, company: line?.company ?? false, number: target.number!, mark });

    const { row, quote } = await this.#priceOn(ask.deposit, target, visitor);
    this.#store.addCall({ ...row, number_mark: mark });
    if (target.number) {
      this.#numbers.set(row.id, target.number);
      setTimeout(() => this.#numbers.delete(row.id), QUOTE_LIVES_MS).unref();
    }
    return quote;
  }

  /** Refuses a deposit that can't start paying for a call right now. */
  #mayPay(address: string): DepositRow {
    const known = this.#store.deposit(address);
    if (!known) throw new Refusal('DEPOSIT_UNKNOWN');
    if (known.service_gone) throw new Refusal('SERVICE_GONE');
    if (this.#callOn(address)) throw new Refusal('DEPOSIT_IN_CALL');
    if (this.#closing.has(address)) throw new Refusal('DEPOSIT_CLOSING');
    return known;
  }

  /** What a call would cost on this deposit now, starting from what the ledger says it has paid. */
  async #priceOn(address: string, target: Pick<Line, 'id' | 'country' | 'number' | 'pricePerMinute' | 'maxSeconds'>, visitor: string) {
    const known = this.#mayPay(address);
    // The last call has to be collected first, or this one would start from the wrong total.
    await this.#settling.get(address);
    if (this.#store.callsFor(address).some((call) => call.state === 'ended')) throw new Refusal('DEPOSIT_IN_CALL');

    const [deposit, price] = await Promise.all([this.#chain.readDeposit(address), this.#price(known.token)]);
    if (!deposit) throw new Refusal('DEPOSIT_UNKNOWN');
    if (deposit.closesAt !== null) throw new Refusal('DEPOSIT_CLOSING');
    const rate = perSecond(microDollarsToUnits(target.pricePerMinute, price));
    const deposited = deposit.balance + deposit.settled;
    // A node that is a moment behind still shows the total from before the last call. We know better.
    const collected = this.#store.lastTotal(address);
    const settled = collected > deposit.settled ? collected : deposit.settled;
    if (secondsAffordable(deposited, settled, rate) < SHORTEST_CALL) throw new Refusal('DEPOSIT_LOW');

    const now = Date.now();
    const real = target.number !== null;
    const row = {
      id: randomBytes(12).toString('hex'),
      deposit: address,
      line: target.id,
      country: target.country,
      real: real ? 1 : 0,
      rate: rate.toString(),
      settled_before: settled.toString(),
      deposited: deposited.toString(),
      max_seconds: target.maxSeconds,
      price_value: price.value.toString(),
      price_at: price.at,
      quoted_at: now,
      visitor,
      state: 'quoted' as const,
    };
    const quote: Quote = {
      id: row.id,
      deposit: row.deposit,
      line: row.line,
      country: row.country,
      real,
      currency: currencyOf(this.#chain.network, known.token) ?? 'XLM',
      ratePerSecond: row.rate,
      dollarsPerMinute: target.pricePerMinute.toString(),
      settledBefore: row.settled_before,
      deposited: row.deposited,
      maxSeconds: row.max_seconds,
      price: { value: row.price_value, at: price.at },
      expiresAt: now + QUOTE_LIVES_MS,
    };
    return { row, quote, payerKey: known.payer_key };
  }

  /**
   * The caller wants to go on with their own money when the company's part of this call is used up. The answer is
   * a price; the browser agrees by signing the first seconds at it. The phone line never drops in between.
   */
  async carryOn(callId: string, address: string): Promise<Quote> {
    const live = this.#live.get(callId);
    if (!live || live.over || !live.shown || !live.mayCarryOn || ++live.asked > MOST_ASKS) throw new Refusal('CANNOT_CARRY_ON');
    live.next = null;
    const { line: id, visitor } = this.#store.call(callId)!;
    const line = this.#asLong(this.#collectCalls!.lineOf(id))!;
    const { row, quote, payerKey } = await this.#priceOn(address, line, visitor);
    if (live.over || !live.shown) throw new Refusal('CANNOT_CARRY_ON');
    live.next = { row: { ...row, carries: callId }, meter: this.#meterFor(row, payerKey), signed: [] };
    return quote;
  }

  /** The caller changed their mind: the call ends when the company's part does. */
  stayFree(callId: string): void {
    const live = this.#live.get(callId);
    if (live) live.next = null;
  }

  /** Takes a call the company pays for. The caller has no account and no money here, only a pass. */
  async quoteFree(shown: ShownPass, visitor: string, mayCarryOn = false): Promise<Quote> {
    const collect = this.#collectCalls;
    if (!collect) throw new Refusal('POOL_UNKNOWN');
    const pool = await collect.accept(shown.pool);
    const address = poolName(collect.contract, shown.pool);
    if (this.#store.deposit(address)!.service_gone) throw new Refusal('SERVICE_GONE');
    const line = this.#asLong(collect.lineOf(pool.line))!;
    const real = line.number !== null;
    if (real) this.#allow({ visitor, line: line.id, company: line.company ?? false, number: line.number!, mark: null });
    if (this.#callWith(shown.pass) || this.#store.passWaiting(shown.pass)) throw new Refusal('PASS_IN_CALL');
    const { call, seconds } = await collect.judge(shown, pool, line.maxSeconds);

    const now = Date.now();
    const row = {
      id: randomBytes(12).toString('hex'), deposit: address, line: line.id, country: line.country, real: real ? 1 : 0,
      rate: pool.pricePerSecond.toString(), settled_before: '0', deposited: (pool.pricePerSecond * BigInt(seconds)).toString(),
      max_seconds: seconds, price_value: '0', price_at: 0, quoted_at: now, visitor, state: 'quoted' as const,
      pass: shown.pass, pass_call: call,
    };
    const price = await this.#price(pool.token);
    row.price_value = price.value.toString();
    row.price_at = price.at;
    this.#store.addCall(row);
    this.#passes.set(row.id, { shown, mayCarryOn });
    if (line.number) this.#numbers.set(row.id, line.number);
    setTimeout(() => { this.#passes.delete(row.id); this.#numbers.delete(row.id); }, QUOTE_LIVES_MS).unref();
    return {
      id: row.id, deposit: address, line: line.id, country: line.country, real,
      currency: currencyOf(this.#chain.network, pool.token) ?? 'XLM', ratePerSecond: row.rate,
      dollarsPerMinute: line.pricePerMinute.toString(), settledBefore: '0', deposited: row.deposited, maxSeconds: seconds,
      price: { value: row.price_value, at: price.at }, expiresAt: now + QUOTE_LIVES_MS,
      collect: { contract: collect.contract, pool: shown.pool, call },
    };
  }

  /** Opens the meter for a quoted call. Nothing rings until the first seconds are paid for. */
  begin(callId: string, tell: Live['tell'], again?: string): void {
    const row = this.#store.call(callId);
    if (row && again && this.#resume(row, tell, again)) return;
    if (!row || row.state !== 'quoted' || Date.now() > row.quoted_at + QUOTE_LIVES_MS) throw new Refusal('QUOTE_GONE');
    const deposit = this.#store.deposit(row.deposit)!;
    if (deposit.service_gone) throw new Refusal('SERVICE_GONE');
    const { shown = null, mayCarryOn = false } = this.#passes.get(callId) ?? {};
    if (row.pass && !shown) throw new Refusal('QUOTE_GONE');
    if (shown ? this.#callWith(shown.pass) : this.#callOn(row.deposit)) throw new Refusal(shown ? 'PASS_IN_CALL' : 'DEPOSIT_IN_CALL');
    if (!shown) this.#stillPrices(row);
    const phone = row.real ? this.#phones.real : this.#phones.echo;
    const number = this.#numbers.get(callId) ?? null;
    if (!phone || (row.real && !number)) throw new Refusal('PHONE_COMPANY_DOWN');
    // Asked again: other calls may have begun since we gave this price.
    if (number) this.#allow({ visitor: row.visitor, line: row.line, company: this.#isCompany(row.line), number, mark: row.number_mark });
    this.#numbers.delete(callId);
    this.#passes.delete(callId);
    const ref = shown && this.#collectCalls!.ref(shown.pool);

    const live: Live = {
      key: callId, id: callId, number, phone, tell, timer: null, watch: null, dialled: false, over: false, looking: false,
      again: randomBytes(16).toString('hex'), shown, mayCarryOn, asked: 0, next: null, answeredAt: 0,
      meter: this.#meterFor(row, deposit.payer_key, ref ? (second, _total, signature) => verifyTalked(ref, shown!.pass, row.pass_call!, second, signature) : undefined),
    };
    this.#live.set(callId, live);
    this.#store.updateCall(callId, { state: 'ringing' });
    // A caller who never pays, or a phone company that never replies, must not hold a line.
    live.timer = setTimeout(() => this.#end(live, live.dialled ? 'NO_ANSWER' : 'PAYMENT_STOPPED', Date.now()), 60_000);
  }

  #meterFor(row: Pick<CallRow, 'deposit' | 'settled_before' | 'deposited' | 'rate' | 'max_seconds'>, payerKey: string, check?: ConstructorParameters<typeof Meter>[1]): Meter {
    return new Meter({
      networkPassphrase: this.#chain.network.passphrase,
      deposit: row.deposit,
      payerKey,
      settledBefore: BigInt(row.settled_before),
      deposited: BigInt(row.deposited),
      ratePerSecond: BigInt(row.rate),
      maxSeconds: row.max_seconds,
    }, check);
  }

  /**
   * The browser's connection dropped and came back. The call goes on if its paid seconds have not run out; if they
   * have, the browser hears how it ended. Only a call that was answered can be picked up again.
   */
  #resume(row: CallRow, tell: Live['tell'], again: string): boolean {
    const live = this.#live.get(row.id);
    if (live) {
      if (live.meter.answeredAt === null || again !== live.again) return false;
      live.tell = tell;
      tell({ type: 'answered', talkedMs: Date.now() - live.answeredAt, again });
      if (live.id !== live.key) tell({ type: 'carried_on', call: live.id });
      return true;
    }
    if (row.answered_at === null || row.code === null) return false;
    const own = this.#store.carriedOn(row.id);
    if (own?.code) {
      tell({ type: 'carried_on', call: own.id });
      row = own;
    }
    const code = row.code as Code;
    tell({ type: 'ended', code, sentence: SENTENCES[code], seconds: row.seconds ?? 0, charge: row.charge ?? '0' });
    const lane = row.pass ? row.id : row.deposit;
    void (this.#settling.get(lane) ?? Promise.resolve()).then(() => {
      const now = this.#store.call(row.id);
      if (now?.state === 'settled') tell({ type: 'settled', hash: now.settle_hash });
    });
    return true;
  }

  /** A price starts from what the deposit had paid when we gave it. Once anything has happened to the deposit, it is no good. */
  #stillPrices(row: Pick<CallRow, 'deposit' | 'settled_before'>): void {
    if (this.#closing.has(row.deposit)) throw new Refusal('DEPOSIT_CLOSING');
    if (this.#store.callsFor(row.deposit).some((call) => call.state === 'ended')) throw new Refusal('DEPOSIT_IN_CALL');
    if (this.#store.lastTotal(row.deposit) > BigInt(row.settled_before)) throw new Refusal('QUOTE_GONE');
  }

  /** Takes signed seconds from the browser. `bill` says which part of the call they pay for, if it has two. */
  async paid(callId: string, seconds: { second: number; signature: string }[], bill?: string): Promise<void> {
    const live = this.#live.get(callId);
    if (!live || live.over) return;
    if (bill && bill !== live.id) {
      // Anything else is an old second, sent again after the company's part was closed.
      if (live.next?.row.id === bill) this.#paidAhead(live, live.next, seconds);
      return;
    }
    const { settledBefore, ratePerSecond } = live.meter.terms;
    for (const { second, signature } of seconds) {
      if (!Number.isSafeInteger(second) || second < 1) throw new Refusal('BAD_REQUEST');
      const before = live.meter.paidThrough;
      const refused = live.meter.accept(second, totalAt(settledBefore, ratePerSecond, second), Buffer.from(signature, 'hex'));
      if (refused) break;
      if (live.meter.paidThrough > before) this.#store.keepSecond(live.id, second, signature);
    }
    if (live.meter.answeredAt !== null) this.#schedule(live);
    else if (!live.dialled && live.meter.paidThrough >= SECONDS_BEFORE_DIALLING) await this.#dial(live);
  }

  /** The first seconds of the caller's own part, signed while the company still pays. */
  #paidAhead(live: Live, next: Next, seconds: { second: number; signature: string }[]): void {
    if (next.meter.paidThrough === 0) {
      // Only a signature shows whose deposit this is, so only now is it kept for this call.
      this.#mayPay(next.row.deposit);
      this.#stillPrices(next.row);
    }
    const { settledBefore, ratePerSecond } = next.meter.terms;
    for (const { second, signature } of seconds) {
      if (!Number.isSafeInteger(second) || second < 1) throw new Refusal('BAD_REQUEST');
      const before = next.meter.paidThrough;
      if (next.meter.accept(second, totalAt(settledBefore, ratePerSecond, second), Buffer.from(signature, 'hex'))) break;
      if (next.meter.paidThrough > before) next.signed.push({ second, signature });
    }
  }

  /** The company's part is used up to its last second. The same call goes on, and the caller's deposit pays from that second. */
  #goOn(live: Live, { row, meter, signed }: Next, at: number): void {
    const first = live.id;
    this.#writeBill(first, live.meter.finish(at), 'CARRIED_ON', at);
    this.#store.addCall({ ...row, state: 'talking', answered_at: at });
    for (const { second, signature } of signed) this.#store.keepSecond(row.id, second, signature);
    if (live.watch) clearInterval(live.watch);
    Object.assign(live, { id: row.id, meter, shown: null, next: null } satisfies Partial<Live>);
    meter.answered(at);
    live.tell({ type: 'carried_on', call: row.id });
    this.#schedule(live);
    void this.#checkDeposit(live);
    live.watch = setInterval(() => void this.#checkDeposit(live), 10_000);
    void this.#settle(first);
  }

  hangUp(callId: string): void {
    const live = this.#live.get(callId);
    if (live) this.#end(live, 'YOU_HUNG_UP', Date.now());
  }

  answered(callId: string, at: number): void {
    const live = this.#live.get(callId);
    if (!live || live.over) return;
    // Phone company clocks can differ from ours a little; never trust a time from the future or long ago.
    const now = Date.now();
    const answeredAt = at <= now && now - at < 5_000 ? at : now;
    live.meter.answered(answeredAt);
    live.answeredAt = answeredAt;
    this.#store.updateCall(callId, { state: 'talking', answered_at: answeredAt });
    live.tell({ type: 'answered', talkedMs: now - answeredAt, again: live.again });
    this.#schedule(live);
    if (!live.shown) void this.#checkDeposit(live);
    live.watch = live.shown
      ? setInterval(() => void this.#checkPool(live), LOOK_AT_POOL_MS)
      : setInterval(() => void this.#checkDeposit(live), 10_000);
  }

  ended(callId: string, at: number, why: 'hung_up' | 'no_answer' | 'failed'): void {
    const live = this.#live.get(callId);
    if (!live) return;
    this.#end(live, why === 'hung_up' ? 'THEY_HUNG_UP' : why === 'no_answer' ? 'NO_ANSWER' : 'CALL_FAILED', Math.min(at, Date.now()));
  }

  /** Written down so that a restart in the middle of a call can still hang up. */
  sides(callId: string, sides: string[]): void {
    this.#store.updateCall(callId, { carrier_sides: JSON.stringify(sides) });
  }

  /** Keeps the phone company's account of a call beside ours, so the bill can show both. */
  record(callId: string, record: CarrierRecord): void {
    const row = this.#store.call(callId);
    if (!row) return;
    const cost = record.costMicroDollars === undefined ? null
      : Math.round(Number(row.carrier_cost ?? '0') * 1e6) + record.costMicroDollars;
    this.#store.updateCall(callId, {
      carrier_seconds: record.seconds ?? row.carrier_seconds,
      carrier_billed: record.billedSeconds ?? row.carrier_billed,
      carrier_cost: cost === null ? row.carrier_cost : (cost / 1e6).toFixed(4),
      carrier_notice: row.carrier_notice ?? (record.notice ? JSON.stringify(record.notice) : null),
    });
  }

  /** A one-way mark for a phone number. The same number always gives the same mark; the mark gives nothing back. */
  markOf(number: string): string {
    return createHmac('sha256', this.#settings.numberHashKey).update(`number:${number}`).digest('hex').slice(0, 32);
  }

  /** Puts a number on the list we never call. */
  neverCall(number: string): void {
    this.#store.block(this.markOf(number), Date.now());
  }

  /** The limits we hold calls to, for anyone to read. */
  get limits() {
    return this.#limits.shown;
  }

  /** What the status page shows. Nothing here says who called. */
  status(now = Date.now()) {
    return this.#limits.left(this.realCallsLive, now);
  }

  /** The caller asked to see what happens when we disappear. We stop answering for this deposit, for good. */
  vanish(deposit: string): void {
    this.#store.setServiceGone(deposit);
    const live = this.#callOn(deposit);
    if (live?.next?.row.deposit === deposit) live.next = null;
    else if (live) this.#end(live, 'SERVICE_GONE', Date.now());
  }

  /** Sends the rest of the deposit back now. The caller signs the total already collected. */
  async close(address: string, signature: Uint8Array): Promise<{ hash: string }> {
    const known = this.#store.deposit(address);
    if (!known) throw new Refusal('DEPOSIT_UNKNOWN');
    if (known.service_gone) throw new Refusal('SERVICE_GONE');
    if (this.#callOn(address)) throw new Refusal('DEPOSIT_IN_CALL');
    if (this.#closing.has(address)) throw new Refusal('DEPOSIT_CLOSING');
    this.#closing.add(address);
    try {
      await this.#settling.get(address);
      // Closing at an older total would give away a call that was made, and leave its bill open for good.
      for (const row of this.#store.callsFor(address)) if (row.state === 'ended') await this.#settle(row.id);
      if (this.#store.callsFor(address).some((row) => row.state === 'ended')) throw new Refusal('BILL_WAITING');
      const deposit = await this.#chain.readDeposit(address);
      if (!deposit) throw new Refusal('DEPOSIT_UNKNOWN');
      if (!verifyTotal({ networkPassphrase: this.#chain.network.passphrase, deposit: address }, deposit.settled, signature, known.payer_key)) {
        throw new Refusal('BILL_WAITING');
      }
      const { hash } = await this.#chain.close(address, deposit.settled, signature, this.#settings.collectKey);
      this.#store.dropQuotes(address);
      return { hash };
    } finally {
      this.#closing.delete(address);
    }
  }

  /** After a restart: hang up whatever was live and bill only what is certain, in the caller's favour. */
  async recover(): Promise<void> {
    for (const row of this.#store.callsIn('ringing', 'talking')) {
      const talked = row.answered_at === null ? 0 : Math.max(0, row.paid_through - SECONDS_BEFORE_DIALLING);
      const total = totalAt(BigInt(row.settled_before), BigInt(row.rate), talked);
      this.#store.updateCall(row.id, {
        state: 'ended',
        code: 'SERVICE_RESTARTED',
        ended_at: Date.now(),
        seconds: talked,
        total: total.toString(),
        charge: (BigInt(row.rate) * BigInt(talked)).toString(),
        signature: talked === 0 ? null : this.#store.keptSecond(row.id, talked),
      });
      // The phone company knows a call in two parts by its first.
      const known = row.carries ? this.#store.call(row.carries)!.carrier_sides : row.carrier_sides;
      const sides = known === null ? [] : (JSON.parse(known) as string[]);
      if (sides.length > 0) void this.#phones.real?.drop?.(sides).catch((error: Error) => console.error('hang up after a restart:', error.message));
    }
    await this.settleWaiting();
  }

  /** Tries again for every finished call whose bill is not on the ledger yet. */
  async settleWaiting(): Promise<void> {
    this.#store.dropOldQuotes(Date.now() - HOUR_MS);
    for (const row of this.#store.callsIn('ended')) await this.#settle(row.id);
  }

  async stop(): Promise<void> {
    for (const live of this.#live.values()) this.#end(live, 'SERVICE_RESTARTED', Date.now());
    await Promise.allSettled(this.#settling.values());
  }

  #allow(wanted: WantedCall): void {
    if (!this.#phones.real && !this.#settings.realCallsOff) throw new Refusal('PHONE_COMPANY_DOWN');
    this.#limits.check(wanted, this.realCallsLive);
  }

  #isCompany(line: string): boolean {
    return (this.#collectCalls?.lineOf(line) ?? findLine(line))?.company ?? false;
  }

  #callOn(deposit: string): Live | undefined {
    return [...this.#live.values()].find((live) => !live.over
      && (live.meter.terms.deposit === deposit || (live.next !== null && live.next.meter.paidThrough > 0 && live.next.row.deposit === deposit)));
  }

  #callWith(pass: string): Live | undefined {
    return [...this.#live.values()].find((live) => live.shown?.pass === pass && !live.over);
  }

  async #dial(live: Live): Promise<void> {
    live.dialled = true;
    if (live.shown) {
      live.tell({ type: 'setting_aside' });
      // Written down first: if we stop here, or never hear back, settling looks for the money and frees it.
      this.#store.updateCall(live.id, { hold: 'sending' });
      try {
        const { hash, call } = await this.#collectCalls!.start(live.shown, live.meter.limit);
        this.#store.updateCall(live.id, { start_hash: hash, hold: 'held' });
        // The caller signs for one call number only, so any other number could never be collected.
        if (call !== this.#store.call(live.id)!.pass_call) {
          this.#store.updateCall(live.id, { hold: 'none' });
          await this.#collectCalls!.release(live.shown.pool, live.shown.pass);
          return this.#end(live, 'HOLD_FAILED', Date.now());
        }
      } catch (error) {
        console.error('setting money aside:', (error as Error).message);
        if (error instanceof ChainError && error.reason !== 'unconfirmed') this.#store.updateCall(live.id, { hold: 'none' });
        // Anything else may have gone through all the same.
        if (error instanceof ChainError && error.hash) this.#store.updateCall(live.id, { start_hash: error.hash });
        if (live.over) return this.#settleAndTell(live);
        return this.#end(live, 'HOLD_FAILED', Date.now());
      }
      // They hung up while the money was being set aside. Settling frees it.
      if (live.over) return this.#settleAndTell(live);
    } else {
      // The deposit was read when we gave the price. Its owner may have taken the money back since.
      await this.#checkDeposit(live);
      if (live.over) return;
    }
    try {
      // The phone company's own time limit is fixed before the phone rings, so it has to leave room for both parts.
      const more = live.mayCarryOn ? this.secondsOn(this.#collectCalls!.lineOf(this.#store.call(live.key)!.line)!) : 0;
      const { loginToken } = await live.phone.prepare({ id: live.key, number: live.number, maxSeconds: live.meter.limit + more });
      if (live.over) return void live.phone.hangUp(live.key);
      live.tell({ type: 'dial', loginToken, dial: live.number ? dialName(live.key) : ECHO.id });
    } catch (error) {
      console.error('phone company:', (error as Error).message);
      this.#end(live, 'PHONE_COMPANY_DOWN', Date.now());
    }
  }

  #schedule(live: Live): void {
    if (live.timer) clearTimeout(live.timer);
    const cutOffAt = live.meter.cutOffAt()!;
    live.timer = setTimeout(() => {
      const { paidThrough, limit, terms } = live.meter;
      if (paidThrough === limit && live.next && live.next.meter.paidThrough > 0) return this.#goOn(live, live.next, cutOffAt);
      const code = paidThrough < limit ? 'PAYMENT_STOPPED' : limit === terms.maxSeconds ? 'TIME_LIMIT' : 'DEPOSIT_EMPTY';
      this.#end(live, code, Math.min(Date.now(), cutOffAt));
    }, Math.max(0, cutOffAt - HANG_UP_LEAD_MS - Date.now()));
  }

  /** The caller can start taking the money back at any moment, even mid-call. What was put in never shrinks otherwise. */
  async #checkDeposit(live: Live): Promise<void> {
    const deposit = await this.#chain.readDeposit(live.meter.terms.deposit).catch(() => null);
    if (!deposit) return;
    if (deposit.closesAt !== null || deposit.balance + deposit.settled < live.meter.terms.deposited) this.#end(live, 'DEPOSIT_CLOSING', Date.now());
  }

  /** The company can stop its line at any moment. Its stop is on Stellar, so we find out by looking. */
  async #checkPool(live: Live): Promise<void> {
    // A slow node must not have the next question piled on top of the last.
    if (live.looking) return;
    live.looking = true;
    const pool = await this.#collectCalls!.read(live.shown!.pool).catch((error: Error) => {
      console.error('looking at the pool:', error.message);
      return null;
    });
    live.looking = false;
    if (pool && pool.stoppedAt !== null) this.#end(live, 'LINE_STOPPED', Date.now());
  }

  #end(live: Live, code: Code, at: number): void {
    if (live.over) return;
    live.over = true;
    if (live.timer) clearTimeout(live.timer);
    if (live.watch) clearInterval(live.watch);
    const bill = live.meter.finish(at);
    this.#writeBill(live.id, bill, code, at);
    void live.phone.hangUp(live.key).catch((error: Error) => console.error('hang up:', error.message));
    this.#live.delete(live.key);
    live.tell({ type: 'ended', code, sentence: SENTENCES[code], seconds: bill.seconds, charge: bill.charge.toString() });
    void this.#settleAndTell(live);
  }

  #writeBill(id: string, bill: Bill, code: Code, at: number): void {
    this.#store.updateCall(id, {
      state: 'ended',
      code,
      ended_at: at,
      seconds: bill.seconds,
      total: bill.total.toString(),
      charge: bill.charge.toString(),
      signature: bill.signature ? Buffer.from(bill.signature).toString('hex') : null,
    });
  }

  async #settleAndTell(live: Live): Promise<void> {
    // An earlier look may have begun before we knew whether the money was set aside.
    await this.#settling.get(live.id);
    await this.#settle(live.id);
    const row = this.#store.call(live.id);
    if (row?.state === 'settled') live.tell({ type: 'settled', hash: row.settle_hash });
  }

  #settle(callId: string): Promise<void> {
    const row = this.#store.call(callId);
    if (!row || row.state !== 'ended') return Promise.resolve();
    // One deposit pays for one call at a time. Many calls can share a company's pool.
    const lane = row.pass ? row.id : row.deposit;
    const running = this.#settling.get(lane);
    if (running) return running;
    const work = (row.pass ? this.#collectFree(row) : this.#collect(row)).finally(() => this.#settling.delete(lane));
    this.#settling.set(lane, work);
    return work;
  }

  /** Collects a call from the company's pool, or frees what was set aside for it. */
  async #collectFree(row: CallRow): Promise<void> {
    const pool = Number(row.deposit.split(':')[1]);
    for (let tries = 0; tries < 3; tries++) {
      try {
        const done = await this.#collectCalls!.finish(pool, this.#store.call(row.id)!, (second) => this.#store.keptSecond(row.id, second));
        // Too early to say. The call stays on the list of those to settle, and is looked at again.
        if (!done) return;
        this.#store.updateCall(row.id, { ...done, state: 'settled' });
        this.#store.dropSeconds(row.id);
        return;
      } catch (error) {
        console.error(`collecting call ${row.id}:`, (error as Error).message);
        await new Promise((next) => setTimeout(next, 2_000 * (tries + 1)));
      }
    }
  }

  async #collect(row: CallRow): Promise<void> {
    const total = BigInt(row.total ?? '0');
    if (!row.signature || BigInt(row.charge ?? '0') === 0n) {
      this.#store.updateCall(row.id, { state: 'settled' });
      this.#store.dropSeconds(row.id);
      return;
    }
    for (let tries = 0; tries < 3; tries++) {
      try {
        const sent = await this.#chain.settle(row.deposit, total, Buffer.from(row.signature, 'hex'), this.#settings.collectKey);
        this.#store.updateCall(row.id, { state: 'settled', settle_hash: sent.hash, settle_ledger: sent.ledger });
        this.#store.dropSeconds(row.id);
        return;
      } catch (error) {
        console.error(`settling call ${row.id}:`, (error as Error).message);
        const hash = error instanceof ChainError ? error.hash : null;
        const now = await this.#chain.readDeposit(row.deposit).catch(() => null);
        if (now && now.settled >= total) {
          this.#store.updateCall(row.id, { state: 'settled', settle_hash: hash });
          this.#store.dropSeconds(row.id);
          return;
        }
        await new Promise((done) => setTimeout(done, 2_000 * (tries + 1)));
      }
    }
  }
}

/** Whole cents in units of a token at its price. */
export function centsToUnits(cents: number, price: Price): bigint {
  return microDollarsToUnits(BigInt(cents) * 10_000n, price);
}

/** Dollar value of a token amount at its price, in micro-dollars. */
export function unitsToMicroDollars(units: bigint, price: Price): bigint {
  return divideUp(units * price.value, UNITS_PER_TOKEN * 100_000_000n);
}
