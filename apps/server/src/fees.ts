import { Address, scValToNative, xdr } from '@stellar/stellar-sdk';
import type { Network } from './network.ts';

/** What a sponsored request turned out to be, once decoded. */
export type Sponsored =
  | { kind: 'make_account' }
  | { kind: 'open_deposit'; token: string; caller: string; amount: bigint }
  | { kind: 'use_deposit'; deposit: string; fn: 'top_up' | 'close_start' | 'refund' };

export interface FeeRules {
  network: Network;
  /** Address deposits must pay out to. */
  recipient: string;
  /** Largest deposit accepted for each token, in units. */
  maxDeposit: (token: string) => bigint | null;
  knownDeposit: (address: string) => boolean;
}

export class NotSponsored extends Error {}

const refuse = (why: string): never => {
  throw new NotSponsored(why);
};

/**
 * We pay network fees for exactly these requests and nothing else: making an account, opening a deposit
 * that pays us, adding to one, and taking the money back.
 */
export function readSponsored(func: xdr.HostFunction, rules: FeeRules): Sponsored {
  if (func.type === 'hostFunctionTypeCreateContractV2') return readCreate(func.createContractV2, rules);
  if (func.type === 'hostFunctionTypeInvokeContract') return readCall(func.invokeContract, rules);
  return refuse('We only pay for making an account and handling a deposit.');
}

function readCreate(args: xdr.CreateContractArgsV2, rules: FeeRules): Sponsored {
  const { network } = rules;
  if (args.executable.type !== 'contractExecutableWasm') return refuse('Unknown contract code.');
  const code = Buffer.from(args.executable.wasmHash.value).toString('hex');
  if (code === network.accountCode) return { kind: 'make_account' };
  if (code !== network.depositCode) return refuse('Unknown contract code.');

  const values = args.constructorArgs.map((value) => scValToNative(value) as unknown);
  if (values.length !== 6) return refuse('Unexpected deposit settings.');
  const [token, caller, payerKey, recipient, amount, wait] = values;
  if (typeof token !== 'string' || typeof caller !== 'string' || typeof amount !== 'bigint') {
    return refuse('Unexpected deposit settings.');
  }
  if (!(payerKey instanceof Uint8Array) || payerKey.length !== 32) return refuse('Bad signing key.');
  if (recipient !== rules.recipient) return refuse('The deposit must pay this service.');
  if (Number(wait) !== network.refundWait) return refuse('Unexpected waiting time.');
  const ceiling = rules.maxDeposit(token);
  if (ceiling === null) return refuse('We do not take this currency.');
  if (amount <= 0n || amount > ceiling) return refuse('That deposit is outside our limits.');
  return { kind: 'open_deposit', token, caller, amount };
}

function readCall(args: xdr.InvokeContractArgs, rules: FeeRules): Sponsored {
  const deposit = Address.fromScAddress(args.contractAddress).toString();
  const fn = String(args.functionName);
  if (!rules.knownDeposit(deposit)) return refuse('That is not a deposit we know.');
  if (fn !== 'top_up' && fn !== 'close_start' && fn !== 'refund') return refuse('We do not pay for that request.');
  return { kind: 'use_deposit', deposit, fn };
}
