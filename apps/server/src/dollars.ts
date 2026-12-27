import { Address, Asset, Contract, Operation, xdr, type Keypair } from '@stellar/stellar-sdk';
import { formatAmount, parseAmount } from '@tolvo/meter';
import type { Chain } from './chain.ts';
import { TEST_DOLLARS } from './network.ts';

/** True if an ordinary account has opened a balance for the network's dollars. Without one it cannot be paid in them. */
export async function takesDollars(chain: Chain, key: Keypair): Promise<boolean> {
  const line = xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
    accountId: xdr.PublicKey.publicKeyTypeEd25519(key.rawPublicKey()),
    asset: chain.network.dollar.toTrustLineXDRObject(),
  }));
  return (await chain.rpc.getLedgerEntries(line)).entries.length > 0;
}

/** How many test dollars the service keeps to hand out, and when it buys more. */
const STOCK = parseAmount('300');
const LOW = parseAmount('40');
/** The most test XLM one purchase may spend. Prices on the test network's market mean nothing. */
const SPEND_AT_MOST = '600';

/**
 * Test dollars for visitors.
 *
 * Stellar's test network carries Circle's test USDC and a public market for it, so a fresh copy of this
 * service stocks itself: both of its accounts open a balance for the token, and the one that hands out test
 * money buys some with test XLM. No faucet form, no key from anyone.
 */
export class TestDollars {
  readonly #chain: Chain;
  readonly #keys: { collect: Keypair; gifts: Keypair };
  #ready = false;

  constructor(chain: Chain, keys: { collect: Keypair; gifts: Keypair }) {
    this.#chain = chain;
    this.#keys = keys;
  }

  /** True once dollar deposits can be both funded and collected. */
  get ready(): boolean {
    return this.#ready;
  }

  /** Opens the balances and tops up the stock. Safe to call again at any time. */
  async stock(): Promise<boolean> {
    try {
      await Promise.all([this.#open(this.#keys.collect), this.#open(this.#keys.gifts)]);
      const held = await this.held();
      if (held < LOW) {
        const buy = STOCK - held;
        await this.#chain.sendPlain([Operation.pathPaymentStrictReceive({
          sendAsset: Asset.native(), sendMax: SPEND_AT_MOST, destination: this.#keys.gifts.publicKey(),
          destAsset: TEST_DOLLARS, destAmount: formatAmount(buy),
        })], this.#keys.gifts);
        console.log(`Bought ${formatAmount(buy)} test dollars on the test network's market.`);
      }
      this.#ready = true;
    } catch (error) {
      this.#ready = (await this.held().catch(() => 0n)) > 0n && this.#ready;
      console.error(`Test dollars are not available right now, so deposits are in XLM only: ${(error as Error).message}`);
    }
    return this.#ready;
  }

  /** Test dollars the service has left to hand out. */
  async held(): Promise<bigint> {
    const token = new Contract(this.#chain.network.tokens.USDC);
    return BigInt((await this.#chain.view(token.call('balance', new Address(this.#keys.gifts.publicKey()).toScVal()))) as bigint);
  }

  /** An ordinary account has to open a balance for a token before it can hold any. */
  async #open(key: Keypair): Promise<void> {
    if (!(await takesDollars(this.#chain, key))) await this.#chain.sendPlain([Operation.changeTrust({ asset: TEST_DOLLARS })], key);
  }
}
