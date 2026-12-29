import { Keypair, Operation, TransactionBuilder, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';
import { IndexedDBStorage, SmartAccountKit } from 'smart-account-kit';
import { patiently } from '@tolvo/ledger';
import type { SiteConfig } from './api.ts';

/** Where money is real, the key of a small ordinary account in this browser that pays the network fee for leaving without us. */
const OWN_PAYER = 'tolvo:fee-payer';

export const hasFeeAccount = () => localStorage.getItem(OWN_PAYER) !== null;

/** The request left this browser and no clear answer came back, so it may or may not have gone through. */
export class NoAnswer extends Error {
  constructor() {
    super("We didn't hear back from Stellar, so we can't say yet if that went through. Wait a minute before you try again. If money moved, it shows up here by itself.");
  }
}

/** An account opened with a fingerprint, face or device PIN. It holds the money; we never can. */
export class CallerAccount {
  readonly #kit: SmartAccountKit;
  readonly #rpc: rpc.Server;
  readonly #config: SiteConfig;

  constructor(config: SiteConfig) {
    this.#config = config;
    this.#rpc = new rpc.Server(config.rpcUrl);
    this.#kit = new SmartAccountKit({
      rpcUrl: config.rpcUrl,
      networkPassphrase: config.passphrase,
      accountWasmHash: config.accountCode,
      webauthnVerifierAddress: config.fingerprintVerifier,
      relayerUrl: `${location.origin}/api/fees`,
      // Our service made the account, so it knows which one a passkey opens. The kit checks its answer against Stellar.
      indexerUrl: `${location.origin}/api/passkeys`,
      storage: new IndexedDBStorage(),
      rpName: 'Tolvo',
    });
  }

  get address(): string | null {
    return this.#kit.contractId ?? null;
  }

  /** Picks up the account used last on this device, without asking for anything. */
  async restore(): Promise<string | null> {
    return (await this.#kit.connectWallet())?.contractId ?? null;
  }

  async create(): Promise<string> {
    const { contractId } = await this.#kit.createWallet('Tolvo', 'My calling account', { autoSubmit: true });
    if (!this.#kit.isConnected) throw new Error("Your account wasn't created. Nothing was charged. Please try again.");
    return contractId;
  }

  async signIn(): Promise<string | null> {
    const open = async () => (await this.#kit.connectWallet({ prompt: true }))?.contractId ?? null;
    // Two Stellar nodes can be a ledger apart. A few seconds later they agree.
    return open().catch(async (error: unknown) => {
      if (!/indexer is stale/.test((error as Error).message)) throw error;
      await new Promise((next) => setTimeout(next, 6_000));
      return open();
    });
  }

  /**
   * Asks for one fingerprint, then sends the request with our service paying the network fee. `before` runs once it is
   * approved and before it leaves, with what Stellar says the request will return.
   */
  async send(operation: xdr.Operation, before?: (expected: unknown) => void): Promise<{ hash: string; returned: string | null }> {
    const { func, auth, expected } = await this.#sign(operation);
    before?.(expected);
    const answer = await fetch('/api/fees', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ func: func.toXdr('base64'), auth: auth.map((entry) => entry.toXdr('base64')) }),
    }).catch(() => { throw new NoAnswer(); });
    const data = (await answer.json().catch(() => { throw new NoAnswer(); })) as { success?: boolean; hash?: string; returned?: string | null; error?: string; message?: string; errorCode?: string };
    if (answer.status >= 500 && data.errorCode !== 'ONCHAIN_FAILED') throw new NoAnswer();
    if (!answer.ok || !data.success) throw new Error(data.message ?? data.error ?? 'The network refused that request.');
    return { hash: data.hash!, returned: data.returned ?? null };
  }

  /**
   * Sends a request without our service. A fingerprint account cannot pay a network fee itself, so a
   * throwaway account pays on the test network. Where money is real, the visitor sends a little XLM to an account this
   * browser keeps for that.
   */
  async sendAlone(operation: xdr.Operation): Promise<{ hash: string }> {
    const payer = await this.#feePayer();
    const { func, auth } = await this.#sign(operation, payer.publicKey());
    const source = await patiently(() => this.#rpc.getAccount(payer.publicKey()));
    const draft = new TransactionBuilder(source, { fee: '1000000', networkPassphrase: this.#config.passphrase })
      .addOperation(Operation.invokeHostFunction({ func, auth }))
      .setTimeout(60)
      .build();
    const ready = await patiently(() => this.#rpc.prepareTransaction(draft));
    ready.sign(payer);
    // Stellar takes one signed transaction once, however often it is sent.
    const sent = await patiently(async () => {
      const answer = await this.#rpc.sendTransaction(ready);
      if (answer.status === 'TRY_AGAIN_LATER') throw new Error('The network is busy. Try again in a minute.');
      return answer;
    });
    if (sent.status === 'ERROR') throw new Error('The network refused that request.');
    const result = await patiently(() => this.#rpc.pollTransaction(sent.hash, { attempts: 40 }));
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error('The network refused that request.');
    return { hash: sent.hash };
  }

  /** Closes the small account that paid for leaving, and sends what is left in it to the visitor's wallet. */
  async closeFeeAccount(to: string): Promise<{ hash: string }> {
    const own = Keypair.fromSecret(localStorage.getItem(OWN_PAYER)!);
    const source = await patiently(() => this.#rpc.getAccount(own.publicKey()));
    const ready = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.#config.passphrase })
      .addOperation(Operation.accountMerge({ destination: to }))
      .setTimeout(60)
      .build();
    ready.sign(own);
    const sent = await patiently(() => this.#rpc.sendTransaction(ready));
    const result = await patiently(() => this.#rpc.pollTransaction(sent.hash, { attempts: 40 }));
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) throw new Error('The network refused that request. Nothing was moved.');
    localStorage.removeItem(OWN_PAYER);
    return { hash: sent.hash };
  }

  async #feePayer(): Promise<Keypair> {
    const { friendbotUrl } = this.#config;
    if (!friendbotUrl) {
      const kept = localStorage.getItem(OWN_PAYER);
      const own = kept ? Keypair.fromSecret(kept) : Keypair.random();
      if (!kept) localStorage.setItem(OWN_PAYER, own.secret());
      // Only a clear "not there" may ask for money. A node that fails to answer is a different problem.
      const there = await patiently(() => this.#rpc.getAccount(own.publicKey()).then(() => true, (error: unknown) => {
        if (error instanceof Error && /not found/i.test(error.message)) return false;
        throw error;
      }));
      if (!there) {
        throw new Error(`Without us, someone has to pay Stellar's own fee. Send 2 XLM to ${own.publicKey()} from any wallet or exchange, then press the button again.`);
      }
      return own;
    }
    const payer = Keypair.random();
    const funded = await fetch(`${friendbotUrl}?addr=${payer.publicKey()}`);
    if (!funded.ok) throw new Error('The test network did not give us an account to pay the fee. Try again in a minute.');
    return payer;
  }

  async #sign(operation: xdr.Operation, sender = this.#config.feePayer): Promise<{ func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[]; expected: unknown }> {
    const source = await patiently(() => this.#rpc.getAccount(sender));
    const draft = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.#config.passphrase })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    const trial = await patiently(() => this.#rpc.simulateTransaction(draft));
    if (rpc.Api.isSimulationError(trial)) throw new Error(plainReason(trial.error));
    const auth: xdr.SorobanAuthorizationEntry[] = [];
    for (const entry of trial.result?.auth ?? []) {
      // The account has one rule, number 0, and it has to be named once for every step being approved.
      const steps = countSteps(entry.rootInvocation);
      auth.push(await this.#kit.signAuthEntry(entry, { contextRuleIds: new Array<number>(steps).fill(0) }));
    }
    const [built] = draft.operations;
    if (built?.type !== 'invokeHostFunction') throw new Error('Only contract requests can be sent this way.');
    return { func: built.func, auth, expected: trial.result && scValToNative(trial.result.retval) };
  }
}

function countSteps(call: xdr.SorobanAuthorizedInvocation): number {
  return 1 + call.subInvocations.reduce((sum, inner) => sum + countSteps(inner), 0);
}

function plainReason(error: string): string {
  if (/#13|balance is not sufficient|InsufficientBalance/i.test(error)) return "There isn't enough money in your account.";
  if (/Contract, #3\)/.test(error)) return 'The waiting time is not over yet.';
  return 'The network would not accept that request. Nothing was moved.';
}

