/**
 * The page that shows a visitor around, followed step by step in one real Chrome visit, until every step is ticked.
 *   node e2e/tour.ts https://site [folder for screenshots]      REAL=1 rings the US time line where the page says so
 */
import assert from 'node:assert/strict';
import { SITE, openSite } from './browser.ts';

const shots = process.argv[3];
const width = Number(process.env.WIDTH ?? 1280);
const { page, done } = await openSite('/app/tour', width);
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/tour-${name}-${width}.png`, fullPage: true }); };
const press = (name: string | RegExp) => page.getByRole('button', { name, exact: true }).click({ timeout: 90_000 });
const ticks = async (count: number) => {
  await page.goto(`${SITE}/app/tour`);
  await page.getByText(`${count} of 7 done`).waitFor({ timeout: 20_000 }).catch(async () => { throw new Error(`wanted ${count} ticks: ${await page.getByRole('status').allTextContents()}`); });
};
const settled = () => page.getByText('Collected on Stellar').waitFor({ timeout: 60_000 });
const line = process.env.REAL ? 'US time line' : 'echo line';

try {
  await ticks(0);
  await shot('0');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the page is too wide');
  await page.getByRole('link', { name: 'Go to the phone' }).click();
  await press(`Ring the ${line} free`);
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(6_000);
  await press('Hang up');
  await settled();
  step('rang free');
  await press('Back to the phone');

  await page.getByLabel('Dollars on another chain', { exact: false }).check();
  await press('Start with $2');
  await press('Call the echo line');
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });
  step('paid from Arc, and talking on it');
  await page.waitForTimeout(5_000);
  await press('Stop paying');
  await settled();
  step('stopped paying, and the line dropped');
  await ticks(3);

  await page.goto(`${SITE}/app`);
  await press(`Call the ${line}, first 30 s free`);
  await page.getByText('On your own money', { exact: true }).waitFor({ timeout: 90_000 });
  await page.waitForTimeout(6_000);
  await press('Hang up');
  await settled();
  step('one call, two payers');
  await page.getByRole('link', { name: 'Open the bill and check it' }).click();
  await press('Check this bill');
  await page.locator('.findings li').first().waitFor({ timeout: 60_000 });
  const marks = await page.locator('.findings strong').allTextContents();
  step(`bill checked: ${marks.join(', ')}`);
  await ticks(5);

  await page.goto(`${SITE}/app/company`);
  await press(/^Add \$2 to this line$/);
  await page.getByRole('button', { name: /Stop/ }).first().waitFor({ timeout: 90_000 });
  step('put money behind a line');
  await page.goto(`${SITE}/app/money`);
  await press('Switch Tolvo off');
  await press('Take my money');
  await page.getByText('This deposit is empty.', { exact: false }).waitFor({ timeout: 60_000 });
  await page.waitForTimeout(500);
  await ticks(7);
  await shot('7');
  step('Tolvo switched off, the money is back, and every step is ticked');
} catch (error) {
  await shot('failed');
  throw error;
} finally {
  await done();
}
