import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import type { Deposit } from '@tolvo/ledger';
import { Payer, verifyTotal } from '@tolvo/meter';
import type { Chain } from '../src/chain.ts';
import type { Refusal } from '../src/codes.ts';
import { Desk, type ToBrowser } from '../src/desk.ts';
import { TESTNET } from '../src/network.ts';
import type { PhoneCompany } from '../src/phone/phone.ts';
import { Store } from '../src/store.ts';

const ADDRESS = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const collectKey = Keypair.random();
const payerKey = Keypair.random();
const price = { value: 12_000_000_000_000n, at: 0 };

let deposit: Deposit;
let store: Store;
let desk: Desk;
let hungUp: string[];
let settled: { total: bigint; signature: Uint8Array }[];
let told: ToBrowser[];
let chain: Chain;

const newDesk = () => {
  const made = new Desk(chain, store, async () => price, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1 });
  const phone = (real: boolean): PhoneCompany => ({
    real,
    prepare: async () => ({ loginToken: real ? 'token' : null }),
    hangUp: async (id) => { hungUp.push(id); },
  });
  made.usePhones({ echo: phone(false), real: phone(true) });
  return made;
};

beforeEach(async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  hungUp = [];
  settled = [];
  told = [];
  deposit = {
    address: ADDRESS, codeHash: TESTNET.depositCode, token: TESTNET.tokens.XLM, caller: ADDRESS, payerKey: payerKey.publicKey(),
    recipient: collectKey.publicKey(), refundWait: TESTNET.refundWait, settled: 1_000n, balance: 100_000_000n, closesAt: null,
  };
  chain = {
    network: TESTNET,
    readDeposit: async () => ({ ...deposit }),
    settle: async (_address: string, total: bigint, signature: Uint8Array) => {
      settled.push({ total, signature });
      deposit.balance -= total - deposit.settled;
      deposit.settled = total;
      return { hash: 'hash', ledger: 1, returned: null };
    },
  } as unknown as Chain;
  store = new Store(':memory:');
  desk = newDesk();
  await desk.acceptDeposit(ADDRESS);
});

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const refused = (code: string) => (error: Refusal) => error.code === code;

async function start(ask: { line?: string; number?: string } = { line: 'echo' }) {
  const quote = await desk.quote({ deposit: ADDRESS, ...ask }, 'visitor');
  const payer = new Payer({
    networkPassphrase: TESTNET.passphrase, deposit: ADDRESS, settledBefore: BigInt(quote.settledBefore),
    deposited: BigInt(quote.deposited), ratePerSecond: BigInt(quote.ratePerSecond), maxSeconds: quote.maxSeconds,
  }, payerKey);
  const pay = (talked: number, ahead?: number) =>
    desk.paid(quote.id, payer.signUpTo(talked, ahead).map((s) => ({ second: s.second, signature: Buffer.from(s.signature).toString('hex') })));
  desk.begin(quote.id, (message) => told.push(message));
  return { quote, payer, pay };
}

test('nothing rings until five seconds are paid for', async () => {
  const { pay } = await start();
  await pay(0, 4);
  assert.equal(told.length, 0);
  await pay(0, 5);
  assert.equal(told[0]?.type, 'dial');
});

test('when payments stop the line drops, and the exact seconds are collected', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.answered(quote.id, Date.now());
  for (let second = 1; second <= 7; second++) {
    mock.timers.tick(1_000);
    await pay(second);
  }
  // Twelve seconds are paid for. No more arrive.
  mock.timers.tick(4_600);
  assert.deepEqual(hungUp, []);
  mock.timers.tick(200);
  assert.deepEqual(hungUp, [quote.id], 'dropped just before the paid seconds ran out');
  await flush();
  const row = store.call(quote.id)!;
  assert.equal(row.code, 'PAYMENT_STOPPED');
  assert.equal(row.seconds, 12);
  const total = 1_000n + BigInt(quote.ratePerSecond) * 12n;
  assert.equal(settled[0]!.total, total);
  assert.ok(verifyTotal({ networkPassphrase: TESTNET.passphrase, deposit: ADDRESS }, total, settled[0]!.signature, payerKey.publicKey()));
  assert.equal(told.at(-1)?.type, 'settled');
});

test('hanging up early never collects the seconds paid ahead', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.answered(quote.id, Date.now());
  mock.timers.tick(2_400);
  await pay(2);
  desk.hangUp(quote.id);
  await flush();
  assert.equal(store.call(quote.id)!.seconds, 3);
  assert.equal(settled.length, 1);
});

