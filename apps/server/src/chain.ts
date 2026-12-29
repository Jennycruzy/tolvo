import {
  Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr, type Transaction,
} from '@stellar/stellar-sdk';
import { readHeld, type Held } from '@tolvo/collect';
import { view } from '@tolvo/ledger';
import type { Network } from './network.ts';

export interface Sent {
  hash: string;
  ledger: number;
  returned: unknown;
  /** The most this could cost in network fees, in units of XLM. The network often gives part of it back. */
  fee: bigint;
}

export class ChainError extends Error {
  readonly reason: 'refused' | 'too_expensive' | 'failed' | 'unconfirmed';
  /** Set when the network took the transaction, whatever happened next. */
  readonly hash: string | null;
  /** What the network may have charged for it, in units of XLM. A transaction that failed costs its fee too. */
  readonly fee: bigint;
  constructor(reason: ChainError['reason'], message: string, hash: string | null = null, fee = 0n) {
    super(message);
    this.reason = reason;
    this.hash = hash;
    this.fee = fee;
  }
}

/** About one ledger. */
const BUSY_WAIT_MS = 4_000;

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * For opening a pool. Pools are numbered in order, so of two opened in the same few seconds only the first gets
 * the number both were promised, and the other fails. Stellar undoes everything a failed transaction did, the
 * payer's approval included, so sending it again is safe and gives it the next number. The wait is random and grows,
 * so that several which failed together do not meet again.
 */
export async function againIfBeaten<T>(work: () => Promise<T>, tries = 6, wait = 2_500): Promise<T> {
  for (let tried = 1; ; tried++) {
    try {
      return await work();
    } catch (error) {
      if (tried === tries || !(error instanceof ChainError) || error.reason !== 'failed' || error.hash === null) throw error;
      await sleep(Math.random() * wait * tried);
    }
  }
}

export class Chain {
  readonly network: Network;
  readonly rpc: rpc.Server;
  /** One line per paying account: two transactions must never share a sequence number. */
  readonly #lines = new Map<string, Promise<unknown>>();

  constructor(network: Network) {
    this.network = network;
    this.rpc = new rpc.Server(network.rpcUrl);
  }

  async ledger(): Promise<number> {
    return (await this.rpc.getLatestLedger()).sequence;
  }

  /** A deposit of either kind: a contract of its own, or one of ours. */
  readDeposit(address: string): Promise<Held | null> {
    return readHeld(this.rpc, this.network.passphrase, address);
  }

  view(operation: xdr.Operation): Promise<unknown> {
    return view(this.rpc, this.network.passphrase, operation);
  }

  /** Collects a signed total and leaves the deposit open. */
  settle(deposit: string, total: bigint, signature: Uint8Array, collector: Keypair): Promise<Sent> {
    return this.#collect('settle', deposit, total, signature, collector);
  }

  /** Collects a signed total and sends the rest back to the caller in the same transaction. */
  close(deposit: string, total: bigint, signature: Uint8Array, collector: Keypair): Promise<Sent> {
    return this.#collect('close', deposit, total, signature, collector);
  }

  #collect(fn: string, deposit: string, total: bigint, signature: Uint8Array, collector: Keypair): Promise<Sent> {
    const call = new Contract(deposit).call(
      fn,
      nativeToScVal(total, { type: 'i128' }),
      nativeToScVal(Buffer.from(signature), { type: 'bytes' }),
    );
    return this.send(call, collector);
  }

  /** Sends one operation, paying its fee from `payer`. Refuses if the network asks for more than `maxFee`. */
  send(operation: xdr.Operation, payer: Keypair, maxFee = 20_000_000n): Promise<Sent> {
    return this.#queue(operation, payer, maxFee, false);
  }

  /**
   * Sends somebody else's request and pays its fee, and nothing more. The account that pays a fee also signs the
   * transaction, and Stellar would take that signature as its approval for whatever the request moves.
   */
  sendForStranger(operation: xdr.Operation, payer: Keypair, maxFee = 20_000_000n): Promise<Sent> {
    return this.#queue(operation, payer, maxFee, true);
  }

  #queue(operation: xdr.Operation, payer: Keypair, maxFee: bigint, feeOnly: boolean): Promise<Sent> {
    const id = payer.publicKey();
    const turn = (this.#lines.get(id) ?? Promise.resolve()).then(() => this.#send(operation, payer, maxFee, feeOnly));
    this.#lines.set(id, turn.catch(() => undefined));
    return turn;
  }

  /** Sends ordinary account operations, which need no trial run: opening a balance for a token, or buying it. */
  sendPlain(operations: xdr.Operation[], payer: Keypair): Promise<Sent> {
    const id = payer.publicKey();
    const turn = (this.#lines.get(id) ?? Promise.resolve()).then(async () => {
      const source = await this.rpc.getAccount(id);
      const builder = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.network.passphrase });
      for (const operation of operations) builder.addOperation(operation);
      const ready = builder.setTimeout(60).build();
      ready.sign(payer);
      return this.#confirm(ready);
    });
    this.#lines.set(id, turn.catch(() => undefined));
    return turn;
  }

  async #send(operation: xdr.Operation, payer: Keypair, maxFee: bigint, feeOnly: boolean): Promise<Sent> {
    const source = await this.rpc.getAccount(payer.publicKey());
    const draft = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.network.passphrase })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    const trial = await this.rpc.simulateTransaction(draft);
    if (rpc.Api.isSimulationError(trial)) throw new ChainError('refused', trial.error.split('\n')[0]!);
    const ready = rpc.assembleTransaction(draft, trial).build();
    // Looked at after the trial run, which fills in any approval the request left out.
    if (feeOnly && approvesAsPayer(ready)) throw new ChainError('refused', 'We pay the fee for that request, not its money.');
    if (BigInt(ready.fee) > maxFee) throw new ChainError('too_expensive', `Fee ${ready.fee} is above the ceiling`);
    ready.sign(payer);
    return this.#confirm(ready);
  }

  async #confirm(ready: Transaction): Promise<Sent> {
    const fee = BigInt(ready.fee);
    let sent = await this.rpc.sendTransaction(ready);
    // The main network's nodes ask for a moment's patience now and then. Stellar takes one signed transaction once,
    // so sending the very same one again is safe.
    for (let tries = 0; sent.status === 'TRY_AGAIN_LATER' && tries < 8; tries++) {
      await sleep(BUSY_WAIT_MS);
      sent = await this.rpc.sendTransaction(ready);
    }
    if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') {
      throw new ChainError('failed', `Network did not take the transaction (${sent.status})`);
    }
    for (let tries = 0; tries < 60; tries++) {
      await sleep(700);
      const seen = await this.rpc.getTransaction(sent.hash);
      if (seen.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          hash: sent.hash,
          fee,
          ledger: seen.ledger,
          returned: seen.returnValue ? scValToNative(seen.returnValue) : undefined,
        };
      }
      if (seen.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new ChainError('failed', `Transaction ${sent.hash} failed`, sent.hash, fee);
      }
    }
    throw new ChainError('unconfirmed', `Transaction ${sent.hash} is not confirmed yet`, sent.hash, fee);
  }
}

/** Whether signing this transaction would also approve moving the signer's own money. */
export function approvesAsPayer(transaction: Transaction): boolean {
  return transaction.operations.some((operation) => operation.type === 'invokeHostFunction'
    && (operation.auth ?? []).some((entry) => entry.credentials.type === 'sorobanCredentialsSourceAccount'));
}

export function hostCall(func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[]): xdr.Operation {
  return Operation.invokeHostFunction({ func, auth });
}
