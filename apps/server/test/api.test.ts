import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Address, Contract, Keypair, Operation, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import type { Deposit } from '@tolvo/ledger';
import { buildApi } from '../src/api.ts';
import { ChainError, type Chain } from '../src/chain.ts';
import { config, whole, type Config } from '../src/config.ts';
import { Desk } from '../src/desk.ts';
import { TESTNET } from '../src/network.ts';
import type { PhoneCompany } from '../src/phone/phone.ts';
import type { TelnyxLine } from '../src/phone/telnyx.ts';
import type { Prices } from '../src/prices.ts';
import type { TestDollars } from '../src/dollars.ts';
import { Store } from '../src/store.ts';

const ADDRESS = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const payerKey = Keypair.random();
const price = { value: 12_000_000_000_000n, at: Math.floor(Date.now() / 1000) };

let store: Store;
let desk: Desk;
let app: ReturnType<typeof buildApi>;
let build: (dollars?: TestDollars, over?: Partial<Config>) => ReturnType<typeof buildApi>;
let made: { returned: unknown; fee: bigint };
let sending: Promise<void> | undefined;
let failing: Error | undefined;
let phoneHealth: { up: boolean; credit: string | null } | null;

beforeEach(async () => {
  sending = failing = undefined;
  const deposit: Deposit = {
    address: ADDRESS, codeHash: TESTNET.depositCode, token: TESTNET.tokens.XLM, caller: ADDRESS, payerKey: payerKey.publicKey(),
    recipient: config.collectKey.publicKey(), refundWait: TESTNET.refundWait, settled: 0n, balance: 100_000_000n, closesAt: null,
  };
  const chain = { network: TESTNET, ledger: async () => 6_400_000, readDeposit: async (address: string) => (address === ADDRESS ? { ...deposit } : null),
    send: async () => ({ hash: 'hash', ledger: 1, ...made }), sendForStranger: async () => { await sending; if (failing) throw failing; return { hash: 'hash', ledger: 1, ...made }; } } as unknown as Chain;
  const dollar = { value: 100_000_000_000_000n, at: price.at };
  const prices = { xlm: async () => price, of: async (token: string) => (token === TESTNET.tokens.USDC ? dollar : price) } as unknown as Prices;
  store = new Store(':memory:');
  desk = new Desk(chain, store, async () => price, {
    collectKey: config.collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 2, numberHashKey: 'test',
  });
  const phone = (real: boolean): PhoneCompany => ({ real, prepare: async () => ({ loginToken: null }), hangUp: async () => undefined });
  desk.usePhones({ echo: phone(false), real: phone(true) });
  phoneHealth = null;
  const telnyx = { accepts: () => false, health: async () => phoneHealth } as unknown as TelnyxLine;
  build = (dollars, over) => buildApi({ config: { ...config, ...over }, chain, store, desk, prices, telnyx, dollars });
  app = build();
  await desk.acceptDeposit(ADDRESS);
});

