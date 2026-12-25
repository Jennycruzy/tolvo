import { UNITS_PER_TOKEN, formatAmount } from '@tolvo/meter';

/** Whole cents in units of a currency at its price (dollars for one, times 10^14). */
export function centsIn(cents: number, price: { value: string }): bigint {
  return (BigInt(cents) * 10n ** 12n * UNITS_PER_TOKEN) / BigInt(price.value);
}

/** Units of a currency to dollars at its price. Display only. */
export function dollars(units: bigint, price: { value: string } | null, digits = 2): string {
  if (!price) return '';
  const micro = (units * BigInt(price.value)) / 10n ** 15n;
  return `$${(Number(micro) / 1e6).toFixed(digits)}`;
}

/** Shortens long fractions for the screen. The bill always shows every digit. */
export function amount(units: bigint, currency: string, digits = 4): string {
  const [whole, fraction = ''] = formatAmount(units).split('.');
  const kept = fraction.slice(0, digits).replace(/0+$/, '');
  return `${whole}${kept ? `.${kept}` : ''} ${currency}`;
}

/** A dollar figure beside an amount, left out where the amount is already in dollars. */
export function beside(units: bigint, currency: string, price: { value: string } | null, digits = 2): string {
  return currency === 'USDC' ? '' : dollars(units, price, digits);
}

export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export function perMinute(microDollars: string): string {
  return `$${(Number(microDollars) / 1e6).toFixed(2)} a minute`;
}

const names = new Intl.DisplayNames(['en'], { type: 'region' });
export function countryName(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? (names.of(code) ?? code) : code === 'None' ? 'Simulated line' : code;
}

/** "3 minutes ago", for a length of time in milliseconds. */
export function ago(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 5) return 'just now';
  const [count, unit] = seconds < 90 ? [seconds, 'second'] : seconds < 5400 ? [Math.round(seconds / 60), 'minute']
    : seconds < 129_600 ? [Math.round(seconds / 3600), 'hour'] : [Math.round(seconds / 86_400), 'day'];
  return `${count} ${unit}${count === 1 ? '' : 's'} ago`;
}

export const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;
