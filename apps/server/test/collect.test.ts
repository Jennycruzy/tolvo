import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { Address, Keypair, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk';
import { OWN_CALLS, invite, ownPass, poolAddress, readHeld, signTalked, type Invitation } from '@tolvo/collect';
import { Payer } from '@tolvo/meter';
import { ChainError, againIfBeaten, type Chain } from '../src/chain.ts';
import type { Refusal } from '../src/codes.ts';
import { Collect, canSponsor } from '../src/collect.ts';
import { Desk, type Quote, type ToBrowser } from '../src/desk.ts';
import { TESTNET } from '../src/network.ts';
import { Store } from '../src/store.ts';

const CONTRACT = TESTNET.collect!.contract;
const DOLLAR = { value: 100_000_000_000_000n, at: 0 };
const collectKey = Keypair.random();
const sponsorKey = Keypair.random();
const company = Keypair.random();
const poolKey = Keypair.random();
const PRICE = 3_334n;
const NOW = 1_800_000_000;

interface FakePool { sponsor: string; collector: string; line: string; price: bigint; free: bigint; held: bigint; paid: bigint; stopped: number | null; passKey: Keypair }
interface FakePass { calls: number; used: number; started: number | null; aside: number }
let pools: Map<number, FakePool>;
let passes: Map<string, FakePass>;
let sent: { fn: string; args: unknown[] }[];
let refuse: ((fn: string) => void) | null;
let store: Store;
let desk: Desk;
let collect: Collect;
let told: ToBrowser[];
let dialled: string[];
let limits: number[];
let hungUp: string[];
/** The caller's own deposit, and what has been collected from it. */
const OWN = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const ownKey = Keypair.random();
let own: { balance: bigint; settled: bigint; closesAt: number | null };

const seconds = () => Math.floor(Date.now() / 1000);

/** Follows the contract's own rules, so the service is tested against what Stellar would really allow. */
function run(fn: string, args: unknown[]): unknown {
  if (fn === 'open') {
    const id = pools.size + 1;
    pools.set(id, { sponsor: String(args[0]), collector: String(args[2]), line: String(args[4]), price: args[5] as bigint, free: args[6] as bigint, held: 0n, paid: 0n, stopped: null, passKey: poolKey });
    return id;
  }
  const pool = pools.get(Number(args[0]))!;
  if (fn === 'fund') { pool.free += args[2] as bigint; return null; }
  if (fn === 'give_back') { pool.free = 0n; return null; }
  if (fn === 'stop') { pool.stopped = seconds(); pool.free = 0n; return null; }
  const key = Buffer.from(args[1] as Uint8Array).toString('hex');
  const pass = passes.get(key) ?? { calls: 0, used: 0, started: null, aside: 0 };
  passes.set(key, pass);
  if (fn === 'start') {
    const most = pool.price * BigInt(args[5] as number);
    if (pool.stopped !== null || pass.started !== null || most > pool.free) throw new ChainError('refused', 'Error(Contract)');
    pool.free -= most; pool.held += most;
    pass.calls++; pass.started = seconds(); pass.aside = Number(args[5]);
    return pass.calls;
  }
  if (pass.started === null) throw new ChainError('refused', 'Error(Contract, #10)');
  const aside = pool.price * BigInt(pass.aside);
  if (fn === 'collect') {
    const asked = Number(args[2]);
    if (asked > pass.aside || asked > seconds() - pass.started || (pool.stopped !== null && asked > pool.stopped - pass.started)) throw new ChainError('refused', 'Error(Contract, #13)');
    pool.paid += pool.price * BigInt(asked);
    pool.free -= pool.price * BigInt(asked);
    pass.used += asked;
  }
  pool.held -= aside; pool.free += aside;
  pass.started = null; pass.aside = 0;
  return null;
}

const sym = (name: string) => ['symbol', name];
function entry(key: xdr.ScVal): unknown {
  const [kind, id, pass] = scValToNative(key) as [string, number, Uint8Array?];
  let val: xdr.ScVal | null = null;
  if (kind === 'Pool' && pools.has(id)) {
    const pool = pools.get(id)!;
    val = nativeToScVal({
      collector: Address.fromString(pool.collector), free: pool.free, held: pool.held, line: pool.line, paid: pool.paid,
      pass_key: Buffer.from(pool.passKey.rawPublicKey()), price_per_second: pool.price, sponsor: Address.fromString(pool.sponsor),
      stopped_at: pool.stopped, token: Address.fromString(TESTNET.tokens.USDC),
    }, { type: { collector: sym('address'), free: sym('i128'), held: sym('i128'), line: sym('string'), paid: sym('i128'), pass_key: sym('bytes'), price_per_second: sym('i128'), sponsor: sym('address'), stopped_at: ['symbol', null], token: sym('address') } as never });
  }
  const used = pass && passes.get(Buffer.from(pass).toString('hex'));
  if (kind === 'Pass' && used) {
    val = nativeToScVal({ calls: used.calls, set_aside: used.aside, started_at: used.started, used: used.used }, { type: { calls: sym('u32'), set_aside: sym('u32'), started_at: ['symbol', null], used: sym('u32') } as never });
  }
  if (!val) throw { code: 404 };
  return { val: { type: 'contractData', contractData: { val } } };
}

const beforeAgain = () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: NOW * 1000 });
  pools = new Map([[1, { sponsor: company.publicKey(), collector: collectKey.publicKey(), line: 'echo', price: PRICE, free: 20_000_000n, held: 0n, paid: 0n, stopped: null, passKey: poolKey }]]);
  passes = new Map();
  sent = []; told = []; dialled = []; limits = []; hungUp = []; refuse = null;
  own = { balance: 10_000_000n, settled: 0n, closesAt: null };
  const chain = {
    network: TESTNET,
    readDeposit: async (address: string) => (address.includes(':') ? readHeld({ getContractData: async (_: string, key: xdr.ScVal) => entry(key) } as never, '', address) : { ...own }),
    settle: async (_address: string, total: bigint) => {
      own = { ...own, balance: own.balance + own.settled - total, settled: total };
      return { hash: 'own-hash', ledger: 2 };
    },
    rpc: { getContractData: async (_contract: string, key: xdr.ScVal) => entry(key) },
    send: async (operation: xdr.Operation) => {
      const body = operation.body as unknown as { invokeHostFunctionOp: { hostFunction: { invokeContract: xdr.InvokeContractArgs } } };
      const { functionName, args } = body.invokeHostFunctionOp.hostFunction.invokeContract;
      const fn = String(functionName);
      const values = args.map((value) => scValToNative(value) as unknown);
      refuse?.(fn);
      const returned = run(fn, values);
      sent.push({ fn, args: values });
      return { hash: `${fn}-hash`, ledger: 1, returned };
    },
  } as unknown as Chain;
  store = new Store(':memory:');
  const accepts = (token: string) => token === TESTNET.tokens.USDC;
  collect = new Collect(chain, store, { collectKey, sponsorKey, secret: 'test', price: async () => DOLLAR, accepts });
  desk = new Desk(chain, store, async () => DOLLAR, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1, numberHashKey: 'test', accepts }, collect);
  const phone = { real: false, prepare: async ({ id, maxSeconds }: { id: string; maxSeconds: number }) => { dialled.push(id); limits.push(maxSeconds); return { loginToken: null }; }, hangUp: async (id: string) => { hungUp.push(id); } };
  desk.usePhones({ echo: phone, real: { ...phone, real: true } });
};
beforeEach(beforeAgain);