test('an unanswered call collects nothing', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.ended(quote.id, Date.now(), 'no_answer');
  await flush();
  assert.equal(store.call(quote.id)!.code, 'NO_ANSWER');
  assert.equal(store.call(quote.id)!.state, 'settled');
  assert.equal(settled.length, 0);
});

test('a second call starts from what was already collected', async () => {
  const first = await start();
  await first.pay(0);
  desk.answered(first.quote.id, Date.now());
  mock.timers.tick(3_000);
  desk.hangUp(first.quote.id);
  await flush();
  const second = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor');
  assert.equal(second.settledBefore, deposit.settled.toString());
});

test('one deposit pays for one call at a time, and a used quote is dead', async () => {
  const { quote } = await start();
  await assert.rejects(desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor'), refused('DEPOSIT_IN_CALL'));
  assert.throws(() => desk.begin(quote.id, () => undefined), refused('QUOTE_GONE'));
});

test('a quote expires', async () => {
  const quote = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor');
  mock.timers.tick(61_000);
  assert.throws(() => desk.begin(quote.id, () => undefined), refused('QUOTE_GONE'));
});

test('refuses look-alike deposits', async () => {
  for (const change of [
    { codeHash: '00' }, { recipient: Keypair.random().publicKey() }, { token: ADDRESS }, { refundWait: 1 },
  ]) {
    const before = deposit;
    deposit = { ...deposit, ...change };
    await assert.rejects(desk.acceptDeposit(ADDRESS), refused('DEPOSIT_REFUSED'), JSON.stringify(change));
    deposit = before;
  }
});

test('taking the money back mid-call ends the call and still collects it', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.answered(quote.id, Date.now());
  await pay(12);
  deposit.closesAt = 5;
  mock.timers.tick(10_000);
  await flush();
  assert.equal(store.call(quote.id)!.code, 'DEPOSIT_CLOSING');
  assert.equal(settled.length, 1);
  await assert.rejects(desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor'), refused('DEPOSIT_CLOSING'));
});

test('once the caller switches us off, we refuse that deposit for good', async () => {
  const { quote } = await start();
  desk.vanish(ADDRESS);
  assert.equal(store.call(quote.id)!.code, 'SERVICE_GONE');
  await assert.rejects(desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor'), refused('SERVICE_GONE'));
});

test('real lines are limited, and the dialled number is stored nowhere', async () => {
  const { quote } = await start({ number: '+1 303 499 7111' });
  assert.equal(quote.real, true);
  assert.equal(JSON.stringify([quote, store.call(quote.id)]).includes('4997111'), false);
  store.addDeposit({ address: 'other', caller: 'c', token: 't', payer_key: payerKey.publicKey(), opened_at: 0 });
  await assert.rejects(desk.quote({ deposit: 'other', number: '+1 303 499 7111' }, 'someone'), refused('LINES_BUSY'));
});

test('after a crash mid-call the bill leans in the caller\'s favour', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.answered(quote.id, Date.now());
  for (let second = 1; second <= 8; second++) {
    mock.timers.tick(1_000);
    await pay(second);
  }
  // The process dies here: a new desk opens the same database.
  desk = newDesk();
  await desk.recover();
  const row = store.call(quote.id)!;
  assert.equal(row.code, 'SERVICE_RESTARTED');
  assert.equal(row.seconds, 8, 'never the five seconds paid ahead');
  assert.equal(row.state, 'settled');
});

test("the phone company's record is kept beside ours and its costs add up", async () => {
  const { quote, pay } = await start({ number: '+1 303 499 7111' });
  await pay(0);
  desk.answered(quote.id, Date.now());
  mock.timers.tick(3_000);
  desk.hangUp(quote.id);
  await flush();
  desk.record(quote.id, { seconds: 3 });
  assert.equal(store.call(quote.id)!.carrier_seconds, 3);
  assert.equal(store.call(quote.id)!.carrier_cost, null, 'no cost is shown before the phone company sends one');
  desk.record(quote.id, { billedSeconds: 60, costMicroDollars: 7_000 });
  desk.record(quote.id, { costMicroDollars: 2_000 });
  const row = store.call(quote.id)!;
  assert.deepEqual([row.carrier_seconds, row.carrier_billed, row.carrier_cost], [3, 60, '0.0090']);
  assert.equal(row.seconds, 3, 'our own bill is never changed by theirs');
  desk.record('no such call', { seconds: 9 });
});
