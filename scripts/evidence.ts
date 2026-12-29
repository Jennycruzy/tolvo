/** Runs of the whole loop that anyone can check again with `npm run verify`. */
import type { CollectBill, CollectPart } from '@tolvo/collect';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import type { Bill } from '@tolvo/ledger';

export interface Run {
  /** `demo` is the headless script; `browser` is a real Chrome visit with a fingerprint account. */
  kind: 'demo' | 'browser';
  at: string;
  site: string;
  deposit: string;
  /** Transactions of this run, by what they did. */
  transactions: Partial<Record<'accountMade' | 'paidElsewhere' | 'arrived' | 'opened' | 'collected' | 'askedBack' | 'returned', string>>;
  /** The bill exactly as the service handed it out. `collect` is set when the deposit is in our own contract. */
  bill: Bill & { collect?: CollectPart | null };
  /** The service's account that paid the network fees while a browser visitor signed up and put money in. */
  feePayer?: string;
  measured: { arrivalSeconds?: number; dropAfterStopSeconds?: number; refundWaitSeconds?: number };
}

export interface Evidence {
  network: string;
  runs: Run[];
}

export const EVIDENCE_FILE = 'evidence/testnet.json';

export function readEvidence(file = EVIDENCE_FILE): Evidence {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Evidence) : { network: basename(file, '.json'), runs: [] };
}

export const evidenceFile = (network: string) => `evidence/${network}.json`;

export function record(run: Run, file = EVIDENCE_FILE): void {
  const evidence = readEvidence(file);
  evidence.runs.push(run);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(`Recorded in ${file}. Check it with: npm run verify`);
}

/** A call a company paid for, through Tolvo's own contract. */
export interface CollectRun {
  kind: 'free call' | 'company';
  at: string;
  site: string;
  bill: CollectBill;
  transactions: Partial<Record<'opened' | 'setAside' | 'stopped' | 'collected', string>>;
  measured: { answeredAfterPressSeconds?: number; dropAfterStopSeconds?: number };
}

const collectFile = (network: string) => network === 'mainnet' ? 'evidence/collect-mainnet.json' : 'evidence/collect.json';

export function readCollect(network: string): CollectRun[] {
  const file = collectFile(network);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { runs: CollectRun[] }).runs : [];
}

export function recordCollect(run: CollectRun, network: string): void {
  writeFileSync(collectFile(network), `${JSON.stringify({ runs: [...readCollect(network), run] }, null, 2)}\n`);
}

/** A call that began on a company's money and went on with the caller's own. */
export interface CarriedRun {
  at: string;
  site: string;
  bill: Bill & { network: string; startedAt: number; first?: Bill & { endedAt: number } };
}

const CARRIED = 'evidence/carried-on.json';

export function readCarried(network: string): CarriedRun[] {
  const runs = existsSync(CARRIED) ? (JSON.parse(readFileSync(CARRIED, 'utf8')) as { runs: CarriedRun[] }).runs : [];
  return runs.filter(({ bill }) => bill.network === network);
}

export function recordCarried(run: CarriedRun): void {
  writeFileSync(CARRIED, `${JSON.stringify({ runs: [...readCarried('testnet'), ...readCarried('mainnet'), run] }, null, 2)}\n`);
}
