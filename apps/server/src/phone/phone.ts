/** What the call desk needs from a phone company. */
export interface PhoneCompany {
  readonly real: boolean;
  /** Called once enough seconds are paid for. Resolves with what the browser needs to connect, if anything. */
  prepare(call: PhoneCall): Promise<{ loginToken: string | null }>;
  /** Ends both sides. Safe to call more than once. */
  hangUp(callId: string): Promise<void>;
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
}
