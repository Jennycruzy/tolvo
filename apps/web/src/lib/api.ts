import type { SignedNotice } from '@tolvo/ledger';

export interface Line {
  id: string; name: string; about: string; country: string; real: boolean; dollarsPerMinute: string; maxSeconds: number; company: boolean;
}

/** A chain a visitor can pay dollars from, with Circle's contracts on both sides. */
export interface OtherChain {
  name: string; chainId: number; rpcUrl: string; explorer: string; domain: number; stellarDomain: number;
  usdc: `0x${string}`; messenger: `0x${string}`; forwarder: string;
}

/** Something a deposit can be held in. `price` is dollars for one, times 10^14, or null when no fresh price is known. */
export interface Currency { code: string; token: string; price: { value: string; at: number } | null }

export interface SiteConfig {
  network: string; passphrase: string; rpcUrl: string; historyUrl: string; explorer: string; friendbotUrl: string | null;
  accountCode: string; fingerprintVerifier: string; depositCode: string; refundWait: number;
  otherChain: OtherChain | null;
  currencies: Currency[]; recipient: string; feePayer: string;
  realCalls: boolean;
  /** What a visitor may dial: any number, only those in the directory, or none. */
  typedCalls: 'on' | 'listed' | 'off';
  /** The most seconds a dialled number or a company's line may be kept. */
  longestCall: number;
  /** This service with the other kind of money, or null if there is none. */
  otherSite: string | null;
  /** Real calls left this hour for everyone together, or null when there is no such limit. */
  realCallsLeft: number | null;
  lines: Line[];
  /** Calls a company pays for, through Tolvo's own contract. Null where it is not deployed. */
  collect: CollectConfig | null;
}

export interface CollectConfig {
  contract: string; code: string; currency: string; pricePerSecond: string;
  /** Lines Tolvo put test money behind, free to ring for anyone. */
  freeLines: string[];
  /** Lines a visitor can put money behind. */
  companyLines: string[];
  /** Whether a company can add its own number, by hearing a code on it. */
  ownNumber: boolean;
}

export interface Receipt {
  id: string; line: string; country: string; real: boolean; state: string; code: string | null; deposit: string;
  currency: string;
  startedAt: number | null; endedAt: number | null; seconds: number | null; ratePerSecond: string;
  settledBefore: string; total: string | null; charge: string | null; signature: string | null;
  settleHash: string | null; price: { value: string; at: number };
  carrier: { seconds: number; billedSeconds: number | null; cost: string | null; notice?: SignedNotice | null } | null;
  network: string;
  /** Set when a company paid for the start of the call: its own bill. This one then covers what the caller paid. */
  first?: Receipt;
  /** On the company's bill: how long the caller went on with their own money. */
  after?: { seconds: number | null };
  /** Set when Tolvo's own contract paid for the call: a company's money, or the caller's own deposit in it. */
  collect: { contract: string; pool: number; pass: string; call: number; startHash: string | null; /** The caller's own deposit, not a company's money. */ own?: boolean } | null;
}

export interface ListedLine {
  name: string; group: 'banks' | 'payments' | 'government' | 'airlines' | 'study' | 'other'; lineFor: string;
  number: string; spaced: string; country: string; tollFree: boolean; abroad: boolean; hours: string | null; source: string;
  dollarsPerMinute: string;
  /** Set when this line can be rung from the site right now. */
  line: string | null;
}

export interface Directory { checkedOn: string; checkedLast: string; lines: ListedLine[] }

export interface Status {
  at: number; network: string; ledger: number | null; priceAt: number | null;
  phoneCompany: 'up' | 'down' | 'none'; credit: string | null; realCalls: boolean;
  lines: number; linesFree: number; budgetCents: number; budgetLeftCents: number; hourLeft: number | null;
  today: { calls: number; seconds: number; realCalls: number };
  last: { at: number; real: boolean; seconds: number; code: string | null } | null;
  /** Null where a limit does not apply. */
  limits: {
    callSeconds: number; callsAnHour: number | null; callsAnHourEach: number | null; dialledADayEach: number | null;
    callsADayToCompany: number; callsADayToPrivate: number | null; codesADay: number | null; depositCents: number;
  };
}

export interface DepositView {
  address: string; caller: string; payerKey: string; currency: string; balance: string; settled: string; closesAt: number | null;
  /** The caller took the money back from Tolvo's own contract, so this deposit is over. */
  stopped: boolean;
  serviceGone: boolean; calls: Receipt[];
}

export interface Quote {
  id: string; deposit: string; line: string; country: string; real: boolean; currency: string; ratePerSecond: string;
  dollarsPerMinute: string; settledBefore: string; deposited: string; maxSeconds: number;
  price: { value: string; at: number }; expiresAt: number;
  collect?: { contract: string; pool: number; call: number; own?: true };
}

export class ApiError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export async function api<T>(path: string, body?: object): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api${path}`, body && {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('OFFLINE', "We can't reach our service. Your money is still in your deposit.");
  }
  const data = (await answer.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!answer.ok) throw new ApiError(data.error ?? 'FAILED', data.message ?? data.error ?? 'Something broke on our side.');
  return data;
}