const flush = async () => { for (let i = 0; i < 200; i++) await Promise.resolve(); };
const refused = (code: string) => (error: Refusal) => error.code === code;
const ref = { networkPassphrase: TESTNET.passphrase, contract: CONTRACT, pool: 1 };
const newPass = (limits: Partial<{ seconds: number; expires: number }> = {}) => invite(ref, poolKey, { seconds: 180, expires: NOW + 3_600, ...limits });
const shown = ({ pool, key, seconds: allowed, expires, signature }: Invitation) => ({ pool, pass: key.publicKey(), seconds: allowed, expires, signature });

async function begin(invitation = newPass()) {
  const quote = await desk.quoteFree(shown(invitation), 'visitor');
  const payer = new Payer({
    networkPassphrase: TESTNET.passphrase, deposit: quote.deposit, settledBefore: 0n, deposited: BigInt(quote.deposited), ratePerSecond: PRICE, maxSeconds: quote.maxSeconds,
  }, (second) => signTalked(ref, quote.collect!.call, second, invitation.key));
  const pay = (talked: number) => desk.paid(quote.id, payer.signUpTo(talked).map(({ second, signature }) => ({ second, signature: Buffer.from(signature).toString('hex') })));
  const talk = async (from: number, to: number) => {
    for (let second = from + 1; second <= to; second++) { mock.timers.tick(1_000); await pay(second); await flush(); }
  };
  desk.begin(quote.id, (message) => told.push(message));
  return { quote, pay, talk };
}

test('the money is set aside before the phone rings, and the caller needs no deposit', async () => {
  const { quote, pay } = await begin();
  assert.equal(quote.maxSeconds, 180);
  await pay(0);
  assert.deepEqual(sent.map(({ fn }) => fn), ['start']);
  assert.deepEqual(dialled, [quote.id]);
  assert.deepEqual(told.map(({ type }) => type), ['setting_aside', 'dial']);
  assert.equal(pools.get(1)!.held, PRICE * 180n);
});

test('if the money cannot be set aside, nothing rings and nothing is billed', async () => {
  refuse = (fn) => { if (fn === 'start') throw new ChainError('refused', 'no'); };
  const { quote, pay } = await begin();
  await pay(0);
  await flush();
  assert.deepEqual(dialled, []);
  assert.equal(store.call(quote.id)!.code, 'HOLD_FAILED');
  assert.equal(store.call(quote.id)!.charge, '0');
});

test('exactly the seconds talked are collected, and the rest is free again', async () => {
  const { quote, pay, talk } = await begin();
  await pay(0);
  desk.answered(quote.id, Date.now());
  await talk(0, 12);
  desk.hangUp(quote.id);
  await flush();
  const row = store.call(quote.id)!;
  assert.deepEqual([row.state, row.seconds, row.charge, row.settle_hash], ['settled', 12, String(PRICE * 12n), 'collect-hash']);
  assert.deepEqual([pools.get(1)!.held, pools.get(1)!.paid], [0n, PRICE * 12n]);
});

