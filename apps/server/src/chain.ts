import {
  Address, Contract, Keypair, Operation, StrKey, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import type { Network } from './network.ts';

/** Everything the deposit contract stores, read straight from the ledger. */
export interface Deposit {
  address: string;
  codeHash: string;
  token: string;
  caller: string;
  payerKey: string;
  recipient: string;
  refundWait: number;
  settled: bigint;
  balance: bigint;
  /** Ledger from which the caller can take the rest alone, or null while open. */
  closesAt: number | null;
}

export interface Sent {
  hash: string;
  ledger: number;
  returned: unknown;
}

export class ChainError extends Error {
  readonly reason: 'refused' | 'too_expensive' | 'failed' | 'unconfirmed';
  /** Set when the network took the transaction, whatever happened next. */
  readonly hash: string | null;
  constructor(reason: ChainError['reason'], message: string, hash: string | null = null) {
    super(message);
    this.reason = reason;
    this.hash = hash;
  }
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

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

  async readDeposit(address: string): Promise<Deposit | null> {
    if (!StrKey.isValidContract(address)) return null;
    let entry: rpc.Api.LedgerEntryResult;
    try {
      entry = await this.rpc.getContractData(address, xdr.ScVal.scvLedgerKeyContractInstance());
    } catch (error) {
      if ((error as { code?: number }).code === 404) return null;
      throw error;
    }
    const data = entry.val;
    if (data.type !== 'contractData' || data.contractData.val.type !== 'scvContractInstance') return null;
    const { executable, storage } = data.contractData.val.instance;
    if (executable.type !== 'contractExecutableWasm') return null;
    const fields = new Map<string, unknown>();
    for (const { key, val } of storage ?? []) {
      const name = scValToNative(key) as unknown;
      fields.set(String(Array.isArray(name) ? name[0] : name), scValToNative(val));
    }
    const token = fields.get('Token');
    const signer = fields.get('CommitmentKey');
    if (typeof token !== 'string' || !(signer instanceof Uint8Array)) return null;
    return {
      address,
      codeHash: Buffer.from(executable.wasmHash.value).toString('hex'),
      token,
      caller: String(fields.get('From')),
      payerKey: StrKey.encodeEd25519PublicKey(Buffer.from(signer)),
      recipient: String(fields.get('To')),
      refundWait: Number(fields.get('RefundWaitingPeriod')),
      settled: BigInt((fields.get('WithdrawnAmount') as bigint | undefined) ?? 0),
      balance: await this.balance(token, address),
      closesAt: fields.has('CloseEffectiveAtLedger') ? Number(fields.get('CloseEffectiveAtLedger')) : null,
    };
  }

  async balance(token: string, holder: string): Promise<bigint> {
    return BigInt((await this.view(new Contract(token).call('balance', new Address(holder).toScVal()))) as bigint);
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
    const id = payer.publicKey();
    const turn = (this.#lines.get(id) ?? Promise.resolve()).then(() => this.#send(operation, payer, maxFee));
    this.#lines.set(id, turn.catch(() => undefined));
    return turn;
  }

  async #send(operation: xdr.Operation, payer: Keypair, maxFee: bigint): Promise<Sent> {
    const source = await this.rpc.getAccount(payer.publicKey());
    const draft = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.network.passphrase })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    const trial = await this.rpc.simulateTransaction(draft);
    if (rpc.Api.isSimulationError(trial)) throw new ChainError('refused', trial.error.split('\n')[0]!);
    const ready = rpc.assembleTransaction(draft, trial).build();
    if (BigInt(ready.fee) > maxFee) throw new ChainError('too_expensive', `Fee ${ready.fee} is above the ceiling`);
    ready.sign(payer);

    const sent = await this.rpc.sendTransaction(ready);
    if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') {
      throw new ChainError('failed', `Network did not take the transaction (${sent.status})`);
    }
    for (let tries = 0; tries < 60; tries++) {
      await sleep(700);
      const seen = await this.rpc.getTransaction(sent.hash);
      if (seen.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        return {
          hash: sent.hash,
          ledger: seen.ledger,
          returned: seen.returnValue ? scValToNative(seen.returnValue) : undefined,
        };
      }
      if (seen.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new ChainError('failed', `Transaction ${sent.hash} failed`, sent.hash);
      }
    }
    throw new ChainError('unconfirmed', `Transaction ${sent.hash} is not confirmed yet`, sent.hash);
  }

  async view(operation: xdr.Operation): Promise<unknown> {
    // Reading needs no real account; the sequence number is never used.
    const source = { accountId: () => READER, sequenceNumber: () => '0', incrementSequenceNumber: () => undefined };
    const draft = new TransactionBuilder(source as never, { fee: '100', networkPassphrase: this.network.passphrase })
      .addOperation(operation)
      .setTimeout(30)
      .build();
    const trial = await this.rpc.simulateTransaction(draft);
    if (rpc.Api.isSimulationError(trial) || !trial.result) throw new ChainError('refused', 'Could not read the ledger');
    return scValToNative(trial.result.retval);
  }
}

const READER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

export function hostCall(func: xdr.HostFunction, auth: xdr.SorobanAuthorizationEntry[]): xdr.Operation {
  return Operation.invokeHostFunction({ func, auth });
}
