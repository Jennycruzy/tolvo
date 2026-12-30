import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHECKED_ON, LISTED, isListed } from '../src/directory.ts';
import { OUR_COST_PER_MINUTE, readNumber } from '../src/numbers.ts';

test('every listed line is a number we would really dial', () => {
  for (const line of LISTED) {
    const read = readNumber(line.number);
    assert.equal(read.number, line.number, line.name);
    assert.ok(read.country in OUR_COST_PER_MINUTE, `${line.name} is in ${read.country}`);
  }
});

test('every listed line names an official page, and none is listed twice', () => {
  const numbers = new Set<string>();
  for (const line of LISTED) {
    const page = new URL(line.source);
    assert.equal(page.protocol, 'https:', line.name);
    assert.equal(numbers.has(line.number), false, `${line.name} repeats a number`);
    numbers.add(line.number);
    assert.ok(line.name.length > 1 && line.lineFor.length > 5 && line.lineFor.length <= 80, line.name);
  }
  assert.ok(LISTED.length >= 50);
  assert.match(CHECKED_ON, /^\d{4}-\d{2}-\d{2}$/);
});

test('toll-free is marked from the number itself, not from memory', () => {
  for (const line of LISTED) {
    const tollFree = /^\+1(800|833|844|855|866|877|888)/.test(line.number);
    assert.equal(line.tollFree, tollFree, line.name);
  }
});

test('no page from a look-up site or an encyclopedia is used as a source', () => {
  for (const line of LISTED) {
    assert.doesNotMatch(new URL(line.source).hostname, /wikipedia|yelp|yellowpages|gethuman|contacthelp|facebook|reddit/, line.name);
  }
});

test('a listed number is recognised only in its full form', () => {
  assert.equal(isListed(LISTED[0]!.number), true);
  assert.equal(isListed('+13034997111'), false);
});