test('when the company stops its line, the call ends within seconds and the rest goes back unasked', async () => {
  const { quote, pay, talk } = await begin();
  await pay(0);
  mock.timers.tick(2_000);
  desk.answered(quote.id, Date.now());
  await talk(0, 5);
  pools.get(1)!.stopped = seconds();
  await talk(5, 7);
  mock.timers.tick(100);
  await flush();
  const row = store.call(quote.id)!;
  assert.equal(row.code, 'LINE_STOPPED');
  // The phone rang for two of the seconds the clock counted, so talking up to the look is still covered.
  assert.ok(row.seconds! >= 5 && row.seconds! <= 7);
  assert.deepEqual(sent.map(({ fn }) => fn), ['start', 'collect', 'give_back']);
  assert.equal(row.state, 'settled');
});

test('seconds after the stop are never billed, even if the caller signed them', async () => {
  const { quote, pay, talk } = await begin();
  await pay(0);
  desk.answered(quote.id, Date.now());
  await talk(0, 1);
  pools.get(1)!.stopped = seconds();
  await talk(1, 4);
  await flush();
  const row = store.call(quote.id)!;
  assert.deepEqual([row.state, row.seconds, row.charge], ['settled', 1, String(PRICE)]);
  assert.equal(row.signature!.length, 128);
});

test('a call nobody answers costs nothing and frees the money at once', async () => {
  const { quote, pay } = await begin();
  await pay(0);
  desk.ended(quote.id, Date.now(), 'no_answer');
  await flush();
  assert.deepEqual(sent.map(({ fn }) => fn), ['start', 'release']);
  assert.deepEqual([pools.get(1)!.free, pools.get(1)!.held], [20_000_000n, 0n]);
  assert.equal(store.call(quote.id)!.charge, '0');
});

test('a collection that failed is tried again and paid once', async () => {
  const { quote, pay, talk } = await begin();
  await pay(0);
  desk.answered(quote.id, Date.now());
  await talk(0, 8);
  let failures = 1;
  refuse = (fn) => { if (fn === 'collect' && failures-- > 0) throw new ChainError('unconfirmed', 'late'); };
  desk.hangUp(quote.id);
  await flush();
  assert.equal(store.call(quote.id)!.state, 'ended');
  mock.timers.tick(2_100);
  await flush();
  assert.equal(store.call(quote.id)!.state, 'settled');
  assert.equal(pools.get(1)!.paid, PRICE * 8n);
});

test('after a restart the call is billed from what was kept', async () => {
  const { quote, pay, talk } = await begin();
  await pay(0);
  desk.answered(quote.id, Date.now());
  await talk(0, 10);
  const fresh = new Desk({ network: TESTNET } as Chain, store, async () => DOLLAR, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1, numberHashKey: 'test' }, collect);
  await fresh.recover();
  const row = store.call(quote.id)!;
  assert.deepEqual([row.state, row.code, row.seconds], ['settled', 'SERVICE_RESTARTED', 10]);
});

test('passes that are forged, stretched, spent or expired are refused before anything rings', async () => {
  const good = shown(newPass());
  await assert.rejects(desk.quoteFree({ ...good, seconds: 999 }, 'v'), refused('PASS_REFUSED'));
  await assert.rejects(desk.quoteFree(shown(invite(ref, Keypair.random(), { seconds: 180, expires: NOW + 60 })), 'v'), refused('PASS_REFUSED'));
  await assert.rejects(desk.quoteFree(shown(newPass({ expires: NOW })), 'v'), refused('PASS_EXPIRED'));
  passes.set(Buffer.from(Keypair.fromPublicKey(good.pass).rawPublicKey()).toString('hex'), { calls: 3, used: 170, started: null, aside: 0 });
  await assert.rejects(desk.quoteFree(good, 'v'), refused('PASS_USED_UP'));
});

test('one pass makes one call at a time', async () => {
  const invitation = newPass();
  const { pay } = await begin(invitation);
  await assert.rejects(desk.quoteFree(shown(invitation), 'v'), refused('PASS_IN_CALL'));
  await pay(0);
  await assert.rejects(desk.quoteFree(shown(invitation), 'v'), refused('PASS_IN_CALL'));
});

test('a pool is taken only if its calls would really pay us, at our price, on a line it may use', async () => {
  const quote = () => desk.quoteFree(shown(newPass()), 'v');
  const pool = pools.get(1)!;
  const good = { ...pool };
  for (const bad of [{ collector: company.publicKey() }, { price: 1n }, { line: 'wells-fargo' }, { line: 'nowhere' }]) {
    pools.set(1, { ...good, ...bad });
    await assert.rejects(quote(), refused('POOL_REFUSED'), JSON.stringify(Object.keys(bad)));
  }
  pools.set(1, { ...good, stopped: NOW });
  await assert.rejects(quote(), refused('POOL_CLOSED'));
  pools.set(1, { ...good, free: PRICE * 10n });
  await assert.rejects(quote(), refused('POOL_EMPTY'));
  pools.set(1, { ...good, free: PRICE * 40n });
  assert.equal((await quote()).maxSeconds, 40, 'a call is no longer than the money behind it');
  assert.equal(canSponsor('bank-of-america'), false);
});

