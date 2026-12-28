/**
 * The home page in real Chrome, first with scripts turned off and then with them on.
 *   node e2e/home.ts https://site [folder for screenshots]
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { SITE } from './browser.ts';

const shots = process.argv[3];
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [name, width, scripts] of [['read', 1280, false], ['read', 390, false], ['live', 1280, true], ['live', 390, true]] as const) {
    const page = await (await browser.newContext({ viewport: { width, height: 860 }, javaScriptEnabled: scripts })).newPage();
    const problems: string[] = [];
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    await page.goto(SITE);
    await page.getByRole('heading', { level: 1, name: 'Call real phones from your browser' }).waitFor({ timeout: 10_000 });
    assert.equal(await page.getByRole('heading', { level: 2 }).count(), 7, 'every part of the page is there');
    if (scripts) {
      await page.getByText('Payments stopped').waitFor({ timeout: 15_000 });
      if (shots) await page.screenshot({ path: `${shots}/home-${name}-${width}.png` });
      // The reader takes over: the line comes back, and dies five seconds after they stop paying.
      const phone = page.getByRole('region', { name: 'Example of a call' });
      await phone.getByRole('button', { name: 'Ring again' }).click({ timeout: 10_000 });
      const tall = (await phone.boundingBox())!.height;
      await phone.getByRole('button', { name: 'Stop paying' }).click();
      await phone.getByText('Call ended', { exact: true }).waitFor({ timeout: 8_000 });
      await page.waitForTimeout(1_500);
      assert.equal(await phone.getByText('Call ended', { exact: true }).count(), 1, 'it stays theirs');
      assert.equal((await phone.boundingBox())!.height, tall, 'the page does not jump when the words change');
      // Each picture plays once when it is reached, and ends on the same thing a reader without scripts sees.
      await page.locator('.tape').scrollIntoViewIfNeeded();
      await page.locator('.stamp.on').waitFor({ timeout: 10_000 });
      await page.locator('.pool').scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: 'Stop the line' }).click({ timeout: 10_000 });
      await page.getByText('Back with the company').waitFor({ timeout: 3_000 });
      await page.locator('.printer').scrollIntoViewIfNeeded();
      await page.locator('.ticks .yes').nth(7).waitFor({ timeout: 10_000 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'nothing sticks out sideways');
      await page.getByRole('link', { name: 'Make a free call now' }).click();
      await page.waitForURL('**/app');
      await page.reload();
      await page.locator('.payphone, .lines, main').first().waitFor();
      assert.equal(await page.getByRole('heading', { level: 1, name: 'Call real phones from your browser' }).count(), 0, 'the phone never shows the home page');
    } else {
      assert.equal(await page.locator('.ticks .yes').count(), 8, 'the bill can be read without scripts');
      if (shots) await page.screenshot({ path: `${shots}/home-${name}-${width}.png` });
      await page.goto(`${SITE}/app`);
      await page.locator('noscript p').waitFor({ timeout: 5_000 });
    }
    assert.deepEqual(problems, []);
    console.log(`${name} at ${width}px: scripts ${scripts ? 'on' : 'off'}, fine`);
    await page.context().close();
  }
} finally {
  await browser.close();
}
