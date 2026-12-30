import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import type { Held } from '@tolvo/collect';
import { Payer, verifyTotal, signTotal } from '@tolvo/meter';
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

let deposit: Held;
let store: Store;
let desk: Desk;
let hungUp: string[];
let settled: { total: bigint; signature: Uint8Array }[];
let told: ToBrowser[];
let chain: Chain;
let realLines = 1;

let takesDollars = false;
let typedCalls: 'on' | 'listed' | 'off' = 'on';
let longestCallSeconds: number | undefined;
let dailyBudgetCents = 100;
let realCallsPerHour = 0;
const DOLLAR = { value: 100_000_000_000_000n, at: 0 };

const newDesk = () => {
  const made = new Desk(chain, store, async (token) => (token === TESTNET.tokens.USDC ? DOLLAR : price), {
    collectKey, dailyBudgetCents, realCallsOff: false, typedCalls, longestCallSeconds, realCallsPerHour, realLines, numberHashKey: 'test',
    accepts: (token) => token === TESTNET.tokens.XLM || (takesDollars && token === TESTNET.tokens.USDC),
  });
  const phone = (real: boolean): PhoneCompany => ({
    real,
    prepare: async () => ({ loginToken: real ? 'token' : null }),
    hangUp: async (id) => { hungUp.push(id); },
  });
  made.usePhones({ echo: phone(false), real: phone(true) });
  return made;
};

beforeEach(async () => {
  realLines = 1;
  takesDollars = false;
  typedCalls = 'on';
  longestCallSeconds = undefined;
  dailyBudgetCents = 100;
  realCallsPerHour = 0;
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  hungUp = [];
  settled = [];
  told = [];
  deposit = {
    address: ADDRESS, codeHash: TESTNET.depositCode, token: TESTNET.tokens.XLM, caller: ADDRESS, payerKey: payerKey.publicKey(),
    recipient: collectKey.publicKey(), refundWait: TESTNET.refundWait, settled: 1_000n, balance: 100_000_000n, closesAt: null, pool: null,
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

test('with typed calls off, only the lines we list can be rung', async () => {
  typedCalls = 'off';
  desk = newDesk();
  for (const number of ['+1 303 555 0123', '+1 713 262 3300', '+1 303 499 7111']) {
    await assert.rejects(desk.quote({ deposit: ADDRESS, number }, 'visitor'), refused('TYPED_CALLS_OFF'));
  }
  const quote = await desk.quote({ deposit: ADDRESS, line: 'time-colorado' }, 'visitor');
  assert.equal(quote.real, true);
  assert.equal((await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor')).real, false);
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

/** Rings a typed number that nobody answers, as a given visitor. */
async function ringUnanswered(number: string, visitor: string): Promise<void> {
  const quote = await desk.quote({ deposit: ADDRESS, number }, visitor);
  desk.begin(quote.id, () => undefined);
  desk.ended(quote.id, Date.now(), 'no_answer');
  await flush();
}

test('one number is not rung twice within two minutes, however it is typed', async () => {
  await ringUnanswered('+1 303 499 7111', 'ann');
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 (303) 499-7111' }, 'ben'), refused('NUMBER_RESTING'));
  await desk.quote({ deposit: ADDRESS, number: '+1 613 745 1576' }, 'ben');
  mock.timers.tick(121_000);
  await desk.quote({ deposit: ADDRESS, number: '+13034997111' }, 'ben');
});

test('one number is rung at most four times a day, by everyone together', async () => {
  for (const visitor of ['ann', 'ben', 'cy', 'dee']) {
    await ringUnanswered('+1 303 499 7111', visitor);
    mock.timers.tick(121_000);
  }
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'eve'), refused('NUMBER_LIMIT'));
  mock.timers.tick(86_400_000);
  await desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'eve');
});

test('a price that was asked for but never used does not count against a number', async () => {
  await desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'ann');
  await desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'ben');
});

test('a number that asked never to be called is refused, and only a mark of it is kept', async () => {
  desk.neverCall('+13034997111');
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'ann'), refused('NUMBER_BLOCKED'));
  await desk.quote({ deposit: ADDRESS, number: '+1 613 745 1576' }, 'ann');
  const kept = JSON.stringify(store.db.prepare('SELECT * FROM blocked').all());
  assert.equal(kept.includes('3034997111'), false);
  assert.equal(desk.markOf('+13034997111'), desk.markOf('+13034997111'));
  assert.notEqual(desk.markOf('+13034997111'), desk.markOf('+13034997112'));
});

test('a mark made with another secret is a different mark', () => {
  const other = new Desk(chain, store, async () => price, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1, numberHashKey: 'other' });
  assert.notEqual(other.markOf('+13034997111'), desk.markOf('+13034997111'));
});

