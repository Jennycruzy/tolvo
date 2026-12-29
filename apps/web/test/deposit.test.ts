import './browser.ts';
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { poolAddress, type Held } from '@tolvo/collect';
import { Keypair } from '@stellar/stellar-sdk';
import type { CallerAccount } from '../src/lib/account.ts';
import type { SiteConfig } from '../src/lib/api.ts';
import { findSentDeposit, openDeposit, rememberedDeposit } from '../src/lib/deposit.ts';
import { findSentPool, newPass, rememberedPool } from '../src/lib/pool.ts';
import { localStorage } from './browser.ts';

const DEPOSIT = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const TOKEN = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
const config = { depositCode: 'ab'.repeat(32), recipient: Keypair.random().publicKey(), refundWait: 12, longestCall: 2_700, passphrase: 'x', collect: { contract: DEPOSIT } } as unknown as SiteConfig;
const currency = { code: 'XLM', token: TOKEN, price: null };
const holding = (balance: bigint) => async () => ({ address: DEPOSIT, balance }) as Held;

/** An account whose request is approved and leaves, and then ends as `then` says. */
const account = (then: () => Promise<{ hash: string; returned: string | null }>) => ({
  address: DEPOSIT, send: async (_: unknown, before?: (expected: unknown) => void) => { before?.(DEPOSIT); return then(); },
}) as unknown as CallerAccount;

beforeEach(() => localStorage.clear());

test('a deposit that opened is remembered, and nothing is left to look for', async () => {
  const opened = await openDeposit(account(async () => ({ hash: 'h', returned: DEPOSIT })), config, 10n, currency);
  assert.equal(opened.address, DEPOSIT);
  assert.equal(rememberedDeposit()!.key.secret(), opened.key.secret());
  localStorage.removeItem('tolvo:deposit');
  assert.equal(await findSentDeposit(holding(10n)), null);
});

test('the page closing before the answer loses nothing: the key was kept, and the deposit is found on Stellar', async () => {
  void openDeposit(account(() => new Promise(() => undefined)), config, 10n, currency);
  await new Promise((next) => setImmediate(next));
  assert.equal(rememberedDeposit(), null);
  assert.equal(await findSentDeposit(async () => null), null, 'not on Stellar yet, so it is kept');
  const found = await findSentDeposit(holding(10n));
  assert.equal(found!.address, DEPOSIT);
  assert.equal(rememberedDeposit()!.key.secret(), found!.key.secret());
});

test('a request that was clearly refused leaves nothing behind', async () => {
  await assert.rejects(openDeposit(account(async () => { throw new Error('No.'); }), config, 10n, currency), /No\./);
  assert.equal(await findSentDeposit(holding(10n)), null);
});

test('dollars go into our own contract, and are found by their key even if someone else took the number first', async () => {
  const dollars = { ...config, collect: { contract: DEPOSIT, currency: 'USDC', pricePerSecond: '3334' } } as SiteConfig;
  const owner = (then: () => Promise<{ hash: string; returned: string | null }>) => ({
    address: DEPOSIT, send: async (_: unknown, before?: (expected: unknown) => void) => { before?.(7); return then(); },
  }) as unknown as CallerAccount;
  const opened = await openDeposit(owner(async () => ({ hash: 'h', returned: '8' })), dollars, 10n, { ...currency, code: 'USDC' });
  assert.equal(opened.address, poolAddress(DEPOSIT, 8));
  assert.equal((await openDeposit(owner(async () => ({ hash: 'h', returned: DEPOSIT })), dollars, 10n, currency).catch(() => null))?.address, '7', 'XLM keeps a contract of its own');

  localStorage.clear();
  void openDeposit(owner(() => new Promise(() => undefined)), dollars, 10n, { ...currency, code: 'USDC' });
  await new Promise((next) => setImmediate(next));
  const [{ secret }] = JSON.parse(localStorage.getItem('tolvo:deposits-sent')!) as [{ secret: string }];
  const key = Keypair.fromSecret(secret).publicKey();
  const others = async (address: string) => ({ address, balance: 10n, payerKey: address.endsWith(':9') ? key : 'someone else' }) as Held;
  assert.equal((await findSentDeposit(others))!.address, poolAddress(DEPOSIT, 9));
});

test('one that never reached Stellar is forgotten after ten minutes', async () => {
  void openDeposit(account(() => new Promise(() => undefined)), config, 10n, currency);
  await new Promise((next) => setImmediate(next));
  assert.equal(await findSentDeposit(async () => null, Date.now() + 11 * 60_000), null);
  assert.equal(await findSentDeposit(holding(10n)), null);
});

test('a line that was paid for without an answer is found by its key', async () => {
  const key = Keypair.random();
  localStorage.setItem('tolvo:pool-sent', JSON.stringify({ line: 'echo', currency: 'XLM', secret: key.secret(), at: Date.now() }));
  assert.equal(await findSentPool(async () => ({ pool: null })), null);
  const found = await findSentPool(async (asked) => ({ pool: asked === key.publicKey() ? 7 : null }));
  assert.equal(found!.pool, 7);
  assert.equal(rememberedPool()!.key.secret(), key.secret());
});

test('a pass is good for a call as long as we allow', () => {
  const own = { pool: 7, key: Keypair.random(), line: 'echo', currency: 'XLM', opened: 'h' };
  assert.equal(newPass(config, own).seconds, 2_700);
  assert.equal(newPass({ ...config, longestCall: 90 }, own).seconds, 180);
});
