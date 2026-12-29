import { Keypair, StrKey } from '@stellar/stellar-sdk';
import type { Bill, Finding } from './check.ts';

/** A message from the phone company, exactly as it arrived. One changed character breaks the signature. */
export interface SignedNotice {
  body: string;
  /** Seconds since 1970, as the phone company wrote them. */
  timestamp: string;
  /** Ed25519 over `timestamp|body`, in base64. */
  signature: string;
}

/**
 * The public key Telnyx signs its messages to our account with (GET https://api.telnyx.com/v2/public_key).
 * It is written here, not read from a bill or from our service, so neither can swap it for another.
 */
export const PHONE_COMPANY_KEY = '7bC9Qzr0vALpPn6vo7r95DnWogv3HQCQCLAnxHqWqDI=';

/** Phone calls are charged by the started minute. */
const MINUTE = 60;

const bytes = (base64: string) => Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));

/** What the phone company's signed charge says, or null when it did not sign this text. */
export function readNotice(notice: SignedNotice, key = PHONE_COMPANY_KEY): { callId: string | null; billedSeconds: number; cost: string } | null {
  try {
    const signer = Keypair.fromPublicKey(StrKey.encodeEd25519PublicKey(bytes(key) as Buffer));
    const said = new TextEncoder().encode(`${notice.timestamp}|${notice.body}`);
    if (!signer.verify(said as Buffer, bytes(notice.signature) as Buffer)) return null;
    const { data } = JSON.parse(notice.body) as {
      data: { event_type: string; payload: { client_state?: string | null; billed_duration_secs?: number; total_cost?: string | number } };
    };
    if (data.event_type !== 'call.cost' || !Number.isSafeInteger(data.payload.billed_duration_secs)) return null;
    // Our server puts the bill's own number on the call before it rings, and the phone company repeats it.
    const mark = /^phone:(.+)$/.exec(atob(data.payload.client_state ?? ''));
    return { callId: mark?.[1] ?? null, billedSeconds: data.payload.billed_duration_secs!, cost: String(data.payload.total_cost ?? '') };
  } catch {
    return null;
  }
}

/** What the phone company's side says about a bill. */
export function judgeCarrier(bill: Bill, key = PHONE_COMPANY_KEY): Finding[] {
  if (!bill.carrier) return [];
  // The phone company sees one call, whoever paid for its parts, and knows it by the first.
  const [ours, before, after] = [bill.seconds ?? 0, bill.first?.seconds ?? 0, bill.after?.seconds ?? 0];
  const seconds = before + ours + after;
  const parts = bill.first ? ` (${before} paid by the company and ${ours} by you)` : bill.after ? ` (${ours} on this bill and ${after} paid by the caller)` : '';
  const id = bill.first?.id ?? bill.id;
  const { notice } = bill.carrier;
  const findings: Finding[] = [{
    what: "Our seconds match the phone company's",
    result: Math.abs(bill.carrier.seconds - seconds) <= 1 ? 'yes' : 'no',
    detail: `Ours ${seconds}${parts}, theirs ${bill.carrier.seconds}, from our copy of their record.`,
  }];
  if (!notice) return findings;
  const said = readNotice(notice, key);
  const covers = said !== null && seconds <= said.billedSeconds + 1 && seconds > said.billedSeconds - MINUTE - 1;
  findings.push({
    what: 'The phone company signed its own charge for this call',
    result: said !== null && said.callId === id && covers ? 'yes' : 'no',
    detail: said === null ? 'The signature is not theirs, or the message was changed.'
      : said.callId !== id ? 'The signed charge is for another call.'
      : `It names ${bill.first ? "the first part of this call" : "this bill"} and charges us $${said.cost} for the phone's side: ${said.billedSeconds} seconds, by the started minute. ${covers ? `Our ${seconds} seconds fit.` : `Our ${seconds} seconds do not fit.`}`,
  });
  return findings;
}