/** Writes a finished real call straight into the records, as if it had been talked today. */
function talkedToday(line: string, seconds: number): void {
  store.addCall({
    id: `past${Math.random()}`, deposit: ADDRESS, line, country: 'US', real: 1, rate: '1', settled_before: '0', deposited: '0',
    max_seconds: 180, price_value: '1', price_at: 0, quoted_at: Date.now(), visitor: 'old', state: 'settled',
    answered_at: Date.now(), ended_at: Date.now(), seconds,
  });
}

test('typed numbers stop at their share of the day\'s money, leaving the rest for listed lines', async () => {
  // 100 cents a day at 0.9 cents a minute; typed numbers may use 60 cents of it, which is 4,000 seconds.
  talkedToday('typed', 3_900);
  await desk.quote({ deposit: ADDRESS, number: '+1 303 499 7111' }, 'ann');
  talkedToday('typed', 100);
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 613 745 1576' }, 'ben'), refused('DAY_SPENT'));
  await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'ben');
});

test('past the hourly number of real calls the price is refused before anyone pays, and the echo line still works', async () => {
  realCallsPerHour = 6;
  desk = newDesk();
  const line = 'time-colorado';
  const ring = async (visitor: string) => {
    const quote = await desk.quote({ deposit: ADDRESS, line }, visitor);
    desk.begin(quote.id, () => undefined);
    desk.ended(quote.id, Date.now(), 'no_answer');
    await flush();
  };
  for (let calls = 0; calls < 4; calls++) await ring('ann');
  await assert.rejects(desk.quote({ deposit: ADDRESS, line }, 'ann'), refused('YOUR_HOUR'));
  await ring('ben');
  assert.equal(desk.status().hourLeft, 1);
  await ring('ben');
  await assert.rejects(desk.quote({ deposit: ADDRESS, line }, 'cy'), refused('HOUR_FULL'));
  assert.equal(desk.status().hourLeft, 0);
  await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'cy');
  mock.timers.tick(3_600_001);
  await desk.quote({ deposit: ADDRESS, line }, 'ann');
});

test('one visitor gets three typed calls a day', async () => {
  for (const number of ['+1 303 499 7111', '+1 613 745 1576', '+1 202 762 1401']) await ringUnanswered(number, 'ann');
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 808 335 4363' }, 'ann'), refused('TEST_LIMIT'));
  await desk.quote({ deposit: ADDRESS, number: '+1 808 335 4363' }, 'ben');
});

test('a database made before number marks existed gains the column when opened', () => {
  const path = `/tmp/tolvo-old-${process.pid}-${Date.now()}.sqlite`;
  const old = new Store(path);
  old.addDeposit({ address: ADDRESS, caller: 'c', token: 't', payer_key: 'k', opened_at: 0 });
  old.db.exec('ALTER TABLE calls DROP COLUMN number_mark');
  old.db.close();
  const opened = new Store(path);
  const columns = (opened.db.prepare('PRAGMA table_info(calls)').all() as { name: string }[]).map(({ name }) => name);
  assert.ok(columns.includes('number_mark'));
  assert.equal(opened.deposit(ADDRESS)?.caller, 'c', 'what was stored before is still there');
  opened.db.close();
  new Store(path).db.close();
});

test('a listed company line is not held to the limits that protect private numbers', async () => {
  const { LISTED } = await import('../src/directory.ts');
  const company = LISTED[0]!.number;
  for (const visitor of ['ann', 'ben', 'cy', 'dee', 'eve', 'fay']) await ringUnanswered(company, visitor);
  await desk.quote({ deposit: ADDRESS, number: company }, 'gus');
});

test('a deposit in dollars is priced in dollars: three cents a minute, with no price feed in between', async () => {
  const DOLLARS = 'CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR';
  const inDollars = { ...deposit, address: DOLLARS, token: TESTNET.tokens.USDC, settled: 0n, balance: 20_000_000n };
  const xlm = chain.readDeposit;
  chain.readDeposit = async (address: string) => (address === DOLLARS ? { ...inDollars } : xlm.call(chain, address));

  await assert.rejects(desk.acceptDeposit(DOLLARS), refused('DEPOSIT_REFUSED'));
  takesDollars = true;
  await desk.acceptDeposit(DOLLARS);
  const quote = await desk.quote({ deposit: DOLLARS, line: 'echo' }, 'visitor');
  assert.equal(quote.currency, 'USDC');
  // $0.03 a minute is 300,000 units; a sixtieth of that is 5,000.
  assert.equal(quote.ratePerSecond, '5000');
  assert.equal((await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'other')).currency, 'XLM');
});

