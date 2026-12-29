import { createHmac } from 'node:crypto';
import { existsSync } from 'node:fs';
import { serveStatic } from '@hono/node-server/serve-static';
import { Contract, Keypair, Address, StrKey, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { isAddress, type Hex } from 'viem';
import { HTTPException } from 'hono/http-exception';
import type { SignedNotice } from '@tolvo/ledger';
import { Collect, canSponsor, poolName } from './collect.ts';
import type { Arrivals } from './arrivals.ts';
import { againIfBeaten, hostCall, type Chain, ChainError } from './chain.ts';
import { Refusal } from './codes.ts';
import type { Config } from './config.ts';
import { centsToUnits, type Desk } from './desk.ts';
import type { TestDollars } from './dollars.ts';
import { ARC, currencyOf, type Currency } from './network.ts';
import { NotSponsored, readSponsored } from './fees.ts';
import { CHECKED_ON, LISTED, isListed } from './directory.ts';
import { LINES } from './lines.ts';
import { readNumber } from './numbers.ts';
import type { OwnLines } from './own-lines.ts';
import type { TelnyxLine } from './phone/telnyx.ts';
import type { Prices } from './prices.ts';
import type { CallRow, Store } from './store.ts';

interface Parts {
  config: Config;
  chain: Chain;
  store: Store;
  desk: Desk;
  prices: Prices;
  telnyx: TelnyxLine | null;
  /** Absent where test dollars are not offered: deposits are then in XLM only. */
  dollars?: Pick<TestDollars, 'ready'> & Partial<Pick<TestDollars, 'stock'>>;
  /** Absent where paying from another chain is not offered. */
  arrivals?: Arrivals;
  /** Absent where our own contract is not deployed: nobody can pay for someone else's call there. */
  collect?: Collect;
  /** Absent where we cannot ring a company with a code. */
  ownLines?: OwnLines;
}

/** Accounts one visitor can have us pay for in a day, where fees are real money. */
const ACCOUNTS_PER_VISITOR = 3;

/** What a request we are still sending is taken to cost until we know, in units of XLM. */
const FEE_ON_ITS_WAY = 5_000_000n;

/** Counts requests per visitor and minute. */
class Pace {
  readonly #counts = new Map<string, number>();
  #minute = 0;
  check(who: string, what: string, most: number): void {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== this.#minute) {
      this.#counts.clear();
      this.#minute = minute;
    }
    const key = `${what}:${who}`;
    const count = (this.#counts.get(key) ?? 0) + 1;
    this.#counts.set(key, count);
    if (count > most) throw new Refusal('TOO_MANY');
  }
}

/** What anyone may see about a finished call. The dialled number is never stored, so it cannot be here. */
function receipt(row: CallRow, chain: Chain, store: Store) {
  return {
    id: row.id, line: row.line, country: row.country, real: row.real === 1, state: row.state, code: row.code,
    currency: currencyOf(chain.network, store.deposit(row.deposit)?.token ?? '') ?? 'XLM',
    deposit: row.deposit, startedAt: row.answered_at, endedAt: row.ended_at, seconds: row.seconds,
    ratePerSecond: row.rate, settledBefore: row.settled_before, total: row.total, charge: row.charge,
    signature: row.signature, settleHash: row.settle_hash, price: { value: row.price_value, at: row.price_at },
    // The phone company's seconds arrive at hang-up; what it billed and charged can follow a little later.
    carrier: row.carrier_seconds === null ? null
      : {
        seconds: row.carrier_seconds, billedSeconds: row.carrier_billed, cost: row.carrier_cost,
        notice: row.carrier_notice === null ? null : (JSON.parse(row.carrier_notice) as SignedNotice),
      },
    network: chain.network.name,
    collect: row.pass === null ? null
      : { contract: row.deposit.split(':')[0]!, pool: Number(row.deposit.split(':')[1]), pass: row.pass, call: row.pass_call!, startHash: row.start_hash },
  };
}

export function buildApi({ config, chain, store, desk, prices, telnyx, dollars, arrivals, collect, ownLines }: Parts): Hono {
  const app = new Hono();
  const pace = new Pace();
  const { network } = config;
  /** Requests whose fee is not written down yet, so many at once cannot slip under the day's ceiling together. */
  const paying = new Set<{ who: string; kind: string }>();

  /** What a deposit can be held in right now, dollars first, each with its price. A missing price means none is fresh. */
  const currencies = async () => {
    const offered: Currency[] = dollars?.ready ? ['USDC', 'XLM'] : ['XLM'];
    return Promise.all(offered.map(async (code) => ({
      code, token: network.tokens[code], price: await prices.of(network.tokens[code]).catch(() => null),
    })));
  };

  /** A daily one-way mark for a visitor, so limits work without keeping addresses. */
  const visitor = (c: Context) => {
    const address = c.req.header('x-real-ip') ?? 'local';
    const day = Math.floor(Date.now() / 86_400_000);
    return createHmac('sha256', config.numberHashKey).update(`${day}:${address}`).digest('hex').slice(0, 24);
  };

  app.onError((error, c) => {
    if (error instanceof Refusal) return c.json({ error: error.code, message: error.message }, error.code === 'TOO_MANY' ? 429 : 400);
    if (error instanceof NotSponsored) return c.json({ success: false, error: error.message, errorCode: 'UNAUTHORIZED' }, 400);
    if (error instanceof ChainError) return c.json({ success: false, error: error.message, errorCode: 'ONCHAIN_FAILED' }, 502);
    // Raised by the framework itself, for example when a request is too large.
    if (error instanceof HTTPException) return error.getResponse();
    console.error(error);
    return c.json({ error: 'FAILED', message: 'Something broke on our side.' }, 500);
  });
  app.use('/api/*', bodyLimit({ maxSize: 64 * 1024 }));

  const read = async <T>(c: Context): Promise<T> => {
    try {
      return (await c.req.json()) as T;
    } catch {
      throw new Refusal('BAD_REQUEST');
    }
  };

  app.get('/api/config', async (c) => {
    const realCalls = telnyx !== null && !config.realCallsOff;
    const offered = await currencies();
    const paysWith = offered.find(({ price }) => price)?.code ?? null;
    const shownLines = LINES.filter((line) => !line.hidden && (realCalls || line.number === null));
    const free = new Set(collect?.freeLines());
    return c.json({
      network: network.name,
      passphrase: network.passphrase,
      rpcUrl: network.rpcUrl,
      historyUrl: network.historyUrl,
      explorer: network.explorer,
      /** Null where money is real: accounts are then not free and nothing is given away. */
      friendbotUrl: network.friendbotUrl,
      accountCode: network.accountCode,
      fingerprintVerifier: network.fingerprintVerifier,
      depositCode: network.depositCode,
      refundWait: network.refundWait,
      currencies: offered.map(({ code, token, price }) => ({
        code, token, price: price && { value: price.value.toString(), at: price.at },
      })),
      /** Another chain a visitor can pay dollars from, or null while that is not possible. */
      otherChain: dollars?.ready && arrivals?.ready ? ARC : null,
      recipient: config.collectKey.publicKey(),
      feePayer: config.feeKey.publicKey(),
      /** Calls a company pays for, through our own contract. Null where it is not deployed. */
      collect: collect && network.collect && paysWith ? {
        ...network.collect,
        currency: paysWith,
        pricePerSecond: (await collect.pricePerSecond(network.tokens[paysWith])).toString(),
        /** Lines we put test money behind, so anyone can ring them free. */
        freeLines: shownLines.filter((line) => free.has(line.id)).map((line) => line.id),
        /** Lines a visitor can put money behind. */
        companyLines: shownLines.filter((line) => canSponsor(line.id)).map((line) => line.id),
        /** Whether a company can add its own number here. */
        ownNumber: ownLines?.open ?? false,
      } : null,
      realCalls,
      typedCalls: realCalls ? config.typedCalls : 'off',
      longestCall: desk.longestCall,
      otherSite: config.otherSite,
      /** Null when there is no hourly limit. */
      realCallsLeft: desk.status().hourLeft,
      lines: shownLines.map((line) => ({
        id: line.id, name: line.name, about: line.about, country: line.country, real: line.number !== null,
        dollarsPerMinute: line.pricePerMinute.toString(), maxSeconds: line.company ? desk.longestCall : line.maxSeconds,
        company: line.company ?? false,
      })),
    });
  });

  // The account kit posts here. We pay the fee only for the requests listed in fees.ts.
  app.post('/api/fees', async (c) => {
    const who = visitor(c);
    pace.check(who, 'fees', 12);
    const body = await read<{ func?: string; auth?: string[] }>(c);
    let func: xdr.HostFunction;
    let auth: xdr.SorobanAuthorizationEntry[];
    try {
      func = xdr.HostFunction.fromXdr(body.func!, 'base64');
      auth = body.auth!.map((entry) => xdr.SorobanAuthorizationEntry.fromXdr(entry, 'base64'));
    } catch {
      throw new Refusal('BAD_REQUEST');
    }
    const offered = await currencies();
    const least = new Map(collect ? await Promise.all(offered.filter(({ price }) => price).map(async ({ token }) => [token, await collect.pricePerSecond(token)] as const)) : []);
    const wanted = readSponsored(func, {
      network,
      recipient: config.collectKey.publicKey(),
      ours: [config.feeKey.publicKey(), config.collectKey.publicKey()],
      maxDeposit: (token) => {
        const price = offered.find((currency) => currency.token === token)?.price;
        return price ? centsToUnits(config.maxDepositCents, price) : null;
      },
      knownDeposit: (address) => store.deposit(address) !== undefined,
      knownCaller: (address) => store.isCaller(address),
      // The price may have moved a little between the page asking and the visitor approving.
      leastPrice: (token) => (least.has(token) ? (least.get(token)! * 95n) / 100n : null),
      poolLine: (line, sponsor) => collect?.mayFund(line, sponsor) ?? false,
      knownPool: (pool) => collect !== undefined && store.deposit(poolName(collect.contract, pool)) !== undefined,
    });
    if (wanted.kind === 'use_deposit' && store.deposit(wanted.deposit)?.service_gone) throw new Refusal('SERVICE_GONE');
    if (config.dailyFees !== null) {
      const known = store.feesSince(Date.now() - 86_400_000, who);
      const units = known.units + BigInt(paying.size) * FEE_ON_ITS_WAY;
      const accounts = known.accounts + [...paying].filter((one) => one.who === who && one.kind === 'make_account').length;
      const coming = wanted.kind === 'make_account' || wanted.kind === 'open_deposit' || wanted.kind === 'open_pool';
      // New visitors stop first. Money that is already here can go home on a further share kept for that.
      if (units >= (coming ? config.dailyFees : config.dailyFees * 2n)) throw new Refusal('FEES_SPENT');
      if (wanted.kind === 'make_account' && accounts >= ACCOUNTS_PER_VISITOR) throw new Refusal('TOO_MANY');
    }
    const wrote = (fee: bigint) => { if (config.dailyFees !== null && fee > 0n) store.addFee(Date.now(), who, wanted.kind, fee); };
    const send = async () => {
      try {
        const sent = await chain.sendForStranger(hostCall(func, auth), config.feeKey);
        wrote(sent.fee);
        return sent;
      } catch (error) {
        if (error instanceof ChainError) wrote(error.fee);
        throw error;
      }
    };
    const mine = { who, kind: wanted.kind };
    paying.add(mine);
    const sent = await (wanted.kind === 'open_pool' ? againIfBeaten(send) : send()).finally(() => paying.delete(mine));
    // Someone may send money to a new account and never open a deposit. They must still be able to send it on.
    if (wanted.kind === 'make_account' && typeof sent.returned === 'string') store.addAccount(sent.returned);
    if (wanted.kind === 'open_deposit' && typeof sent.returned === 'string') await desk.acceptDeposit(sent.returned);
    if (wanted.kind === 'open_pool') await collect!.accept(Number(sent.returned));
    const returned = typeof sent.returned === 'string' || typeof sent.returned === 'number' ? String(sent.returned) : null;
    return c.json({ success: true, hash: sent.hash, status: 'confirmed', returned });
  });

  app.post('/api/test-money', async (c) => {
    const who = visitor(c);
    const { account, currency = 'XLM' } = await read<{ account?: string; currency?: string }>(c);
    if (!network.friendbotUrl || !account || !/^C[A-Z2-7]{55}$/.test(account)) throw new Refusal('BAD_REQUEST');
    if (currency !== 'XLM' && !(currency === 'USDC' && dollars?.ready)) throw new Refusal('BAD_REQUEST');
    if (store.testMoneyBy(who, Date.now() - 86_400_000) >= 40) throw new Refusal('TOO_MANY');
    if (!store.giveTestMoney(account, currency, who, Date.now())) return c.json({ hash: null, already: true });
    try {
      const gift = new Contract(network.tokens[currency]).call(
        'transfer',
        new Address(config.feeKey.publicKey()).toScVal(),
        new Address(account).toScVal(),
        nativeToScVal(config.testMoney[currency], { type: 'i128' }),
      );
      const { hash } = await chain.send(gift, config.feeKey);
      // Buy more in good time, without making this visitor wait for it.
      if (currency === 'USDC') void dollars?.stock?.();
      return c.json({ hash, already: false });
    } catch (error) {
      store.takeBackTestMoney(account, currency);
      throw error;
    }
  });

  // Test dollars on the other chain, for a visitor who has none there. One gift per address.
  app.post('/api/other-chain-money', async (c) => {
    const who = visitor(c);
    pace.check(who, 'other-chain-money', 4);
    const { address, cents } = await read<{ address?: string; cents?: number }>(c);
    if (!arrivals?.ready || !isAddress(address ?? '') || !Number.isInteger(cents) || cents! < 100 || cents! > config.maxDepositCents) {
      throw new Refusal('BAD_REQUEST');
    }
    if (store.testMoneyBy(who, Date.now() - 86_400_000) >= 40) throw new Refusal('TOO_MANY');
    if (!store.giveTestMoney(address!.toLowerCase(), 'ARC', who, Date.now())) return c.json({ hash: null, already: true });
    try {
      // Dollars also pay the network fee there, so a little more than the deposit goes over.
      return c.json({ hash: await arrivals.gift(address as Hex, ((cents! + 10) / 100).toFixed(2)), already: false });
    } catch (error) {
      store.takeBackTestMoney(address!.toLowerCase(), 'ARC');
      throw error;
    }
  });

  // The browser names its payment on the other chain and asks until the money is on Stellar.
  app.post('/api/arrivals', async (c) => {
    pace.check(visitor(c), 'arrivals', 60);
    const { paid } = await read<{ paid?: string }>(c);
    if (!arrivals || !/^0x[0-9a-f]{64}$/.test(paid ?? '')) throw new Refusal('BAD_REQUEST');
    return c.json(await arrivals.check(paid!));
  });

  app.get('/api/deposits/:address', async (c) => {
    const address = c.req.param('address');
    pace.check(visitor(c), 'read', 120);
    const known = store.deposit(address);
    const deposit = known ? await chain.readDeposit(address) : await desk.acceptDeposit(address);
    if (!deposit) throw new Refusal('DEPOSIT_UNKNOWN');
    return c.json({
      address,
      caller: deposit.caller,
      payerKey: deposit.payerKey,
      currency: currencyOf(network, deposit.token) ?? 'XLM',
      balance: deposit.balance.toString(),
      settled: deposit.settled.toString(),
      closesAt: deposit.closesAt,
      serviceGone: known?.service_gone === 1,
      calls: store.callsFor(address).map((row) => receipt(row, chain, store)),
    });
  });

  app.post('/api/deposits/:address/close', async (c) => {
    pace.check(visitor(c), 'close', 6);
    const { signature } = await read<{ signature?: string }>(c);
    if (!signature || !/^[0-9a-f]{128}$/.test(signature)) throw new Refusal('BAD_REQUEST');
    return c.json(await desk.close(c.req.param('address'), Buffer.from(signature, 'hex')));
  });

  // Only the holder of the deposit's signing key can switch us off for it.
  app.post('/api/deposits/:address/vanish', async (c) => {
    const address = c.req.param('address');
    const known = store.deposit(address);
    if (!known) throw new Refusal('DEPOSIT_UNKNOWN');
    const { signature } = await read<{ signature?: string }>(c);
    const message = Buffer.from(`tolvo: stop serving ${address}`);
    if (!/^[0-9a-f]{128}$/.test(signature ?? '') || !Keypair.fromPublicKey(known.payer_key).verify(message, Buffer.from(signature!, 'hex'))) {
      throw new Refusal('BAD_REQUEST');
    }
    desk.vanish(address);
    return c.json({ gone: true });
  });

  // A free pass for a line we put test money behind. The caller's browser keeps the pass's own key.
  app.post('/api/passes', async (c) => {
    pace.check(visitor(c), 'passes', 10);
    const { line, pass } = await read<{ line?: string; pass?: string }>(c);
    if (!collect || typeof line !== 'string' || !StrKey.isValidEd25519PublicKey(pass ?? '')) throw new Refusal('BAD_REQUEST');
    return c.json(collect.invite(line, pass!));
  });

  // A company adds its own number. We ring it once and read out a code.
  app.post('/api/own-lines', async (c) => {
    const who = visitor(c);
    pace.check(who, 'own-lines', 5);
    const { number, account } = await read<{ number?: string; account?: string }>(c);
    if (!ownLines || typeof number !== 'string' || number.length > 40 || !StrKey.isValidContract(account ?? '')) throw new Refusal('BAD_REQUEST');
    return c.json(await ownLines.ask(number, account!, who));
  });

  app.post('/api/own-lines/:claim/code', async (c) => {
    pace.check(visitor(c), 'codes', 10);
    const { code } = await read<{ code?: string }>(c);
    if (!ownLines || !/^\d{6}$/.test(code ?? '')) throw new Refusal('CODE_WRONG');
    return c.json(ownLines.confirm(c.req.param('claim'), code!));
  });

  // The calls made on a company's money. The company sees how long each lasted, never who called.
  app.get('/api/pools/:pool/calls', (c) => {
    pace.check(visitor(c), 'read', 120);
    if (!collect) throw new Refusal('POOL_UNKNOWN');
    return c.json(store.callsFor(poolName(collect.contract, Number(c.req.param('pool')))).map((row) => receipt(row, chain, store)));
  });

  app.post('/api/free-quotes', async (c) => {
    const who = visitor(c);
    pace.check(who, 'quotes', 20);
    const ask = await read<{ pool?: number; pass?: string; seconds?: number; expires?: number; signature?: string }>(c);
    const whole = (value: unknown, most: number): value is number => Number.isInteger(value) && (value as number) > 0 && (value as number) <= most;
    if (!whole(ask.pool, 0xffff_ffff) || !whole(ask.seconds, 0xffff_ffff) || !whole(ask.expires, Number.MAX_SAFE_INTEGER)
      || !StrKey.isValidEd25519PublicKey(ask.pass ?? '') || !/^[0-9a-f]{128}$/.test(ask.signature ?? '')) {
      throw new Refusal('BAD_REQUEST');
    }
    const { pool, seconds, expires } = ask;
    return c.json(await desk.quoteFree({ pool, seconds, expires, pass: ask.pass!, signature: Buffer.from(ask.signature!, 'hex') }, who));
  });

  app.post('/api/quotes', async (c) => {
    const who = visitor(c);
    pace.check(who, 'quotes', 20);
    const ask = await read<{ deposit?: string; line?: string; number?: string }>(c);
    if (typeof ask.deposit !== 'string' || (ask.line === undefined && typeof ask.number !== 'string')) {
      throw new Refusal('BAD_REQUEST');
    }
    return c.json(await desk.quote({ deposit: ask.deposit, line: ask.line, number: ask.number }, who));
  });

  app.get('/api/calls/:id', (c) => {
    const row = store.call(c.req.param('id'));
    if (!row || row.state === 'quoted') return c.json({ error: 'NOT_FOUND', message: 'No such call.' }, 404);
    return c.json(receipt(row, chain, store));
  });

  const directory = {
    checkedOn: CHECKED_ON,
    lines: LISTED.map((line) => {
      const { country, pricePerMinute } = readNumber(line.number);
      return { ...line, country, dollarsPerMinute: pricePerMinute.toString(), line: LINES.find((one) => !one.hidden && one.number === line.number)?.id ?? null };
    }),
  };
  app.get('/api/directory', (c) => {
    c.header('cache-control', 'public, max-age=300');
    return c.json(directory);
  });

  // Public on purpose: anyone can see whether the phone side is up before they try it.
  app.get('/api/status', async (c) => {
    pace.check(visitor(c), 'read', 120);
    const [ledger, price, phone] = await Promise.all([
      chain.ledger().catch(() => null),
      prices.xlm().catch(() => null),
      telnyx ? telnyx.health() : null,
    ]);
    const last = store.lastCall();
    return c.json({
      at: Date.now(),
      network: network.name,
      ledger,
      priceAt: price?.at ?? null,
      phoneCompany: phone === null ? 'none' : phone.up ? 'up' : 'down',
      credit: phone?.credit ?? null,
      realCalls: telnyx !== null && !config.realCallsOff,
      ...desk.status(),
      limits: { ...desk.limits, depositCents: config.maxDepositCents, codesADay: ownLines?.open ? config.codeCallsPerDay : null },
      today: store.totalsSince(Date.now() - 86_400_000),
      last: last ? { at: last.at, real: last.real === 1, seconds: last.seconds ?? 0, code: last.code } : null,
    });
  });

  // Anyone can take their own number off our reach. Lines we list ourselves stay callable.
  app.post('/api/never-call', async (c) => {
    pace.check(visitor(c), 'never-call', 5);
    const { number } = await read<{ number?: string }>(c);
    if (typeof number !== 'string') throw new Refusal('BAD_REQUEST');
    const { number: full } = readNumber(number);
    if (isListed(full) || LINES.some((line) => line.number === full)) throw new Refusal('LISTED_LINE');
    desk.neverCall(full);
    return c.json({ blocked: true });
  });

  app.post('/api/telnyx', async (c) => {
    const body = await c.req.text();
    const signature = c.req.header('telnyx-signature-ed25519') ?? '';
    const timestamp = c.req.header('telnyx-timestamp') ?? '';
    if (!telnyx?.accepts(body, signature, timestamp)) return c.text('no', 403);
    // Answer at once; Telnyx resends if we are slow.
    void telnyx.handle(body, Date.now(), { timestamp, signature }).catch((error: Error) => console.error('telnyx message:', error.message));
    return c.text('ok');
  });

  // The home page tells the story of the free site. The real-money one starts at the phone.
  if (config.otherSite && !network.friendbotUrl) app.get('/', (c) => c.redirect('/app'));
  app.get('/real', (c) => c.redirect(config.otherSite && network.friendbotUrl ? `${config.otherSite}/app` : '/app'));
  // The home page links to a bill paid with real money. That bill lives on the other site.
  app.get('/real/calls/:id', (c) => c.redirect(`${network.friendbotUrl ? config.otherSite ?? '' : ''}/app/calls/${encodeURIComponent(c.req.param('id'))}`));
  // `npm run demo` and the tests run without the built pages.
  if (existsSync(config.webRoot)) {
    app.use('/*', serveStatic({ root: config.webRoot }));
    app.get('/app/*', serveStatic({ root: config.webRoot, path: 'app.html' }));
    app.get('/app', serveStatic({ root: config.webRoot, path: 'app.html' }));
  }
  return app;
}
