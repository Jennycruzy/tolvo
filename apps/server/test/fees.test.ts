import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Address, Contract, Keypair, Operation, nativeToScVal, type xdr } from '@stellar/stellar-sdk';
import { NotSponsored, readSponsored, type FeeRules } from '../src/fees.ts';
import { TESTNET } from '../src/network.ts';

const caller = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const known = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
const recipient = Keypair.random().publicKey();
const rules: FeeRules = {
  network: TESTNET,
  recipient,
  maxDeposit: (token) => (token === TESTNET.tokens.XLM ? 500n : null),
  knownDeposit: (address) => address === known,
};
const func = (operation: xdr.Operation) => {
  const { body } = operation;
  assert.ok(body.type === 'invokeHostFunction');
  return body.invokeHostFunctionOp.hostFunction;
};
const open = (over: { code?: string; to?: string; amount?: bigint; wait?: number; token?: string } = {}) =>
  func(Operation.createCustomContract({
    address: new Address(caller),
    wasmHash: Buffer.from(over.code ?? TESTNET.depositCode, 'hex'),
    salt: Buffer.alloc(32),
    constructorArgs: [
      new Address(over.token ?? TESTNET.tokens.XLM).toScVal(),
      new Address(caller).toScVal(),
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
  for (const fn of ['top_up', 'close_start', 'refund']) {
    assert.deepEqual(readSponsored(func(new Contract(known).call(fn)), rules), { kind: 'use_deposit', deposit: known, fn });
    assert.throws(() => readSponsored(func(new Contract(caller).call(fn)), rules), NotSponsored);
  }
  for (const fn of ['settle', 'close', 'transfer', 'anything']) {
    assert.throws(() => readSponsored(func(new Contract(known).call(fn)), rules), NotSponsored, fn);
  }
  assert.throws(() => readSponsored(func(new Contract(TESTNET.tokens.XLM).call('transfer')), rules), NotSponsored);
});
