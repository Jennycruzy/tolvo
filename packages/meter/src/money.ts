/** Money is always a whole number of the token's smallest unit (7 decimals). No floating point. */
export const UNITS_PER_TOKEN = 10_000_000n;

/** Seconds the browser keeps paid ahead of the conversation. */
export const SECONDS_AHEAD = 5;

/** Rounds up, so a rate is never understated by a fraction of a unit. */
export function divideUp(value: bigint, by: bigint): bigint {
  if (by <= 0n) throw new RangeError('Divisor must be positive');
  if (value < 0n) throw new RangeError('Value must not be negative');
  return (value + by - 1n) / by;
}

/** Price per second from a price per minute. */
export function perSecond(perMinute: bigint): bigint {
  return divideUp(perMinute, 60n);
}

/** Running total owed on a deposit after `seconds` of this call. */
export function totalAt(settledBefore: bigint, rate: bigint, seconds: number): bigint {
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new RangeError('Seconds must be a whole number');
  return settledBefore + rate * BigInt(seconds);
}

/** Whole seconds a deposit can still pay for. */
export function secondsAffordable(deposited: bigint, settledBefore: bigint, rate: bigint): number {
  if (rate <= 0n) throw new RangeError('Rate must be positive');
  const left = deposited - settledBefore;
  return left <= 0n ? 0 : Number(left / rate);
}

/** Talk time is billed in whole seconds, rounded up. */
export function billedSeconds(answeredAtMs: number, endedAtMs: number): number {
  return Math.max(0, Math.ceil((endedAtMs - answeredAtMs) / 1000));
}

/** "1.2345678" to units. Rejects anything it cannot represent exactly. */
export function parseAmount(text: string): bigint {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(text.trim());
  if (!match) throw new RangeError(`Not an amount: ${text}`);
  return BigInt(match[1]!) * UNITS_PER_TOKEN + BigInt((match[2] ?? '').padEnd(7, '0'));
}

export function formatAmount(units: bigint): string {
  const sign = units < 0n ? '-' : '';
  const value = units < 0n ? -units : units;
  const fraction = (value % UNITS_PER_TOKEN).toString().padStart(7, '0').replace(/0+$/, '');
  return `${sign}${value / UNITS_PER_TOKEN}${fraction ? `.${fraction}` : ''}`;
}
