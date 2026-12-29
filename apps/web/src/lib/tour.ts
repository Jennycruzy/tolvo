/** The things worth seeing here, ticked off as this visitor does them. Kept in this browser only. */
export type Seen = 'free' | 'arc' | 'paid' | 'both' | 'checked' | 'company' | 'back';

const STORED = 'tolvo:seen';

export function seen(): Seen[] {
  try {
    return JSON.parse(localStorage.getItem(STORED) ?? '[]') as Seen[];
  } catch {
    return [];
  }
}

export function tick(...steps: Seen[]): void {
  localStorage.setItem(STORED, JSON.stringify([...new Set([...seen(), ...steps])]));
}