test('when only listed numbers are open, a private number is refused and a listed one is not', async () => {
  typedCalls = 'listed';
  desk = newDesk();
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 303 555 0123' }, 'visitor'), refused('LISTED_ONLY'));
  const quote = await desk.quote({ deposit: ADDRESS, number: '+1 713 262 3300' }, 'visitor');
  assert.equal(quote.real, true);
  assert.equal(quote.maxSeconds, 90);
});

test('a listed number that is dialled has the same daily cap as a company line', async () => {
  desk = newDesk();
  const mark = desk.markOf('+17132623300');
  const add = (id: string) => store.addCall({
    id, deposit: ADDRESS, line: 'typed', country: 'US', real: 0, rate: '1', settled_before: '0', deposited: '1', max_seconds: 1,
    price_value: '1', price_at: 0, quoted_at: Date.now(), visitor: id, state: 'settled', number_mark: mark,
  });
  for (let i = 0; i < 19; i++) add(`call${i}`);
  await desk.quote({ deposit: ADDRESS, number: '+1 713 262 3300' }, 'visitor');
  add('call19');
  await assert.rejects(desk.quote({ deposit: ADDRESS, number: '+1 713 262 3300' }, 'visitor'), refused('NUMBER_LIMIT'));
});

test('callers with real money get long enough to wait on hold, on dialled numbers and company lines only', async () => {
  longestCallSeconds = 2_700;
  desk = newDesk();
  const longest = async (ask: { line?: string; number?: string }) => (await desk.quote({ deposit: ADDRESS, ...ask }, 'visitor')).maxSeconds;
  assert.equal(await longest({ number: '+1 713 262 3300' }), 2_700);
  assert.equal(await longest({ line: 'jetblue' }), 2_700);
  assert.equal(await longest({ line: 'time-colorado' }), 120);
});

/** Talks for some seconds on a call that has begun, then hangs up and lets it settle. */
async function talkAndHangUp({ quote, pay }: Awaited<ReturnType<typeof start>>, seconds: number) {
  await pay(0);
  desk.answered(quote.id, Date.now());
  for (let second = 1; second <= seconds; second++) { mock.timers.tick(1_000); await pay(second); }
  desk.hangUp(quote.id);
  await flush();
}

test('a price given before another call cannot be used after it, or its first seconds would be free', async () => {
  const saved = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor');
  await talkAndHangUp(await start(), 8);
  assert.equal(settled.length, 1);
  assert.throws(() => desk.begin(saved.id, () => undefined), refused('QUOTE_GONE'));
});

test('no call begins on a deposit whose last call is not collected yet', async () => {
  const saved = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor');
  chain.settle = () => new Promise(() => undefined);
  await talkAndHangUp(await start(), 3);
  assert.throws(() => desk.begin(saved.id, () => undefined), refused('DEPOSIT_IN_CALL'));
});

