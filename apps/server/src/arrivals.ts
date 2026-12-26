import { createHmac } from 'node:crypto';
import { Address, Contract, StrKey, nativeToScVal, type Keypair } from '@stellar/stellar-sdk';
import { concat, createPublicClient, createWalletClient, http, pad, parseEther, stringToHex, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { arcTestnet } from 'viem/chains';
import { ChainError, type Chain } from './chain.ts';
import { ARC } from './network.ts';
import type { Store } from './store.ts';

/** How much test money the other chain's stock is filled with, and when it is filled again. */
const REFILL = 30_0000000n;
const LOW = parseEther('8');
/** Circle takes its delivery fee out of the transfer. This is the most it may take. */
const DELIVERY_FEE_AT_MOST = 2_000_000n;
/** "cctp-forward" in 32 bytes: asks Circle to finish the transfer on the other side. */
const DELIVER = Buffer.from(concat([stringToHex('cctp-forward', { size: 24 }), pad('0x00', { size: 8 })]).slice(2), 'hex');

export interface Transfer {
  from: number;
  to: number;
  /** In the sending chain's units: millionths of a dollar. */
  amount: bigint;
  /** The Stellar account the money is for. */
  account: string;
}

/**
 * Reads a Circle transfer message. Null unless it is one we are willing to finish: dollars sent from the
 * chain we name, through Circle's own forwarder, to a Stellar contract account.
 */
export function readTransfer(message: string): Transfer | null {
  if (!/^0x([0-9a-f]{2})+$/i.test(message)) return null;
  const bytes = Buffer.from(message.slice(2), 'hex');
  const BODY = 148;
  const HOOK = BODY + 228;
  if (bytes.length < HOOK + 32) return null;
  const forwarder = Buffer.from(StrKey.decodeContract(ARC.forwarder));
  const word = (at: number) => bytes.subarray(at, at + 32);
  const [from, to] = [bytes.readUInt32BE(4), bytes.readUInt32BE(8)];
  if (from !== ARC.domain || to !== ARC.stellarDomain) return null;
  // Destination caller, then the address the dollars are minted to.
  if (!word(108).equals(forwarder) || !word(BODY + 36).equals(forwarder)) return null;
  const length = bytes.readUInt32BE(HOOK + 28);
  const account = bytes.subarray(HOOK + 32, HOOK + 32 + length).toString('utf8');
  if (!StrKey.isValidContract(account)) return null;
  return { from, to, amount: BigInt(`0x${word(BODY + 68).toString('hex')}`), account };
}

export type Arrival =
  | { state: 'waiting' }
  /** `hash` is empty when someone else handed the payment to Stellar before us. */
  | { state: 'arrived'; hash: string; account: string; amount: string };

/**
 * Dollars paid on another chain, delivered to a caller's account on Stellar.
 *
 * The caller sends the money there. Circle burns it, signs a message, and anyone may hand that message to Stellar;
 * we do it so the caller needs no network fee. We can't change where the money goes.
 */
export class Arrivals {
  readonly #chain: Chain;
  readonly #store: Store;
  readonly #payer: Keypair;
  readonly #wallet;
  readonly #arc = createPublicClient({ chain: arcTestnet, transport: http(ARC.rpcUrl) });
  readonly #working = new Map<string, Promise<Arrival>>();
  #turn: Promise<unknown> = Promise.resolve();
  #filling: Promise<void> | null = null;
  #ready = false;

  constructor(chain: Chain, store: Store, payer: Keypair) {
    this.#chain = chain;
    this.#store = store;
    this.#payer = payer;
    // The stock of test dollars there belongs to a key made from ours, so a restart finds it again.
    const secret = createHmac('sha256', payer.rawSecretKey()).update('tolvo: test dollars on Arc').digest('hex');
    this.#wallet = createWalletClient({ account: privateKeyToAccount(`0x${secret}`), chain: arcTestnet, transport: http(ARC.rpcUrl) });
  }

  /** True while there are test dollars on the other chain to hand out. */
  get ready(): boolean {
    return this.#ready;
  }

  /** Hands out test dollars on the other chain, where they also pay the network fee. */
  gift(address: Hex, dollars: string): Promise<Hex> {
    const turn = this.#turn.then(async () => {
      const hash = await this.#wallet.sendTransaction({ to: address, value: parseEther(dollars) });
      const { status } = await this.#arc.waitForTransactionReceipt({ hash, timeout: 30_000, pollingInterval: 300 });
      if (status !== 'success') throw new Error(`Test dollars on Arc: ${hash} failed`);
      return hash;
    });
    this.#turn = turn.catch(() => undefined);
    void turn.then(() => this.stock(), () => undefined);
    return turn;
  }

  /** Fills the stock from Stellar, through the same Circle route in the other direction. */
  stock(): Promise<void> {
    this.#filling ??= this.#fill()
      .catch((error: Error) => console.error(`Paying from Arc is not available right now: ${error.message.split('\n')[0]}`))
      .finally(() => { this.#filling = null; });
    return this.#filling;
  }

  async #fill(): Promise<void> {
    const { address } = this.#wallet.account;
    const held = () => this.#arc.getBalance({ address });
    const before = await held();
    this.#ready = before > parseEther('1');
    if (before > LOW) return;
    const { USDC } = this.#chain.network.tokens;
    const me = new Address(this.#payer.publicKey()).toScVal();
    const number = (value: bigint | number, type: 'i128' | 'u32') => nativeToScVal(value, { type });
    const bytes = (value: Buffer) => nativeToScVal(value, { type: 'bytes' });
    const until = (await this.#chain.ledger()) + 200;
    await this.#chain.send(new Contract(USDC).call('approve', me, new Address(ARC.stellarMessenger).toScVal(), number(REFILL, 'i128'), number(until, 'u32')), this.#payer);
    await this.#chain.send(new Contract(ARC.stellarMessenger).call(
      'deposit_for_burn_with_hook', me, number(REFILL, 'i128'), number(ARC.domain, 'u32'),
      bytes(Buffer.from(pad(address).slice(2), 'hex')), new Address(USDC).toScVal(), bytes(Buffer.alloc(32)),
      number(DELIVERY_FEE_AT_MOST, 'i128'), number(1000, 'u32'), bytes(DELIVER),
    ), this.#payer);
    for (let tries = 0; tries < 60; tries++) {
      if ((await held()) > before) {
        this.#ready = true;
        console.log('Moved 30 test dollars to Arc for visitors who pay from there.');
        return;
      }
      await new Promise((next) => setTimeout(next, 2_000));
    }
    throw new Error('the test dollars sent there have not arrived');
  }

  /** Where a payment has got to. Finishes it on Stellar as soon as Circle has signed it. */
  async check(paid: string): Promise<Arrival> {
    const known = this.#store.arrival(paid);
    if (known && known.hash !== null) return { state: 'arrived', hash: known.hash, account: known.account!, amount: known.amount! };
    if (!known) {
      // Only a real payment is worth remembering and asking Circle about.
      const receipt = await this.#arc.getTransactionReceipt({ hash: paid as Hex }).catch(() => null);
      if (!receipt) return { state: 'waiting' };
      if (receipt.status !== 'success' || receipt.to?.toLowerCase() !== ARC.messenger.toLowerCase()) {
        throw new ChainError('refused', 'That transaction is not a payment to Stellar.');
      }
      this.#store.addArrival(paid, Date.now());
    }
    let work = this.#working.get(paid);
    if (!work) {
      work = this.#finish(paid).finally(() => this.#working.delete(paid));
      this.#working.set(paid, work);
    }
    return work;
  }

  /** Payments whose visitor left before they arrived. The money still has to reach its account. */
  async finishWaiting(): Promise<void> {
    for (const { paid } of this.#store.waitingArrivals(Date.now() - 86_400_000)) {
      await this.check(paid).catch((error: Error) => console.error(`Payment ${paid} from Arc: ${error.message}`));
    }
  }

  async #finish(paid: string): Promise<Arrival> {
    const answer = await fetch(`${ARC.attestations}/v2/messages/${ARC.domain}?transactionHash=${paid}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!answer?.ok) return { state: 'waiting' };
    const { messages } = (await answer.json()) as { messages?: { status: string; message: string; attestation: string }[] };
    const signed = messages?.[0];
    if (signed?.status !== 'complete') return { state: 'waiting' };
    const transfer = readTransfer(signed.message);
    if (!transfer) {
      this.#store.dropArrival(paid);
      throw new ChainError('refused', 'That payment is not addressed to an account here.');
    }
    const bytes = (hex: string) => nativeToScVal(Buffer.from(hex.slice(2), 'hex'), { type: 'bytes' });
    const nonce = bytes(`0x${signed.message.slice(2 + 24, 2 + 88)}`);
    const done = await this.#chain.view(new Contract(ARC.stellarTransmitter).call('is_nonce_used', nonce));
    const { hash } = done === true ? { hash: '' } : await this.#chain.send(new Contract(ARC.forwarder).call('mint_and_forward', bytes(signed.message), bytes(signed.attestation)), this.#payer);
    // Stellar counts dollars to seven places, Arc to six.
    const amount = (transfer.amount * 10n).toString();
    this.#store.finishArrival(paid, { hash, account: transfer.account, amount });
    return { state: 'arrived', hash, account: transfer.account, amount };
  }
}
