import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readCalls, tally } from '../../../scripts/calls.ts';

const file = new URL('../../../evidence/calls.json', import.meta.url).pathname;

test('the tally counts exact, near and far calls apart, and only charges the phone company really signed', () => {
  const [signed] = readCalls(file).filter(({ bill }) => bill.carrier?.notice);
  const { bill } = signed!;
  const off = (by: number, notice = bill.carrier!.notice!) => ({ ...signed!, bill: { ...bill, carrier: { ...bill.carrier!, seconds: bill.seconds! + by, notice } } });
  const changed = { ...bill.carrier!.notice!, body: bill.carrier!.notice!.body.replace('call.cost', 'call.cos') };
  assert.deepEqual(tally([off(0), off(1), off(-1), off(2, changed)]), { calls: 4, exact: 1, oneApart: 2, further: 1, signed: 3 });
  assert.equal(tally([{ ...signed!, bill: { ...bill, carrier: null } }]).further, 1, 'a call with no record is never counted as a match');
});

test('the published calls hold no phone number, and hide whom a caller rang', () => {
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /\+\d{8,}|sip:|"(line|from|to|visitor)"/);
  for (const { bill } of readCalls(file)) if (bill.id === '') assert.equal(bill.carrier?.notice, null);
});