const COMPANIES = ['wells-fargo', 'bank-of-america', 'jetblue', 'air-canada', 'western-union', 'xoom', 'worldremit', 'college-board', 'rbc', 'commbank', 'anz-nz', 'deutsche-bank', 'scotiabank'];
let visitors = 0;
const from = () => ({ 'x-real-ip': `10.0.0.${++visitors}` });
const get = (path: string, headers = from()) => app.request(path, { headers });
const post = (path: string, body: unknown, headers = from()) =>
  app.request(path, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const json = async (answer: Response | Promise<Response>) => (await (await answer).json()) as Record<string, any>;

test('the site says which network, contracts and services it relies on', async () => {
  const site = await json(get('/api/config'));
  assert.equal(site.network, 'testnet');
  assert.equal(site.depositCode, TESTNET.depositCode);
  assert.equal(site.historyUrl, TESTNET.historyUrl);
  assert.equal(site.recipient, config.collectKey.publicKey());
  assert.deepEqual(site.lines.map((line: { id: string; real: boolean }) => [line.id, line.real]), [['echo', false], ['time-colorado', true], ['time-hawaii', true], ...COMPANIES.map((id) => [id, true])]);
  assert.deepEqual(site.lines.filter((line: { company: boolean }) => line.company).map((line: { maxSeconds: number }) => line.maxSeconds), COMPANIES.map(() => 90));
  assert.equal(site.otherChain, null, 'paying from another chain is not offered without its stock');
  assert.equal(JSON.stringify(site).includes('8257600'), false);
  assert.equal(site.typedCalls, 'on');
  assert.equal(site.longestCall, 90);
  assert.equal(site.otherSite, null);
  assert.equal(site.realCallsLeft, null, 'no hourly limit was set');
  assert.equal(JSON.stringify(site).includes('4997111'), false, 'the site never needs the number itself');
  assert.equal(JSON.stringify(site).includes(config.collectKey.secret()), false);
});

test('deposits are offered in XLM, and in dollars too once test dollars are in stock', async () => {
  const codes = async () => (await json(get('/api/config'))).currencies.map((one: { code: string }) => one.code);
  assert.deepEqual(await codes(), ['XLM']);
  app = build({ ready: false } as TestDollars);
  assert.deepEqual(await codes(), ['XLM']);
  app = build({ ready: true } as TestDollars);
  assert.deepEqual(await codes(), ['USDC', 'XLM']);
  const [dollars] = (await json(get('/api/config'))).currencies;
  assert.equal(dollars.token, TESTNET.tokens.USDC);
  assert.equal(dollars.price.value, '100000000000000');
});

test('test money is refused in a currency we do not hold', async () => {
  const ask = { account: ADDRESS, currency: 'USDC' };
  assert.equal((await post('/api/test-money', ask)).status, 400);
  assert.equal((await post('/api/test-money', { account: ADDRESS, currency: 'EURC' })).status, 400);
});

test('status reports lines, budget and the phone company without naming anyone', async () => {
  phoneHealth = { up: true, credit: '4.87' };
  const quote = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'someone');
  desk.begin(quote.id, () => undefined);
  desk.ended(quote.id, Date.now(), 'no_answer');
  const status = await json(get('/api/status'));
  assert.equal(status.phoneCompany, 'up');
  assert.equal(status.credit, '4.87');
  assert.deepEqual([status.lines, status.linesFree, status.budgetCents, status.budgetLeftCents], [2, 2, 100, 100]);
  assert.equal(status.ledger, 6_400_000);
  assert.deepEqual(status.today, { calls: 1, seconds: 0, realCalls: 0 });
  assert.equal(status.last.code, 'NO_ANSWER');
  const text = JSON.stringify(status);
  for (const secret of [ADDRESS, quote.id, 'someone']) assert.equal(text.includes(secret), false, secret);
});

test('status tells a phone company that is down from one that was never connected', async () => {
  phoneHealth = { up: false, credit: null };
  assert.equal((await json(get('/api/status'))).phoneCompany, 'down');
  phoneHealth = null;
  assert.equal((await json(get('/api/status'))).phoneCompany, 'none');
});

test('status counts the money real calls have used today', async () => {
  store.addCall({
    id: 'past', deposit: ADDRESS, line: 'typed', country: 'US', real: 1, rate: '1', settled_before: '0', deposited: '0',
    max_seconds: 180, price_value: '1', price_at: 0, quoted_at: Date.now(), visitor: 'old', state: 'settled',
    answered_at: Date.now(), ended_at: Date.now(), seconds: 600,
  });
  const status = await json(get('/api/status'));
  assert.equal(status.budgetLeftCents, 91, 'ten minutes at 0.9 cents a minute');
  assert.deepEqual(status.today, { calls: 1, seconds: 600, realCalls: 1 });
});

test('a real call that nobody answered is not counted as a call to a real phone', async () => {
  const quote = await desk.quote({ deposit: ADDRESS, number: '+1 303 555 0123' }, 'someone');
  desk.begin(quote.id, () => undefined);
  desk.ended(quote.id, Date.now(), 'no_answer');
  assert.deepEqual((await json(get('/api/status'))).today, { calls: 1, seconds: 0, realCalls: 0 });
});

