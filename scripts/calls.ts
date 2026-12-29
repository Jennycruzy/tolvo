/** Every real phone call both sites have settled: our bill, beside what the phone company recorded for the same call. */
import { existsSync, readFileSync } from 'node:fs';
import type { CollectPart } from '@tolvo/collect';
import { readNotice, type Bill } from '@tolvo/ledger';

export interface RealCall {
  at: string;
  network: string;
  /** For a call to a company, the bill's number and the signed charge that repeats it are left out: they would show whom somebody rang. */
  bill: Bill & { collect?: CollectPart };
}

export interface Tally { calls: number; exact: number; oneApart: number; further: number; signed: number }

export function readCalls(file = 'evidence/calls.json'): RealCall[] {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { calls: RealCall[] }).calls : [];
}

/** What we billed for a whole call, by everyone who paid for it. */
export const ourSeconds = (bill: Bill): number => (bill.first?.seconds ?? 0) + (bill.seconds ?? 0);

/** Counts how far our seconds are from the phone company's, and how many of its charges carry its own signature. */
export function tally(calls: RealCall[], key?: string): Tally {
  const apart = calls.map(({ bill }) => (bill.carrier && bill.seconds !== null ? Math.abs(ourSeconds(bill) - bill.carrier.seconds) : Infinity));
  return {
    calls: calls.length,
    exact: apart.filter((seconds) => seconds === 0).length,
    oneApart: apart.filter((seconds) => seconds === 1).length,
    further: apart.filter((seconds) => seconds > 1).length,
    signed: calls.filter(({ bill }) => bill.carrier?.notice && readNotice(bill.carrier.notice, key)?.callId === (bill.first?.id ?? bill.id)).length,
  };
}
