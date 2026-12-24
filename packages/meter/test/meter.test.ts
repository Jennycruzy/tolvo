import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { Meter, Payer, formatAmount, parseAmount, perSecond, totalMessage, verifyTotal } from '../src/index.ts';

const networkPassphrase = 'Test SDF Network ; September 2015';
const deposit = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const key = Keypair.random();
const base = { networkPassphrase, deposit, settledBefore: 0n, deposited: 1_000_000n, ratePerSecond: 334n, maxSeconds: 180 };
const pair = (over: Partial<typeof base> = {}) => {
  const terms = { ...base, ...over };
  return { payer: new Payer(terms, key), meter: new Meter({ ...terms, payerKey: key.publicKey() }) };
};

/** Small repeatable random source, so a failing run can be replayed from its seed. */
function randomFrom(seed: number) {
  let s = seed;
  return (below: number) => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s % below;
  };
}

test('amounts survive a round trip and refuse what they cannot hold', () => {
  for (const text of ['0', '2', '0.0000001', '12.345']) assert.equal(formatAmount(parseAmount(text)), text);
  for (const text of ['', '-1', '1.', '1e3', '0.00000001', 'abc']) assert.throws(() => parseAmount(text));
});

test('two cents a minute is rounded up per second', () => {
  assert.equal(perSecond(parseAmount('0.02')), 3334n);
});

test('signed message is the 192 bytes the contract checks', () => {
  assert.equal(totalMessage(base, 77n).length, 192);
});

test('a signature only works for its own total, deposit and network', () => {
  const [first] = pair().payer.signUpTo(0, 1);
  assert.ok(first);
  const ok = (ref: typeof base, total: bigint) => verifyTotal(ref, total, first.signature, key.publicKey());
  assert.equal(ok(base, first.total), true);
  assert.equal(ok(base, first.total + 1n), false);
  assert.equal(ok({ ...base, networkPassphrase: 'Public Global Stellar Network ; September 2015' }, first.total), false);
  assert.equal(ok({ ...base, deposit: 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ' }, first.total), false);
  assert.equal(verifyTotal(base, first.total, first.signature, Keypair.random().publicKey()), false);
});

test('bills the exact second, not the furthest one signed', () => {
  const { payer, meter } = pair({ settledBefore: 5_000n });
  for (const s of payer.signUpTo(10)) assert.equal(meter.accept(s.second, s.total, s.signature), null);
  meter.answered(1_000);
  const bill = meter.finish(1_000 + 9_400);
  assert.equal(meter.paidThrough, 15);
  assert.equal(bill.seconds, 10);
  assert.equal(bill.charge, 3_340n);
  assert.equal(bill.total, 8_340n);
  assert.ok(verifyTotal(base, bill.total, bill.signature!, key.publicKey()));
});

test('an unanswered call costs nothing', () => {
  const { payer, meter } = pair();
  for (const s of payer.signUpTo(0)) meter.accept(s.second, s.total, s.signature);
  assert.deepEqual(meter.finish(99_999), { seconds: 0, total: 0n, charge: 0n, signature: null });
});

test('refuses skipped, altered, forged, late and unaffordable seconds', () => {
  const { payer, meter } = pair({ deposited: 334n * 4n });
  const seconds = payer.signUpTo(0);
  assert.equal(seconds.length, 4, 'payer never signs past the deposit');
  const [one, two] = seconds as [(typeof seconds)[0], (typeof seconds)[0]];
  assert.equal(meter.accept(two.second, two.total, two.signature), 'not_next');
  assert.equal(meter.accept(one.second, one.total + 1n, one.signature), 'wrong_amount');
  assert.equal(meter.accept(one.second, one.total, two.signature), 'bad_signature');
  assert.equal(meter.accept(one.second, one.total, new Uint8Array(3)), 'bad_signature');
  for (const s of seconds) assert.equal(meter.accept(s.second, s.total, s.signature), null);
  assert.equal(meter.accept(one.second, one.total, one.signature), null, 'a repeat is harmless');
  assert.equal(meter.paidThrough, 4);
  assert.equal(meter.accept(5, 334n * 5n, one.signature), 'over_deposit');
  meter.finish(0);
  assert.equal(meter.accept(5, 334n * 5n, one.signature), 'finished');
});

test('stopping payment fixes the moment the line must drop', () => {
  const { payer, meter } = pair();
  meter.answered(0);
  for (const s of payer.signUpTo(20)) meter.accept(s.second, s.total, s.signature);
  payer.stop();
  assert.deepEqual(payer.signUpTo(60), []);
  assert.equal(meter.cutOffAt(), 25_000);
});

test('talked never passes paid, and the charge is always rate times seconds', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const random = randomFrom(seed);
    const settledBefore = BigInt(random(50_000));
    const ratePerSecond = BigInt(1 + random(5_000));
    const { payer, meter } = pair({
      settledBefore,
      ratePerSecond,
      deposited: settledBefore + ratePerSecond * BigInt(random(40)),
      maxSeconds: 1 + random(60),
    });
    const waiting = payer.signUpTo(0);
    let now = 0;
    const answeredAt = random(5_000);
    let ended = 40_000 + random(5_000);
    for (; now < ended; now += 1 + random(700)) {
      if (now >= answeredAt) meter.answered(answeredAt);
      if (random(4) > 0) waiting.push(...payer.signUpTo((now - answeredAt) / 1000));
      if (random(60) === 0) payer.stop();
      // Deliver, delay, repeat, swap or lose messages.
      for (let n = random(3); n > 0 && waiting.length; n--) {
        const i = random(waiting.length);
        const s = waiting[i]!;
        const refused = meter.accept(s.second, s.total, s.signature);
        if (refused === null && random(3) > 0) waiting.splice(i, 1);
        if (random(200) === 0) waiting.splice(random(waiting.length || 1), 1);
      }
      const cut = meter.cutOffAt();
      if (cut !== null && now >= cut) {
        ended = Math.min(ended, Math.max(cut, answeredAt));
        break;
      }
    }
    const bill = meter.finish(ended);
    const label = `seed ${seed}`;
    assert.ok(bill.seconds <= meter.paidThrough, label);
    assert.equal(bill.charge, ratePerSecond * BigInt(bill.seconds), label);
    assert.ok(bill.total <= meter.terms.deposited || bill.seconds === 0, label);
    if (bill.seconds > 0) assert.ok(verifyTotal(meter.terms, bill.total, bill.signature!, key.publicKey()), label);
  }
});
