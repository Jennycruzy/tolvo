import { Address, Keypair, hash, nativeToScVal } from '@stellar/stellar-sdk';

/** One company's pool: a network, the collect-calls contract, and the pool's number in it. */
export interface PoolRef {
  networkPassphrase: string;
  /** The contract's address (C...). */
  contract: string;
  pool: number;
}

/** What a pass allows. The pool's own key signs exactly this. */
export interface PassTerms {
  /** The caller's public key (G...). */
  pass: string;
  /** Seconds the pass can pay for, over all its calls. */
  seconds: number;
  /** Stellar's clock, in seconds, from which it no longer starts a call. */
  expires: number;
}

const network = (passphrase: string) => hash(new TextEncoder().encode(passphrase));
const raw = (publicKey: string) => Keypair.fromPublicKey(publicKey).rawPublicKey();

/** Field names in the order the contract writes them, which is alphabetical. */
function encode(fields: Record<string, [value: unknown, type: 'address' | 'bytes' | 'symbol' | 'u32' | 'u64']>): Uint8Array {
  const names = Object.keys(fields).sort();
  return nativeToScVal(
    Object.fromEntries(names.map((name) => [name, fields[name]![0]])),
    { type: Object.fromEntries(names.map((name) => [name, ['symbol', fields[name]![1]]])) },
  ).toXdr();
}

/** The bytes the contract checks a pass against. The contract gives the same from `pass_message`. */
export function passMessage(ref: PoolRef, { pass, seconds, expires }: PassTerms): Uint8Array {
  return encode({
    contract: [Address.fromString(ref.contract), 'address'],
    domain: ['collpass', 'symbol'],
    expires: [expires, 'u64'],
    network: [network(ref.networkPassphrase), 'bytes'],
    pass: [raw(pass), 'bytes'],
    pool: [ref.pool, 'u32'],
    seconds: [seconds, 'u32'],
  });
}

/** The bytes a caller signs for each second of talking. The contract gives the same from `talked_message`. */
export function talkedMessage(ref: PoolRef, pass: string, call: number, seconds: number): Uint8Array {
  return encode({
    call: [call, 'u32'],
    contract: [Address.fromString(ref.contract), 'address'],
    domain: ['colltalk', 'symbol'],
    network: [network(ref.networkPassphrase), 'bytes'],
    pass: [raw(pass), 'bytes'],
    pool: [ref.pool, 'u32'],
    seconds: [seconds, 'u32'],
  });
}

function verify(publicKey: string, message: () => Uint8Array, signature: Uint8Array): boolean {
  if (signature.length !== 64) return false;
  try {
    return Keypair.fromPublicKey(publicKey).verify(message() as Buffer, signature as Buffer);
  } catch {
    return false;
  }
}

export const signPass = (ref: PoolRef, terms: PassTerms, poolKey: Keypair): Uint8Array =>
  poolKey.sign(passMessage(ref, terms) as Buffer);
export const verifyPass = (ref: PoolRef, terms: PassTerms, signature: Uint8Array, poolKey: string): boolean =>
  verify(poolKey, () => passMessage(ref, terms), signature);

export const signTalked = (ref: PoolRef, call: number, seconds: number, caller: Keypair): Uint8Array =>
  caller.sign(talkedMessage(ref, caller.publicKey(), call, seconds) as Buffer);
export const verifyTalked = (ref: PoolRef, pass: string, call: number, seconds: number, signature: Uint8Array): boolean =>
  verify(pass, () => talkedMessage(ref, pass, call, seconds), signature);
