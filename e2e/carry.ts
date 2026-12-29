/**
 * One call, two payers, in real Chrome: the first 30 seconds are paid from a line's own money in our contract, then the
 * caller's deposit takes over in the same call. Both parts of the bill are checked in the browser.
 *   node e2e/carry.ts https://site [folder for screenshots]
 * TALK=12 talks for that many seconds on the caller's own money. ECHO=1 insists on the echo line, REAL=1 on a real phone.
 * RECORD=1 writes the call to evidence/carried-on.json, for `npm run verify`.
 */
import assert from 'node:assert/strict';
import { SITE, openSite } from './browser.ts';
import { recordCarried, type CarriedRun } from '../scripts/evidence.ts';

const shots = process.argv[3];
const width = Number(process.env.WIDTH ?? 1280);
const talk = Number(process.env.TALK ?? 12) * 1000;
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const { page, done } = await openSite('/app', width);
const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true }); };
const fits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page is wider than ${width}px`);

try {
  await page.getByRole('button', { name: 'Start with $2' }).click({ timeout: 30_000 });
  const name = process.env.REAL ? /US time line, first 30 s free/ : process.env.ECHO ? /echo line, first 30 s free/ : /first 30 s free/;
  const ring = page.getByRole('button', { name });
  await ring.waitFor({ timeout: 90_000 });
  await page.waitForTimeout(2_500);
  await shot('g1-offer');
  await fits();
  step(`deposit open; pressing "${await ring.innerText()}"`);
  await ring.click();
  await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });
  await page.getByText('Then your own deposit pays', { exact: false }).waitFor({ timeout: 15_000 });
  step('talking on the free part, with the deposit ready behind it');
  await shot('g2-free-part');
  await fits();
  const free = Date.now();
  await page.getByText('On your own money', { exact: true }).waitFor({ timeout: 45_000 });
  step(`the deposit took over after another ${((Date.now() - free) / 1000).toFixed(0)} s, in the same call`);
  await page.waitForTimeout(talk);
  await shot('g3-own-part');
  await fits();
  await page.getByRole('button', { name: 'Hang up' }).click();
  await page.getByRole('heading', { name: /^30 seconds free, then you paid for \d+$/ }).waitFor({ timeout: 15_000 });
  step(await page.getByRole('heading', { name: /^30 seconds free/ }).innerText());
  await page.getByText('Collected in one Stellar transaction').waitFor({ timeout: 40_000 });
  await shot('g4-over');
  await page.getByRole('link', { name: 'Open the bill and check it' }).click();
  const check = page.getByRole('button', { name: 'Check this bill' });
  // The phone company's signed charge can follow a few seconds after the call.
  await page.waitForTimeout(6_000);
  await page.reload();
  let marks: string[] = [];
  for (let tries = 0; tries < 6; tries++) {
    await check.click({ timeout: 60_000 });
    await page.locator('.findings li').first().waitFor({ timeout: 30_000 });
    await check.waitFor({ timeout: 60_000 });
    marks = await page.locator('.findings strong').allTextContents();
    if (marks.every((mark) => mark === 'Yes')) break;
    await page.waitForTimeout(4_000);
  }
  await shot('g5-bill');
  await fits();
  assert.ok(marks.length >= 12 && marks.every((mark) => mark === 'Yes'), `bill checks: ${marks.join(', ')}\n${await page.locator('.findings').innerText()}`);
  step(`both parts checked in the browser: ${marks.length} answers, all Yes`);
  const bill = await page.evaluate(async (id) => (await fetch(`/api/calls/${id}`)).json() as Promise<CarriedRun['bill']>, new URL(page.url()).pathname.split('/').pop());
  assert.equal(bill.first!.seconds, 30);
  assert.equal(bill.first!.endedAt, bill.startedAt, 'the second part begins the moment the first ends');
  const company = await page.evaluate(async (id) => (await fetch(`/api/calls/${id}`)).json() as Promise<object>, bill.first!.id);
  assert.equal(JSON.stringify(company).includes(bill.deposit), false, "the company's bill does not say whose deposit carried on");
  step(`${bill.first!.seconds} s from the line's money: ${bill.first!.settleHash}`);
  step(`${bill.seconds} s from the caller's deposit: ${bill.settleHash}`);
  if (process.env.RECORD) recordCarried({ at: new Date().toISOString(), site: SITE, bill });
} catch (error) {
  await shot('g-failed');
  throw error;
} finally {
  await done();
}
