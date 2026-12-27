import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { Account, Keypair, Operation } from '@stellar/stellar-sdk';
import { Chain } from '../src/chain.ts';
import { TESTNET } from '../src/network.ts';

const payer = Keypair.random();
const operation = Operation.bumpSequence({ bumpTo: '1' });

/** A chain whose node answers with these statuses in turn, the last one for good. */
function busy(...statuses: string[]) {
  const chain = new Chain(TESTNET);
  const seen: string[] = [];
  Object.assign(chain.rpc, {
    getAccount: async () => new Account(payer.publicKey(), '1'),
    sendTransaction: async (ready: { hash(): Uint8Array }) => {
      const hash = Buffer.from(ready.hash()).toString('hex');
      seen.push(hash);
      return { status: statuses.length > 1 ? statuses.shift() : statuses[0], hash };
    },
    getTransaction: async () => ({ status: 'SUCCESS', ledger: 7 }),
  });
  return { chain, seen };
}

const settled = async <T>(work: Promise<T>): Promise<T> => {
  let done = false;
  void work.then(() => { done = true; }, () => { done = true; });
  while (!done) {
    mock.timers.tick(1_000);
    await new Promise((next) => setImmediate(next));
  }
  return work;
};

test('a busy node is sent the very same transaction again, never a second one', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { chain, seen } = busy('TRY_AGAIN_LATER', 'TRY_AGAIN_LATER', 'PENDING');
    const sent = await settled(chain.sendPlain([operation], payer));
    assert.equal(sent.ledger, 7);
    assert.equal(seen.length, 3);
    assert.equal(new Set(seen).size, 1);
  } finally {
    mock.timers.reset();
  }
});

test('a node that stays busy, or refuses, is an error and not a wait without end', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    await assert.rejects(settled(busy('TRY_AGAIN_LATER').chain.sendPlain([operation], payer)), /TRY_AGAIN_LATER/);
    const refused = busy('ERROR');
    await assert.rejects(settled(refused.chain.sendPlain([operation], payer)), /ERROR/);
    assert.equal(refused.seen.length, 1);
  } finally {
    mock.timers.reset();
  }
});
