import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { Account, Address, Contract, Keypair, Operation, SorobanDataBuilder, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { Chain, hostCall } from '../src/chain.ts';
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

/** A trial run that says whose approval a request needs, as Stellar answers when the request came with none. */
function trialNeeding(chain: Chain, auth: xdr.SorobanAuthorizationEntry[]): void {
  Object.assign(chain.rpc, {
    simulateTransaction: async () => ({
      _parsed: true, id: '1', latestLedger: 1, events: [], minResourceFee: '100', transactionData: new SorobanDataBuilder(),
      result: { auth, retval: nativeToScVal(null) },
    }),
  });
}

test("paying a stranger's fee never approves moving our own money", async () => {
  const transfer = new Contract(TESTNET.tokens.XLM).call('transfer', new Address(payer.publicKey()).toScVal(),
    new Address(Keypair.random().publicKey()).toScVal(), nativeToScVal(5n, { type: 'i128' }));
  assert.ok(transfer.body.type === 'invokeHostFunction');
  const func = transfer.body.invokeHostFunctionOp.hostFunction;
  assert.ok(func.type === 'hostFunctionTypeInvokeContract');
  const asPayer = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(func.invokeContract), subInvocations: [],
    }),
  });
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    // Left out of the request, or written into it: either way our signature would have been the approval.
    for (const given of [[], [asPayer]]) {
      const { chain, seen } = busy('PENDING');
      trialNeeding(chain, [asPayer]);
      await assert.rejects(settled(chain.sendForStranger(hostCall(func, given), payer)), /not its money/);
      assert.equal(seen.length, 0, 'nothing was sent');
    }
    // Our own requests do move our own money.
    const { chain, seen } = busy('PENDING');
    trialNeeding(chain, [asPayer]);
    await settled(chain.send(hostCall(func, []), payer));
    assert.equal(seen.length, 1);
  } finally {
    mock.timers.reset();
  }
});
