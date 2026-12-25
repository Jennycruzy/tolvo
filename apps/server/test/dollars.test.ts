import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Keypair, Operation, xdr, type Asset } from '@stellar/stellar-sdk';
import { parseAmount } from '@tolvo/meter';
import type { Chain } from '../src/chain.ts';
import { TestDollars } from '../src/dollars.ts';
import { TESTNET, TEST_DOLLARS } from '../src/network.ts';

const collect = Keypair.random();
const gifts = Keypair.random();

/** The ledger entry that holds one account's balance in test dollars. */
const balanceOf = (who: Keypair) => xdr.LedgerKey.trustline(new xdr.LedgerKeyTrustLine({
  accountId: xdr.PublicKey.publicKeyTypeEd25519(who.rawPublicKey()), asset: TEST_DOLLARS.toTrustLineXDRObject(),
})).toXDR('base64');
const owner = new Map([[balanceOf(collect), collect.publicKey()], [balanceOf(gifts), gifts.publicKey()]]);

/** A network where we decide who has opened a balance, how many dollars are held, and whether the market sells. */
let opened: Set<string>;
let held: bigint;
let marketOpen: boolean;
/** One ordinary operation, as the SDK reads it back. */
interface Read { type: string; sendAsset?: Asset; sendMax?: string; destAmount?: string }
let sent: { by: string; kinds: string[]; details: Read[] }[];
let dollars: TestDollars;

beforeEach(() => {
  opened = new Set();
  held = 0n;
  marketOpen = true;
  sent = [];
  const chain = {
    network: TESTNET,
    view: async () => held,
    rpc: {
      getLedgerEntries: async (key: xdr.LedgerKey) => {
        const account = owner.get(key.toXDR('base64'));
        assert.ok(account, 'asked about a balance that is not one of ours in test dollars');
        return { entries: opened.has(account) ? [{}] : [] };
      },
    },
    sendPlain: async (operations: xdr.Operation[], payer: Keypair) => {
      const details = operations.map((operation) => Operation.fromXDRObject(operation) as unknown as Read);
      const kinds = details.map((one) => one.type);
      if (kinds.includes('pathPaymentStrictReceive')) {
        if (!marketOpen) throw new Error('nothing for sale');
        held += parseAmount(details[0]!.destAmount!);
      }
      if (kinds.includes('changeTrust')) opened.add(payer.publicKey());
      sent.push({ by: payer.publicKey(), kinds, details });
      return { hash: 'hash', ledger: 1, returned: undefined };
    },
  } as unknown as Chain;
  dollars = new TestDollars(chain, { collect, gifts });
});

const kinds = () => sent.flatMap((one) => one.kinds).sort();

test('a fresh copy opens a balance on both accounts, then buys its stock', async () => {
  assert.equal(dollars.ready, false);
  assert.equal(await dollars.stock(), true);
  assert.deepEqual(kinds(), ['changeTrust', 'changeTrust', 'pathPaymentStrictReceive']);
  assert.deepEqual(sent.filter((one) => one.kinds[0] === 'changeTrust').map((one) => one.by).sort(), [collect.publicKey(), gifts.publicKey()].sort());
  // The account that hands out test money is the one that buys it.
  assert.equal(sent.find((one) => one.kinds[0] === 'pathPaymentStrictReceive')!.by, gifts.publicKey());
  assert.equal(held, parseAmount('300'));
  assert.equal(dollars.ready, true);
});

test('with balances open and enough in stock, nothing is sent', async () => {
  opened = new Set([collect.publicKey(), gifts.publicKey()]);
  held = parseAmount('120');
  assert.equal(await dollars.stock(), true);
  assert.deepEqual(sent, []);
});

test('a low stock is topped back up to the full amount, never past it', async () => {
  opened = new Set([collect.publicKey(), gifts.publicKey()]);
  held = parseAmount('12');
  await dollars.stock();
  assert.deepEqual(kinds(), ['pathPaymentStrictReceive']);
  assert.equal(held, parseAmount('300'));
});

test('the purchase can never spend more than a fixed amount of test XLM', async () => {
  await dollars.stock();
  const buy = sent.find((one) => one.kinds[0] === 'pathPaymentStrictReceive')!.details[0]!;
  assert.equal(buy.sendAsset!.isNative(), true);
  assert.equal(parseAmount(buy.sendMax!), parseAmount('600'));
});

test('when the market sells nothing, dollars are simply not offered', async () => {
  marketOpen = false;
  assert.equal(await dollars.stock(), false);
  assert.equal(dollars.ready, false);
  // The balances were still opened, so the next try only has to buy.
  marketOpen = true;
  assert.equal(await dollars.stock(), true);
  assert.deepEqual(kinds(), ['changeTrust', 'changeTrust', 'pathPaymentStrictReceive']);
});

test('once offered, dollars stay offered while any are left, even if a later purchase fails', async () => {
  await dollars.stock();
  held = parseAmount('5');
  marketOpen = false;
  assert.equal(await dollars.stock(), true);
  held = 0n;
  assert.equal(await dollars.stock(), false);
});
