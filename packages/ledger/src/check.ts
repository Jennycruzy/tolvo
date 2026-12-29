import { rpc } from '@stellar/stellar-sdk';
import { formatAmount, parseAmount, totalAt, verifyTotal } from '@tolvo/meter';
import { judgeCarrier, type SignedNotice } from './carrier.ts';
import { readDeposit, type Deposit } from './deposit.ts';

/** A phone bill as our service hands it out. Nothing in it is trusted by the check below. */
export interface Bill {
  id: string;
  /** What the bill says it was paid in. Older bills say nothing, and were all in XLM. */
  currency?: string;
  deposit: string;
  state: string;
  seconds: number | null;
  ratePerSecond: string;
  settledBefore: string;
  total: string | null;
  charge: string | null;
  signature: string | null;
  settleHash: string | null;
  /** What the phone company recorded. `notice` is its signed charge; bills made before we kept it have none. */
  carrier: { seconds: number; billedSeconds: number | null; cost: string | null; notice?: SignedNotice | null } | null;
  /** Set when a company paid for the start of this call: its own bill. This one then covers only the seconds after it. */
  first?: Bill;
  /** On the company's bill: how long the caller went on with their own money. */
  after?: { seconds: number | null };
}

/** Public facts a bill is checked against. None of them comes from the bill. */
export interface CheckAgainst {
  passphrase: string;
  /** Hash of the public deposit contract code. */
  depositCode: string;
  /** Any Stellar RPC node. */
  node: string;
  /** A service that keeps every past transaction, for bills older than a node remembers. */
  history: string | null;
}

export interface Finding {
  what: string;
  result: 'yes' | 'no' | 'unknown';
  detail: string;
  /** The history service had not listed the transaction yet, so asking again shortly may change this answer. */
  soon?: true;
}

/**
 * Checks a bill, and asks again while the history service is still catching up with the network. It runs a few
 * seconds behind, so a bill opened right after the call would otherwise get an answer that is wrong a moment later.
 */
export async function onceListed(check: () => Promise<Finding[]>, waits: readonly number[] = [2_000, 3_000, 4_000, 5_000]): Promise<Finding[]> {
  let findings = await check();
  for (const wait of waits) {
    if (!findings.some((finding) => finding.soon)) break;
    await new Promise((next) => setTimeout(next, wait));
    findings = await check();
  }
  return findings;
}

export interface Moved {
  ledger: number;
  /** Units that left the deposit for the collecting address in this transaction, or null if none did. */
  toRecipient: bigint | null;
  /** What those units were, as the history service names it: XLM, or a token's code such as USDC. */
  currency: string | null;
}

const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

/** Looks a transaction up in a full-history service. Null when it is not there or did not succeed. */
export async function findInHistory(history: string, hash: string, deposit: string, recipient: string): Promise<Moved | null> {
  const base = history.replace(/\/$/, '');
  const get = async (path: string) => {
    const answer = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15_000) });
    if (answer.status === 404) return null;
    if (!answer.ok) throw new Error(`History service answered ${answer.status}`);
    return answer.json() as Promise<Record<string, unknown>>;
  };
  const transaction = await get(`/transactions/${hash}`);
  if (!transaction || transaction.successful !== true) return null;
  const list = (await get(`/transactions/${hash}/operations`)) as
    | { _embedded?: { records?: { asset_balance_changes?: { type: string; from: string; to: string; amount: string; asset_type?: string; asset_code?: string }[] }[] } }
    | null;
  let toRecipient: bigint | null = null;
  let currency: string | null = null;
  for (const operation of list?._embedded?.records ?? []) {
    for (const change of operation.asset_balance_changes ?? []) {
      if (change.type === 'transfer' && change.from === deposit && change.to === recipient) {
        toRecipient = (toRecipient ?? 0n) + parseAmount(change.amount);
        currency = change.asset_type === 'native' ? 'XLM' : (change.asset_code ?? null);
      }
    }
  }
  return { ledger: Number(transaction.ledger), toRecipient, currency };
}

/** What Stellar says about a bill, gathered from public sources only. */
export interface Facts {
  passphrase: string;
  depositCode: string;
  /** The deposit as the node reports it, or null when there is none at that address. */
  deposit: Deposit | null;
  /** The bill's transaction as the node reports it, or null when the node does not hold it. */
  onNode: { ledger: number } | null;
  /** The same from the history service: null when it has no such transaction, undefined when it gave no answer. */
  past: Moved | null | undefined;
}

