/**
 * The money page in real Chrome: add to a deposit, send it all back with our help, then start again in the
 * other currency.  node e2e/money.ts https://site [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { SITE, openSite } from './browser.ts';

const shots = process.argv[3];
const width = Number(process.env.WIDTH ?? 1280);
const { page, done } = await openSite('/app', width);
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/money-${name}-${width}.png`, fullPage: true }); };
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const held = async () => (await page.locator('.amount').innerText()).replace(/\s+/g, ' ').trim();

async function start(dollars: number, currency: string): Promise<void> {
  await page.getByRole('button', { name: /^Start with/ }).waitFor();
  await page.getByLabel(`$${dollars}`, { exact: true }).check();
  if (await page.locator('input[name=currency]').count()) await page.getByLabel(currency, { exact: true }).check();
  await page.getByRole('button', { name: `Start with $${dollars}` }).click();
  await page.getByRole('button', { name: 'Call the echo line', exact: true }).waitFor({ timeout: 90_000 });
}

try {
  const offered = ((await (await page.request.get(`${SITE}/api/config`)).json()) as { currencies: { code: string }[] }).currencies.map((one) => one.code);
  const first = offered.includes('USDC') ? 'USDC' : 'XLM';
  await start(1, first === 'USDC' ? 'Dollars (USDC)' : 'XLM');
  await page.getByRole('link', { name: 'Money', exact: true }).click();
  await page.locator('.amount', { hasText: first }).waitFor({ timeout: 20_000 });
  const before = await held();
  step(`$1 deposit opened: ${before}`);

  await page.getByRole('button', { name: 'Add $0.50' }).click();
  await page.locator('.done li', { hasText: 'Added to your deposit' }).waitFor({ timeout: 60_000 });
  await page.waitForFunction((was) => document.querySelector('.amount')?.textContent?.replace(/\s+/g, ' ').trim() !== was, before, { timeout: 30_000 });
  const after = await held();
  if (first === 'USDC') assert.match(after, /^1\.5 USDC/);
  step(`added $0.50: ${after}`);
  await shot('1-added');

  await page.getByRole('button', { name: 'Send it all back now' }).click();
  await page.locator('.done li', { hasText: 'The rest is in your account' }).waitFor({ timeout: 60_000 });
  const again = page.getByRole('button', { name: 'Put in a new deposit' });
  await again.waitFor({ timeout: 30_000 });
  assert.match(await held(), /^0 /);
  step('sent it all back in one transaction; the deposit is empty');
  await shot('2-closed');

  if (offered.length > 1) {
    await again.click();
    await page.getByRole('link', { name: 'Phone', exact: true }).click();
    await start(1, 'XLM');
    await page.getByRole('link', { name: 'Money', exact: true }).click();
    await page.locator('.amount', { hasText: 'XLM' }).waitFor({ timeout: 20_000 });
    step(`same account, new deposit in the other currency: ${await held()}`);
    await shot('3-other-currency');
  }
  console.log('PASS');
} catch (error) {
  if (shots) await page.screenshot({ path: `${shots}/money-failed-${width}.png`, fullPage: true });
  console.log('FAIL', (error as Error).message.split('\n')[0]);
  process.exitCode = 1;
} finally {
  await done();
}
