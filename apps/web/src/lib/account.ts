import { TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { IndexedDBStorage, SmartAccountKit } from 'smart-account-kit';
import type { SiteConfig } from './api.ts';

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
    return (await this.#kit.connectWallet({ prompt: true }))?.contractId ?? null;
  }

  /** Asks for one fingerprint, then sends the request with our service paying the network fee. */
  async send(operation: xdr.Operation): Promise<{ hash: string; returned: string | null }> {
    const { func, auth } = await this.#sign(operation);
    const answer = await fetch('/api/fees', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ func: func.toXdr('base64'), auth: auth.map((entry) => entry.toXdr('base64')) }),
    });
    const data = (await answer.json()) as { success?: boolean; hash?: string; returned?: string | null; error?: string; message?: string };
    if (!answer.ok || !data.success) throw new Error(data.message ?? data.error ?? 'The network refused that request.');
    return { hash: data.hash!, returned: data.returned ?? null };
  }

  async #sign(operation: xdr.Operation): Promise<{ func: xdr.HostFunction; auth: xdr.SorobanAuthorizationEntry[] }> {
    const source = await this.#rpc.getAccount(this.#config.feePayer);
    const draft = new TransactionBuilder(source, { fee: '10000', networkPassphrase: this.#config.passphrase })
      .addOperation(operation)
      .setTimeout(60)
      .build();
    const trial = await this.#rpc.simulateTransaction(draft);
    if (rpc.Api.isSimulationError(trial)) throw new Error(plainReason(trial.error));
    const auth: xdr.SorobanAuthorizationEntry[] = [];
    for (const entry of trial.result?.auth ?? []) {
      // The account has one rule, number 0, and it has to be named once for every step being approved.
      const steps = countSteps(entry.rootInvocation);
      auth.push(await this.#kit.signAuthEntry(entry, { contextRuleIds: new Array<number>(steps).fill(0) }));
    }
    const [built] = draft.operations;
    if (built?.type !== 'invokeHostFunction') throw new Error('Only contract requests can be sent this way.');
    return { func: built.func, auth };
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