/** Compares a bill with the facts. Pure: the same bill and facts always give the same findings. */
export function judgeBill(bill: Bill, facts: Facts): Finding[] {
  const { deposit, onNode, past } = facts;
  if (!deposit) return [{ what: 'The deposit exists on Stellar', result: 'no', detail: 'This node has no deposit at that address.' }];
  let total: bigint, charge: bigint, before: bigint, rate: bigint;
  try {
    [total, charge, before, rate] = [BigInt(bill.total ?? '0'), BigInt(bill.charge ?? '0'), BigInt(bill.settledBefore), BigInt(bill.ratePerSecond)];
  } catch {
    return [{ what: 'The bill can be read', result: 'no', detail: 'An amount on this bill is not a whole number.' }];
  }
  const seconds = bill.seconds ?? 0;
  if (!Number.isSafeInteger(seconds) || seconds < 0) return [{ what: 'The bill can be read', result: 'no', detail: 'The seconds on this bill are not a whole number.' }];

  const findings: Finding[] = [];
  findings.push({
    what: 'The deposit runs the public deposit code',
    result: deposit.codeHash === facts.depositCode ? 'yes' : 'no',
    detail: `Code ${deposit.codeHash.slice(0, 12)}…`,
  });

  findings.push({
    what: 'The total is the price per second times the seconds',
    result: totalAt(before, rate, seconds) === total && charge === total - before ? 'yes' : 'no',
    detail: `${rate} × ${seconds}, after ${before} from earlier calls`,
  });

  if (seconds === 0) {
    findings.push({ what: 'Nothing was charged', result: charge === 0n && !bill.settleHash ? 'yes' : 'no', detail: 'No seconds were talked.' });
    return findings;
  }

  const signed = bill.signature !== null && /^[0-9a-f]{128}$/.test(bill.signature)
    && verifyTotal({ networkPassphrase: facts.passphrase, deposit: bill.deposit }, total, fromHex(bill.signature), deposit.payerKey);
  findings.push({
    what: "The caller's browser signed exactly this total",
    result: signed ? 'yes' : 'no',
    detail: `Checked with key ${deposit.payerKey.slice(0, 8)}…, read from the deposit`,
  });

  findings.push({
    what: 'Stellar shows this amount as collected',
    result: deposit.settled >= total ? 'yes' : bill.state === 'settled' ? 'no' : 'unknown',
    detail: deposit.settled === total ? 'It is the latest total collected.' : `Collected so far: ${deposit.settled} units. Later calls add to it.`,
  });

  if (bill.settleHash) {
    const went = 'The transaction went through';
    const moved = 'That transaction moved exactly this amount';
    if (onNode) findings.push({ what: went, result: 'yes', detail: `Ledger ${onNode.ledger}, seen on the node` });
    else if (past) findings.push({ what: went, result: 'yes', detail: `Ledger ${past.ledger}. The node no longer keeps it, so this comes from the history service.` });
    else if (past === null) findings.push({ what: went, result: 'no', detail: 'Neither the node nor the history service has this transaction.', soon: true });
    else findings.push({ what: went, result: 'unknown', detail: 'A node keeps about a week of transactions, and the history service did not answer. The collected amount above is still proof.' });

    if (past) {
      const said = bill.currency ?? 'XLM';
      findings.push({
        what: moved,
        result: past.toRecipient === charge && (past.currency ?? said) === said ? 'yes' : 'no',
        detail: `It moved ${past.toRecipient === null ? 'nothing' : `${formatAmount(past.toRecipient)} ${past.currency ?? said}`} from the deposit to ${deposit.recipient.slice(0, 6)}…, the only address this deposit can pay. The bill says ${formatAmount(charge)} ${said}.`,
      });
    } else if (past === undefined) {
      findings.push({ what: moved, result: 'unknown', detail: 'The history service did not answer.' });
    } else if (onNode) {
      findings.push({ what: moved, result: 'unknown', detail: 'The history service does not list this transaction yet. Try again in a minute.', soon: true });
    }
  }

  return [...findings, ...judgeCarrier(bill)];
}

/**
 * Checks a bill against Stellar itself. It asks a public node and a public history service, never our
 * service, so it gives the same answer when we are switched off.
 */
export async function checkBill(bill: Bill, against: CheckAgainst): Promise<Finding[]> {
  const server = new rpc.Server(against.node, { allowHttp: against.node.startsWith('http://') });
  const deposit = await readDeposit(server, against.passphrase, bill.deposit);
  let onNode: Facts['onNode'] = null;
  let past: Facts['past'];
  if (deposit && bill.settleHash && /^[0-9a-f]{64}$/.test(bill.settleHash)) {
    const seen = await server.getTransaction(bill.settleHash).catch(() => null);
    if (seen?.status === rpc.Api.GetTransactionStatus.SUCCESS) onNode = { ledger: seen.ledger };
    if (against.history) past = await findInHistory(against.history, bill.settleHash, bill.deposit, deposit.recipient).catch(() => undefined);
  }
  return judgeBill(bill, { passphrase: against.passphrase, depositCode: against.depositCode, deposit, onNode, past });
}
