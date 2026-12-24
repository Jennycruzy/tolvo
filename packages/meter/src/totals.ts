import { Address, Keypair, hash, nativeToScVal } from '@stellar/stellar-sdk';

/** Where a signed total can be spent: one network, one deposit contract. */
export interface DepositRef {
  networkPassphrase: string;
  /** Deposit contract address (C...). */
  deposit: string;
}

/**
 * The exact bytes the deposit contract checks a signature against. The contract offers the same thing
 * through `prepare_commitment`; building it here means nothing has to be asked of the network mid-call.
 */
export function totalMessage(ref: DepositRef, total: bigint): Uint8Array {
  if (total < 0n) throw new RangeError('A total cannot be negative');
  const value = nativeToScVal(
    {
      amount: total,
      channel: Address.fromString(ref.deposit),
      domain: 'chancmmt',
      network: hash(new TextEncoder().encode(ref.networkPassphrase)),
    },
    {
      type: {
        amount: ['symbol', 'i128'],
        channel: ['symbol', 'address'],
        domain: ['symbol', 'symbol'],
        network: ['symbol', 'bytes'],
      },
    },
  );
  return value.toXdr();
}

export function signTotal(ref: DepositRef, total: bigint, key: Keypair): Uint8Array {
  return key.sign(totalMessage(ref, total) as Buffer);
}

/** `publicKey` is the deposit's own signing key as a G... address. */
export function verifyTotal(ref: DepositRef, total: bigint, signature: Uint8Array, publicKey: string): boolean {
  if (signature.length !== 64) return false;
  try {
    return Keypair.fromPublicKey(publicKey).verify(totalMessage(ref, total) as Buffer, signature as Buffer);
  } catch {
    return false;
  }
}
