/**
 * What goes wrong for real people, in real Chrome: the answer to a payment never arrives, the connection drops in the
 * middle of a call, and the browser forgets everything.  node e2e/recover.ts https://site [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { openSite } from './browser.ts';

const shots = process.argv[3];
const { page, done } = await openSite('/', 1280);
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/recover-${name}.png`, fullPage: true }); };

try {
  await page.addInitScript(() => {
    const Real = WebSocket;
    const opened: WebSocket[] = [];
    Object.assign(window, { opened, WebSocket: class extends Real { constructor(url: string) { super(url); if (url.includes('/api/meter')) opened.push(this); } } });
  });
  // The first request makes the account. The second opens the deposit: it goes through, and its answer is lost.
  let requests = 0;
  await page.route('**/api/fees', async (route) => {
    if (++requests !== 2) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.goto(new URL('/app', page.url()).href);
  await page.getByRole('button', { name: 'Start with $2' }).click();
  const ring = page.getByRole('button', { name: 'Call the echo line', exact: true });
  await ring.waitFor({ timeout: 90_000 });
  assert.equal(requests, 2);
  step('the answer to the deposit was lost, and the deposit was found on Stellar');

  await page.waitForTimeout(2_000);
  await ring.click();
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  await page.evaluate(() => (window as unknown as { opened: WebSocket[] }).opened[0]!.close());
  await page.waitForTimeout(9_000);
  assert.equal(await page.getByText('Talking', { exact: true }).count(), 1, 'the call did not outlive the drop');
  assert.equal(await page.evaluate(() => (window as unknown as { opened: WebSocket[] }).opened.length), 2);
  await page.getByRole('button', { name: 'Hang up' }).click();
  const paid = page.getByRole('heading', { name: /You paid for \d+ seconds/ });
  await paid.waitFor({ timeout: 15_000 });
  step(`the connection dropped after 3 s, came back, and the call went on: ${await paid.innerText()}`);
  await page.getByRole('button', { name: 'Back to the phone' }).waitFor();
  await page.waitForTimeout(8_000);

  await page.evaluate(async () => {
    localStorage.clear();
    for (const { name } of await indexedDB.databases()) indexedDB.deleteDatabase(name!);
  });
  await page.goto(new URL('/app/money', page.url()).href);
  await page.getByRole('button', { name: 'Find my money' }).click();
  const back = page.getByRole('button', { name: /^(Ask for it|Take it back)$/ });
  await back.waitFor({ timeout: 40_000 });
  const waits = (await back.innerText()) === 'Ask for it';
  await shot('1-found');
  step('the browser forgot everything; a fingerprint found the deposit again');
  await back.click();
  if (waits) await page.getByRole('button', { name: 'Take it', exact: true }).click({ timeout: 150_000 });
  await page.getByText('It is back in your account.').waitFor({ timeout: 60_000 });
  await page.getByText('Nothing of yours is waiting here.').waitFor({ timeout: 30_000 });
  await shot('2-back');
  step('the money is back in the account');
  console.log('PASS');
} catch (error) {
  await shot('failed');
  console.log(await page.locator('.status').allTextContents());
  console.log('FAIL', (error as Error).message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await done();
}