test('anyone can take a number off our reach, and then no price is given for it', async () => {
  const answer = await post('/api/never-call', { number: '+1 (303) 555-0123' });
  assert.equal(answer.status, 200);
  const refused = await post('/api/quotes', { deposit: ADDRESS, number: '+13035550123' });
  assert.equal(refused.status, 400);
  assert.equal((await json(refused)).error, 'NUMBER_BLOCKED');
  assert.equal((await post('/api/quotes', { deposit: ADDRESS, number: '+1 613 745 1576' })).status, 200);
});

test('the directory gives each line its number, its official page and our price', async () => {
  const directory = await json(get('/api/directory'));
  assert.match(directory.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(directory.lines.length >= 50);
  for (const line of directory.lines) {
    assert.match(line.number, /^\+(1|61|64|49)\d{8,11}$/);
    assert.equal(line.spaced.replace(/\D/g, ''), line.number.slice(1));
    assert.match(line.source, /^https:\/\//);
    assert.equal(line.dollarsPerMinute, '30000');
  }
});

test("a company's public line cannot be taken out of the directory by a stranger", async () => {
  const { lines } = await json(get('/api/directory'));
  const answer = await post('/api/never-call', { number: lines[0].number });
  assert.equal(answer.status, 400);
  assert.equal((await json(answer)).error, 'LISTED_LINE');
  assert.equal((await post('/api/quotes', { deposit: ADDRESS, number: lines[0].number })).status, 200);
});

test('the never-call form refuses what is not a phone number', async () => {
  for (const number of ['hello', '', '12', 911, null]) {
    const answer = await post('/api/never-call', { number });
    assert.equal(answer.status, 400, String(number));
  }
});

test('one visitor cannot flood the never-call form', async () => {
  const visitor = from();
  for (let n = 0; n < 5; n++) assert.equal((await post('/api/never-call', { number: `+1 303 555 01${10 + n}` }, visitor)).status, 200);
  const sixth = await post('/api/never-call', { number: '+1 303 555 0199' }, visitor);
  assert.equal(sixth.status, 429);
  assert.equal((await json(sixth)).error, 'TOO_MANY');
  assert.equal((await post('/api/never-call', { number: '+1 303 555 0199' })).status, 200, 'another visitor is not held back');
});

test('a bill exists only once a call has begun, and never shows who rang or what was dialled', async () => {
  assert.equal((await get('/api/calls/nope')).status, 404);
  const quote = await json(post('/api/quotes', { deposit: ADDRESS, number: '+1 303 555 0123' }));
  assert.equal((await get(`/api/calls/${quote.id}`)).status, 404, 'a price alone is not a bill');
  desk.begin(quote.id, () => undefined);
  desk.ended(quote.id, Date.now(), 'no_answer');
  const bill = await json(get(`/api/calls/${quote.id}`));
  assert.equal(bill.country, 'US');
  assert.equal(bill.real, true);
  const text = JSON.stringify(bill);
  for (const hidden of ['5550123', 'visitor', 'number_mark', desk.markOf('+13035550123')]) assert.equal(text.includes(hidden), false, hidden);
});

test('requests we cannot read get a plain refusal', async () => {
  const garbled = await post('/api/quotes', '{not json');
  assert.equal(garbled.status, 400);
  assert.equal((await json(garbled)).error, 'BAD_REQUEST');
  assert.equal((await post('/api/quotes', { deposit: ADDRESS })).status, 400, 'neither a line nor a number');
  assert.equal((await post('/api/quotes', { deposit: 'CAFYW3G4CBMPYXFUQRSTH4JB4QYYR7G635F7JMU3CXPSEUKYQJ72Y2UF', line: 'echo' })).status, 400);
  assert.equal((await post('/api/quotes', { deposit: ADDRESS, line: 'no-such-line' })).status, 400);
});

test('a body far larger than any real request is turned away', async () => {
  const answer = await post('/api/quotes', JSON.stringify({ deposit: ADDRESS, line: 'x'.repeat(80_000) }));
  assert.equal(answer.status, 413);
});

test('only the holder of the deposit key can switch the service off for it', async () => {
  const message = Buffer.from(`tolvo: stop serving ${ADDRESS}`);
  const forged = Buffer.from(Keypair.random().sign(message)).toString('hex');
  assert.equal((await post(`/api/deposits/${ADDRESS}/vanish`, { signature: forged })).status, 400);
  assert.equal((await post('/api/quotes', { deposit: ADDRESS, line: 'echo' })).status, 200);
  const real = Buffer.from(payerKey.sign(message)).toString('hex');
  assert.deepEqual(await json(post(`/api/deposits/${ADDRESS}/vanish`, { signature: real })), { gone: true });
  const after = await post('/api/quotes', { deposit: ADDRESS, line: 'echo' });
  assert.equal((await json(after)).error, 'SERVICE_GONE');
});

test('a phone company message without a valid signature is refused', async () => {
  const answer = await app.request('/api/telnyx', { method: 'POST', body: '{"data":{}}' });
  assert.equal(answer.status, 403);
});

test('a deposit page lists its calls and nothing about other deposits', async () => {
  const quote = await desk.quote({ deposit: ADDRESS, line: 'echo' }, 'someone');
  desk.begin(quote.id, () => undefined);
  desk.ended(quote.id, Date.now(), 'no_answer');
  const view = await json(get(`/api/deposits/${ADDRESS}`));
  assert.equal(view.balance, '100000000');
  assert.equal(view.calls.length, 1);
  assert.equal(view.calls[0].id, quote.id);
  assert.equal((await get('/api/deposits/CAFYW3G4CBMPYXFUQRSTH4JB4QYYR7G635F7JMU3CXPSEUKYQJ72Y2UF')).status, 400);
});

test('one company line is rung at most twenty times a day, by everyone together', async () => {
  for (let n = 0; n < 20; n++) {
    store.addCall({
      id: `past-${n}`, deposit: ADDRESS, line: 'jetblue', country: 'US', real: 1, rate: '1', settled_before: '0', deposited: '0',
      max_seconds: 0, price_value: '1', price_at: 1, quoted_at: Date.now() - 7_200_000, visitor: `v${n}`, state: 'settled', seconds: 0,
    });
  }
  await assert.rejects(desk.quote({ deposit: ADDRESS, line: 'jetblue' }, 'someone'), { code: 'NUMBER_LIMIT' });
  assert.equal((await desk.quote({ deposit: ADDRESS, line: 'air-canada' }, 'someone')).maxSeconds, 90);
});

test('the directory offers a call only on lines this server rings', async () => {
  const { lines } = await json(get('/api/directory'));
  assert.deepEqual(lines.filter((line: { line: string | null }) => line.line).map((line: { line: string }) => line.line).sort(), [...COMPANIES].sort());
});

test('test dollars on the other chain and arrivals are refused when that chain is not offered, or for nonsense', async () => {
  const address = '0x8d9E84A52D0E29C06325F04FA94Fbc56737Fa3ce';
  assert.equal((await post('/api/other-chain-money', { address, cents: 200 })).status, 400);
  assert.equal((await post('/api/arrivals', { paid: `0x${'ab'.repeat(32)}` })).status, 400);
  const gifts: string[] = [];
  const arrivals = { ready: true, gift: async (to: string, dollars: string) => { gifts.push(`${to} ${dollars}`); return '0x1'; } };
  app = buildApi({ config, store, desk, chain: { network: TESTNET } as unknown as Chain, prices: { of: async () => price } as unknown as Prices, telnyx: null, dollars: { ready: true } as TestDollars, arrivals: arrivals as never });
  assert.equal((await json(get('/api/config'))).otherChain.name, 'Arc');
  for (const bad of [{ address: 'nobody', cents: 200 }, { address, cents: 501 }, { address, cents: 1.5 }, { address }]) {
    assert.equal((await post('/api/other-chain-money', bad)).status, 400);
  }
  assert.equal((await post('/api/arrivals', { paid: 'nonsense' })).status, 400);
  assert.equal((await post('/api/other-chain-money', { address, cents: 200 })).status, 200);
  assert.equal((await json(post('/api/other-chain-money', { address: address.toLowerCase(), cents: 200 }))).already, true, 'one gift per address');
  assert.deepEqual(gifts, [`${address} 2.10`]);
});

const asFees = (operation: xdr.Operation) => {
  const { body } = operation;
  assert.ok(body.type === 'invokeHostFunction');
  return { func: body.invokeHostFunctionOp.hostFunction.toXdr('base64'), auth: [] };
};
const newAccount = () => asFees(Operation.createCustomContract({ address: new Address(ADDRESS), wasmHash: Buffer.from(TESTNET.accountCode, 'hex'), salt: Buffer.alloc(32) }));
const sendOut = (from: string) => asFees(new Contract(TESTNET.tokens.XLM).call(
  'transfer', new Address(from).toScVal(), new Address(payerKey.publicKey()).toScVal(), nativeToScVal(5n, { type: 'i128' }),
));

test('where fees are real money, a day has a ceiling, and taking money out still works above it', async () => {
  made = { returned: ADDRESS, fee: 6_000_000n };
  app = build(undefined, { dailyFees: 10_000_000n });
  assert.equal((await post('/api/fees', newAccount())).status, 200);
  assert.equal((await post('/api/fees', newAccount())).status, 200);
  assert.equal((await json(post('/api/fees', newAccount()))).error, 'FEES_SPENT');
  assert.equal((await post('/api/fees', sendOut(ADDRESS))).status, 200);
  made.fee = 2_000_000n;
  assert.equal((await post('/api/fees', sendOut(ADDRESS))).status, 200);
  assert.equal((await json(post('/api/fees', sendOut(ADDRESS)))).error, 'FEES_SPENT', 'the share kept for leaving has an end too');
});

test('one visitor cannot have us pay for account after account', async () => {
  made = { returned: ADDRESS, fee: 1n };
  app = build(undefined, { dailyFees: 10_000_000n });
  const me = from();
  for (let i = 0; i < 3; i++) assert.equal((await post('/api/fees', newAccount(), me)).status, 200);
  assert.equal((await json(post('/api/fees', newAccount(), me))).error, 'TOO_MANY');
  assert.equal((await post('/api/fees', newAccount())).status, 200, 'the next visitor is not affected');
});

test('an account made here can send its money on, even if it never opened a deposit', async () => {
  const fresh = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
  made = { returned: fresh, fee: 1n };
  assert.equal((await post('/api/fees', sendOut(fresh))).status, 400);
  await post('/api/fees', newAccount());
  assert.equal((await post('/api/fees', sendOut(fresh))).status, 200);
});

test('the two sites lead to each other, and the real-money one opens at the phone', async () => {
  const other = 'https://other.example';
  assert.equal((await get('/real')).headers.get('location'), '/app', 'alone, there is nowhere else to go');
  app = build(undefined, { otherSite: other });
  assert.equal((await get('/real')).headers.get('location'), `${other}/app`);
  assert.equal((await get('/real/calls/abc')).headers.get('location'), `${other}/app/calls/abc`);
  assert.equal((await json(get('/api/config'))).otherSite, other);
  app = build(undefined, { otherSite: other, network: { ...TESTNET, friendbotUrl: null } });
  assert.equal((await get('/')).headers.get('location'), '/app');
});

test("many requests at once cannot slip under the day's fee ceiling together", async () => {
  made = { returned: ADDRESS, fee: 6_000_000n };
  app = build(undefined, { dailyFees: 10_000_000n });
  let go = () => {};
  sending = new Promise((done) => { go = done; });
  const answers = Array.from({ length: 10 }, () => post('/api/fees', newAccount()));
  await new Promise((next) => setTimeout(next, 50));
  go();
  const statuses = (await Promise.all(answers)).map(({ status }) => status);
  assert.equal(statuses.filter((status) => status === 200).length, 2);
});

test('a transaction that failed still used up its fee', async () => {
  app = build(undefined, { dailyFees: 10_000_000n });
  failing = new ChainError('failed', 'trapped', 'ab'.repeat(32), 10_000_000n);
  assert.equal((await post('/api/fees', newAccount())).status, 502);
  failing = undefined;
  assert.equal((await json(post('/api/fees', newAccount()))).error, 'FEES_SPENT');
});

test('a badly formed signature is a bad request, not a fault of ours', async () => {
  const { status } = await post(`/api/deposits/${ADDRESS}/vanish`, { signature: 'zz' });
  assert.equal(status, 400);
});

test('the status page gives the limits the server really holds calls to', async () => {
  const { limits } = await json(get('/api/status'));
  assert.deepEqual(limits, {
    callSeconds: 90, callsAnHour: null, callsAnHourEach: null, dialledADayEach: 3, callsADayToCompany: 20, callsADayToPrivate: 4, depositCents: 500, codesADay: null,
  });
  const number = '+1 303 555 0199';
  for (let i = 0; i < limits.callsADayToPrivate; i++) {
    store.addCall({
      id: `past-${i}`, deposit: ADDRESS, line: 'typed', country: 'US', real: 1, rate: '1', settled_before: '0', deposited: '0', max_seconds: 90, price_value: '1',
      price_at: 0, quoted_at: Date.now() - 600_000, visitor: 'old', state: 'settled', number_mark: desk.markOf('+13035550199'),
    });
  }
  assert.equal((await json(post('/api/quotes', { deposit: ADDRESS, number }))).error, 'NUMBER_LIMIT');
});

test('adding to a deposit stops at five dollars in it', async () => {
  // It holds 100,000,000 units, and five dollars at this price is the ceiling.
  const most = 5n * 10_000_000n * 100_000_000_000_000n / price.value;
  const add = (amount: bigint) => asFees(new Contract(ADDRESS).call('top_up', nativeToScVal(amount, { type: 'i128' })));
  const room = most - 100_000_000n;
  assert.ok(room > 0n);
  made = { returned: null, fee: 1n };
  assert.equal((await post('/api/fees', add(room - 100n))).status, 200);
  assert.equal((await json(post('/api/fees', add(room + 100n)))).error, 'DEPOSIT_FULL');
});

test('someone whose browser forgot their deposit can find it by their account', async () => {
  assert.deepEqual(await json(get(`/api/accounts/${ADDRESS}/opened`)), { deposits: [ADDRESS], pools: [] });
  assert.deepEqual(await json(get('/api/accounts/CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ/opened')), { deposits: [], pools: [] });
  assert.deepEqual(await json(get(`/api/pools/with-key/${Keypair.random().publicKey()}`)), { pool: null });
});

test('a setting that is not a number stops the service instead of switching a limit off', () => {
  assert.equal(whole('X', undefined, 90, 3_600), 90);
  assert.equal(whole('X', '0', 90, 3_600), 0);
  for (const bad of ['ten', '-1', '1.5', '3601', 'NaN', '1e9']) assert.throws(() => whole('X', bad, 90, 3_600), /X has to be a whole number/);
});

test('a passkey leads to the account it made, from any browser', async () => {
  const passkey = Buffer.from('0badc0de', 'hex');
  const signer = xdr.ScVal.scvVec([xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol('External'), new Address(TESTNET.fingerprintVerifier).toScVal(), nativeToScVal(Buffer.concat([Buffer.alloc(65, 4), passkey]), { type: 'bytes' }),
  ])]);
  made = { returned: ADDRESS, fee: 1n };
  const ask = asFees(Operation.createCustomContract({
    address: new Address(ADDRESS), wasmHash: Buffer.from(TESTNET.accountCode, 'hex'), salt: Buffer.alloc(32), constructorArgs: [signer, xdr.ScVal.scvMap([])],
  }));
  assert.equal((await post('/api/fees', ask)).status, 200);
  const { count, contracts, complete } = await json(get('/api/passkeys/api/lookup/0badc0de'));
  assert.deepEqual([count, complete, contracts[0].contract_id, contracts[0].creation_transaction_hash], [1, true, ADDRESS, 'hash']);
  assert.equal((await json(get('/api/passkeys/api/lookup/ffff'))).count, 0);
});
