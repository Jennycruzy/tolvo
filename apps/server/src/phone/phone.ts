import type { SignedNotice } from '@tolvo/ledger';

/** What the call desk needs from a phone company. */
export interface PhoneCompany {
  readonly real: boolean;
  /** Called once enough seconds are paid for. Resolves with what the browser needs to connect, if anything. */
  prepare(call: PhoneCall): Promise<{ loginToken: string | null }>;
  /** Ends both sides. Safe to call more than once. */
  hangUp(callId: string): Promise<void>;
  /** Ends calls left over from before a restart, by the phone company's own names for their sides. */
  drop?(sides: string[]): Promise<void>;
}

export interface PhoneCall {
  id: string;
  number: string | null;
  maxSeconds: number;
}

/** What a phone company reports back. Times are in milliseconds. */
export interface PhoneEvents {
  answered(callId: string, at: number): void;
  ended(callId: string, at: number, why: 'hung_up' | 'no_answer' | 'failed'): void;
  /** The phone company's names for the sides of a call, as each one appears. */
  sides?(callId: string, sides: string[]): void;
  /** The phone company's own account of a call. Parts can arrive separately, after the call is over. */
  record?(callId: string, record: CarrierRecord): void;
}

export interface CarrierRecord {
  /** Seconds between answer and hang-up by the phone company's clock. */
  seconds?: number;
  /** Seconds the phone company charged us for. */
  billedSeconds?: number;
  /** What this part of the call cost us, in millionths of a dollar. */
  costMicroDollars?: number;
  /** Its signed charge for the phone side, kept only when no phone number is in it. */
  notice?: SignedNotice;
}
