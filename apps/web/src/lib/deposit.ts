import { Address, Contract, Keypair, Operation, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
import { signTotal } from '@tolvo/meter';
import type { CallerAccount } from './account.ts';
import { api, type DepositView, type SiteConfig } from './api.ts';

const STORED = 'tolvo:deposit';

/** A deposit and the key that signs each second. The key never leaves this browser. */
export interface OpenDeposit {
  address: string;
  key: Keypair;
}

export function rememberedDeposit(): OpenDeposit | null {
  try {
    const { address, secret } = JSON.parse(localStorage.getItem(STORED) ?? '') as { address: string; secret: string };
    return { address, key: Keypair.fromSecret(secret) };
  } catch {
    return null;
  }
}

function remember({ address, key }: OpenDeposit): void {
  localStorage.setItem(STORED, JSON.stringify({ address, secret: key.secret() }));
}

export function forgetDeposit(): void {
  localStorage.removeItem(STORED);
}

/** Puts money into a deposit contract that can pay us only what this browser signs. */
export async function openDeposit(account: CallerAccount, config: SiteConfig, amount: bigint): Promise<OpenDeposit & { hash: string }> {
  const caller = account.address;
  if (!caller) throw new Error('Make an account first.');
  const key = Keypair.random();
  const { hash, returned } = await account.send(
    Operation.createCustomContract({
      address: new Address(caller),
      wasmHash: hexToBytes(config.depositCode),
      salt: crypto.getRandomValues(new Uint8Array(32)),
      constructorArgs: [
        new Address(config.xlm).toScVal(),
        new Address(caller).toScVal(),
        nativeToScVal(key.rawPublicKey(), { type: 'bytes' }),
        new Address(config.recipient).toScVal(),
        nativeToScVal(amount, { type: 'i128' }),
        nativeToScVal(config.refundWait, { type: 'u32' }),
      ],
    }),
  );
  if (!returned) throw new Error('The deposit was opened, but its address did not come back.');
  const deposit = { address: returned, key };
  remember(deposit);
  return { ...deposit, hash };
}

export function addToDeposit(account: CallerAccount, deposit: string, amount: bigint): Promise<{ hash: string }> {
  return account.send(new Contract(deposit).call('top_up', nativeToScVal(amount, { type: 'i128' })));
}

/** Fast way out: we close it now and the rest arrives in the same transaction. */
export async function closeNow(deposit: OpenDeposit, config: SiteConfig): Promise<{ hash: string }> {
  const { settled } = await api<DepositView>(`/deposits/${deposit.address}`);
  const signature = signTotal({ networkPassphrase: config.passphrase, deposit: deposit.address }, BigInt(settled), deposit.key);
  return api(`/deposits/${deposit.address}/close`, { signature: bytesToHex(signature) });
}

/** Switches our service off for this deposit, for good. */
export function makeServiceVanish(deposit: OpenDeposit): Promise<{ gone: boolean }> {
  const signature = deposit.key.sign(new TextEncoder().encode(`tolvo: stop serving ${deposit.address}`) as Buffer);
  return api(`/deposits/${deposit.address}/vanish`, { signature: bytesToHex(signature) });
}

/** What the ledger itself says is in a deposit, without asking our service. */
export async function heldInDeposit(config: SiteConfig, deposit: string): Promise<{ closesAt: number | null; ledger: number }> {
  const server = new rpc.Server(config.rpcUrl);
  const [entry, latest] = await Promise.all([
    server.getContractData(deposit, xdr.ScVal.scvLedgerKeyContractInstance()),
    server.getLatestLedger(),
  ]);
  let closesAt: number | null = null;
  if (entry.val.type === 'contractData' && entry.val.contractData.val.type === 'scvContractInstance') {
    for (const { key, val } of entry.val.contractData.val.instance.storage ?? []) {
      if (key.type !== 'scvVec' || val.type !== 'scvU32') continue;
      const name = key.vec?.[0];
      if (name?.type === 'scvSymbol' && String(name.sym) === 'CloseEffectiveAtLedger') closesAt = val.u32;
    }
  }
  return { closesAt, ledger: latest.sequence };
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}
