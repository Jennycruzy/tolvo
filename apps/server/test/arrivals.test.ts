import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { Arrivals, readTransfer } from '../src/arrivals.ts';
import type { Chain } from '../src/chain.ts';
import { Store } from '../src/store.ts';

/** A real payment: 2 dollars from Arc's test network to a fingerprint account on Stellar, 26 December 2026. */
const REAL = '0x000000010000001a0000001bdf6c7c2022b5acd277a6bafbea6d6a5abe5d46f4e91860d74442e85587120b090000000000000000000000008fe6b999dc680ccfdd5bf7eb0974218be2542daada6f9ee0786c812344d82817ef19b648b4af120f8bd10bf658e6b99eacff24b83de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e000007d0000007d00000000100000000000000000000000036000000000000000000000000000000000000003de86ac50b47eaf2840fe23e48179551660fd1072fba6f445d4a6bd7af4ab93e00000000000000000000000000000000000000000000000000000000001e84800000000000000000000000008d9e84a52d0e29c06325f04fa94fbc56737fa3ce000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000003843434c504554324a59455a584b354f55344b564c434a46354441424e495a4c4852424332475a5644504d424f34444e344b4f503558415846';
const ACCOUNT = 'CCLPET2JYEZXK5OU4KVLCJF5DABNIZLHRBC2GZVDPMBO4DN4KOP5XAXF';
const PAID = `0x${'ab'.repeat(32)}`;

/** The real message with some bytes replaced. */
const changed = (at: number, hex: string) => `${REAL.slice(0, 2 + at * 2)}${hex}${REAL.slice(2 + at * 2 + hex.length)}`;

test('a real payment from Arc says how much it is and whose account it is for', () => {
  assert.deepEqual(readTransfer(REAL), { from: 26, to: 27, amount: 2_000_000n, account: ACCOUNT });
});

test('we finish only payments sent through Circle\'s forwarder to an account on Stellar', () => {
  assert.equal(readTransfer(changed(4, '00000000')), null, 'from a chain we do not offer');
  assert.equal(readTransfer(changed(8, '00000006')), null, 'to a chain that is not Stellar');
  assert.equal(readTransfer(changed(108, '00'.repeat(32))), null, 'anyone may finish it');
  assert.equal(readTransfer(changed(148 + 36, '11'.repeat(32))), null, 'minted to some other address');
  assert.equal(readTransfer(changed(148 + 228 + 32, '47')), null, 'the account name is damaged');
  assert.equal(readTransfer(REAL.slice(0, 600)), null, 'cut short');
  assert.equal(readTransfer('not a message'), null);
});

/** A chain that counts what it is asked to send, and says whether the payment was already delivered. */
function setUp(delivered: boolean) {
  const store = new Store(':memory:');
  store.addArrival(PAID, Date.now());
  let sent = 0;
  const chain = { view: async () => delivered, send: async () => { sent += 1; return { hash: 'f'.repeat(64), ledger: 1, returned: null }; } } as unknown as Chain;
  return { store, arrivals: new Arrivals(chain, store, Keypair.random()), sent: () => sent };
}

const answering = async (status: string, message: string, run: () => Promise<void>) => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => Response.json({ messages: [{ status, message, attestation: '0x00' }] })) as typeof fetch;
  try { await run(); } finally { globalThis.fetch = real; }
};

test('a payment is delivered once, however many times the browser asks', async () => {
  const { store, arrivals, sent } = setUp(false);
  await answering('complete', REAL, async () => {
    const [one, two] = await Promise.all([arrivals.check(PAID), arrivals.check(PAID)]);
    assert.deepEqual(one, { state: 'arrived', hash: 'f'.repeat(64), account: ACCOUNT, amount: '20000000' });
    assert.deepEqual(two, one);
    assert.deepEqual(await arrivals.check(PAID), one);
  });
  assert.equal(sent(), 1);
  assert.deepEqual(store.waitingArrivals(0), []);
});

test('nothing is sent before Circle has signed, and the payment is kept for later', async () => {
  const { store, arrivals, sent } = setUp(false);
  await answering('pending_confirmations', REAL, async () => assert.deepEqual(await arrivals.check(PAID), { state: 'waiting' }));
  assert.equal(sent(), 0);
  assert.deepEqual(store.waitingArrivals(0).map(({ paid }) => paid), [PAID]);
  await answering('complete', REAL, () => arrivals.finishWaiting());
  assert.equal(sent(), 1, 'finished after the visitor left');
});

test('a payment someone else already delivered counts as arrived', async () => {
  const { arrivals, sent } = setUp(true);
  await answering('complete', REAL, async () => assert.equal((await arrivals.check(PAID)).state, 'arrived'));
  assert.equal(sent(), 0);
});

test('a payment addressed elsewhere is refused and forgotten', async () => {
  const { store, arrivals, sent } = setUp(false);
  await answering('complete', changed(8, '00000006'), () => assert.rejects(arrivals.check(PAID), /not addressed/));
  assert.equal(sent(), 0);
  assert.equal(store.arrival(PAID), undefined);
});
