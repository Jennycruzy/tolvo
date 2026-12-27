import { billedSeconds, secondsAffordable, totalAt } from './money.ts';
import { verifyTotal, type DepositRef } from './totals.ts';

export interface MeterTerms extends DepositRef {
  /** Key the deposit contract checks signatures against (G...). */
  payerKey: string;
  /** Amount already collected from this deposit before the call. */
  settledBefore: bigint;
  /** Everything ever put into this deposit. */
  deposited: bigint;
  ratePerSecond: bigint;
  /** Longest this call may last, whatever the deposit allows. */
  maxSeconds: number;
}

export type RefusedTotal = 'not_next' | 'wrong_amount' | 'over_deposit' | 'over_limit' | 'bad_signature' | 'finished';

export interface Bill {
  seconds: number;
  total: bigint;
  /** What this call costs, without earlier calls on the same deposit. */
  charge: bigint;
  /** Absent only when nothing is owed. */
  signature: Uint8Array | null;
}

/**
 * Receiving side of a call paid by the second.
 *
 * One rule holds at every moment: seconds talked never pass seconds paid. The caller signs one running
 * total per second; `cutOffAt` says when the line has to drop if no further total arrives.
 */
export class Meter {
  readonly terms: MeterTerms;
  readonly limit: number;
  readonly #check: (second: number, total: bigint, signature: Uint8Array) => boolean;
  #signatures: Uint8Array[] = [];
  #answeredAt: number | null = null;
  #bill: Bill | null = null;

  /** `check` decides whether a signature pays for a second. By default it is a signed total on the deposit. */
  constructor(terms: MeterTerms, check?: (second: number, total: bigint, signature: Uint8Array) => boolean) {
    if (terms.ratePerSecond <= 0n) throw new RangeError('Rate must be positive');
    this.terms = terms;
    this.#check = check ?? ((_second, total, signature) => verifyTotal(terms, total, signature, terms.payerKey));
    this.limit = Math.min(
      terms.maxSeconds,
      secondsAffordable(terms.deposited, terms.settledBefore, terms.ratePerSecond),
    );
  }

  /** Last second of talking that is paid for. */
  get paidThrough(): number {
    return this.#signatures.length;
  }

  get answeredAt(): number | null {
    return this.#answeredAt;
  }

  get finished(): boolean {
    return this.#bill !== null;
  }

  /** Takes the signed total for one second. Seconds must arrive in order; a repeat is harmless. */
  accept(second: number, total: bigint, signature: Uint8Array): RefusedTotal | null {
    if (this.#bill) return 'finished';
    if (second >= 1 && second <= this.paidThrough && total === this.#total(second)) return null;
    if (second !== this.paidThrough + 1) return 'not_next';
    if (second > this.limit) {
      return second > this.terms.maxSeconds ? 'over_limit' : 'over_deposit';
    }
    if (total !== this.#total(second)) return 'wrong_amount';
    if (!this.#check(second, total, signature)) return 'bad_signature';
    this.#signatures.push(Uint8Array.from(signature));
    return null;
  }

  /** The other person picked up. Ringing before this is free. */
  answered(atMs: number): void {
    this.#answeredAt ??= atMs;
  }

  /** The moment the line must be dead unless another second is paid for. Null until answered. */
  cutOffAt(): number | null {
    return this.#answeredAt === null ? null : this.#answeredAt + this.paidThrough * 1000;
  }

  /** Closes the meter and returns the bill for exactly the seconds talked, never more than was paid for. */
  finish(endedAtMs: number): Bill {
    if (this.#bill) return this.#bill;
    const talked = this.#answeredAt === null ? 0 : billedSeconds(this.#answeredAt, endedAtMs);
    const seconds = Math.min(talked, this.paidThrough);
    this.#bill = {
      seconds,
      total: this.#total(seconds),
      charge: this.terms.ratePerSecond * BigInt(seconds),
      signature: seconds === 0 ? null : this.#signatures[seconds - 1]!,
    };
    return this.#bill;
  }

  #total(seconds: number): bigint {
    return totalAt(this.terms.settledBefore, this.terms.ratePerSecond, seconds);
  }
}
