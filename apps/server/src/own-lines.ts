import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto';
import { Refusal } from './codes.ts';
import { isListed } from './directory.ts';
import { LINES, type Line } from './lines.ts';
import { readNumber } from './numbers.ts';
import type { Store } from './store.ts';

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const CODE_LIVES_MS = 10 * 60_000;
const TRIES = 5;
/** The same phone hears a code at most this often a day, and one visitor can ask for no more. */
const CODES_PER_NUMBER_PER_DAY = 2;
const CODES_PER_VISITOR_PER_DAY = 2;
const GAP_MS = 120_000;

export interface OwnLineSettings {
  /** Encrypts the numbers companies give us. */
  secret: string;
  /** Code calls a day for everyone together. */
  perDay: number;
  realCallsPerHour: number;
  realCallsOff: boolean;
  /** The one-way mark the never-call list uses. */
  mark: (number: string) => string;
  /** Rings the number and reads the code out. */
  ring: (id: string, number: string, code: string) => Promise<void>;
}

interface Claim { code: string; number: string; country: string; account: string; at: number; tries: number }

/**
 * Lines a company added itself. It proves the number is its own by hearing a code on it. Only the account that
 * proved it can put money behind it, so nobody can have someone else's phone rung this way.
 */
export class OwnLines {
  readonly #store: Store;
  readonly #settings: OwnLineSettings;
  readonly #key: Buffer;
  readonly #claims = new Map<string, Claim>();

  constructor(store: Store, settings: OwnLineSettings) {
    this.#store = store;
    this.#settings = settings;
    this.#key = createHash('sha256').update(`own-lines:${settings.secret}`).digest();
  }

  get open(): boolean {
    return this.#settings.perDay > 0 && !this.#settings.realCallsOff;
  }

  /** Rings a number with a code. Everything that protects its owner is checked first. */
  async ask(typed: string, account: string, visitor: string, now = Date.now()): Promise<{ claim: string; ending: string }> {
    if (!this.open) throw new Refusal('REAL_CALLS_OFF');
    const { number, country } = readNumber(typed);
    if (country !== 'US' && country !== 'CA') throw new Refusal('COUNTRY_CLOSED');
    if (isListed(number) || LINES.some((line) => line.number === number)) throw new Refusal('NOT_YOUR_LINE');
    const { mark: markOf, perDay, realCallsPerHour } = this.#settings;
    const mark = markOf(number);
    if (this.#store.isBlocked(mark)) throw new Refusal('NUMBER_BLOCKED');
    const today = this.#store.codeCalls(now - DAY_MS, mark, visitor);
    if (today.toNumber >= CODES_PER_NUMBER_PER_DAY) throw new Refusal('NUMBER_LIMIT');
    if (today.last !== null && now - today.last < GAP_MS) throw new Refusal('NUMBER_RESTING');
    if (today.all >= perDay || today.byVisitor >= CODES_PER_VISITOR_PER_DAY) throw new Refusal('CODES_SPENT');
    if (realCallsPerHour && this.#store.realCallsSince(now - HOUR_MS) >= realCallsPerHour) throw new Refusal('HOUR_FULL');

    for (const [id, old] of this.#claims) if (now - old.at > CODE_LIVES_MS) this.#claims.delete(id);
    const claim = randomBytes(12).toString('hex');
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    this.#claims.set(claim, { code, number, country, account, at: now, tries: 0 });
    // Written down before the phone rings, so two requests at once cannot both slip under a limit.
    this.#store.addCodeCall(claim, mark, visitor, now);
    try {
      await this.#settings.ring(claim, number, code);
    } catch (error) {
      console.error('ringing with a code:', (error as Error).message);
      this.#claims.delete(claim);
      this.#store.dropCodeCall(claim);
      throw new Refusal('PHONE_COMPANY_DOWN');
    }
    return { claim, ending: number.slice(-4) };
  }

  /** The code, typed back. Gives the line's name for the contract, which says nothing about the number. */
  confirm(claim: string, code: string, now = Date.now()): { line: string; ending: string } {
    const found = this.#claims.get(claim);
    if (!found || now - found.at > CODE_LIVES_MS || found.tries >= TRIES) throw new Refusal('CODE_GONE');
    found.tries++;
    if (found.code !== code) throw new Refusal('CODE_WRONG');
    this.#claims.delete(claim);
    const line = `own-${randomBytes(6).toString('hex')}`;
    const ending = found.number.slice(-4);
    this.#store.addOwnLine({ id: line, account: found.account, country: found.country, ending, sealed: this.#seal(found.number), at: now });
    return { line, ending };
  }

  /** Whoever answered pressed 9: never ring this phone again. */
  refused(claim: string): void {
    const mark = this.#store.codeCallMark(claim);
    if (mark) this.#store.block(mark, Date.now());
    this.#claims.delete(claim);
  }

  find(id: string): Line | undefined {
    const row = id.startsWith('own-') ? this.#store.ownLine(id) : undefined;
    const number = row && this.#open(row.sealed);
    if (!row || !number || this.#store.isBlocked(this.#settings.mark(number))) return undefined;
    return {
      id, name: `The line ending ${row.ending}`, about: 'Its owner proved the number with a code.', country: row.country, number,
      pricePerMinute: readNumber(number).pricePerMinute, maxSeconds: 90, company: true,
    };
  }

  /** True if this account proved this line is its own, and its phone has not asked to be left alone. */
  owns(id: string, account: string): boolean {
    return this.find(id) !== undefined && this.#store.ownLine(id)!.account === account;
  }

  #seal(number: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.#key, iv);
    return Buffer.concat([iv, cipher.update(number, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString('base64');
  }

  #open(sealed: string): string | null {
    try {
      const all = Buffer.from(sealed, 'base64');
      const plain = createDecipheriv('aes-256-gcm', this.#key, all.subarray(0, 12)).setAuthTag(all.subarray(-16));
      return Buffer.concat([plain.update(all.subarray(12, -16)), plain.final()]).toString('utf8');
    } catch {
      // Sealed under another secret, as after a restart without NUMBER_HASH_KEY.
      return null;
    }
  }
}
