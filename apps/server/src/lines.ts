export interface Line {
  id: string;
  name: string;
  about: string;
  country: string;
  /** Null for the echo line, which never leaves the browser. */
  number: string | null;
  pricePerMinute: bigint;
  maxSeconds: number;
  /** Reachable only by someone who knows its id. */
  hidden?: boolean;
}

export const ECHO: Line = {
  id: 'echo',
  name: 'Echo line',
  about: 'Simulated. You hear a pip each second and your own voice back. No phone network is used.',
  country: 'None',
  number: null,
  pricePerMinute: 20_000n,
  maxSeconds: 180,
};

/** Public lines anyone may ring from the site. */
const PUBLIC: Line[] = [];

/** `EXTRA_LINES` adds private lines on one server, as id=number pairs separated by commas. */
function extra(): Line[] {
  return (process.env.EXTRA_LINES ?? '')
    .split(',')
    .map((pair) => pair.split('='))
    .filter((pair): pair is [string, string] => pair.length === 2 && pair[0] !== '' && pair[1] !== '')
    .map(([id, number]) => ({
      id,
      name: 'Private line',
      about: 'A real phone.',
      country: 'Private',
      number,
      pricePerMinute: 20_000n,
      maxSeconds: 180,
      hidden: true,
    }));
}

export const LINES: Line[] = [ECHO, ...PUBLIC, ...extra()];

export function findLine(id: string): Line | undefined {
  return LINES.find((line) => line.id === id);
}
