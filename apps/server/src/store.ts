import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS deposits (
  address TEXT PRIMARY KEY, caller TEXT NOT NULL, token TEXT NOT NULL, payer_key TEXT NOT NULL,
  opened_at INTEGER NOT NULL, service_gone INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE TABLE IF NOT EXISTS calls (
  id TEXT PRIMARY KEY, deposit TEXT NOT NULL REFERENCES deposits(address),
  line TEXT NOT NULL, country TEXT NOT NULL, real INTEGER NOT NULL,
  rate TEXT NOT NULL, settled_before TEXT NOT NULL, deposited TEXT NOT NULL,
  max_seconds INTEGER NOT NULL, price_value TEXT NOT NULL, price_at INTEGER NOT NULL,
  quoted_at INTEGER NOT NULL, visitor TEXT NOT NULL,
  state TEXT NOT NULL, code TEXT, answered_at INTEGER, ended_at INTEGER,
  paid_through INTEGER NOT NULL DEFAULT 0,
  seconds INTEGER, total TEXT, charge TEXT, signature TEXT, settle_hash TEXT, settle_ledger INTEGER,
  carrier_seconds INTEGER, carrier_billed INTEGER, carrier_cost TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS calls_by_deposit ON calls(deposit, quoted_at);
CREATE INDEX IF NOT EXISTS calls_by_state ON calls(state);
CREATE TABLE IF NOT EXISTS paid_seconds (
  call TEXT NOT NULL REFERENCES calls(id), second INTEGER NOT NULL, signature TEXT NOT NULL,
  PRIMARY KEY (call, second)
) STRICT, WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS test_money (account TEXT PRIMARY KEY, visitor TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS test_gifts (
  account TEXT NOT NULL, currency TEXT NOT NULL, visitor TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (account, currency)
) STRICT;
CREATE TABLE IF NOT EXISTS arrivals (
  paid TEXT PRIMARY KEY, at INTEGER NOT NULL, hash TEXT, account TEXT, amount TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS own_pools (line TEXT PRIMARY KEY, pool INTEGER NOT NULL, pass_key TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS accounts (address TEXT PRIMARY KEY) STRICT;
CREATE TABLE IF NOT EXISTS fees_paid (at INTEGER NOT NULL, visitor TEXT NOT NULL, kind TEXT NOT NULL, units INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS own_lines (
  id TEXT PRIMARY KEY, account TEXT NOT NULL, country TEXT NOT NULL, ending TEXT NOT NULL, sealed TEXT NOT NULL, at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS code_calls (id TEXT PRIMARY KEY, mark TEXT NOT NULL, visitor TEXT NOT NULL, at INTEGER NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS blocked (mark TEXT PRIMARY KEY, at INTEGER NOT NULL) STRICT;
`;

/** Columns added after the first release. Each is added once to a database made before it. */
const ADDED: [table: string, column: string, type: string][] = [
  ['calls', 'number_mark', 'TEXT'], ['calls', 'pass', 'TEXT'], ['calls', 'pass_call', 'INTEGER'], ['calls', 'start_hash', 'TEXT'],
  ['calls', 'carrier_notice', 'TEXT'], ['calls', 'hold', 'TEXT'], ['calls', 'carrier_sides', 'TEXT'], ['calls', 'carries', 'TEXT'],
  ['accounts', 'credential', 'TEXT'], ['accounts', 'hash', 'TEXT'], ['accounts', 'ledger', 'INTEGER'],
];

export type CallState = 'quoted' | 'ringing' | 'talking' | 'ended' | 'settled';

/** `sending`: it may or may not reach Stellar. `held`: it did. `none`: it certainly did not. */
export type Hold = 'sending' | 'held' | 'none';

export interface CallRow {
  id: string; deposit: string; line: string; country: string; real: number;
  rate: string; settled_before: string; deposited: string;
  max_seconds: number; price_value: string; price_at: number;
  quoted_at: number; visitor: string;
  state: CallState; code: string | null; answered_at: number | null; ended_at: number | null;
  paid_through: number;
  seconds: number | null; total: string | null; charge: string | null; signature: string | null;
  settle_hash: string | null; settle_ledger: number | null;
  carrier_seconds: number | null; carrier_billed: number | null; carrier_cost: string | null;
  /** The phone company's signed charge, as JSON. */
  carrier_notice: string | null;
  /** One-way mark of a typed number, so limits work without keeping the number. */
  number_mark: string | null;
  /** Set when a company pays: the caller's pass, the call's number on it, and the transaction that set the money aside. */
  pass: string | null; pass_call: number | null; start_hash: string | null;
  /** What we know about setting that money aside. Null before we try, and on calls older than this column. */
  hold: Hold | null;
  /** The phone company's own names for the two sides of the call, as JSON, so a restart can still hang up. */
  carrier_sides: string | null;
  /** The caller's own part of a call names the part the company paid for. */
  carries: string | null;
}

export interface DepositRow {
  address: string; caller: string; token: string; payer_key: string; opened_at: number; service_gone: number;
}

/** A line a company added itself. The number is sealed; `ending` is its last four digits. */
export interface OwnLineRow { id: string; account: string; country: string; ending: string; sealed: string; at: number }

type Value = string | number | null;

export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
    for (const [table, column, type] of ADDED) {
      const have = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      if (!have.some(({ name }) => name === column)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
    // Gifts used to be kept per account only, and were always XLM.
    this.db.exec("INSERT OR IGNORE INTO test_gifts (account, currency, visitor, at) SELECT account, 'XLM', visitor, at FROM test_money");
  }

  addDeposit(row: Omit<DepositRow, 'service_gone'>): void {
    this.db
      .prepare('INSERT OR IGNORE INTO deposits (address, caller, token, payer_key, opened_at) VALUES (?, ?, ?, ?, ?)')
      .run(row.address, row.caller, row.token, row.payer_key, row.opened_at);
  }

  deposit(address: string): DepositRow | undefined {
    return this.db.prepare('SELECT * FROM deposits WHERE address = ?').get(address) as DepositRow | undefined;
  }

  setServiceGone(address: string): void {
    this.db.prepare('UPDATE deposits SET service_gone = 1 WHERE address = ?').run(address);
  }

  addCall(row: Partial<CallRow> & { id: string }): void {
    const names = Object.keys(row);
    this.db
      .prepare(`INSERT INTO calls (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...(Object.values(row) as Value[]));
  }

  call(id: string): CallRow | undefined {
    return this.db.prepare('SELECT * FROM calls WHERE id = ?').get(id) as CallRow | undefined;
  }

  /** The part the caller paid for themselves, of a call that began on a company's money. */
  carriedOn(first: string): CallRow | undefined {
    return this.db.prepare('SELECT * FROM calls WHERE carries = ?').get(first) as CallRow | undefined;
  }

  /** Forgets the caller's own part of a call that ended before it was needed. Nothing was paid on it. */
  dropCall(id: string): void {
    this.db.prepare('DELETE FROM calls WHERE id = ?').run(id);
  }

  updateCall(id: string, change: Partial<CallRow>): void {
    const names = Object.keys(change);
    this.db
      .prepare(`UPDATE calls SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`)
      .run(...(Object.values(change) as Value[]), id);
  }

  callsIn(...states: CallState[]): CallRow[] {
    return this.db
      .prepare(`SELECT * FROM calls WHERE state IN (${states.map(() => '?').join(', ')})`)
      .all(...states) as unknown as CallRow[];
  }

  callsFor(deposit: string): CallRow[] {
    return this.db
      .prepare("SELECT * FROM calls WHERE deposit = ? AND state <> 'quoted' ORDER BY quoted_at DESC LIMIT 50")
      .all(deposit) as unknown as CallRow[];
  }

  /** The highest total this service has collected, or is about to collect, from a deposit. */
  lastTotal(deposit: string): bigint {
    const rows = this.db.prepare("SELECT total FROM calls WHERE deposit = ? AND pass IS NULL AND total IS NOT NULL").all(deposit) as { total: string }[];
    return rows.reduce((most, { total }) => (BigInt(total) > most ? BigInt(total) : most), 0n);
  }

  /** Prices we offered on a deposit that nobody has taken up. */
  dropQuotes(deposit: string): void {
    this.db.prepare("DELETE FROM calls WHERE deposit = ? AND state = 'quoted'").run(deposit);
  }

  /** A price nobody used is worth nothing after a minute. */
  dropOldQuotes(before: number): void {
    this.db.prepare("DELETE FROM calls WHERE state = 'quoted' AND quoted_at < ?").run(before);
  }

  /** Everything an account put money in here, newest first: deposits, and lines a company pays for. */
  openedBy(account: string): string[] {
    const rows = this.db.prepare('SELECT address FROM deposits WHERE caller = ? ORDER BY opened_at DESC LIMIT 20').all(account) as { address: string }[];
    return rows.map(({ address }) => address);
  }

  /** The newest deposit or line whose seconds are signed with this key. */
  openedWith(payerKey: string): string | null {
    const row = this.db.prepare('SELECT address FROM deposits WHERE payer_key = ? ORDER BY opened_at DESC LIMIT 1').get(payerKey);
    return (row as { address: string } | undefined)?.address ?? null;
  }

  /** Seconds paid for with a pass on calls before this one. */
  passSecondsBefore(row: Pick<CallRow, 'deposit' | 'pass' | 'pass_call'>): number {
    const sum = this.db
      .prepare("SELECT coalesce(sum(seconds), 0) AS n FROM calls WHERE deposit = ? AND pass = ? AND pass_call < ? AND state = 'settled'")
      .get(row.deposit, row.pass, row.pass_call) as { n: number };
    return sum.n;
  }

  /** True while a call on this pass is over but its money is not sorted out yet. */
  passWaiting(pass: string): boolean {
    return this.db.prepare("SELECT 1 FROM calls WHERE pass = ? AND state = 'ended' LIMIT 1").get(pass) !== undefined;
  }

  keepSecond(call: string, second: number, signature: string): void {
    this.db.prepare('INSERT OR IGNORE INTO paid_seconds (call, second, signature) VALUES (?, ?, ?)').run(call, second, signature);
    this.db.prepare('UPDATE calls SET paid_through = max(paid_through, ?) WHERE id = ?').run(second, call);
  }

  keptSecond(call: string, second: number): string | null {
    const row = this.db.prepare('SELECT signature FROM paid_seconds WHERE call = ? AND second = ?').get(call, second);
    return (row as { signature: string } | undefined)?.signature ?? null;
  }

  /** Only the billed second matters once a call is settled. */
  dropSeconds(call: string): void {
    this.db.prepare('DELETE FROM paid_seconds WHERE call = ?').run(call);
  }

  /** Seconds of real phone time since a moment. A call still going counts as its longest possible length. */
  realMinutesSince(since: number, typedOnly = false): { country: string; started: number }[] {
    return this.db
      .prepare(`SELECT country, sum((coalesce(seconds, max_seconds) + 59) / 60) AS started FROM calls WHERE real = 1 AND answered_at >= ?${typedOnly ? " AND line = 'typed'" : ''} GROUP BY country`)
      .all(since) as { country: string; started: number }[];
  }

  /** How often, and how recently, one typed number has been rung. */
  callsToMark(mark: string, since: number): { count: number; last: number | null } {
    return this.db
      .prepare("SELECT count(*) AS count, max(quoted_at) AS last FROM calls WHERE number_mark = ? AND quoted_at >= ? AND state <> 'quoted'")
      .get(mark, since) as { count: number; last: number | null };
  }

  callsToLine(line: string, since: number): number {
    const row = this.db.prepare("SELECT count(*) AS n FROM calls WHERE line = ? AND quoted_at >= ? AND state <> 'quoted' AND carries IS NULL").get(line, since);
    return (row as { n: number }).n;
  }

  /** The pool behind one of our own lines, which we fund ourselves. */
  ownPool(line: string): { pool: number; pass_key: string } | undefined {
    return this.db.prepare('SELECT pool, pass_key FROM own_pools WHERE line = ?').get(line) as { pool: number; pass_key: string } | undefined;
  }

  setOwnPool(line: string, pool: number, passKey: string): void {
    this.db.prepare('INSERT OR REPLACE INTO own_pools (line, pool, pass_key) VALUES (?, ?, ?)').run(line, pool, passKey);
  }

  addFee(at: number, visitor: string, kind: string, units: bigint): void {
    this.db.prepare('INSERT INTO fees_paid (at, visitor, kind, units) VALUES (?, ?, ?, ?)').run(at, visitor, kind, units);
  }

  /** What we paid the network for visitors since a moment, and how many accounts one of them made. */
  feesSince(since: number, visitor: string): { units: bigint; accounts: number } {
    const row = this.db
      .prepare("SELECT coalesce(sum(units), 0) AS units, coalesce(sum(kind = 'make_account' AND visitor = ?), 0) AS accounts FROM fees_paid WHERE at >= ?")
      .get(visitor, since) as { units: number; accounts: number };
    return { units: BigInt(row.units), accounts: row.accounts };
  }

  addAccount(address: string, credential: string | null = null, hash: string | null = null, ledger: number | null = null): void {
    this.db.prepare('INSERT OR REPLACE INTO accounts (address, credential, hash, ledger) VALUES (?, ?, ?, ?)').run(address, credential, hash, ledger);
  }

  /** The account a passkey opens, and the transaction that made it. */
  accountOf(credential: string): { address: string; hash: string; ledger: number } | undefined {
    return this.db.prepare('SELECT address, hash, ledger FROM accounts WHERE credential = ? AND hash IS NOT NULL').get(credential) as { address: string; hash: string; ledger: number } | undefined;
  }

  /** True if this account was made here or opened a deposit here. */
  isCaller(account: string): boolean {
    return this.db.prepare('SELECT 1 FROM accounts WHERE address = ?1 UNION SELECT 1 FROM deposits WHERE caller = ?1 LIMIT 1').get(account) !== undefined;
  }

  block(mark: string, at: number): void {
    this.db.prepare('INSERT OR IGNORE INTO blocked (mark, at) VALUES (?, ?)').run(mark, at);
  }

  isBlocked(mark: string): boolean {
    return this.db.prepare('SELECT 1 FROM blocked WHERE mark = ?').get(mark) !== undefined;
  }

  /** The most recent finished call, with nothing that says who made it. */
  lastCall(): { at: number; real: number; seconds: number | null; code: string | null } | undefined {
    return this.db
      .prepare("SELECT ended_at AS at, real, seconds, code FROM calls WHERE state IN ('ended', 'settled') AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 1")
      .get() as { at: number; real: number; seconds: number | null; code: string | null } | undefined;
  }

  /** Finished calls and seconds billed since a moment. A real call counts only if the far phone answered. */
  totalsSince(since: number): { calls: number; seconds: number; realCalls: number } {
    return this.db
      .prepare("SELECT coalesce(sum(carries IS NULL), 0) AS calls, coalesce(sum(seconds), 0) AS seconds, coalesce(sum(real = 1 AND carries IS NULL AND answered_at IS NOT NULL), 0) AS realCalls FROM calls WHERE state IN ('ended', 'settled') AND ended_at >= ?")
      .get(since) as { calls: number; seconds: number; realCalls: number };
  }

  realCallsBy(visitor: string, since: number): number {
    const row = this.db
      .prepare("SELECT count(*) AS n FROM calls WHERE real = 1 AND visitor = ? AND quoted_at >= ? AND state <> 'quoted' AND carries IS NULL")
      .get(visitor, since) as { n: number };
    return row.n;
  }

  addOwnLine(row: OwnLineRow): void {
    this.db.prepare('INSERT INTO own_lines (id, account, country, ending, sealed, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(row.id, row.account, row.country, row.ending, row.sealed, row.at);
  }

  ownLine(id: string): OwnLineRow | undefined {
    return this.db.prepare('SELECT * FROM own_lines WHERE id = ?').get(id) as OwnLineRow | undefined;
  }

  addCodeCall(id: string, mark: string, visitor: string, at: number): void {
    this.db.prepare('INSERT INTO code_calls (id, mark, visitor, at) VALUES (?, ?, ?, ?)').run(id, mark, visitor, at);
  }

  dropCodeCall(id: string): void {
    this.db.prepare('DELETE FROM code_calls WHERE id = ?').run(id);
  }

  codeCallMark(id: string): string | undefined {
    return (this.db.prepare('SELECT mark FROM code_calls WHERE id = ?').get(id) as { mark: string } | undefined)?.mark;
  }

  /** Calls that read out a code since a moment: all, to one phone, and asked for by one visitor. */
  codeCalls(since: number, mark: string, visitor: string): { all: number; toNumber: number; byVisitor: number; last: number | null } {
    return this.db
      .prepare(`SELECT count(*) AS "all", coalesce(sum(mark = ?1), 0) AS toNumber, coalesce(sum(visitor = ?2), 0) AS byVisitor,
        max(CASE WHEN mark = ?1 THEN at END) AS last FROM code_calls WHERE at >= ?3`)
      .get(mark, visitor, since) as { all: number; toNumber: number; byVisitor: number; last: number | null };
  }

  /** Real calls by everyone together, answered or not. Calls that read out a code count too. */
  realCallsSince(since: number): number {
    const row = this.db
      .prepare(`SELECT (SELECT count(*) FROM calls WHERE real = 1 AND quoted_at >= ?1 AND state <> 'quoted' AND carries IS NULL)
        + (SELECT count(*) FROM code_calls WHERE at >= ?1) AS n`)
      .get(since) as { n: number };
    return row.n;
  }

  /** One gift of test money per account and currency. False if this one was already given. */
  giveTestMoney(account: string, currency: string, visitor: string, at: number): boolean {
    return this.db.prepare('INSERT OR IGNORE INTO test_gifts (account, currency, visitor, at) VALUES (?, ?, ?, ?)')
      .run(account, currency, visitor, at).changes > 0;
  }

  takeBackTestMoney(account: string, currency: string): void {
    this.db.prepare('DELETE FROM test_gifts WHERE account = ? AND currency = ?').run(account, currency);
  }

  /** A payment made on another chain, by its transaction there. `hash` is set once it has reached Stellar. */
  arrival(paid: string): { hash: string | null; account: string | null; amount: string | null } | undefined {
    return this.db.prepare('SELECT hash, account, amount FROM arrivals WHERE paid = ?').get(paid) as ReturnType<Store['arrival']>;
  }

  addArrival(paid: string, at: number): void {
    this.db.prepare('INSERT OR IGNORE INTO arrivals (paid, at) VALUES (?, ?)').run(paid, at);
  }

  finishArrival(paid: string, { hash, account, amount }: { hash: string; account: string; amount: string }): void {
    this.db.prepare('UPDATE arrivals SET hash = ?, account = ?, amount = ? WHERE paid = ?').run(hash, account, amount, paid);
  }

  dropArrival(paid: string): void {
    this.db.prepare('DELETE FROM arrivals WHERE paid = ? AND hash IS NULL').run(paid);
  }

  waitingArrivals(since: number): { paid: string }[] {
    return this.db.prepare('SELECT paid FROM arrivals WHERE hash IS NULL AND at >= ? ORDER BY at LIMIT 20').all(since) as { paid: string }[];
  }

  testMoneyBy(visitor: string, since: number): number {
    const row = this.db.prepare('SELECT count(*) AS n FROM test_gifts WHERE visitor = ? AND at >= ?').get(visitor, since);
    return (row as { n: number }).n;
  }
}
