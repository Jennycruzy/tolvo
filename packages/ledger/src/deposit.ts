import { Address, Contract, StrKey, TransactionBuilder, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

/** Everything the deposit contract stores, read straight from the ledger. */
export interface Deposit {
  address: string;
  /** Hash of the contract code running at this address. */
  codeHash: string;
  token: string;
  caller: string;
  /** Key the contract checks signed totals against, as a G... address. */
  payerKey: string;
  recipient: string;
  refundWait: number;
  /** Collected so far, in the token's smallest unit. */
  settled: bigint;
  balance: bigint;
  /** Ledger from which the caller can take the rest alone, or null while open. */
  closesAt: number | null;
}

/** An address that exists only so reads have a sender. */
const READER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

/** Asks a contract a question. Costs nothing and changes nothing. */
export async function view(server: rpc.Server, passphrase: string, operation: xdr.Operation): Promise<unknown> {
  const source = { accountId: () => READER, sequenceNumber: () => '0', incrementSequenceNumber: () => undefined };
  const draft = new TransactionBuilder(source as never, { fee: '100', networkPassphrase: passphrase })
    .addOperation(operation)
    .setTimeout(30)
    .build();
  const trial = await server.simulateTransaction(draft);
  if (rpc.Api.isSimulationError(trial) || !trial.result) throw new Error('The ledger did not answer that question');
  return scValToNative(trial.result.retval);
}

export async function readBalance(server: rpc.Server, passphrase: string, token: string, holder: string): Promise<bigint> {
  return BigInt((await view(server, passphrase, new Contract(token).call('balance', new Address(holder).toScVal()))) as bigint);
}

/** Null when there is no deposit contract at this address. */
export async function readDeposit(server: rpc.Server, passphrase: string, address: string): Promise<Deposit | null> {
  if (!StrKey.isValidContract(address)) return null;
  let entry: rpc.Api.LedgerEntryResult;
  try {
    entry = await server.getContractData(address, xdr.ScVal.scvLedgerKeyContractInstance());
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
    codeHash: Array.from(executable.wasmHash.value, (byte) => byte.toString(16).padStart(2, '0')).join(''),
    token,
    caller: String(fields.get('From')),
    payerKey: StrKey.encodeEd25519PublicKey(signer as Buffer),
    recipient: String(fields.get('To')),
    refundWait: Number(fields.get('RefundWaitingPeriod')),
    settled: BigInt((fields.get('WithdrawnAmount') as bigint | undefined) ?? 0),
    balance: await readBalance(server, passphrase, token, address),
    closesAt: fields.has('CloseEffectiveAtLedger') ? Number(fields.get('CloseEffectiveAtLedger')) : null,
  };
}
