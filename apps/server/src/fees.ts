import { Address, scValToNative, xdr } from '@stellar/stellar-sdk';
import { OWN_CALLS } from '@tolvo/collect';
import type { Network } from './network.ts';

/** What a sponsored request turned out to be, once decoded. */
export type Sponsored =
  /** `credential` is the passkey the account answers to, in hex. */
  | { kind: 'make_account'; credential: string | null }
  | { kind: 'open_deposit'; token: string; caller: string; amount: bigint }
  | { kind: 'top_up'; deposit: string; amount: bigint }
  | { kind: 'use_deposit'; deposit: string; fn: 'close_start' | 'refund' }
  | { kind: 'send_out'; account: string }
  /** `own`: a caller's own deposit. Otherwise a company's line. */
  | { kind: 'open_pool'; sponsor: string; own: boolean }
  | { kind: 'fund_pool'; pool: number; amount: bigint }
  | { kind: 'use_pool'; pool: number; fn: 'stop' | 'withdraw' };

export interface FeeRules {
  network: Network;
  /** Address deposits must pay out to. */
  recipient: string;
  /** Accounts whose keys this service holds. A request may never name one of them as the one who pays. */
  ours: readonly string[];
  /** Largest deposit accepted for each token, in units. */
  maxDeposit: (token: string) => bigint | null;
  knownDeposit: (address: string) => boolean;
  /** Accounts that have paid for calls here. We pay the fee when they send their own money elsewhere. */
  knownCaller: (address: string) => boolean;
  /** The lowest price per second we take calls for, in units of a token. */
  leastPrice: (token: string) => bigint | null;
  /** Whether this account may put money behind this line. */
  poolLine: (line: string, sponsor: string) => boolean;
  knownPool: (pool: number) => boolean;
}

const PASSKEY_BYTES = 65;

export class NotSponsored extends Error {}

const refuse = (why: string): never => {
  throw new NotSponsored(why);
};

/**
 * We pay network fees for exactly these requests and nothing else: making an account, opening a deposit
 * that pays us, adding to one, taking the money back, and sending it on to the caller's own wallet. A company may also put money behind a line,
 * stop it, and take money out of it.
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
  if (code === network.accountCode) return { kind: 'make_account', credential: passkeyIn(args.constructorArgs[0]) };
  if (code !== network.depositCode) return refuse('Unknown contract code.');

  const values = args.constructorArgs.map((value) => scValToNative(value) as unknown);
  if (values.length !== 6) return refuse('Unexpected deposit settings.');
  const [token, caller, payerKey, recipient, amount, wait] = values;
  if (typeof token !== 'string' || typeof caller !== 'string' || typeof amount !== 'bigint') {
    return refuse('Unexpected deposit settings.');
  }
  if (rules.ours.includes(caller)) return refuse('That account is ours, not yours.');
  if (!(payerKey instanceof Uint8Array) || payerKey.length !== 32) return refuse('Bad signing key.');
  if (recipient !== rules.recipient) return refuse('The deposit must pay this service.');
  if (Number(wait) !== network.refundWait) return refuse('Unexpected waiting time.');
  const ceiling = rules.maxDeposit(token);
  if (ceiling === null) return refuse('We do not take this currency.');
  if (amount <= 0n || amount > ceiling) return refuse('That deposit is outside our limits.');
  return { kind: 'open_deposit', token, caller, amount };
}

/** An account starts with one signer: the contract that checks passkeys, then the passkey's public key and its id in one piece. */
function passkeyIn(signers: xdr.ScVal | undefined): string | null {
  const [signer] = signers ? (scValToNative(signers) as unknown[]) : [];
  const data = Array.isArray(signer) ? (signer as unknown[])[2] : null;
  return data instanceof Uint8Array && data.length > PASSKEY_BYTES ? Buffer.from(data.subarray(PASSKEY_BYTES)).toString('hex') : null;
}

function readCall(args: xdr.InvokeContractArgs, rules: FeeRules): Sponsored {
  const deposit = Address.fromScAddress(args.contractAddress).toString();
  const fn = String(args.functionName);
  if (deposit === rules.network.collect?.contract) return readPoolCall(fn, args.args, rules);
  if (Object.values(rules.network.tokens).includes(deposit)) {
    const [from] = args.args.map((value) => scValToNative(value) as unknown);
    if (fn !== 'transfer') return refuse('We do not pay for that request.');
    if (typeof from !== 'string' || rules.ours.includes(from) || !rules.knownCaller(from)) return refuse('That is not an account we know.');
    return { kind: 'send_out', account: from };
  }
  if (!rules.knownDeposit(deposit)) return refuse('That is not a deposit we know.');
  if (fn === 'top_up') {
    const [amount] = args.args.map((value) => scValToNative(value) as unknown);
    return typeof amount === 'bigint' && amount > 0n ? { kind: 'top_up', deposit, amount } : refuse('Unexpected amount.');
  }
  if (fn !== 'close_start' && fn !== 'refund') return refuse('We do not pay for that request.');
  return { kind: 'use_deposit', deposit, fn };
}

function readPoolCall(fn: string, args: xdr.ScVal[], rules: FeeRules): Sponsored {
  const values = args.map((value) => scValToNative(value) as unknown);
  if (fn === 'stop' || fn === 'withdraw') {
    const pool = Number(values[0]);
    if (!rules.knownPool(pool)) return refuse('That is not a line we know.');
    return { kind: 'use_pool', pool, fn };
  }
  if (fn === 'fund') {
    const [pool, from, amount] = [Number(values[0]), values[1], values[2]];
    if (!rules.knownPool(pool)) return refuse('That is not a deposit we know.');
    if (typeof from !== 'string' || rules.ours.includes(from)) return refuse('That account is ours, not yours.');
    return typeof amount === 'bigint' && amount > 0n ? { kind: 'fund_pool', pool, amount } : refuse('Unexpected amount.');
  }
  if (fn !== 'open') return refuse('We do not pay for that request.');
  const [sponsor, token, collector, passKey, line, price, amount] = values;
  if (typeof sponsor !== 'string' || typeof token !== 'string' || typeof price !== 'bigint' || typeof amount !== 'bigint') {
    return refuse('Unexpected settings for this line.');
  }
  if (rules.ours.includes(sponsor)) return refuse('That account is ours, not yours.');
  if (!(passKey instanceof Uint8Array) || passKey.length !== 32) return refuse('Bad signing key.');
  if (collector !== rules.recipient) return refuse('Calls on this line must pay this service.');
  const own = line === OWN_CALLS;
  if (!own && !rules.poolLine(String(line), sponsor)) return refuse('Money cannot be put behind that line here.');
  const ceiling = rules.maxDeposit(token);
  const least = rules.leastPrice(token);
  if (ceiling === null || least === null) return refuse('We do not take this currency.');
  if (price < least) return refuse('That price is below what a call costs.');
  if (amount <= 0n || amount > ceiling) return refuse('That amount is outside our limits.');
  return { kind: 'open_pool', sponsor, own };
}
