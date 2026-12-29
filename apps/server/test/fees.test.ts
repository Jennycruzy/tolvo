import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Address, Contract, Keypair, Operation, nativeToScVal, type xdr } from '@stellar/stellar-sdk';
import { OWN_CALLS } from '@tolvo/collect';
import { NotSponsored, readSponsored, type FeeRules } from '../src/fees.ts';
import { TESTNET } from '../src/network.ts';

const caller = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const known = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
const recipient = Keypair.random().publicKey();
const feePayer = Keypair.random().publicKey();
const rules: FeeRules = {
  network: TESTNET,
  recipient,
  ours: [feePayer, recipient],
  maxDeposit: (token) => (token === TESTNET.tokens.XLM ? 500n : null),
  knownDeposit: (address) => address === known,
  knownCaller: (address) => address === caller,
  leastPrice: (token) => (token === TESTNET.tokens.XLM ? 3_000n : null),
  poolLine: (line) => line === 'echo',
  knownPool: (pool) => pool === 1,
};
const func = (operation: xdr.Operation) => {
  const { body } = operation;
  assert.ok(body.type === 'invokeHostFunction');
  return body.invokeHostFunctionOp.hostFunction;
};
const open = (over: { code?: string; to?: string; amount?: bigint; wait?: number; token?: string; from?: string } = {}) =>
  func(Operation.createCustomContract({
    address: new Address(caller),
    wasmHash: Buffer.from(over.code ?? TESTNET.depositCode, 'hex'),
    salt: Buffer.alloc(32),
    constructorArgs: [
      new Address(over.token ?? TESTNET.tokens.XLM).toScVal(),
      new Address(over.from ?? caller).toScVal(),
      nativeToScVal(Keypair.random().rawPublicKey(), { type: 'bytes' }),
      new Address(over.to ?? recipient).toScVal(),
      nativeToScVal(over.amount ?? 500n, { type: 'i128' }),
      nativeToScVal(over.wait ?? TESTNET.refundWait, { type: 'u32' }),
    ],
  }));

test('pays for opening a deposit that is set up our way', () => {
  assert.deepEqual(readSponsored(open(), rules), { kind: 'open_deposit', token: TESTNET.tokens.XLM, caller, amount: 500n });
});

test('refuses any deposit setting we did not choose', () => {
  for (const bad of [
    { to: Keypair.random().publicKey() }, { amount: 501n }, { amount: 0n }, { wait: 0 }, { wait: 13 }, { token: known }, { code: '11'.repeat(32) },
  ]) {
    assert.throws(() => readSponsored(open(bad), rules), NotSponsored, JSON.stringify(bad, (_, v) => (typeof v === 'bigint' ? String(v) : v)));
  }
});

test('pays only for the caller\'s own three requests on deposits we know', () => {
  const add = (amount: bigint) => func(new Contract(known).call('top_up', nativeToScVal(amount, { type: 'i128' })));
  assert.deepEqual(readSponsored(add(25n), rules), { kind: 'top_up', deposit: known, amount: 25n });
  for (const bad of [add(0n), add(-1n), func(new Contract(known).call('top_up'))]) assert.throws(() => readSponsored(bad, rules), NotSponsored);
  for (const fn of ['close_start', 'refund']) {
    assert.deepEqual(readSponsored(func(new Contract(known).call(fn)), rules), { kind: 'use_deposit', deposit: known, fn });
    assert.throws(() => readSponsored(func(new Contract(caller).call(fn)), rules), NotSponsored);
  }
  for (const fn of ['settle', 'close', 'transfer', 'anything']) {
    assert.throws(() => readSponsored(func(new Contract(known).call(fn)), rules), NotSponsored, fn);
  }
  assert.throws(() => readSponsored(func(new Contract(TESTNET.tokens.XLM).call('transfer')), rules), NotSponsored);
});

