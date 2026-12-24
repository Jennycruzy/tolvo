import { openSite } from './browser.ts';
/** Rings one private line on a running site: node e2e/phone.ts https://site line-id [seconds] */
const [, , , line, seconds = '15'] = process.argv;
const { page, done } = await openSite(`/?line=${line}`);
await page.click('#start');
await page.waitForFunction(() => /^(Deposit ready|Failed)/.test(document.querySelector('#note')?.textContent ?? ''), null, { timeout: 90_000 });
console.log(await page.textContent('#note'));
await page.click('#phone');
for (let i = 0; i < Number(seconds); i++) {
  await page.waitForTimeout(1000);
  const view = JSON.parse((await page.textContent('#view')) || '{}') as { phase?: string; talkedMs?: number; paidThrough?: number; sentence?: string };
  console.log(i + 1, view.phase, Math.round((view.talkedMs ?? 0) / 100) / 10, view.paidThrough, view.sentence ?? '');
  if (view.phase === 'settled' || view.phase === 'refused') break;
}
await done();
