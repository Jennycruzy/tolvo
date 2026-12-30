import { Refusal } from './codes.ts';
import { isListed } from './directory.ts';
import { OUR_COST_PER_MINUTE } from './numbers.ts';
import type { Store } from './store.ts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** One private number can be rung this often a day, by everyone together, and not twice within the gap. */
const CALLS_PER_NUMBER_PER_DAY = 4;
const GAP_PER_NUMBER_MS = 120_000;
/** A company's line is a shared one, and one site must not lean on it. */
const CALLS_PER_COMPANY_PER_DAY = 20;
/** Typed numbers may use this share of the day's money. The rest is kept for the public lines. */
const TYPED_SHARE = 0.6;
/** With an hourly limit on real calls, one visitor can't use them all. */
const REAL_CALLS_PER_VISITOR_HOUR = 4;
/** Numbers one visitor may dial themselves in a day, unless told otherwise. */
const DIALLED_PER_VISITOR_DAY = 3;
/** For a private line on one server, whose country we don't know: the dearest we ring. */
const DEAREST_MINUTE = Math.max(...Object.values(OUR_COST_PER_MINUTE));

export interface LimitSettings {
  dailyBudgetCents: number;
  /** The most real calls in any hour. 0 or missing means no such limit. */
  realCallsPerHour?: number;
  realCallsOff: boolean;
  /** What someone may dial: any number we reach, only those in our directory, or none. */
  typedCalls?: 'on' | 'listed' | 'off';
  /** How long a dialled number or a company's line may be kept. */
  longestCallSeconds?: number;
  dialledCallsPerDay?: number;
  /** Real calls that can go on at the same time. */
  realLines: number;
}

/** A real call someone wants to make. */
export interface WantedCall {
  visitor: string;
  /** A line's id, or `typed` for a number the visitor dialled. */
  line: string;
  company: boolean;
  number: string;
  /** The one-way mark of a dialled number. Null for our own lines. */
  mark: string | null;
}

/**
 * Who may ring what, and how often. Asked twice for every real call: when we give the price, and again when the
 * call begins, because many prices can be asked for before the first of them is used.
 */
export class Limits {
  readonly #store: Store;
  readonly #settings: LimitSettings;

  constructor(store: Store, settings: LimitSettings) {
    this.#store = store;
    this.#settings = settings;
  }

  /** The most seconds a dialled number or a company's line may be kept. */
  get longestCall(): number {
    return this.#settings.longestCallSeconds ?? 90;
  }

  /** Throws the reason if this call may not be made now. `live` is how many real calls are going on. */
  check(wanted: WantedCall, live: number, now = Date.now()): void {
    this.#checkSite(wanted, live, now);
    if (wanted.company && this.#store.callsToLine(wanted.line, now - DAY_MS) >= CALLS_PER_COMPANY_PER_DAY) throw new Refusal('NUMBER_LIMIT');
    if (wanted.mark) this.#checkNumber(wanted.number, wanted.mark, now);
  }

  #checkSite({ visitor, line }: WantedCall, live: number, now: number): void {
    const { realCallsOff, typedCalls, realLines, dailyBudgetCents, realCallsPerHour: hourly, dialledCallsPerDay } = this.#settings;
    if (realCallsOff) throw new Refusal('REAL_CALLS_OFF');
    if (line === 'typed' && typedCalls === 'off') throw new Refusal('TYPED_CALLS_OFF');
    if (live >= realLines) throw new Refusal('LINES_BUSY');
    if (this.#spentCents(now) >= dailyBudgetCents) throw new Refusal('DAY_SPENT');
    if (hourly) {
      if (this.#store.realCallsSince(now - HOUR_MS) >= hourly) throw new Refusal('HOUR_FULL');
      if (this.#store.realCallsBy(visitor, now - HOUR_MS) >= REAL_CALLS_PER_VISITOR_HOUR) throw new Refusal('YOUR_HOUR');
    }
    if (line !== 'typed') return;
    if (this.#spentCents(now, true) >= dailyBudgetCents * TYPED_SHARE) throw new Refusal('DAY_SPENT');
    if (this.#store.realCallsBy(visitor, now - DAY_MS) >= (dialledCallsPerDay ?? DIALLED_PER_VISITOR_DAY)) throw new Refusal('TEST_LIMIT');
  }

  /** A company line in our directory is there to be rung by many people; a private number is not. */
  #checkNumber(number: string, mark: string, now: number): void {
    const { count, last } = this.#store.callsToMark(mark, now - DAY_MS);
    if (isListed(number)) {
      if (count >= CALLS_PER_COMPANY_PER_DAY) throw new Refusal('NUMBER_LIMIT');
      return;
    }
    if (this.#settings.typedCalls === 'listed') throw new Refusal('LISTED_ONLY');
    if (this.#store.isBlocked(mark)) throw new Refusal('NUMBER_BLOCKED');
    if (count >= CALLS_PER_NUMBER_PER_DAY) throw new Refusal('NUMBER_LIMIT');
    if (last !== null && now - last < GAP_PER_NUMBER_MS) throw new Refusal('NUMBER_RESTING');
  }

  /** The limits in force, for anyone to read. The checks above use the same numbers. */
  get shown() {
    const { realCallsPerHour, dialledCallsPerDay, typedCalls = 'on' } = this.#settings;
    return {
      callSeconds: this.longestCall,
      callsAnHour: realCallsPerHour || null,
      callsAnHourEach: realCallsPerHour ? REAL_CALLS_PER_VISITOR_HOUR : null,
      dialledADayEach: typedCalls === 'off' ? null : dialledCallsPerDay ?? DIALLED_PER_VISITOR_DAY,
      callsADayToCompany: CALLS_PER_COMPANY_PER_DAY,
      callsADayToPrivate: typedCalls === 'on' ? CALLS_PER_NUMBER_PER_DAY : null,
    };
  }

  /** What is left of today's money and this hour's calls. */
  left(live: number, now = Date.now()): { lines: number; linesFree: number; budgetCents: number; budgetLeftCents: number; hourLeft: number | null } {
    const { realLines, dailyBudgetCents, realCallsPerHour: hourly } = this.#settings;
    return {
      lines: realLines,
      linesFree: Math.max(0, realLines - live),
      budgetCents: dailyBudgetCents,
      budgetLeftCents: Math.max(0, Math.floor(dailyBudgetCents - this.#spentCents(now))),
      hourLeft: hourly ? Math.max(0, hourly - this.#store.realCallsSince(now - HOUR_MS)) : null,
    };
  }

  #spentCents(now: number, typedOnly = false): number {
    const minutes = this.#store.realMinutesSince(now - DAY_MS, typedOnly);
    return minutes.reduce((sum, { country, started }) => sum + started * (OUR_COST_PER_MINUTE[country] ?? DEAREST_MINUTE), 0) / 10_000;
  }
}
