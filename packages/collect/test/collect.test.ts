import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Keypair, StrKey, hash } from '@stellar/stellar-sdk';
import {
  OWN_CALLS, fromLink, invite, judgeCollectBill, passMessage, poolAddress, readAddress, signTalked, talkedMessage, toLink, verifyPass, verifyTalked,
  type CollectBill, type CollectFacts, type PoolRef,
} from '../src/index.ts';

const contract = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const ref: PoolRef = { networkPassphrase: 'a test', contract, pool: 3 };
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

test('the browser signs the very bytes the contract checks', () => {
  // The contract's own test holds the same file. Its network id is 32 fives there, so it is put in place of ours.
  const pass = StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 6));
  const [forPass, forTalk] = readFileSync(new URL('../../../contracts/collect/messages.txt', import.meta.url), 'utf8').trim().split('\n');
  const onItsNetwork = (bytes: Uint8Array) => hex(bytes).replace(hex(hash(Buffer.from('a test'))), '05'.repeat(32));
  assert.equal(onItsNetwork(passMessage(ref, { pass, seconds: 90, expires: 1_800_000_000 })), forPass);
  assert.equal(onItsNetwork(talkedMessage(ref, pass, 2, 25)), forTalk);
});

test('a link carries a whole pass, and a broken one is not a pass', () => {
  const poolKey = Keypair.random();
  const made = invite(ref, poolKey, { seconds: 90, expires: 1_800_000_000 });
  const read = fromLink(`#${toLink(made)}`)!;
  assert.equal(read.key.publicKey(), made.key.publicKey());
  assert.ok(verifyPass(ref, { pass: read.key.publicKey(), seconds: read.seconds, expires: read.expires }, read.signature, poolKey.publicKey()));
  assert.equal(fromLink(''), null);
  assert.equal(fromLink(toLink(made).slice(0, -1)), null);
  assert.equal(fromLink(toLink(made).replace(/S[A-Z2-7]{55}/, `S${'A'.repeat(55)}`)), null);
});

test('a pass or a second signed for something else is refused', () => {
  const poolKey = Keypair.random();
  const { key, seconds, expires, signature } = invite(ref, poolKey, { seconds: 90, expires: 1_800_000_000 });
  const pass = key.publicKey();
  assert.equal(verifyPass(ref, { pass, seconds: 91, expires }, signature, poolKey.publicKey()), false);
  assert.equal(verifyPass({ ...ref, pool: 4 }, { pass, seconds, expires }, signature, poolKey.publicKey()), false);
  const talked = signTalked(ref, 2, 25, key);
  assert.equal(verifyTalked(ref, pass, 2, 25, talked), true);
  assert.equal(verifyTalked(ref, pass, 1, 25, talked), false, 'another call');
  assert.equal(verifyTalked(ref, pass, 2, 26, talked), false, 'another second');
  assert.equal(verifyTalked({ ...ref, networkPassphrase: 'other' }, pass, 2, 25, talked), false, 'another network');
});

const caller = Keypair.random();
const good = (): { bill: CollectBill; facts: CollectFacts } => ({
  bill: {
    id: 'x', deposit: `${contract}:3`, state: 'settled', seconds: 25, ratePerSecond: '3334', settledBefore: '0', total: '83350', charge: '83350',
    signature: hex(signTalked(ref, 2, 25, caller)), settleHash: 'ab'.repeat(32), carrier: { seconds: 25, billedSeconds: 60, cost: null },
    collect: { contract, pool: 3, pass: caller.publicKey(), call: 2, startHash: 'cd'.repeat(32) },
  },
  facts: {
    passphrase: 'a test', collectCode: 'c0de', code: 'c0de', clock: 40, pass: { calls: 2, used: 60, live: null },
    collected: { ledger: 9, toRecipient: 83_350n, currency: 'USDC' },
    pool: { sponsor: contract, token: contract, collector: caller.publicKey(), passKey: caller.publicKey(), line: 'echo', pricePerSecond: 3_334n, free: 1n, held: 0n, paid: 83_350n, stoppedAt: null },
  },
});
const said = ({ bill, facts }: ReturnType<typeof good>) => judgeCollectBill(bill, facts).filter((finding) => finding.result !== 'yes').map((finding) => finding.what);

test('an honest bill passes every check', () => {
  assert.deepEqual(said(good()), []);
  assert.equal(judgeCollectBill(good().bill, good().facts).length, 7);
});

test('a caller\'s own deposit is told from a company\'s money by the ledger, not by the bill', () => {
  const all = good();
  all.facts.pool!.line = OWN_CALLS;
  const findings = judgeCollectBill(all.bill, all.facts);
  assert.ok(findings.every((finding) => finding.result === 'yes'));
  assert.ok(findings.every(({ what, detail }) => !/company's pool|\bpass\b/.test(what + detail)), 'nothing speaks of a company');
  assert.deepEqual(readAddress(poolAddress(contract, 3)), { contract, pool: 3 });
  for (const bad of [contract, `${contract}:0`, `${contract}:3:4`, 'x:3']) assert.equal(readAddress(bad), null);
});

test('each way of overcharging fails its own check', () => {
  const change = (edit: (all: ReturnType<typeof good>) => void) => { const all = good(); edit(all); return said(all); };
  assert.deepEqual(change(({ facts }) => { facts.code = 'else'; }), ['The pool runs the public contract code']);
  assert.deepEqual(change(({ facts }) => { facts.clock = 24; }), ["Stellar's own clock allows that many seconds"]);
  assert.deepEqual(change(({ facts }) => { facts.collected!.toRecipient = 83_351n; }), ['The transaction moved exactly this amount']);
  assert.deepEqual(change(({ facts }) => { facts.pass.used = 10; }), ['Stellar counts these seconds on the pass']);
  assert.deepEqual(change(({ bill }) => { bill.charge = '90000'; }), ["The total is the pool's fixed price times the seconds", 'The transaction moved exactly this amount']);
  assert.ok(change(({ bill }) => { bill.seconds = 26; }).includes("The caller's browser signed exactly these seconds"));
  assert.ok(change(({ bill }) => { bill.signature = null; }).includes("The caller's browser signed exactly these seconds"));
  assert.deepEqual(change(({ bill }) => { bill.carrier!.seconds = 20; }), ["Our seconds match the phone company's"]);
  assert.deepEqual(change(({ facts }) => { facts.pool = null; }), ["The company's pool exists on Stellar"]);
});

test('what cannot be looked up is said to be unknown, not fine', () => {
  const all = good();
  all.facts.collected = undefined;
  all.facts.clock = null;
  assert.deepEqual(judgeCollectBill(all.bill, all.facts).filter(({ result }) => result === 'unknown').length, 2);
});

test('a call that was just collected is worth asking about again', () => {
  const all = good();
  assert.ok(!judgeCollectBill(all.bill, all.facts).some(({ soon }) => soon));
  all.facts.collected = null;
  assert.deepEqual(judgeCollectBill(all.bill, all.facts).filter(({ soon }) => soon).map(({ what }) => what), ['The transaction moved exactly this amount']);
});