test('our own lines get test money once, and more only when it runs low', async () => {
  const { ECHO } = await import('../src/lines.ts');
  pools.clear();
  await collect.stock([ECHO]);
  await collect.stock([ECHO]);
  assert.deepEqual(sent.map(({ fn }) => fn), ['open']);
  assert.deepEqual(collect.freeLines(), ['echo']);
  pools.get(1)!.free = 1_000n;
  await collect.stock([ECHO]);
  assert.deepEqual(sent.map(({ fn }) => fn), ['open', 'fund']);
  const pass = Keypair.random().publicKey();
  const made = collect.invite('echo', pass);
  assert.equal(made.pool, 1);
  assert.equal(made.seconds, ECHO.maxSeconds);
  assert.throws(() => collect.invite('jetblue', pass), refused('POOL_UNKNOWN'));
});

test('a pool opened at our first price keeps it, and one below that is refused', async () => {
  const good = { ...pools.get(1)! };
  assert.equal(good.price, 3_334n, 'two cents a minute, the first price');
  assert.equal((await desk.quoteFree(shown(newPass()), 'v')).ratePerSecond, '3334');
  pools.set(1, { ...good, price: 2_900n });
  await assert.rejects(desk.quoteFree(shown(newPass()), 'v'), refused('POOL_REFUSED'));
});

test('when our price has moved, our own line is closed and opened again at the new one, but never during a call', async () => {
  const { ECHO } = await import('../src/lines.ts');
  pools.clear();
  await collect.stock([ECHO]);
  const [first] = [...pools.keys()];
  pools.get(first!)!.price = 3_334n;
  pools.get(first!)!.held = 100n;
  await collect.stock([ECHO]);
  assert.deepEqual(sent.map(({ fn }) => fn), ['open'], 'a call is going on, so the line stays');
  pools.get(first!)!.held = 0n;
  await collect.stock([ECHO]);
  assert.deepEqual(sent.map(({ fn }) => fn), ['open', 'stop', 'open']);
  assert.equal(sent.at(-1)!.args[5], 5_000n);
  await collect.stock([ECHO]);
  assert.equal(sent.length, 3, 'and then left alone');
});

test('where money is real our own lines hold less of it, in XLM', async () => {
  const { ECHO } = await import('../src/lines.ts');
  const small = new Collect({ network: TESTNET, rpc: {}, send: async (operation: xdr.Operation) => {
    const body = operation.body as unknown as { invokeHostFunctionOp: { hostFunction: { invokeContract: xdr.InvokeContractArgs } } };
    const args = body.invokeHostFunctionOp.hostFunction.invokeContract.args.map((value) => scValToNative(value) as unknown);
    sent.push({ fn: 'open', args });
    return { hash: 'h', ledger: 1, returned: 9 };
  } } as unknown as Chain, new Store(':memory:'), {
    collectKey, sponsorKey, secret: 'test', price: async () => DOLLAR, accepts: () => true, ownToken: TESTNET.tokens.XLM, ownPool: 200_000n,
  });
  await small.stock([ECHO]);
  assert.equal(sent[0]!.args[1], TESTNET.tokens.XLM);
  assert.equal(sent[0]!.args[6], 2_000_000n, 'twenty cents, not fifty');
});

test('two companies opening a line at the same moment both get one', async () => {
  mock.timers.reset();
  let sends = 0;
  const beaten = (times: number) => async () => {
    if (++sends <= times) throw new ChainError('failed', 'trapped', 'ab'.repeat(32));
    return 'opened';
  };
  assert.equal(await againIfBeaten(beaten(2), 6, 1), 'opened');
  assert.equal(sends, 3);
  sends = 0;
  await assert.rejects(againIfBeaten(beaten(9), 6, 1), ChainError);
  assert.equal(sends, 6, 'it gives up in the end');
});

test('only a transaction Stellar undid is ever sent again', async () => {
  mock.timers.reset();
  for (const error of [new ChainError('refused', 'no'), new ChainError('failed', 'never taken'), new ChainError('unconfirmed', 'maybe', 'ab'.repeat(32)), new Error('else')]) {
    let sends = 0;
    await assert.rejects(againIfBeaten(async () => { sends++; throw error; }));
    assert.equal(sends, 1, error.message);
  }
});

test('money behind a company\'s own line is taken only from the account that proved the number', async () => {
  const { OwnLines } = await import('../src/own-lines.ts');
  let code = '';
  const ownLines = new OwnLines(store, { secret: 's', perDay: 3, realCallsPerHour: 0, realCallsOff: false, mark: (number) => number, ring: async (_id, _number, read) => { code = read; } });
  const { claim } = await ownLines.ask('+12125550142', company.publicKey(), 'v');
  const { line } = ownLines.confirm(claim, code);
  const chain = { network: TESTNET, rpc: { getContractData: async (_contract: string, key: xdr.ScVal) => entry(key) } } as unknown as Chain;
  const mine = new Collect(chain, store, { collectKey, sponsorKey, secret: 'test', price: async () => DOLLAR, accepts: () => true, ownLines });
  pools.get(1)!.line = line;
  assert.equal((await mine.accept(1)).line, line);
  assert.equal(mine.lineOf(line)!.number, '+12125550142');
  pools.get(1)!.sponsor = Keypair.random().publicKey();
  await assert.rejects(mine.accept(1), refused('POOL_REFUSED'));
});

