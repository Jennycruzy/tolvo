import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { Refusal } from './codes.ts';

/** What a caller pays for a minute, in micro-dollars, billed by the second. One price for every country we ring. */
export const PRICE_PER_MINUTE = 30_000n;
/** The price until 30 December 2026. A deposit or a company's line keeps the price it was opened at. */
export const FIRST_PRICE_PER_MINUTE = 20_000n;

/**
 * The countries we ring, and what one started minute costs us at the phone company, in micro-dollars, read from its own
 * charges for our calls. A country is open only while this is below the price.
 */
export const OUR_COST_PER_MINUTE: Record<string, number> = { US: 9_000, CA: 9_000, AU: 19_200, NZ: 24_000, DE: 27_100 };

const EMERGENCY = new Set(['911', '112', '999', '000', '110', '113', '115', '117', '118', '119', '988']);
const NEVER = new Set(['PREMIUM_RATE', 'SHARED_COST', 'UAN', 'PAGER', 'PERSONAL_NUMBER', 'VOICEMAIL']);

export interface Destination {
  /** Full international form. Private: never logged, never on a receipt. */
  number: string;
  /** The same number as people write it, with spaces. */
  spaced: string;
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
  if (!country || !(country in OUR_COST_PER_MINUTE)) throw new Refusal('COUNTRY_CLOSED');
  return { number: parsed.number, spaced: parsed.formatInternational(), country, pricePerMinute: PRICE_PER_MINUTE };
}
