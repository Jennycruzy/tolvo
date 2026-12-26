/** Runs of the whole loop that anyone can check again with `npm run verify`. */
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
  /** The bill exactly as the service handed it out. */
  bill: Bill;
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
