import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Refusal } from '../src/codes.ts';
import { FIRST_PRICE_PER_MINUTE, OUR_COST_PER_MINUTE, PRICE_PER_MINUTE, readNumber } from '../src/numbers.ts';

const refusal = (typed: string) => {
  try {
    readNumber(typed);
    return null;
  } catch (error) {
    return (error as Refusal).code;
  }
};

test('reads US and Canadian numbers however they are typed', () => {
  assert.equal(readNumber('+1 (303) 499-7111').number, '+13034997111');
  assert.equal(readNumber('+1 303.499.7111').country, 'US');
  assert.equal(readNumber('+1 613 745 1576').country, 'CA');
});

test('reads Australian, New Zealand and German numbers, and rings no toll or mobile-premium numbers there', () => {
  assert.equal(readNumber('+61 2 9999 3283').country, 'AU');
  assert.equal(readNumber('+64 4 470 3142').country, 'NZ');
  assert.equal(readNumber('+49 69 910 10000').country, 'DE');
  for (const typed of ['+61 1900 123 456', '+64 900 12345', '+49 900 1234567']) assert.notEqual(refusal(typed), null, typed);
});

test('a country is open only while a minute there costs us less than we charge', () => {
  for (const [country, cost] of Object.entries(OUR_COST_PER_MINUTE)) assert.ok(cost < Number(PRICE_PER_MINUTE), country);
  assert.ok(FIRST_PRICE_PER_MINUTE < PRICE_PER_MINUTE);
});

test('never dials emergency services, in any shape', () => {
  for (const typed of ['911', '9-1-1', '112', '999', '+1 911', '988', '+44 999']) {
    assert.equal(refusal(typed), 'BLOCKED_EMERGENCY', typed);
  }
});

test('blocks premium, shared-cost and satellite numbers', () => {
  for (const typed of ['+1 900 555 0123', '+44 909 879 0123', '+881 612 345 678', '+882 13 300 655', '+979 123 456 789']) {
    assert.equal(refusal(typed), 'BLOCKED_NUMBER_TYPE', typed);
  }
});

test('explains closed countries and unreadable numbers', () => {
  assert.equal(refusal('+44 20 7946 0958'), 'COUNTRY_CLOSED');
  // Caribbean countries share +1 with the US and are expensive to ring.
  assert.equal(refusal('+1 876 922 1234'), 'COUNTRY_CLOSED');
  for (const typed of ['', 'hello', '303 499 7111', '+1 303', '+1 303 499 71112345']) assert.equal(refusal(typed), 'BAD_NUMBER', typed);
});
