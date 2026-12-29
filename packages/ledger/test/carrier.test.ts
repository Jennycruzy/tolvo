import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import { judgeCarrier, readNotice, type Bill, type SignedNotice } from '../src/index.ts';

const company = Keypair.random();
const KEY = Buffer.from(company.rawPublicKey()).toString('base64');
const ID = 'c'.repeat(24);

function notice(more: object = {}, type = 'call.cost', signer = company, id = ID): SignedNotice {
  const payload = { billed_duration_secs: 60, total_cost: '0.0070', client_state: btoa(`phone:${id}`), ...more };
  const body = JSON.stringify({ data: { event_type: type, payload } });
  return { body, timestamp: '1798000000', signature: Buffer.from(signer.sign(Buffer.from(`1798000000|${body}`))).toString('base64') };
}
const bill = (signed: SignedNotice | null | undefined, seconds = 14): Bill => ({
  id: ID, deposit: '', state: 'settled', seconds, ratePerSecond: '1', settledBefore: '0', total: null, charge: null, signature: null, settleHash: null,
  carrier: { seconds, billedSeconds: 60, cost: '0.0070', notice: signed },
});
const signedResult = (one: Bill) => judgeCarrier(one, KEY).find((finding) => finding.what.includes('signed'))?.result;

test("the phone company's own signed charge backs the bill", () => {
  assert.deepEqual(readNotice(notice(), KEY), { callId: ID, billedSeconds: 60, cost: '0.0070' });
  assert.deepEqual(judgeCarrier(bill(notice()), KEY).map(({ result }) => result), ['yes', 'yes']);
});

test('a changed, borrowed or home-made charge is refused', () => {
  const real = notice();
  assert.equal(signedResult(bill({ ...real, body: real.body.replace('60', '61') })), 'no', 'changed text');
  assert.equal(signedResult(bill({ ...real, timestamp: '1798000001' })), 'no', 'changed time');
  assert.equal(signedResult(bill(notice({}, 'call.cost', Keypair.random()))), 'no', 'signed by someone else');
  assert.equal(signedResult(bill(notice({}, 'call.cost', company, 'd'.repeat(24)))), 'no', 'for another call');
  assert.equal(signedResult(bill(notice({ client_state: null }))), 'no', 'for no call');
  assert.equal(signedResult(bill(notice({}, 'call.answered'))), 'no', 'another kind of message');
  assert.equal(signedResult(bill({ body: '', timestamp: '', signature: '%' })), 'no', 'nonsense');
});

test('our seconds must fit inside the minutes the phone company charged for', () => {
  assert.equal(signedResult(bill(notice(), 60)), 'yes');
  assert.equal(signedResult(bill(notice(), 62)), 'no', 'longer than they charged us for');
  assert.equal(signedResult(bill(notice({ billed_duration_secs: 180 }), 100)), 'no', 'they charged for far more');
  assert.equal(signedResult(bill(notice({ billed_duration_secs: 180 }), 125)), 'yes');
});

test('a bill without a signed charge still shows our copy, and claims nothing more', () => {
  assert.equal(judgeCarrier(bill(null), KEY).length, 1);
  assert.equal(judgeCarrier(bill(undefined), KEY).length, 1);
  assert.deepEqual(judgeCarrier({ ...bill(null), carrier: null }, KEY), []);
});

test('one phone call in two parts is held against the phone company\'s record as a whole', () => {
  const part = (seconds: number, more: Partial<Bill>) => ({ id: 'own', seconds, carrier: { seconds: 42, billedSeconds: 60, cost: '0.01' }, ...more }) as Bill;
  const first = part(30, { id: 'first', carrier: null });
  assert.equal(judgeCarrier(part(12, { first }))[0]!.result, 'yes');
  assert.match(judgeCarrier(part(12, { first }))[0]!.detail, /42 \(30 paid by the company and 12 by you\), theirs 42/);
  assert.equal(judgeCarrier(part(30, { after: { seconds: 12 } }))[0]!.result, 'yes');
  assert.equal(judgeCarrier(part(20, { first }))[0]!.result, 'no', 'a second billed twice shows');
});
