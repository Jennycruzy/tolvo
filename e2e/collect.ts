/**
 * Calls a company pays for, in real Chrome.
 *   1. A first-time visitor with no account and no money rings a line free, and checks the bill.
 *   2. A visitor becomes the company: puts $2 behind a line, a caller rings it, the company stops the line
 *      mid-call, and what was not used comes back.
 *   3. Someone opens the company's link in a browser that has never been here.
 *   node e2e/collect.ts https://site [folder for screenshots]
 * LINE="JetBlue" rings that line free in part 1. The default is the simulated echo line.
 * RECORD=1 writes the calls to evidence/collect.json, or collect-mainnet.json, for `npm run verify`.
 */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { SITE, openSite } from './browser.ts';
import { recordCollect, type CollectRun } from '../scripts/evidence.ts';

const shots = process.argv[3];
const width = Number(process.env.WIDTH ?? 1280);
const LINE = process.env.LINE ?? 'Echo line';
const talk = Number(process.env.TALK ?? 8) * 1000;
const begun = Date.now();
const step = (what: string) => console.log(`${((Date.now() - begun) / 1000).toFixed(1).padStart(6)} s  ${what}`);
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}-${width}.png`, fullPage: true }); };
const fits = async (page: Page) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `page is wider than ${width}px`);
const talking = (page: Page) => page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 });

/** Presses the check on a bill page and insists on a plain Yes to everything. */
async function checkBill(page: Page, least: number): Promise<CollectRun['bill']> {
  const check = page.getByRole('button', { name: 'Check this bill' });
  await check.click({ timeout: 60_000 });
  let marks: string[] = [];
  // The public history service can be a few seconds behind the network.
  for (let tries = 0; tries < 6; tries++) {
    await page.locator('.findings li').first().waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Check this bill' }).waitFor();
    marks = await page.locator('.findings strong').allTextContents();
    if (marks.every((mark) => mark === 'Yes')) break;
    await page.waitForTimeout(4_000);
    await check.click();
    await page.waitForTimeout(500);
  }
  assert.ok(marks.length >= least && marks.every((mark) => mark === 'Yes'), `bill checks: ${marks.join(', ')}`);
  step(`bill checked in the browser: ${marks.join(', ')}`);
  return page.evaluate(async (id) => (await fetch(`/api/calls/${id}`)).json(), new URL(page.url()).pathname.split('/').pop());
}

const networkOf = (page: Page): Promise<string> => page.evaluate(async () => (await (await fetch('/api/config')).json()).network);

async function free(): Promise<void> {
  const { page, done } = await openSite('/', width);
  try {
    // The real-money site opens at the phone, without the front page.
    const front = page.getByRole('link', { name: 'Make a free call now' }).first();
    if (!new URL(page.url()).pathname.startsWith('/app')) await front.click();
    const button = page.getByRole('button', { name: `Call ${LINE} free` });
    await button.waitFor({ timeout: 60_000 });
    await shot(page, 'c1-free-lines');
    await fits(page);
    const pressed = Date.now();
    await button.click();
    await talking(page);
    const wait = (Date.now() - pressed) / 1000;
    await page.waitForTimeout(700);
    const hangUp = await page.getByRole('button', { name: 'Hang up' }).boundingBox();
    assert.ok(hangUp && hangUp.y >= 0 && hangUp.y + hangUp.height <= page.viewportSize()!.height, 'Hang up is on the screen, wherever the call was started');
    step(`free: ${LINE} answered ${wait.toFixed(1)} s after the first press, with no account`);
    assert.equal(await page.evaluate(() => localStorage.length), 0, 'nothing was stored: there is no account');
    await page.waitForTimeout(talk);
    await shot(page, 'c2-free-call');
    await fits(page);
    await page.getByRole('button', { name: 'Hang up' }).click();
    await page.getByRole('heading', { name: 'You paid nothing' }).waitFor({ timeout: 15_000 });
    await page.getByText('Collected in one Stellar transaction').waitFor({ timeout: 40_000 });
    await shot(page, 'c3-free-over');
    await page.getByRole('link', { name: 'Open the bill and check it' }).click();
    const bill = await checkBill(page, LINE === 'Echo line' ? 6 : 7);
    await shot(page, 'c4-free-bill');
    await fits(page);
    if (process.env.RECORD) recordCollect({ kind: 'free call', at: new Date().toISOString(), site: SITE, bill, transactions: { setAside: bill.collect!.startHash!, collected: bill.settleHash! }, measured: { answeredAfterPressSeconds: Math.round(wait * 10) / 10 } }, await networkOf(page));
  } catch (error) {
    await shot(page, 'c-failed-free');
    throw error;
  } finally {
    await done();
  }
}

async function company(): Promise<void> {
  const { page, done } = await openSite('/app/company', width);
  try {
    await page.getByRole('button', { name: 'Add $2 to this line' }).waitFor({ timeout: 30_000 });
    await shot(page, 'c5-company-start');
    await fits(page);
    await page.getByLabel('First 30 s').check();
    await page.getByText('can carry on in the same call and pay for the rest', { exact: false }).waitFor();
    await page.waitForTimeout(1_500);
    await page.getByRole('button', { name: 'Add $2 to this line' }).click();
    await page.getByRole('heading', { name: 'You are the company' }).waitFor({ timeout: 90_000 });
    const own = page.getByLabel('The company', { exact: true });
    const row = (name: string) => own.locator('.facts div', { hasText: name }).locator('dd').innerText();
    await page.getByRole('button', { name: 'Ring as the caller' }).waitFor();
    await page.waitForFunction(() => !document.querySelector('.amount')?.textContent?.includes('…'), null, { timeout: 30_000 });
    step(`company: ${await own.locator('.amount').innerText()} behind the line`);
    await own.getByRole('button', { name: 'Copy a link for a caller' }).click();
    const link = (await own.locator('.link-text a').getAttribute('href'))!;
    assert.match(link, /\/app\/free#\d+\.30\./, 'the pass is for the first 30 seconds, as chosen');
    await page.getByRole('button', { name: 'Ring as the caller' }).click();
    await talking(page);
    step('company: the caller is talking');
    await page.waitForTimeout(talk);
    const held = await row('Set aside');
    assert.notEqual(held.split(' ')[0], '0', 'money is set aside during the call');
    await shot(page, 'c6-company-call');
    await fits(page);
    await page.getByRole('button', { name: 'Stop the line' }).click();
    const pressed = Date.now();
    await page.getByText('The company stopped paying for this line', { exact: false }).waitFor({ timeout: 40_000 });
    const drop = (Date.now() - pressed) / 1000;
    step(`company: the caller's line died ${drop.toFixed(1)} s after Stop was pressed`);
    await page.getByText('Everything callers did not use is back in your account.').waitFor({ timeout: 60_000 });
    assert.match(await own.locator('.amount').innerText(), /^0 /);
    step(`company: everything else is back, ${await row('Paid for calls')} was paid for the call`);
    await shot(page, 'c7-company-stopped');
    await fits(page);
    const hash = async (text: string) => (await own.locator('.done li', { hasText: text }).locator('a').getAttribute('href'))!.split('/').pop()!;
    const [opened, stopped] = [await hash('Money added to'), await hash('Line stopped')];
    await own.locator('.done li', { hasText: 'The company stopped the line' }).locator('a').click();
    const bill = await checkBill(page, 6);
    if (process.env.RECORD) recordCollect({ kind: 'company', at: new Date().toISOString(), site: SITE, bill, transactions: { opened, setAside: bill.collect!.startHash!, stopped, collected: bill.settleHash! }, measured: { dropAfterStopSeconds: Math.round(drop * 10) / 10 } }, await networkOf(page));

    // The link still opens, in a browser that has never been here, and says the line is stopped.
    const other = await openSite(link.slice(new URL(link).origin.length), width);
    await other.page.getByText('This line has been stopped').waitFor({ timeout: 30_000 });
    assert.equal(await other.page.getByRole('button', { name: /free$/ }).isDisabled(), true);
    await other.page.getByText('The first 30 seconds are free', { exact: false }).waitFor();
    await other.page.goto(`${SITE}/app/free#nonsense`);
    await other.page.reload();
    await other.page.getByRole('heading', { name: 'This link has no free call in it' }).waitFor();
    await other.done();
    step('link: a stopped line and a broken link both say so');
  } catch (error) {
    await shot(page, 'c-failed-company');
    throw error;
  } finally {
    await done();
  }
}

if (process.env.ONLY !== 'company') await free();
if (process.env.ONLY !== 'free') await company();
