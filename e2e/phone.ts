/** Rings one private line on a running site: node e2e/phone.ts https://site line-id [seconds to talk] */
import { openSite } from './browser.ts';

const [, , , line, talk = '10'] = process.argv;
const { page, done } = await openSite(`/app?line=${line}`);
await page.getByRole('button', { name: 'Start with $2' }).click();
await page.getByRole('button', { name: 'Call the private line' }).click({ timeout: 90_000 });
const answered = await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 }).then(() => true, () => false);
if (answered) {
  console.log('answered');
  await page.waitForTimeout(Number(talk) * 1000);
  await page.getByRole('button', { name: 'Stop paying' }).click();
}
await page.getByRole('button', { name: 'Back to the phone' }).waitFor({ timeout: 60_000 });
console.log(await page.locator('.side h1').textContent(), '|', await page.locator('.payphone .status').textContent());
await done();
