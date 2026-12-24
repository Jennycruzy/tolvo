import { openSite } from './browser.ts';
const { page, done } = await openSite('/');
const at = Date.now();
await page.click('#start');
for (let i = 0; i < 90; i++) {
  await page.waitForTimeout(1000);
  const note = await page.textContent('#note');
  if (note && !note.startsWith('Working')) break;
}
console.log(((Date.now() - at) / 1000).toFixed(1), 's', await page.textContent('#note'), '|', await page.textContent('#address'), '|', await page.textContent('#deposit'));
if ((await page.textContent('#note'))?.startsWith('Deposit ready')) {
  await page.click('#echo');
  await page.waitForTimeout(12000);
  console.log('talking', (await page.textContent('#view'))?.replace(/\s+/g, ' '));
  await page.click('#stop');
  await page.waitForTimeout(14000);
  console.log('after', (await page.textContent('#view'))?.replace(/\s+/g, ' '));
}
await done();
