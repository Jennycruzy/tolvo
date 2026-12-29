/**
 * The whole visit in real Chrome: account, deposit, call, stop paying, check the bill, take the money back
 * with our service switched off.  node e2e/loop.ts https://site [folder for screenshots]
 * REAL=1 rings a real phone line instead of the echo line; LINE=id picks a private line set in EXTRA_LINES.
 * FLAKY=1 makes the public Stellar node refuse the first request of each kind while the money is taken back.
 * CURRENCY=ARC pays the deposit with dollars held on another chain; CURRENCY=XLM pays in XLM.
 * TALK=20 talks for that many seconds. SOUND=file.webm keeps what the caller hears.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { MICROPHONE, SITE, keepSound, openSite } from './browser.ts';
import { record, type Run } from '../scripts/evidence.ts';

const shots = process.argv[3];
const width = Number(process.env.WIDTH ?? 1280);
const { page, done } = await openSite('/', width);
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true }); };
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const begun = Date.now();
/** With RECORD=1 the visit is written to evidence/testnet.json for `npm run verify`. */
const proof: Pick<Run, 'transactions' | 'measured'> & { bill?: Run['bill']; feePayer?: string } = { transactions: {}, measured: {} };
// Our service answers each request it pays the fee for with the transaction's hash: first the account, then the deposit.
const sponsored: string[] = [];
page.on('response', (answer) => {
  if (answer.url().endsWith('/api/fees') && answer.ok()) void answer.json().then((body: { hash?: string }) => body.hash && sponsored.push(body.hash), () => undefined);
});
const hashIn = async (text: string) => (await page.locator('.done li', { hasText: text }).locator('a').getAttribute('href'))?.split('/').pop();
const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page is wider than ${width}px`);

try {
  await page.waitForTimeout(1500);
  await shot('1-landing');
  await fits();
  if (process.env.LINE) await page.goto(`${SITE}/app?line=${process.env.LINE}`);
  else await page.getByRole('link', { name: 'Make a call' }).first().click();
  await page.getByRole('button', { name: 'Start with $2' }).waitFor();
  await page.waitForTimeout(500);
  // Dollars are offered first where the service holds test dollars. CURRENCY=XLM picks the other one.
  const choices = await page.locator('input[name=currency]').count();
  if (process.env.CURRENCY === 'XLM' && choices > 0) await page.getByLabel('XLM', { exact: true }).check();
  if (process.env.CURRENCY === 'ARC') await page.getByLabel('Dollars on another chain', { exact: false }).check();
  const paidIn = choices > 0 && process.env.CURRENCY !== 'XLM' ? 'USDC' : 'XLM';
  await shot('2-start');
  await fits();
  await page.getByRole('button', { name: 'Start with $2' }).click();
  const ring = page.getByRole('button', { name: process.env.LINE ? 'Call the private line' : process.env.REAL ? 'Call the US time line' : 'Call the echo line', exact: true });
  await ring.waitFor({ timeout: 90_000 });
  await page.waitForTimeout(2500);
  step(`account made and $2 deposit opened in ${paidIn}`);
  if (process.env.CURRENCY === 'ARC') {
    const paid = page.locator('.paid-from');
    step((await paid.innerText()).replace(/\s+/g, ' '));
    const links = await paid.locator('a').evaluateAll((all) => all.map((link) => (link as HTMLAnchorElement).href));
    [proof.transactions.paidElsewhere, proof.transactions.arrived] = links.map((link) => link.split('/').pop()!);
    proof.measured.arrivalSeconds = Number(/(\d+) seconds later/.exec(await paid.innerText())![1]);
  }
  assert.match(await page.locator('.window').first().innerText(), new RegExp(paidIn));
  [proof.transactions.accountMade, proof.transactions.opened] = sponsored;
  await shot('3-phone');
  await fits();

  await ring.click();
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });
  step('answered');
  const sounding = await page.evaluate(() => { const sound = document.querySelector('audio')!; return !sound.paused && (sound.srcObject as MediaStream | null)?.active === true; });
  assert.equal(sounding, true, 'the line makes no sound');
  const note = await page.locator('.note').count();
  assert.equal(note, MICROPHONE ? 0 : 1, 'the microphone note is shown only when the microphone is off');
  if (!MICROPHONE) step('no microphone: the line still sounds, and the page says why there is no voice');
  const talk = Number(process.env.TALK ?? 9) * 1000;
  if (process.env.SOUND) {
    const sound = await keepSound(page, talk);
    writeFileSync(process.env.SOUND, sound);
    step(`kept ${sound.length} bytes of what the caller heard`);
  } else await page.waitForTimeout(talk);
  await shot('4-talking');
  await fits();
  await page.getByRole('button', { name: 'Stop paying' }).click();
  const stopped = Date.now();
  await page.waitForTimeout(700);
  await shot('5-stopped');
  await page.getByRole('heading', { name: /You paid for \d+ seconds/ }).waitFor({ timeout: 15_000 });
  const drop = (Date.now() - stopped) / 1000;
  step(`line dropped ${drop.toFixed(1)} s after the payments stopped`);
  proof.measured.dropAfterStopSeconds = Math.round(drop * 10) / 10;
  assert.ok(drop < 7, 'the line stayed up too long');
  await shot('6-over');

  await page.getByRole('link', { name: 'Open the bill and check it' }).click();
  const check = page.getByRole('button', { name: 'Check this bill' });
  await check.click({ timeout: 60_000 });
  const billId = new URL(page.url()).pathname.split('/').pop();
  proof.bill = await page.evaluate(async (id) => (await fetch(`/api/calls/${id}`)).json(), billId) as Run['bill'];
  proof.feePayer = await page.evaluate(async () => ((await (await fetch('/api/config')).json()) as { feePayer: string }).feePayer);
  proof.transactions.collected = proof.bill.settleHash ?? undefined;
  await page.locator('.findings li').nth((process.env.REAL ? 6 : 4) + (proof.bill.collect ? 1 : 0)).waitFor({ timeout: 30_000 });
  const marks = await page.locator('.findings strong').allTextContents();
  step(`bill checked in the browser: ${marks.join(', ')}`);
  assert.equal(proof.bill.collect?.own ?? false, paidIn === 'USDC', 'dollars are held by our own contract');
  assert.match(await page.locator('.bill-total').innerText(), new RegExp(paidIn));
  assert.equal(proof.bill.currency, paidIn);
  // A real call has one more check: the phone company's own record of the length.
  assert.ok(marks.length >= (process.env.REAL ? 7 : 5) && marks.every((mark) => mark === 'Yes'), `bill checks: ${marks.join(', ')}`);
  await shot('7-bill');
  await fits();
} finally {
  if (process.exitCode) await shot('failed');
}

try {
  await page.getByRole('link', { name: 'Status' }).click();
  await page.getByText('Calls in the last 24 hours').waitFor({ timeout: 20_000 });
  const lead = await page.locator('.lead').textContent();
  step(`status page: ${lead}`);
  assert.equal(await page.locator('.facts div').count() >= 6, true, 'status rows are missing');
  await shot('7b-status');
  await fits();

  await page.goto(`${SITE}/app/never-call`);
  await page.getByLabel('Your phone number, with country code').fill('12345678');
  await page.getByRole('button', { name: 'Never call this number' }).click();
  await page.getByText("That doesn't look like a full phone number", { exact: false }).waitFor({ timeout: 15_000 });
  await page.getByLabel('Your phone number, with country code').fill(`+1 303 555 01${String(Date.now() % 100).padStart(2, '0')}`);
  await page.getByRole('button', { name: 'Never call this number' }).click();
  await page.getByText("We won't call that number again", { exact: false }).waitFor({ timeout: 15_000 });
  step('never-call form refuses nonsense and accepts a number');
  await shot('7c-never-call');
  await fits();
  await page.getByRole('link', { name: 'Directory' }).click();
  await page.locator('.entry').nth(40).waitFor({ timeout: 20_000 });
  const listed = await page.locator('.entry').count();
  await shot('7d-directory');
  await fits();
  await page.getByLabel('Find a line').fill('passport');
  await page.waitForTimeout(300);
  const narrowed = await page.locator('.entry').count();
  assert.ok(narrowed > 0 && narrowed < 6, `search for passport left ${narrowed} lines`);
  const { typedCalls } = (await (await fetch(`${SITE}/api/config`)).json()) as { typedCalls: string };
  if (typedCalls === 'on') {
    await page.locator('.entry button').first().click();
    const dialled = await page.getByLabel('Phone number with country code').inputValue();
    assert.match(dialled, /^\+1\d{10}$/);
    await page.getByRole('button', { name: 'Call this number' }).waitFor({ timeout: 10_000 });
    step(`directory: ${listed} lines, search narrows to ${narrowed}, Dial puts the number on the phone`);
    await shot('7e-dialled');
    await fits();
  } else {
    assert.equal(await page.locator('.entry button').count(), 0, 'no Dial button when typed calls are off');
    step(`directory: ${listed} lines, search narrows to ${narrowed}, no Dial button because typed calls are off`);
  }

  await page.getByRole('link', { name: 'Money', exact: true }).click();
  await page.getByRole('button', { name: 'Switch Tolvo off' }).click({ timeout: 30_000 });
  const refused = new Set<string>();
  if (process.env.FLAKY) {
    const { rpcUrl } = (await (await fetch(`${SITE}/api/config`)).json()) as { rpcUrl: string };
    await page.route((url) => url.origin === new URL(rpcUrl).origin, async (route) => {
      const asked = route.request().postDataJSON() as { id: number; method: string } | null;
      if (!asked || refused.has(asked.method)) return route.continue();
      refused.add(asked.method);
      await route.fulfill({ json: { jsonrpc: '2.0', id: asked.id, error: { code: -32603, message: 'refused by the test' } }, headers: { 'access-control-allow-origin': '*' } });
    });
  }
  let asked = Date.now();
  // Dollars are in our own contract and come back in one step. A deposit in XLM is a contract of its own, with a wait.
  if (proof.bill?.collect) {
    await page.getByText('there is no wait', { exact: false }).waitFor({ timeout: 30_000 });
    asked = Date.now();
    step('service switched off');
  } else {
    await page.getByRole('button', { name: 'Ask for my money' }).click({ timeout: 30_000 });
    await page.getByText(/Ready in about/).waitFor({ timeout: 60_000 });
    asked = Date.now();
    proof.transactions.askedBack = await hashIn('Asked for the rest');
    step('service switched off; asked Stellar for the rest');
  }
  await shot('8-leaving');
  await page.getByRole('button', { name: 'Take my money' }).click({ timeout: 180_000 });
  await page.getByText('This deposit is empty.', { exact: false }).waitFor({ timeout: 60_000 });
  step(`the rest is back with the caller, ${((Date.now() - asked) / 1000).toFixed(1)} s after asking`);
  if (process.env.FLAKY) step(`the node had refused once: ${[...refused].join(', ')}`);
  proof.transactions.returned = await hashIn('The rest is in your account');
  proof.measured.refundWaitSeconds = Math.round((Date.now() - asked) / 1000);
  if (process.env.RECORD && proof.bill) {
    record({ kind: 'browser', at: new Date().toISOString(), site: SITE, deposit: proof.bill.deposit, bill: proof.bill, feePayer: proof.feePayer, transactions: proof.transactions, measured: proof.measured });
  }
  await shot('9-returned');
  await fits();
} catch (error) {
  await shot('failed');
  throw error;
} finally {
  await done();
}
