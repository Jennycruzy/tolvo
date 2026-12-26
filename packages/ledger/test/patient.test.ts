import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNodeRefusal, patiently } from '../src/patient.ts';

const refusal = { code: -32603, message: 'internal error' };

test('a node that refuses twice is asked a third time', async () => {
  let asked = 0;
  const answer = await patiently(async () => {
    asked += 1;
    if (asked < 3) throw refusal;
    return 'ledger 7';
  }, [0, 0, 0]);
  assert.equal(answer, 'ledger 7');
  assert.equal(asked, 3);
});

test('a node that never answers gives its own error back, after a fixed number of tries', async () => {
  let asked = 0;
  await assert.rejects(patiently(async () => { asked += 1; throw refusal; }, [0, 0]), (error) => error === refusal);
  assert.equal(asked, 3);
});

test("a node's bare refusal is told apart from an ordinary error", () => {
  assert.equal(isNodeRefusal(refusal), true);
  assert.equal(isNodeRefusal(new Error('The network refused that request.')), false);
  assert.equal(isNodeRefusal(null), false);
  assert.equal(isNodeRefusal('text'), false);
});
