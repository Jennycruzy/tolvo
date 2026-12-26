/** Who signs a payment on the other chain: a throwaway wallet holding test money, or the visitor's own. */
export type Payer = 'test wallet' | 'own wallet';

/** Dollars sent from another chain. Kept in this browser, so a reload or a cancelled step loses nothing. */
export interface Payment {
  /** The transaction on the other chain. */
  paid: string;
  account: string;
  /** In Stellar's units. */
  amount: string;
  at: number;
  /** Set once the dollars are on Stellar. Empty if someone else delivered them. */
  hash: string | null;
  seconds: number | null;
  /** The deposit it was used for. Until then it can still be used. */
  deposit: string | null;
}

const STORED = 'tolvo:payment';

export function keepPayment(payment: Payment): Payment {
  localStorage.setItem(STORED, JSON.stringify(payment));
  return payment;
}

export function rememberedPayment(): Payment | null {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? 'null') as Payment | null;
  } catch {
    return null;
  }
}

export function forgetPayment(): void {
  localStorage.removeItem(STORED);
}

export const hasWallet = () => 'ethereum' in window;
