import { rpc } from '@stellar/stellar-sdk';
import { checkBill, findInHistory, judgeCarrier, type Bill, type Finding, type Moved } from '@tolvo/ledger';
import { verifyTalked } from './messages.ts';
import { OWN_CALLS } from './own.ts';
import { readCode, readPass, readPool, type PassState, type Pool } from './pool.ts';

/** The part of a bill that only a call the company paid for has. */
export interface CollectPart {
  contract: string;
  pool: number;
  /** The caller's public key. It says nothing about who they are. */
  pass: string;
  call: number;
  /** The transaction that set the money aside before the phone rang. */
  startHash: string | null;
  /** The caller's own deposit in this contract, not a company's money. */
  own?: boolean;
}

export type CollectBill = Bill & { collect: CollectPart };

export interface CollectAgainst {
  passphrase: string;
  /** Hash of the public collect-calls contract code. */
  collectCode: string;
  node: string;
  history: string | null;
}

export interface CollectFacts {
  passphrase: string;
  collectCode: string;
  code: string | null;
  pool: Pool | null;
  pass: PassState;
  /** Undefined when the history service gave no answer. */
  collected: Moved | null | undefined;
  /** Seconds on Stellar's clock between the two transactions, or null when unknown. */
  clock: number | null;
}

/** Compares a bill the company paid with what Stellar says. Pure: the same facts give the same findings. */
export function judgeCollectBill(bill: CollectBill, facts: CollectFacts): Finding[] {
  const { pool, collected } = facts;
  // Who pays is for the ledger to say: a caller's own deposit names no phone line.
  const own = pool ? pool.line === OWN_CALLS : bill.collect.own === true;
  const whose = own ? 'deposit' : 'pool';
  if (!pool) return [{ what: own ? 'The deposit exists on Stellar' : "The company's pool exists on Stellar", result: 'no', detail: `This node has no ${whose} with that number.` }];
  const seconds = bill.seconds ?? 0;
  let charge: bigint, price: bigint;
  try {
    [charge, price] = [BigInt(bill.charge ?? '0'), BigInt(bill.ratePerSecond)];
  } catch {
    return [{ what: 'The bill can be read', result: 'no', detail: 'An amount on this bill is not a whole number.' }];
  }
  if (!Number.isSafeInteger(seconds) || seconds < 0) return [{ what: 'The bill can be read', result: 'no', detail: 'The seconds on this bill are not a whole number.' }];

  const findings: Finding[] = [
    { what: own ? 'The deposit is held by the public contract code' : 'The pool runs the public contract code', result: facts.code === facts.collectCode ? 'yes' : 'no', detail: `Code ${facts.code?.slice(0, 12) ?? 'not found'}…` },
    {
      what: `The total is the ${whose}'s fixed price times the seconds`,
      result: price === pool.pricePerSecond && charge === price * BigInt(seconds) ? 'yes' : 'no',
      detail: `${pool.pricePerSecond} × ${seconds}`,
    },
  ];
  if (seconds === 0) {
    findings.push({ what: 'Nothing was charged', result: charge === 0n && !bill.settleHash ? 'yes' : 'no', detail: 'No seconds were talked.' });
    return findings;
  }
  const { contract, pool: number, pass, call } = bill.collect;
  const signature = Uint8Array.from((/^[0-9a-f]{128}$/.exec(bill.signature ?? '')?.[0] ?? '').match(/../g) ?? [], (pair) => parseInt(pair, 16));
  findings.push({
    what: "The caller's browser signed exactly these seconds",
    result: verifyTalked({ networkPassphrase: facts.passphrase, contract, pool: number }, pass, call, seconds, signature) ? 'yes' : 'no',
    detail: own ? `Checked with the deposit's key ${pass.slice(0, 8)}…, for its call number ${call}` : `Checked with the pass ${pass.slice(0, 8)}…, for its call number ${call}`,
  });
  findings.push({
    what: `Stellar counts these seconds on the ${own ? 'deposit' : 'pass'}`,
    result: facts.pass.used >= seconds && facts.pass.calls >= call ? 'yes' : bill.state === 'settled' ? 'no' : 'unknown',
    detail: `${facts.pass.used} seconds paid for with this ${own ? 'deposit' : 'pass'} so far.`,
  });
  findings.push({
    what: "Stellar's own clock allows that many seconds",
    result: facts.clock === null ? 'unknown' : facts.clock >= seconds ? 'yes' : 'no',
    detail: facts.clock === null ? 'The history service did not give both times.' : `${facts.clock} seconds passed between setting the money aside and collecting it. We billed ${seconds}.`,
  });
  findings.push({
    what: 'The transaction moved exactly this amount',
    result: collected === undefined || (collected === null && !bill.settleHash) ? 'unknown' : collected?.toRecipient === charge ? 'yes' : 'no',
    detail: collected ? `From the ${own ? 'deposit' : "company's pool"} to ${pool.collector.slice(0, 6)}…, the only address its calls can pay.` : 'Not found in the history service yet.',
    ...(collected === null && bill.settleHash ? { soon: true as const } : {}),
  });
  return [...findings, ...judgeCarrier(bill)];
}

async function closedAt(history: string, hash: string): Promise<number> {
  const answer = await fetch(`${history.replace(/\/$/, '')}/transactions/${hash}`, { signal: AbortSignal.timeout(15_000) });
  if (!answer.ok) throw new Error(`History service answered ${answer.status}`);
  return Date.parse(((await answer.json()) as { created_at: string }).created_at) / 1000;
}

/** Checks a bill the company paid, from public sources only. Our service is never asked. */
export async function checkCollectBill(bill: CollectBill, against: CollectAgainst): Promise<Finding[]> {
  const { contract, pool: number, pass, startHash } = bill.collect;
  const server = new rpc.Server(against.node, { allowHttp: against.node.startsWith('http://') });
  const [code, pool, state] = await Promise.all([readCode(server, contract), readPool(server, contract, number), readPass(server, contract, number, pass)]);
  const known = (hash: string | null) => hash !== null && /^[0-9a-f]{64}$/.test(hash);
  let collected: CollectFacts['collected'];
  let clock: number | null = null;
  if (against.history && pool && known(bill.settleHash)) {
    collected = await findInHistory(against.history, bill.settleHash!, contract, pool.collector).catch(() => undefined);
    if (known(startHash)) {
      clock = await Promise.all([closedAt(against.history, startHash!), closedAt(against.history, bill.settleHash!)]).then(([from, to]) => to - from, () => null);
    }
  }
  return judgeCollectBill(bill, { passphrase: against.passphrase, collectCode: against.collectCode, code, pool, pass: state, collected, clock });
}

/** Any bill, whoever paid: a caller's own, a company's, or a call the company began and the caller finished. */
export async function checkCall(bill: Bill & { collect?: CollectPart | null }, against: CollectAgainst & { depositCode: string }): Promise<Finding[]> {
  const one = (part: Bill & { collect?: CollectPart | null }) =>
    (part.collect ? checkCollectBill({ ...part, collect: part.collect }, against) : checkBill(part, against));
  if (!bill.first) return one(bill);
  // The phone company's record is of the whole call, so it is held against both parts once, with the caller's.
  const [first, own] = await Promise.all([one({ ...bill.first, carrier: null }), one(bill)]);
  return [...first.map((finding) => ({ ...finding, what: `Paid by the company. ${finding.what}` })), ...own];
}
