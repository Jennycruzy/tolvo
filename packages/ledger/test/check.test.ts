import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Keypair, Networks } from '@stellar/stellar-sdk';
import { signTotal } from '@tolvo/meter';
import { findInHistory, judgeBill, onceListed, type Bill, type Deposit, type Facts, type Finding } from '../src/index.ts';

const DEPOSIT = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const CODE = 'aa'.repeat(32);
const HASH = 'bb'.repeat(32);
const payer = Keypair.random();
const recipient = Keypair.random().publicKey();
const RATE = 28_355n;
const BEFORE = 1_000_000n;
const sign = (total: bigint, key = payer) => Buffer.from(signTotal({ networkPassphrase: Networks.TESTNET, deposit: DEPOSIT }, total, key)).toString('hex');

/** A true bill for 14 seconds on a deposit that had already paid for earlier calls. */
function honest(): { bill: Bill; facts: Facts } {
  const total = BEFORE + RATE * 14n;
  const deposit: Deposit = {
    address: DEPOSIT, codeHash: CODE, token: 'token', caller: 'caller', payerKey: payer.publicKey(), recipient,
    refundWait: 12, settled: total, balance: 5_000_000n, closesAt: null,
  };
  return {
    bill: {
      id: 'c'.repeat(24), deposit: DEPOSIT, state: 'settled', seconds: 14, ratePerSecond: RATE.toString(),
      settledBefore: BEFORE.toString(), total: total.toString(), charge: (RATE * 14n).toString(),
      signature: sign(total), settleHash: HASH, carrier: null,
    },
    facts: { passphrase: Networks.TESTNET, depositCode: CODE, deposit, onNode: { ledger: 100 }, past: { ledger: 100, toRecipient: RATE * 14n, currency: 'XLM' } },
  };
}

const results = (findings: Finding[]) => findings.map((finding) => finding.result).join(' ');
const about = (findings: Finding[], words: string) => findings.find((finding) => finding.what.includes(words))?.result;

test('a true bill passes every check', () => {
  const { bill, facts } = honest();
  const findings = judgeBill(bill, facts);
  assert.equal(findings.length, 6);
  assert.equal(results(findings), 'yes yes yes yes yes yes');
});

test('one extra second on the bill is caught twice', () => {
  const { bill, facts } = honest();
  bill.seconds = 15;
  const findings = judgeBill(bill, facts);
  assert.equal(about(findings, 'price per second'), 'no');
});

test('a bill padded with a matching total fails the signature and the amount moved', () => {
  const { bill, facts } = honest();
  const padded = BEFORE + RATE * 15n;
  Object.assign(bill, { seconds: 15, total: padded.toString(), charge: (RATE * 15n).toString() });
  const findings = judgeBill(bill, facts);
  assert.equal(about(findings, 'price per second'), 'yes', 'the sums agree with each other');
  assert.equal(about(findings, 'signed exactly'), 'no');
  assert.equal(about(findings, 'as collected'), 'no');
  assert.equal(about(findings, 'moved exactly'), 'no');
});

test('a total signed by any key but the deposit\'s own is refused', () => {
  const { bill, facts } = honest();
  bill.signature = sign(BigInt(bill.total!), Keypair.random());
  assert.equal(about(judgeBill(bill, facts), 'signed exactly'), 'no');
  bill.signature = 'zz';
  assert.equal(about(judgeBill(bill, facts), 'signed exactly'), 'no');
  bill.signature = null;
  assert.equal(about(judgeBill(bill, facts), 'signed exactly'), 'no');
});

test('a signature made for another deposit or another network does not count', () => {
  const { bill, facts } = honest();
  const total = BigInt(bill.total!);
  const elsewhere = 'CAFYW3G4CBMPYXFUQRSTH4JB4QYYR7G635F7JMU3CXPSEUKYQJ72Y2UF';
  bill.signature = Buffer.from(signTotal({ networkPassphrase: Networks.TESTNET, deposit: elsewhere }, total, payer)).toString('hex');
  assert.equal(about(judgeBill(bill, facts), 'signed exactly'), 'no');
  bill.signature = Buffer.from(signTotal({ networkPassphrase: Networks.PUBLIC, deposit: DEPOSIT }, total, payer)).toString('hex');
  assert.equal(about(judgeBill(bill, facts), 'signed exactly'), 'no');
});