/** Stellar takes the start, but the answer never reaches us. */
const loseAnswer = (invitation: Invitation) => {
  refuse = (fn) => {
    if (fn !== 'start') return;
    refuse = null;
    run('start', [1, Keypair.fromPublicKey(invitation.key.publicKey()).rawPublicKey(), 180, 0n, null, 180]);
    throw new Error('socket hang up');
  };
};

test("money set aside by a start we never heard back about is found and freed", async () => {
  const invitation = newPass();
  loseAnswer(invitation);
  const { quote, pay } = await begin(invitation);
  await pay(0);
  await flush();
  assert.deepEqual(dialled, []);
  assert.equal(store.call(quote.id)!.code, 'HOLD_FAILED');
  assert.deepEqual(sent.map(({ fn }) => fn), ['release']);
  assert.equal(pools.get(1)!.held, 0n);
});

test('a start that may still land is waited for, and its pass rests until then', async () => {
  const invitation = newPass();
  refuse = (fn) => { if (fn === 'start') throw new ChainError('unconfirmed', 'late', 'ab'.repeat(32)); };
  const { quote, pay } = await begin(invitation);
  await pay(0);
  await flush();
  assert.equal(store.call(quote.id)!.state, 'ended');
  await assert.rejects(desk.quoteFree(shown(invitation), 'v'), refused('PASS_IN_CALL'));
  // It lands after all.
  refuse = null;
  run('start', [1, Keypair.fromPublicKey(invitation.key.publicKey()).rawPublicKey(), 180, 0n, null, 180]);
  await desk.settleWaiting();
  assert.deepEqual([store.call(quote.id)!.state, pools.get(1)!.held], ['settled', 0n]);
});

test('a start that never lands stops being waited for once it no longer can', async () => {
  const invitation = newPass();
  refuse = (fn) => { if (fn === 'start') throw new ChainError('unconfirmed', 'late', 'ab'.repeat(32)); };
  const { quote, pay } = await begin(invitation);
  await pay(0);
  await flush();
  mock.timers.tick(91_000);
  await desk.settleWaiting();
  assert.equal(store.call(quote.id)!.state, 'settled');
  refuse = null;
  await desk.quoteFree(shown(invitation), 'v');
});

test('hanging up while the money is being set aside frees it', async () => {
  const { quote, pay } = await begin();
  refuse = (fn) => { if (fn === 'start') desk.hangUp(quote.id); };
  await pay(0);
  await flush();
  assert.deepEqual(dialled, []);
  assert.deepEqual([store.call(quote.id)!.state, pools.get(1)!.held], ['settled', 0n]);
});

test('a collection we never heard back about is billed as the ledger has it, on a pass used before', async () => {
  const invitation = newPass();
  const talkFor = async (length: number) => {
    const { quote, pay, talk } = await begin(invitation);
    await pay(0);
    desk.answered(quote.id, Date.now());
    await talk(0, length);
    return quote.id;
  };
  desk.hangUp(await talkFor(6));
  await flush();
  const second = await talkFor(9);
  refuse = (fn) => {
    if (fn !== 'collect') return;
    refuse = null;
    run('collect', [1, Keypair.fromPublicKey(invitation.key.publicKey()).rawPublicKey(), 9]);
    throw new ChainError('unconfirmed', 'late');
  };
  desk.hangUp(second);
  await flush();
  mock.timers.tick(2_100);
  await flush();
  const row = store.call(second)!;
  assert.deepEqual([row.state, row.seconds, row.charge], ['settled', 9, String(PRICE * 9n)]);
  assert.equal(pools.get(1)!.paid, PRICE * 15n, 'paid once');
});

/** A call whose first 30 seconds the company pays for, made by someone with a deposit of their own. */
async function beginShort(mayCarryOn = true) {
  store.addDeposit({ address: OWN, caller: 'C', token: TESTNET.tokens.USDC, payer_key: ownKey.publicKey(), opened_at: 0 });
  const invitation = newPass({ seconds: 30 });
  const quote = await desk.quoteFree(shown(invitation), 'visitor', mayCarryOn);
  const hex = (signed: { second: number; signature: Uint8Array }[]) => signed.map(({ second, signature }) => ({ second, signature: Buffer.from(signature).toString('hex') }));
  const free = new Payer({ networkPassphrase: TESTNET.passphrase, deposit: quote.deposit, settledBefore: 0n, deposited: BigInt(quote.deposited), ratePerSecond: PRICE, maxSeconds: quote.maxSeconds },
    (second) => signTalked(ref, quote.collect!.call, second, invitation.key));
  let mine: { id: string; payer: Payer } | null = null;
  const agree = async (key = ownKey) => {
    const next = await desk.carryOn(quote.id, OWN);
    mine = { id: next.id, payer: new Payer({ networkPassphrase: TESTNET.passphrase, deposit: OWN, settledBefore: BigInt(next.settledBefore), deposited: BigInt(next.deposited), ratePerSecond: BigInt(next.ratePerSecond), maxSeconds: next.maxSeconds }, key) };
    await desk.paid(quote.id, hex(mine.payer.signUpTo(0)), mine.id);
    return next;
  };
  const talk = async (from: number, to: number) => {
    for (let second = from + 1; second <= to; second++) {
      mock.timers.tick(1_000);
      await desk.paid(quote.id, hex(free.signUpTo(second)), quote.id);
      if (mine) await desk.paid(quote.id, hex(mine.payer.signUpTo(Math.max(0, second - 30))), mine.id);
      await flush();
    }
  };
  desk.begin(quote.id, (message) => told.push(message));
  await desk.paid(quote.id, hex(free.signUpTo(0)), quote.id);
  desk.answered(quote.id, Date.now());
  return { quote, agree, talk };
}

