/**
 * A visit where money is real: the visitor sends their own XLM (or USDC with CURRENCY=USDC), calls, stops paying, checks the bill, and takes the
 * rest back with our service switched off and their own account paying the fee.
 *
 *   VISITOR_KEY=S... node e2e/real-money.ts https://site "Call JetBlue" [folder for screenshots]
 *
 * TALK=20 talks for that many seconds, RECORD=1 writes the run to evidence/, RETURN_TO=G... sends what is left there.
 */
import assert from 'node:assert/strict';
import { Address, Contract, Keypair, Operation, nativeToScVal } from '@stellar/stellar-sdk';
import { readBalance } from '@tolvo/ledger';
import { parseAmount } from '@tolvo/meter';
import { Chain } from '../apps/server/src/chain.ts';
import { MAINNET, REHEARSAL } from '../apps/server/src/network.ts';
import { evidenceFile, record, type Run } from '../scripts/evidence.ts';
import { SITE, openSite } from './browser.ts';

const [, , , ring = 'Call the echo line', shots] = process.argv;
const visitor = Keypair.fromSecret(process.env.VISITOR_KEY ?? '');
const site = (await (await fetch(`${SITE}/api/config`)).json()) as { network: string; feePayer: string; friendbotUrl: string | null };
assert.equal(site.friendbotUrl, null, 'this site gives away test money; use e2e/loop.ts');
const network = site.network === 'mainnet' ? MAINNET : REHEARSAL;
const chain = new Chain(network);
const currency = process.env.CURRENCY === 'USDC' ? 'USDC' : 'XLM';
const token = network.tokens[currency];
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const { page, done } = await openSite('/app');
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const sponsored: string[] = [];
page.on('response', (answer) => {
  if (answer.url().endsWith('/api/fees') && answer.ok()) void answer.json().then((body: { hash?: string }) => body.hash && sponsored.push(body.hash), () => undefined);
});
const hashIn = async (text: string) => (await page.locator('.done li', { hasText: text }).locator('a').getAttribute('href'))!.split('/').pop()!;
const proof: Pick<Run, 'transactions' | 'measured'> = { transactions: {}, measured: {} };

try {
  await page.evaluate((secret) => localStorage.setItem('tolvo:fee-payer', secret), visitor.secret());
  await page.getByLabel('$0.25', { exact: true }).check({ timeout: 20_000 });
  // Where dollars are taken too, they are offered first.
  const xlm = page.getByLabel('XLM', { exact: true });
  if (currency === 'XLM' && await xlm.count()) await xlm.check();
  const start = page.getByRole('button', { name: 'Start with $0.25' });
  await start.click();
  const ask = await page.locator('.status', { hasText: 'Your account is ready' }).textContent({ timeout: 90_000 });
  const [, needed, account] = new RegExp(`Send it ([\\d.]+) ${currency} at (C[A-Z2-7]{55})`).exec(ask!)!;
  step(`account ${account} asks for ${needed} ${currency}`);
  // The page rounds what it shows in XLM, so send a hair more. Dollars are exact.
  const units = parseAmount(needed!) + (currency === 'XLM' ? 10_000n : 0n);
  await chain.send(new Contract(token).call('transfer', new Address(visitor.publicKey()).toScVal(), new Address(account!).toScVal(), nativeToScVal(units, { type: 'i128' })), visitor);
  await start.click();
  const call = page.getByRole('button', { name: ring, exact: true });
  await call.waitFor({ timeout: 90_000 });
  [proof.transactions.accountMade, proof.transactions.opened] = sponsored;
  step(`the visitor sent their own ${currency} and the deposit is open`);
  await call.click();
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });
  step('answered');
  await page.waitForTimeout(Number(process.env.TALK ?? 10) * 1000);
  await shot('talking');
  await page.getByRole('button', { name: 'Stop paying' }).click();
  const stopped = Date.now();
  await page.getByRole('heading', { name: /[Yy]ou paid for \d+/ }).waitFor({ timeout: 15_000 });
  proof.measured.dropAfterStopSeconds = Math.round((Date.now() - stopped) / 100) / 10;
  step(`line dropped ${proof.measured.dropAfterStopSeconds} s after the payments stopped`);
  await page.getByRole('link', { name: 'Open the bill and check it' }).click();
  await page.getByRole('button', { name: 'Check this bill' }).click({ timeout: 90_000 });
  const id = new URL(page.url()).pathname.split('/').pop();
  const bill = (await page.evaluate(async (call) => (await fetch(`/api/calls/${call}`)).json(), id)) as Run['bill'] & { real?: boolean };
  await page.locator('.findings li').nth((bill.real ? 6 : 4) + (bill.first ? 6 : 0) + (bill.collect ? 1 : 0)).waitFor({ timeout: 60_000 });
  const marks = await page.locator('.findings strong').allTextContents();
  step(`bill checked in the browser: ${marks.join(', ')}`);
  await shot('bill');
  proof.transactions.collected = bill.settleHash!;

  await page.getByRole('link', { name: 'Money', exact: true }).click();
  await page.getByRole('button', { name: 'Switch Tolvo off' }).click({ timeout: 30_000 });
  if (!bill.collect) {
    await page.getByRole('button', { name: 'Ask for my money' }).click({ timeout: 30_000 });
    await page.getByText(/Ready in about/).waitFor({ timeout: 90_000 });
    proof.transactions.askedBack = await hashIn('Asked for the rest');
  }
  const asked = Date.now();
  await page.getByRole('button', { name: 'Take my money' }).click({ timeout: 180_000 });
  await page.getByText('This deposit is empty.', { exact: false }).waitFor({ timeout: 90_000 });
  proof.transactions.returned = await hashIn('The rest is in your account');
  proof.measured.refundWaitSeconds = Math.round((Date.now() - asked) / 1000);
  step(`the rest is back in ${account}: ${await readBalance(chain.rpc, network.passphrase, token, account!)} units`);
  await shot('returned');

  const before = await readBalance(chain.rpc, network.passphrase, token, visitor.publicKey());
  await page.getByLabel('Send it to a Stellar address').fill(visitor.publicKey());
  await page.getByRole('button', { name: `Send all ${currency}` }).click({ timeout: 30_000 });
  await page.locator('.send-out').getByText(/sent to G/).waitFor({ timeout: 60_000 });
  const after = await readBalance(chain.rpc, network.passphrase, token, visitor.publicKey());
  assert.ok(after > before, 'the money should be back in the visitor\'s own wallet');
  assert.equal(await readBalance(chain.rpc, network.passphrase, token, account!), 0n);
  step(`everything left is in the visitor's own wallet: ${after - before} units`);
  await shot('sent-out');
  if (process.env.RECORD) record({ kind: 'browser', at: new Date().toISOString(), site: SITE, deposit: bill.deposit, bill, feePayer: site.feePayer, ...proof }, evidenceFile(network.name));
  assert.ok(marks.every((mark) => mark === 'Yes'), marks.join(', '));
} catch (error) {
  await shot('failed');
  console.log(await page.locator('.status').allTextContents().catch(() => []));
  throw error;
} finally {
  console.log(JSON.stringify(proof));
  await done();
}
if (process.env.RETURN_TO) {
  await chain.sendPlain([Operation.accountMerge({ destination: process.env.RETURN_TO })], visitor);
  step(`the visitor's ordinary account was closed into ${process.env.RETURN_TO}`);
}
