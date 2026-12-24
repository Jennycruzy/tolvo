import type { Keypair } from '@stellar/stellar-sdk';
import { SECONDS_AHEAD, secondsAffordable, totalAt } from './money.ts';
import { signTotal, type DepositRef } from './totals.ts';

export interface PayerTerms extends DepositRef {
  settledBefore: bigint;
  deposited: bigint;
  ratePerSecond: bigint;
  maxSeconds: number;
}

export interface SignedSecond {
  second: number;
  total: bigint;
  signature: Uint8Array;
}

/** Paying side: signs one running total per second, only a few seconds ahead, until told to stop. */
export class Payer {
  readonly terms: PayerTerms;
  readonly limit: number;
  readonly #key: Keypair;
  #signed = 0;
  #stopped = false;

  constructor(terms: PayerTerms, key: Keypair) {
    this.terms = terms;
    this.#key = key;
    this.limit = Math.min(
      terms.maxSeconds,
      secondsAffordable(terms.deposited, terms.settledBefore, terms.ratePerSecond),
    );
  }

  get paidThrough(): number {
    return this.#signed;
  }

  get stopped(): boolean {
    return this.#stopped;
  }

  /** After this nothing more is ever signed for this call. */
  stop(): void {
    this.#stopped = true;
  }

  /** Signs whatever is missing to stay `ahead` seconds past `talkedSeconds`. */
  signUpTo(talkedSeconds: number, ahead = SECONDS_AHEAD): SignedSecond[] {
    if (this.#stopped) return [];
    const target = Math.min(this.limit, Math.floor(talkedSeconds) + ahead);
    const fresh: SignedSecond[] = [];
    while (this.#signed < target) {
      const second = ++this.#signed;
      const total = totalAt(this.terms.settledBefore, this.terms.ratePerSecond, second);
      fresh.push({ second, total, signature: signTotal(this.terms, total, this.#key) });
    }
    return fresh;
  }
}