test('a company may put money behind a line and stop it, on our terms only', () => {
  const contract = new Contract(TESTNET.collect!.contract);
  const key = Keypair.random();
  const invoke = (operation: xdr.Operation) => (operation.body as unknown as { invokeHostFunctionOp: { hostFunction: xdr.HostFunction } }).invokeHostFunctionOp.hostFunction;
  const open = (change: Partial<{ token: string; to: string; line: string; price: bigint; amount: bigint }> = {}) => {
    const { token, to, line, price, amount } = { token: TESTNET.tokens.XLM, to: rules.recipient, line: 'echo', price: 3_334n, amount: 400n, ...change };
    return invoke(contract.call('open', new Address(key.publicKey()).toScVal(), new Address(token).toScVal(), new Address(to).toScVal(),
      nativeToScVal(key.rawPublicKey(), { type: 'bytes' }), nativeToScVal(line, { type: 'string' }), nativeToScVal(price, { type: 'i128' }), nativeToScVal(amount, { type: 'i128' })));
  };
  assert.equal(readSponsored(open(), rules).kind, 'open_pool');
  for (const bad of [{ to: key.publicKey() }, { line: 'jetblue' }, { price: 2_999n }, { amount: 0n }, { amount: 501n }]) {
    assert.throws(() => readSponsored(open(bad), rules), NotSponsored, Object.keys(bad)[0]);
  }
  assert.equal((readSponsored(open({ line: OWN_CALLS }), rules) as { own: boolean }).own, true, "a caller's own deposit");
  const add = (pool: number, from: string, amount: bigint) => readSponsored(invoke(contract.call('fund', nativeToScVal(pool, { type: 'u32' }), new Address(from).toScVal(), nativeToScVal(amount, { type: 'i128' }))), rules);
  assert.deepEqual(add(1, key.publicKey(), 5n), { kind: 'fund_pool', pool: 1, amount: 5n });
  for (const [pool, from, amount] of [[2, key.publicKey(), 5n], [1, recipient, 5n], [1, key.publicKey(), 0n]] as const) assert.throws(() => add(pool, from, amount), NotSponsored);
  const step = (fn: string, pool: number) => readSponsored(invoke(contract.call(fn, nativeToScVal(pool, { type: 'u32' }))), rules);
  assert.deepEqual(step('stop', 1), { kind: 'use_pool', pool: 1, fn: 'stop' });
  assert.throws(() => step('stop', 2), NotSponsored);
  assert.throws(() => step('give_back', 1), NotSponsored);
});

test("pays to send a caller's own money to their wallet, and nobody else's", () => {
  const send = (from: string, token = TESTNET.tokens.XLM, fn = 'transfer') => func(new Contract(token).call(
    fn, new Address(from).toScVal(), new Address(recipient).toScVal(), nativeToScVal(5n, { type: 'i128' }),
  ));
  assert.deepEqual(readSponsored(send(caller), rules), { kind: 'send_out', account: caller });
  assert.deepEqual(readSponsored(send(caller, TESTNET.tokens.USDC), rules), { kind: 'send_out', account: caller });
  assert.throws(() => readSponsored(send(known), rules), NotSponsored, 'an account we never made');
  assert.throws(() => readSponsored(send(caller, caller), rules), NotSponsored, 'a token we do not take');
  for (const fn of ['approve', 'burn', 'transfer_from']) assert.throws(() => readSponsored(send(caller, TESTNET.tokens.XLM, fn), rules), NotSponsored, fn);
});

test('no request may name one of our own accounts as the one who pays', () => {
  const contract = new Contract(TESTNET.collect!.contract);
  for (const mine of rules.ours) {
    const all = { ...rules, knownCaller: () => true };
    assert.throws(() => readSponsored(open({ from: mine }), all), NotSponsored, 'a deposit');
    assert.throws(() => readSponsored(func(new Contract(TESTNET.tokens.XLM).call('transfer', new Address(mine).toScVal(),
      new Address(caller).toScVal(), nativeToScVal(5n, { type: 'i128' }))), all), NotSponsored, 'a payment');
    assert.throws(() => readSponsored(func(contract.call('open', new Address(mine).toScVal(), new Address(TESTNET.tokens.XLM).toScVal(),
      new Address(recipient).toScVal(), nativeToScVal(Keypair.random().rawPublicKey(), { type: 'bytes' }), nativeToScVal('echo', { type: 'string' }),
      nativeToScVal(3_334n, { type: 'i128' }), nativeToScVal(400n, { type: 'i128' }))), all), NotSponsored, 'a line');
  }
});