test('when the company\'s part ends the caller\'s own deposit pays, and the line never drops', async () => {
  const { quote, agree, talk } = await beginShort();
  await talk(0, 10);
  const next = await agree();
  await talk(10, 42);
  assert.deepEqual(hungUp, [], 'the phone company was never told to end anything');
  const first = store.call(quote.id)!;
  assert.deepEqual([first.state, first.code, first.seconds, first.settle_hash], ['settled', 'CARRIED_ON', 30, 'collect-hash']);
  desk.hangUp(quote.id);
  await flush();
  const second = store.call(next.id)!;
  assert.deepEqual([second.state, second.code, second.seconds, second.settle_hash], ['settled', 'YOU_HUNG_UP', 12, 'own-hash']);
  assert.equal(first.ended_at, second.answered_at, 'no second is between the parts, or in both');
  assert.deepEqual([pools.get(1)!.paid, own.settled], [PRICE * 30n, BigInt(next.ratePerSecond) * 12n]);
  assert.deepEqual([dialled, hungUp], [[quote.id], [quote.id]], 'the phone company saw one call');
  assert.deepEqual(told.filter(({ type }) => type === 'carried_on'), [{ type: 'carried_on', call: next.id }]);
  assert.deepEqual({ ...store.totalsSince(0) }, { calls: 1, seconds: 42, realCalls: 0 });
});

test('nobody\'s own money is used unless they agreed: the call ends with the free part', async () => {
  const { quote, agree, talk } = await beginShort();
  await talk(0, 5);
  await agree();
  desk.stayFree(quote.id);
  await talk(5, 31);
  assert.equal(store.call(quote.id)!.code, 'TIME_LIMIT');
  assert.equal(store.carriedOn(quote.id), undefined);
  assert.equal(own.settled, 0n);
});

test('hanging up during the free part leaves no second bill, and the deposit is free for the next call', async () => {
  const { quote, agree, talk } = await beginShort();
  await agree();
  await talk(0, 20);
  await assert.rejects(desk.quote({ deposit: OWN, line: 'echo' }, 'visitor'), refused('DEPOSIT_IN_CALL'));
  desk.hangUp(quote.id);
  await flush();
  assert.deepEqual([store.call(quote.id)!.seconds, store.carriedOn(quote.id), own.settled], [20, undefined, 0n]);
  await desk.quote({ deposit: OWN, line: 'echo' }, 'visitor');
});

test('naming somebody else\'s deposit neither holds it nor spends it', async () => {
  const { quote, agree, talk } = await beginShort();
  await agree(Keypair.random());
  await desk.quote({ deposit: OWN, line: 'echo' }, 'its owner');
  await talk(0, 31);
  assert.equal(store.call(quote.id)!.code, 'TIME_LIMIT');
  assert.equal(own.settled, 0n);
});

test('if the caller stops paying after the free part, the line drops and only paid seconds are billed', async () => {
  const { agree, talk } = await beginShort();
  const next = await agree();
  await talk(0, 33);
  mock.timers.tick(6_000);
  await flush();
  const row = store.call(next.id)!;
  assert.deepEqual([row.code, row.seconds], ['PAYMENT_STOPPED', 8]);
  assert.equal(hungUp.length, 1);
});

test('money being sent back before the free part ends is not waited for', async () => {
  const { agree, talk } = await beginShort();
  const next = await agree();
  await talk(0, 29);
  own.closesAt = 1;
  await talk(29, 31);
  assert.equal(store.call(next.id)!.code, 'DEPOSIT_CLOSING');
});

test('the phone company\'s own time limit leaves room for the second part, only if there can be one', async () => {
  await beginShort();
  assert.deepEqual(limits, [30 + 180]);
  beforeAgain();
  const { quote, agree } = await beginShort(false);
  assert.deepEqual(limits, [30]);
  await assert.rejects(agree(), refused('CANNOT_CARRY_ON'));
  desk.hangUp(quote.id);
});

test('after a restart in the second part, both bills are settled and the phone company is told', async () => {
  const { quote, agree, talk } = await beginShort();
  const next = await agree();
  desk.sides(quote.id, ['phone-side']);
  await talk(0, 40);
  const dropped: string[][] = [];
  const fresh = new Desk({ network: TESTNET, settle: async () => ({ hash: 'late-hash', ledger: 3 }) } as unknown as Chain, store, async () => DOLLAR, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1, numberHashKey: 'test' }, collect);
  const phone = { real: true, prepare: async () => ({ loginToken: null }), hangUp: async () => undefined, drop: async (sides: string[]) => { dropped.push(sides); } };
  fresh.usePhones({ echo: phone, real: phone });
  await fresh.recover();
  assert.deepEqual([store.call(quote.id)!.state, store.call(next.id)!.state, store.call(next.id)!.seconds], ['settled', 'settled', 10]);
  assert.deepEqual(dropped, [['phone-side']]);
});

