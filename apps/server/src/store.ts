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
`;

export type CallState = 'quoted' | 'ringing' | 'talking' | 'ended' | 'settled' | 'failed';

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
}

export interface DepositRow {
  address: string; caller: string; token: string; payer_key: string; opened_at: number; service_gone: number;
}

type Value = string | number | null;

export class Store {
  readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.db.exec(SCHEMA);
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

  realSecondsSince(since: number): number {
    const row = this.db
      .prepare('SELECT coalesce(sum(coalesce(seconds, max_seconds)), 0) AS s FROM calls WHERE real = 1 AND answered_at >= ?')
      .get(since) as { s: number };
    return row.s;
  }

  realCallsBy(visitor: string, since: number): number {
    const row = this.db
      .prepare("SELECT count(*) AS n FROM calls WHERE real = 1 AND visitor = ? AND quoted_at >= ? AND state <> 'quoted'")
      .get(visitor, since) as { n: number };
    return row.n;
  }

  giveTestMoney(account: string, visitor: string, at: number): boolean {
    return this.db.prepare('INSERT OR IGNORE INTO test_money (account, visitor, at) VALUES (?, ?, ?)').run(account, visitor, at).changes > 0;
  }

  takeBackTestMoney(account: string): void {
    this.db.prepare('DELETE FROM test_money WHERE account = ?').run(account);
  }

  testMoneyBy(visitor: string, since: number): number {
    const row = this.db.prepare('SELECT count(*) AS n FROM test_money WHERE visitor = ? AND at >= ?').get(visitor, since);
    return (row as { n: number }).n;
  }
}