test('a deposit running other code is flagged', () => {
  const { bill, facts } = honest();
  facts.deposit!.codeHash = 'cc'.repeat(32);
  assert.equal(about(judgeBill(bill, facts), 'public deposit code'), 'no');
});

test('a missing deposit ends the check at once', () => {
  const { bill, facts } = honest();
  facts.deposit = null;
  assert.deepEqual(judgeBill(bill, facts).map((finding) => finding.result), ['no']);
});

test('later calls on the same deposit do not break an older bill', () => {
  const { bill, facts } = honest();
  facts.deposit!.settled += RATE * 60n;
  assert.equal(about(judgeBill(bill, facts), 'as collected'), 'yes');
});

test('a bill that is not collected yet says so without failing', () => {
  const { bill, facts } = honest();
  Object.assign(bill, { state: 'ended', settleHash: null });
  facts.deposit!.settled = BEFORE;
  const findings = judgeBill(bill, facts);
  assert.equal(about(findings, 'as collected'), 'unknown');
  assert.equal(findings.some((finding) => finding.what.includes('transaction')), false);
});

test('a week-old bill is proved by the history service when the node has forgotten it', () => {
  const { bill, facts } = honest();
  facts.onNode = null;
  const findings = judgeBill(bill, facts);
  assert.equal(about(findings, 'went through'), 'yes');
  assert.match(findings.find((finding) => finding.what.includes('went through'))!.detail, /history service/);
  assert.equal(about(findings, 'moved exactly'), 'yes');
});

test('a made-up transaction is called out', () => {
  const { bill, facts } = honest();
  Object.assign(facts, { onNode: null, past: null });
  const findings = judgeBill(bill, facts);
  assert.equal(about(findings, 'went through'), 'no');
  assert.equal(about(findings, 'moved exactly'), undefined);
});

test('with no history service the check says what it cannot tell', () => {
  const { bill, facts } = honest();
  facts.past = undefined;
  assert.equal(about(judgeBill(bill, facts), 'moved exactly'), 'unknown');
  facts.onNode = null;
  assert.equal(about(judgeBill(bill, facts), 'went through'), 'unknown');
});

test('a transaction that moved a different amount, or nothing, fails', () => {
  const { bill, facts } = honest();
  facts.past = { ledger: 100, toRecipient: RATE * 14n + 1n, currency: 'XLM' };
  assert.equal(about(judgeBill(bill, facts), 'moved exactly'), 'no');
  facts.past = { ledger: 100, toRecipient: null, currency: null };
  assert.equal(about(judgeBill(bill, facts), 'moved exactly'), 'no');
});

test('a bill in dollars passes only if dollars are what moved', () => {
  const { bill, facts } = honest();
  const inDollars = { ...bill, currency: 'USDC' };
  assert.equal(about(judgeBill(inDollars, facts), 'moved exactly'), 'no');
  facts.past = { ledger: 100, toRecipient: RATE * 14n, currency: 'USDC' };
  const moved = judgeBill(inDollars, facts).find((finding) => finding.what.includes('moved exactly'))!;
  assert.equal(moved.result, 'yes');
  assert.match(moved.detail, /USDC/);
  // A bill that names no currency is an older one, and those were all in XLM.
  assert.equal(about(judgeBill(bill, facts), 'moved exactly'), 'no');
});

test('an unanswered call must charge nothing and carry no transaction', () => {
  const { bill, facts } = honest();
  Object.assign(bill, { seconds: 0, total: BEFORE.toString(), charge: '0', signature: null, settleHash: null });
  assert.equal(results(judgeBill(bill, facts)), 'yes yes yes');
  bill.settleHash = HASH;
  assert.equal(about(judgeBill(bill, facts), 'Nothing was charged'), 'no');
});

test('the phone company may differ from us by one second, not two', () => {
  const { bill, facts } = honest();
  bill.carrier = { seconds: 13, billedSeconds: 60, cost: '0.0090' };
  assert.equal(about(judgeBill(bill, facts), "phone company's"), 'yes');
  bill.carrier.seconds = 12;
  assert.equal(about(judgeBill(bill, facts), "phone company's"), 'no');
});

