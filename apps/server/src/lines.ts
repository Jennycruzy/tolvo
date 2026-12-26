import { LISTED } from './directory.ts';

export interface Line {
  id: string;
  name: string;
  about: string;
  country: string;
  /** Null for the echo line, which never leaves the browser. */
  number: string | null;
  pricePerMinute: bigint;
  maxSeconds: number;
  /** A company's own line from our directory. We have no connection with it. */
  company?: boolean;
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

/**
 * Public lines anyone may ring from the site. Both numbers are on NIST's own page, which also says callers
 * are cut off after two minutes:
 * https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/telephone-time-day-service
 */
const PUBLIC: Line[] = [
  {
    id: 'time-colorado',
    name: 'US time line, Colorado',
    about: "A real phone line. The US government's clock ticks each second and a voice says the time each minute.",
    country: 'US',
    number: '+13034997111',
    pricePerMinute: 20_000n,
    maxSeconds: 120,
  },
  {
    id: 'time-hawaii',
    name: 'US time line, Hawaii',
    about: 'A real phone line. The same clock, read out from Hawaii.',
    country: 'US',
    number: '+18083354363',
    pricePerMinute: 20_000n,
    maxSeconds: 120,
  },
];

/** Long enough to hear the menu and press a key, short of reaching a person who has customers waiting. */
const COMPANY_SECONDS = 90;

/** A line from our directory that a recorded voice answers. Each was rung once and listened to before it was added. */
function company(id: string, name: string, number: string, about: string): Line {
  if (!LISTED.some((line) => line.name === name && line.number === number)) throw new Error(`${name} is not in the directory`);
  return { id, name, about, country: number.startsWith('+1514') ? 'CA' : 'US', number, pricePerMinute: 20_000n, maxSeconds: COMPANY_SECONDS, company: true };
}

const COMPANIES: Line[] = [
  company('wells-fargo', 'Wells Fargo', '+19258257600', 'Credit cards, from outside the US.'),
  company('jetblue', 'JetBlue', '+18014492525', 'Reservations, from countries with no local number.'),
  company('air-canada', 'Air Canada', '+15143933333', 'Flights and reservations.'),
];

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

export const LINES: Line[] = [ECHO, ...PUBLIC, ...COMPANIES, ...extra()];

export function findLine(id: string): Line | undefined {
  return LINES.find((line) => line.id === id);
}
