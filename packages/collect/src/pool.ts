import { Keypair, StrKey, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

/** A pool as the contract keeps it. */
export interface Pool {
  sponsor: string;
  token: string;
  collector: string;
  /** The key passes are signed with (G...). */
  passKey: string;
  line: string;
  pricePerSecond: bigint;
  free: bigint;
  held: bigint;
  paid: bigint;
  /** Stellar's clock when the sponsor stopped the line, in seconds. */
  stoppedAt: number | null;
}

export interface PassState {
  calls: number;
  used: number;
  live: { startedAt: number; seconds: number } | null;
}

async function read(server: rpc.Server, contract: string, key: xdr.ScVal): Promise<Record<string, unknown> | null> {
  try {
    const { val } = await server.getContractData(contract, key, rpc.Durability.Persistent);
    return val.type === 'contractData' ? (scValToNative(val.contractData.val) as Record<string, unknown>) : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

/** Reads a pool straight from the ledger. Null when there is none with that number. */
export async function readPool(server: rpc.Server, contract: string, pool: number): Promise<Pool | null> {
  const found = await read(server, contract, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Pool'), nativeToScVal(pool, { type: 'u32' })]));
  if (!found) return null;
  return {
    sponsor: String(found.sponsor),
    token: String(found.token),
    collector: String(found.collector),
    passKey: StrKey.encodeEd25519PublicKey(found.pass_key as Buffer),
    line: String(found.line),
    pricePerSecond: BigInt(found.price_per_second as bigint),
    free: BigInt(found.free as bigint),
    held: BigInt(found.held as bigint),
    paid: BigInt(found.paid as bigint),
    stoppedAt: found.stopped_at == null ? null : Number(found.stopped_at),
  };
}

/** What a pass has been used for. A pass nobody has called with yet is not on the ledger at all. */
export async function readPass(server: rpc.Server, contract: string, pool: number, pass: string): Promise<PassState> {
  const found = await read(server, contract, xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol('Pass'), nativeToScVal(pool, { type: 'u32' }), nativeToScVal(Keypair.fromPublicKey(pass).rawPublicKey(), { type: 'bytes' }),
  ]));
  if (!found) return { calls: 0, used: 0, live: null };
  return { calls: Number(found.calls), used: Number(found.used), live: found.started_at == null ? null : { startedAt: Number(found.started_at), seconds: Number(found.set_aside) } };
}

/** Hash of the code running at a contract's address, or null when there is none. */
export async function readCode(server: rpc.Server, contract: string): Promise<string | null> {
  try {
    const { val } = await server.getContractData(contract, xdr.ScVal.scvLedgerKeyContractInstance());
    if (val.type !== 'contractData' || val.contractData.val.type !== 'scvContractInstance') return null;
    const { executable } = val.contractData.val.instance;
    return executable.type === 'contractExecutableWasm' ? Array.from(executable.wasmHash.value, (byte) => byte.toString(16).padStart(2, '0')).join('') : null;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}
