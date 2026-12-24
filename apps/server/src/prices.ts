import { Contract, xdr } from '@stellar/stellar-sdk';
import { divideUp, UNITS_PER_TOKEN } from '@tolvo/meter';
import { Refusal } from './codes.ts';
import type { Chain } from './chain.ts';

/** Reflector's public price feed for tokens outside Stellar (testnet). */
const FEED = 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63';
const FEED_UNIT = 100_000_000_000_000n;
const OLDEST_SECONDS = 600;

export interface Price {
  /** Dollars for one XLM, times 10^14. */
  value: bigint;
  /** When the feed recorded it, in seconds. */
  at: number;
}

export class Prices {
  readonly #chain: Chain;
  #last: Price | null = null;
  #checkedAt = 0;

  constructor(chain: Chain) {
    this.#chain = chain;
  }

  /** Fresh XLM price, or a refusal. An old price never starts a call. */
  async xlm(now = Date.now()): Promise<Price> {
    if (!this.#last || now - this.#checkedAt > 60_000) {
      try {
        this.#last = await this.#read();
        this.#checkedAt = now;
      } catch {
        // Keep the last price; the age check below decides whether it can still be used.
      }
    }
    if (!this.#last || now / 1000 - this.#last.at > OLDEST_SECONDS) throw new Refusal('PRICE_TOO_OLD');
    return this.#last;
  }

  async #read(): Promise<Price> {
    const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Other'), xdr.ScVal.scvSymbol('XLM')]);
    const answer = (await this.#chain.view(new Contract(FEED).call('lastprice', asset))) as {
      price: bigint;
      timestamp: bigint;
    } | null;
    if (!answer || answer.price <= 0n) throw new Error('No price');
    return { value: answer.price, at: Number(answer.timestamp) };
  }
}

/** Micro-dollars to units of XLM, rounded up. */
export function microDollarsToXlm(microDollars: bigint, price: Price): bigint {
  return divideUp(microDollars * UNITS_PER_TOKEN * FEED_UNIT, 1_000_000n * price.value);
}
