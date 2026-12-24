import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { Refusal } from './codes.ts';

/** Our price per minute in micro-dollars, about twice what the phone company charges us. */
const PRICE_PER_MINUTE: Record<string, bigint> = { US: 20_000n, CA: 20_000n };

const EMERGENCY = new Set(['911', '112', '999', '000', '110', '113', '115', '117', '118', '119', '988']);
const NEVER = new Set(['PREMIUM_RATE', 'SHARED_COST', 'UAN', 'PAGER', 'PERSONAL_NUMBER', 'VOICEMAIL']);

export interface Destination {
  /** Full international form. Private: never logged, never on a receipt. */
  number: string;
  country: string;
  pricePerMinute: bigint;
}

export function readNumber(typed: string): Destination {
  const digits = typed.replace(/\D/g, '');
  if (EMERGENCY.has(digits)) throw new Refusal('BLOCKED_EMERGENCY');
  const parsed = parsePhoneNumberFromString(typed.trim());
  if (!parsed) throw new Refusal('BAD_NUMBER');
  if (EMERGENCY.has(parsed.nationalNumber)) throw new Refusal('BLOCKED_EMERGENCY');
  // Codes such as +881 (satellite) and +979 (premium) belong to no country.
  if (/^(87|88|97[89])/.test(parsed.countryCallingCode)) throw new Refusal('BLOCKED_NUMBER_TYPE');
  if (!parsed.isValid()) throw new Refusal('BAD_NUMBER');
  const type = parsed.getType();
  if (type && NEVER.has(type)) throw new Refusal('BLOCKED_NUMBER_TYPE');
  const country = parsed.country;
  const pricePerMinute = country ? PRICE_PER_MINUTE[country] : undefined;
  if (!country || pricePerMinute === undefined) throw new Refusal('COUNTRY_CLOSED');
  return { number: parsed.number, country, pricePerMinute };
}