test('a dropped connection comes back to the right part of the call', async () => {
  const { quote, agree, talk } = await beginShort();
  const next = await agree();
  await talk(0, 35);
  const { again } = told.find((message) => message.type === 'answered') as { again: string };
  const heard: ToBrowser[] = [];
  desk.begin(quote.id, (message) => heard.push(message), again);
  assert.deepEqual(heard, [{ type: 'answered', talkedMs: 35_000, again }, { type: 'carried_on', call: next.id }]);
  desk.hangUp(quote.id);
  await flush();
  heard.length = 0;
  desk.begin(quote.id, (message) => heard.push(message), again);
  await flush();
  assert.deepEqual(heard.map(({ type }) => type), ['carried_on', 'ended', 'settled']);
  assert.equal((heard[1] as { seconds: number }).seconds, 5);
});

/** A caller's own two dollars in our contract, as their browser opens and uses it. */
const mineRef = { ...ref, pool: 2 };
const MINE = poolAddress(CONTRACT, 2);
const caller = Keypair.random();
const openMine = async (free = 20_000_000n) => {
  pools.set(2, { sponsor: caller.publicKey(), collector: collectKey.publicKey(), line: OWN_CALLS, price: PRICE, free, held: 0n, paid: 0n, stopped: null, passKey: ownKey });
  await desk.acceptDeposit(MINE);
};
const minePass = (key = ownKey) => ({ pool: 2, ...ownPass(mineRef, key, Date.now()) });
const inHex = (signed: { second: number; signature: Uint8Array }[]) => signed.map(({ second, signature }) => ({ second, signature: Buffer.from(signature).toString('hex') }));
const minePayer = (quote: Quote) => new Payer({
  networkPassphrase: TESTNET.passphrase, deposit: MINE, settledBefore: BigInt(quote.settledBefore), deposited: BigInt(quote.deposited), ratePerSecond: BigInt(quote.ratePerSecond), maxSeconds: quote.maxSeconds,
}, (second) => signTalked(mineRef, quote.collect!.call, second, ownKey));

async function ringMine() {
  const quote = await desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor');
  const payer = minePayer(quote);
  desk.begin(quote.id, (message) => told.push(message));
  await desk.paid(quote.id, inHex(payer.signUpTo(0)));
  await flush();
  desk.answered(quote.id, Date.now());
  const talk = async (from: number, to: number) => {
    for (let second = from + 1; second <= to; second++) { mock.timers.tick(1_000); await desk.paid(quote.id, inHex(payer.signUpTo(second))); await flush(); }
  };
  return { quote, talk };
}

test('a caller\'s own dollars in our contract pay for call after call, each by its own number', async () => {
  await openMine();
  for (const [call, length] of [[1, 12], [2, 7]] as const) {
    const { quote, talk } = await ringMine();
    assert.deepEqual([quote.collect!.call, quote.collect!.own, quote.ratePerSecond], [call, true, String(PRICE)]);
    assert.equal(pools.get(2)!.held, PRICE * 180n, 'the most it can cost is set aside before the phone rings');
    await talk(0, length);
    desk.hangUp(quote.id);
    await flush();
    const row = store.call(quote.id)!;
    assert.deepEqual([row.state, row.seconds, row.charge, row.settle_hash], ['settled', length, String(PRICE * BigInt(length)), 'collect-hash']);
  }
  assert.deepEqual([pools.get(2)!.paid, pools.get(2)!.held, pools.get(1)!.paid], [PRICE * 19n, 0n, 0n]);
});

test('only the deposit\'s own key can call on it, and it is never taken for a company\'s line', async () => {
  await openMine();
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo', shown: minePass(Keypair.random()) }, 'visitor'), refused('DEPOSIT_REFUSED'));
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo' }, 'visitor'), refused('DEPOSIT_REFUSED'));
  await assert.rejects(desk.quoteFree(minePass(), 'visitor'), refused('POOL_REFUSED'));
  await assert.rejects(desk.acceptDeposit(poolAddress(CONTRACT, 1)), refused('DEPOSIT_REFUSED'));
  await assert.rejects(desk.acceptDeposit(poolAddress(OWN, 2)), refused('DEPOSIT_UNKNOWN'));
});

test('one call at a time on a deposit, and an older price cannot start the next one', async () => {
  await openMine();
  const old = await desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor');
  const { quote, talk } = await ringMine();
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor'), refused('DEPOSIT_IN_CALL'));
  assert.throws(() => desk.begin(old.id, () => undefined), refused('DEPOSIT_IN_CALL'));
  await talk(0, 6);
  desk.hangUp(quote.id);
  await flush();
  assert.throws(() => desk.begin(old.id, () => undefined), refused('QUOTE_GONE'));
});

test('a deposit too small for a minute is refused, and one that runs out says so', async () => {
  await openMine(PRICE * 59n);
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor'), refused('DEPOSIT_LOW'));
  pools.get(2)!.free = PRICE * 70n;
  const { quote, talk } = await ringMine();
  await talk(0, 70);
  assert.deepEqual([store.call(quote.id)!.code, store.call(quote.id)!.seconds, pools.get(2)!.free], ['DEPOSIT_EMPTY', 70, 0n]);
});