test('a node that is behind cannot make a call start from an old total', async () => {
  const before = { ...deposit };
  await talkAndHangUp(await start(), 8);
  const collected = settled[0]!.total;
  chain.readDeposit = async () => before;
  assert.equal((await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor')).settledBefore, collected.toString());
});

const sendItBack = () => signTotal({ networkPassphrase: TESTNET.passphrase, deposit: ADDRESS }, deposit.settled, payerKey);

test('money sent back while a price was open rings nobody', async () => {
  let sendBack = () => {};
  chain.close = () => new Promise((done) => {
    sendBack = () => { deposit.balance = 0n; done({ hash: 'closed', ledger: 1, returned: null, fee: 0n }); };
  });
  const saved = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor');
  const closing = desk.close(ADDRESS, sendItBack());
  await flush();
  assert.throws(() => desk.begin(saved.id, () => undefined), refused('DEPOSIT_CLOSING'));
  await assert.rejects(desk.quote({ deposit: ADDRESS, line: 'echo' }, 'visitor'), refused('DEPOSIT_CLOSING'));
  sendBack();
  await closing;
  assert.throws(() => desk.begin(saved.id, () => undefined), refused('QUOTE_GONE'));
});

test('the deposit is looked at again before the phone rings, and once more when it is answered', async () => {
  const early = await start();
  deposit.balance = 0n;
  await early.pay(0);
  await flush();
  assert.deepEqual(told.map(({ type }) => type), ['ended', 'settled'], 'taken out without us: nothing was dialled');

  deposit.balance = 100_000_000n;
  const late = await start();
  await late.pay(0);
  deposit.closesAt = 5;
  desk.answered(late.quote.id, Date.now());
  await flush();
  assert.equal(store.call(late.quote.id)!.code, 'DEPOSIT_CLOSING');
});

test('a call can last the full 45 minutes, and ends itself there', async () => {
  longestCallSeconds = 2_700;
  deposit.balance = 200_000_000n;
  desk = newDesk();
  const { quote, pay } = await start({ number: '+1 303 499 7111' });
  assert.equal(quote.maxSeconds, 2_700);
  await pay(0);
  desk.answered(quote.id, Date.now());
  for (let second = 1; second < 2_700; second++) {
    mock.timers.tick(1_000);
    await pay(second);
  }
  mock.timers.tick(1_000);
  await flush();
  const row = store.call(quote.id)!;
  assert.equal(row.code, 'TIME_LIMIT');
  assert.equal(row.seconds, 2_700);
  assert.equal(settled.at(-1)!.total, 1_000n + BigInt(quote.ratePerSecond) * 2_700n);
});

test('two prices for one private number, asked for together, still ring it only once', async () => {
  const other = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
  await desk.acceptDeposit(other);
  const number = '+1 613 745 1576';
  const first = await desk.quote({ deposit: ADDRESS, number }, 'ann');
  const second = await desk.quote({ deposit: other, number }, 'ben');
  desk.begin(first.id, () => undefined);
  desk.ended(first.id, Date.now(), 'no_answer');
  await flush();
  assert.throws(() => desk.begin(second.id, () => undefined), refused('NUMBER_RESTING'));
});

test('a number that asks us to stop is not rung, even at a price already given', async () => {
  const quote = await desk.quote({ deposit: ADDRESS, number: '+1 613 745 1576' }, 'ann');
  desk.neverCall('+16137451576');
  assert.throws(() => desk.begin(quote.id, () => undefined), refused('NUMBER_BLOCKED'));
});

test('a dropped connection can be picked up again, only with the key given to that browser', async () => {
  const { quote, pay } = await start();
  await pay(0);
  desk.answered(quote.id, Date.now());
  const answered = told.find((message) => message.type === 'answered')!;
  mock.timers.tick(2_000);
  const back: ToBrowser[] = [];
  const hear = (message: ToBrowser) => { back.push(message); };
  assert.throws(() => desk.begin(quote.id, hear), refused('QUOTE_GONE'));
  assert.throws(() => desk.begin(quote.id, hear, 'guess'), refused('QUOTE_GONE'));
  desk.begin(quote.id, hear, answered.again);
  assert.deepEqual(back, [{ type: 'answered', talkedMs: 2_000, again: answered.again }]);
  await pay(2);
  mock.timers.tick(4_000);
  assert.deepEqual(hungUp, [], 'the seconds paid after coming back count');
  desk.hangUp(quote.id);
  await flush();
  assert.deepEqual(back.map(({ type }) => type), ['answered', 'ended', 'settled']);
  assert.equal(store.call(quote.id)!.seconds, 6);

  const late: ToBrowser[] = [];
  desk.begin(quote.id, (message) => late.push(message), answered.again);
  await flush();
  assert.deepEqual(late.map(({ type }) => type), ['ended', 'settled'], 'a browser that comes back too late hears how it ended');
});

test('a deposit is not closed while its last call is still to be collected', async () => {
  const settle = chain.settle;
  chain.settle = async () => { throw new Error('the node is down'); };
  await talkAndHangUp(await start(), 8);
  const closed: bigint[] = [];
  chain.close = async (_address, total) => { closed.push(total); return { hash: 'closed', ledger: 1, returned: null, fee: 0n }; };
  const early = assert.rejects(desk.close(ADDRESS, sendItBack()), refused('BILL_WAITING'));
  // Collecting is tried three times, with a pause after each.
  for (let second = 0; second < 40; second++) { await flush(); mock.timers.tick(1_000); }
  await early;
  chain.settle = settle;
  const before = deposit.settled;
  await assert.rejects(desk.close(ADDRESS, sendItBack()), refused('BILL_WAITING'), 'signed for the total from before the call');
  assert.ok(deposit.settled > before, 'the call was collected first');
  await desk.close(ADDRESS, sendItBack());
  assert.deepEqual(closed, [deposit.settled]);
});

test('after a restart the phone company is told to end what was going on', async () => {
  const dropped: string[] = [];
  const { quote, pay } = await start({ line: 'time-colorado' });
  await pay(0);
  desk.sides(quote.id, ['phone', 'browser']);
  desk.answered(quote.id, Date.now());
  const next = newDesk();
  const phone = (real: boolean): PhoneCompany => ({
    real, prepare: async () => ({ loginToken: null }), hangUp: async () => undefined, drop: async (sides) => { dropped.push(...sides); },
  });
  next.usePhones({ echo: phone(false), real: phone(true) });
  await next.recover();
  assert.deepEqual(dropped, ['phone', 'browser']);
  assert.equal(store.call(quote.id)!.code, 'SERVICE_RESTARTED');
});
