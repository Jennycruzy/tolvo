import { xdr } from '@stellar/stellar-sdk';
import { poolAddress } from '@tolvo/collect';
import type { Context, Hono } from 'hono';
import type { Pace } from './api.ts';
import { againIfBeaten, ChainError, hostCall, type Chain } from './chain.ts';
import { Refusal } from './codes.ts';
import type { Collect } from './collect.ts';
import type { Config } from './config.ts';
import { centsToUnits, type Desk } from './desk.ts';
import { readSponsored } from './fees.ts';
import type { Price } from './prices.ts';
import type { Store } from './store.ts';

/** Accounts one visitor can have us pay for in a day, where fees are real money. */
const ACCOUNTS_PER_VISITOR = 3;

/** What a request we are still sending is taken to cost until we know, in units of XLM. */
const FEE_ON_ITS_WAY = 5_000_000n;

interface Parts {
  config: Config;
  chain: Chain;
  store: Store;
  desk: Desk;
  collect?: Collect;
  /** What a deposit can be held in right now, each with its price if a fresh one is known. */
  currencies: () => Promise<{ token: string; price: Price | null }[]>;
  visitor: (c: Context) => string;
  pace: Pace;
  read: <T>(c: Context) => Promise<T>;
}

/** Where visitors' requests to Stellar come in, for us to check, pay the network fee for, and send. */
export function takeFeeRequests(app: Hono, { config, chain, store, desk, collect, currencies, visitor, pace, read }: Parts): void {
  const { network } = config;
  // The account kit posts here. We pay the fee only for the requests listed in fees.ts.
  /** Requests whose fee is not written down yet, so many at once cannot slip under the day's ceiling together. */
  const paying = new Set<{ who: string; kind: string }>();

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
    const maxDeposit = (token: string) => {
      const price = offered.find((currency) => currency.token === token)?.price;
      return price ? centsToUnits(config.maxDepositCents, price) : null;
    };
    const wanted = readSponsored(func, {
      network,
      recipient: config.collectKey.publicKey(),
      ours: [config.feeKey.publicKey(), config.collectKey.publicKey()],
      maxDeposit,
      knownDeposit: (address) => store.deposit(address) !== undefined,
      knownCaller: (address) => store.isCaller(address),
      // The price may have moved a little between the page asking and the visitor approving.
      leastPrice: (token) => (least.has(token) ? (least.get(token)! * 95n) / 100n : null),
      poolLine: (line, sponsor) => collect?.mayFund(line, sponsor) ?? false,
      knownPool: (pool) => collect !== undefined && store.deposit(poolAddress(collect.contract, pool)) !== undefined,
    });
    const about = 'deposit' in wanted ? wanted.deposit : 'pool' in wanted ? poolAddress(collect!.contract, wanted.pool) : null;
    if (about && store.deposit(about)?.service_gone) throw new Refusal('SERVICE_GONE');
    if (wanted.kind === 'top_up' || wanted.kind === 'fund_pool') {
      const deposit = await chain.readDeposit(about!);
      const most = deposit && maxDeposit(deposit.token);
      if (!deposit) throw new Refusal('DEPOSIT_UNKNOWN');
      if (most === null) throw new Refusal('PRICE_TOO_OLD');
      if (deposit.balance + wanted.amount > most) throw new Refusal('DEPOSIT_FULL');
    }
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
    if (wanted.kind === 'make_account' && typeof sent.returned === 'string') store.addAccount(sent.returned, wanted.credential, sent.hash, sent.ledger);
    if (wanted.kind === 'open_deposit' && typeof sent.returned === 'string') await desk.acceptDeposit(sent.returned);
    if (wanted.kind === 'open_pool') await collect!.accept(Number(sent.returned), wanted.own);
    const returned = typeof sent.returned === 'string' || typeof sent.returned === 'number' ? String(sent.returned) : null;
    return c.json({ success: true, hash: sent.hash, status: 'confirmed', returned });
  });
}