test('a caller who takes the money back mid-call pays only up to that moment, and gets the rest unasked', async () => {
  await openMine();
  const { quote, talk } = await ringMine();
  await talk(0, 4);
  pools.get(2)!.stopped = seconds();
  await talk(4, 8);
  const row = store.call(quote.id)!;
  assert.deepEqual([row.code, row.state, row.seconds], ['DEPOSIT_CLOSING', 'settled', 4]);
  assert.deepEqual(sent.map(({ fn }) => fn), ['start', 'collect', 'give_back']);
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor'), refused('DEPOSIT_CLOSING'));
});

test('with our service switched off for it, a deposit starts no call', async () => {
  await openMine();
  desk.vanish(MINE);
  await assert.rejects(desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor'), refused('SERVICE_GONE'));
  await assert.rejects(desk.close(MINE, new Uint8Array(64)), refused('BAD_REQUEST'));
});

/** A free call that a deposit in our own contract takes over. */
async function beginIntoMine() {
  await openMine();
  const call = await beginShort();
  let mine: { id: string; payer: Payer } | null = null;
  const agree = async () => {
    const next = await desk.carryOn(call.quote.id, MINE, minePass());
    mine = { id: next.id, payer: minePayer(next) };
    await desk.paid(call.quote.id, inHex(mine.payer.signUpTo(0)), mine.id);
    await flush();
    return next;
  };
  const talk = async (from: number, to: number) => {
    for (let second = from; second < to; second++) {
      await call.talk(second, second + 1);
      if (mine) await desk.paid(call.quote.id, inHex(mine.payer.signUpTo(Math.max(0, second + 1 - 30))), mine.id);
      await flush();
    }
  };
  return { quote: call.quote, agree, talk };
}

test('one contract, two payers: the caller\'s money is set aside before the company\'s part ends', async () => {
  const { quote, agree, talk } = await beginIntoMine();
  await talk(0, 10);
  const next = await agree();
  assert.equal(pools.get(2)!.held, PRICE * 180n);
  assert.equal(pools.get(2)!.paid, 0n);
  await talk(10, 42);
  assert.deepEqual(hungUp, []);
  desk.hangUp(quote.id);
  await flush();
  const [first, second] = [store.call(quote.id)!, store.call(next.id)!];
  assert.deepEqual([first.code, first.seconds, second.code, second.seconds, second.state], ['CARRIED_ON', 30, 'YOU_HUNG_UP', 12, 'settled']);
  assert.equal(first.ended_at, second.answered_at);
  assert.deepEqual([pools.get(1)!.paid, pools.get(2)!.paid, pools.get(2)!.held], [PRICE * 30n, PRICE * 12n, 0n]);
  assert.deepEqual([dialled, hungUp], [[quote.id], [quote.id]], 'the phone company saw one call');
  assert.deepEqual({ ...store.totalsSince(0) }, { calls: 1, seconds: 42, realCalls: 0 });
});

test('if the call ends in the free part, what the caller had set aside is free again and no bill is left', async () => {
  for (const stop of [(id: string) => desk.hangUp(id), (id: string) => desk.stayFree(id)]) {
    beforeAgain();
    const { quote, agree, talk } = await beginIntoMine();
    const next = await agree();
    await talk(0, 5);
    stop(quote.id);
    await flush();
    assert.deepEqual([pools.get(2)!.held, pools.get(2)!.paid, store.call(next.id)], [0n, 0n, undefined]);
    await desk.quote({ deposit: MINE, line: 'echo', shown: minePass() }, 'visitor');
    desk.hangUp(quote.id);
  }
});

test('if the caller\'s money cannot be set aside, the free part still runs to its end', async () => {
  const { quote, agree, talk } = await beginIntoMine();
  refuse = (fn) => { if (fn === 'start') throw new ChainError('refused', 'no'); };
  const next = await agree();
  assert.ok(told.some(({ type }) => type === 'cannot_carry_on'));
  await talk(0, 31);
  assert.deepEqual([store.call(quote.id)!.code, store.call(quote.id)!.seconds, store.call(next.id)], ['TIME_LIMIT', 30, undefined]);
});

test('with too few free seconds left to set money aside, the caller is told so', async () => {
  const { agree, talk } = await beginIntoMine();
  await talk(0, 22);
  await assert.rejects(agree(), refused('TOO_LATE_TO_CARRY_ON'));
});

test('a restart before the caller\'s part begins frees what was set aside for it', async () => {
  const { quote, agree, talk } = await beginIntoMine();
  const next = await agree();
  await talk(0, 12);
  const phone = { real: false, prepare: async () => ({ loginToken: null }), hangUp: async () => undefined };
  const fresh = new Desk({ network: TESTNET } as unknown as Chain, store, async () => DOLLAR, { collectKey, dailyBudgetCents: 100, realCallsOff: false, realLines: 1, numberHashKey: 'test' }, collect);
  fresh.usePhones({ echo: phone, real: phone });
  await fresh.recover();
  await flush();
  assert.deepEqual([store.call(quote.id)!.state, store.call(next.id), pools.get(2)!.held, pools.get(2)!.paid], ['settled', undefined, 0n, 0n]);
});