test('a bill with unreadable numbers is refused, not guessed at', () => {
  const { bill, facts } = honest();
  bill.total = '12.5';
  assert.deepEqual(judgeBill(bill, facts).map((finding) => finding.result), ['no']);
  const again = honest();
  again.bill.seconds = 1.5;
  assert.deepEqual(judgeBill(again.bill, again.facts).map((finding) => finding.result), ['no']);
});

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const serve = (pages: Record<string, unknown>) => {
  globalThis.fetch = (async (url: string | URL) => {
    const path = new URL(String(url)).pathname;
    return path in pages ? Response.json(pages[path]) : new Response('{}', { status: 404 });
  }) as typeof fetch;
};
const operations = (changes: object[]) => ({ _embedded: { records: [{ asset_balance_changes: changes }] } });

test('the history service is read for what left the deposit for the collecting address', async () => {
  serve({
    [`/transactions/${HASH}`]: { successful: true, ledger: 6425285 },
    [`/transactions/${HASH}/operations`]: operations([
      { type: 'transfer', from: DEPOSIT, to: recipient, amount: '0.0396970', asset_type: 'native' },
      { type: 'transfer', from: DEPOSIT, to: 'someone else', amount: '5.0000000' },
      { type: 'transfer', from: 'another deposit', to: recipient, amount: '1.0000000' },
    ]),
  });
  assert.deepEqual(await findInHistory('https://history.example/', HASH, DEPOSIT, recipient), { ledger: 6425285, toRecipient: 396_970n, currency: 'XLM' });
});

test('the history service names the currency that moved', async () => {
  serve({
    [`/transactions/${HASH}`]: { successful: true, ledger: 7 },
    [`/transactions/${HASH}/operations`]: operations([
      { type: 'transfer', from: DEPOSIT, to: recipient, amount: '0.0046676', asset_type: 'credit_alphanum4', asset_code: 'USDC' },
    ]),
  });
  assert.deepEqual(await findInHistory('https://history.example', HASH, DEPOSIT, recipient), { ledger: 7, toRecipient: 46_676n, currency: 'USDC' });
});

test('a failed or unknown transaction is not history', async () => {
  serve({ [`/transactions/${HASH}`]: { successful: false, ledger: 5 } });
  assert.equal(await findInHistory('https://history.example', HASH, DEPOSIT, recipient), null);
  serve({});
  assert.equal(await findInHistory('https://history.example', HASH, DEPOSIT, recipient), null);
});

test('a transaction that moved nothing our way reports nothing', async () => {
  serve({ [`/transactions/${HASH}`]: { successful: true, ledger: 9 }, [`/transactions/${HASH}/operations`]: operations([]) });
  assert.deepEqual(await findInHistory('https://history.example', HASH, DEPOSIT, recipient), { ledger: 9, toRecipient: null, currency: null });
});

test('a history service that is down is an error, never a false "not found"', async () => {
  globalThis.fetch = (async () => new Response('busy', { status: 503 })) as typeof fetch;
  await assert.rejects(findInHistory('https://history.example', HASH, DEPOSIT, recipient));
});

test('a transaction the history service has not listed yet is asked about again', async () => {
  const { bill, facts } = honest();
  const listed = facts.past;
  let asked = 0;
  const findings = await onceListed(async () => judgeBill(bill, { ...facts, past: ++asked < 3 ? null : listed }), [0, 0, 0, 0]);
  assert.equal(asked, 3);
  assert.ok(findings.every(({ result }) => result === 'yes'));
});

test('asking again ends, and never turns a wrong bill into a right one', async () => {
  const { bill, facts } = honest();
  let asked = 0;
  const never = await onceListed(async () => { asked++; return judgeBill(bill, { ...facts, onNode: null, past: null }); }, [0, 0]);
  assert.equal(asked, 3);
  assert.equal(about(never, 'went through'), 'no');
  asked = 0;
  await onceListed(async () => { asked++; return judgeBill({ ...bill, charge: '1' }, facts); }, [0, 0]);
  assert.equal(asked, 1, 'a plain No is not asked about twice');
});
