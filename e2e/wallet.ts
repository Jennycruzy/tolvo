/**
 * Pays a deposit from a visitor's own browser wallet on the other chain.  node e2e/wallet.ts https://site
 * The wallet is a stand-in that asks and signs the way browser wallets do, with a real key and real test dollars.
 * It starts on the wrong network, and with FLAKY=1 the visitor refuses the deposit once after the dollars have moved.
 */
import assert from 'node:assert/strict';
import { createWalletClient, http, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { arcTestnet } from 'viem/chains';
import { SITE, openSite } from './browser.ts';

const account = privateKeyToAccount(generatePrivateKey());
const wallet = createWalletClient({ account, chain: arcTestnet, transport: http() });
const gift = await fetch(`${SITE}/api/other-chain-money`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: account.address, cents: 200 }),
});
assert.equal(gift.status, 200, await gift.text());

const asked: string[] = [];
let chain = '0x1';
const { page, done } = await openSite('/', Number(process.env.WIDTH ?? 1280));
await page.exposeFunction('walletAsks', async ({ method, params }: { method: string; params?: any[] }) => {
  asked.push(method);
  if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account.address];
  if (method === 'eth_chainId') return chain;
  if (method === 'wallet_switchEthereumChain') { chain = params![0].chainId; return null; }
  if (method === 'eth_sendTransaction') {
    assert.equal(Number(chain), arcTestnet.id, 'asked to sign on the wrong network');
    const { to, data, value } = params![0] as { to: Hex; data: Hex; value?: Hex };
    return wallet.sendTransaction({ to, data, value: value ? BigInt(value) : 0n });
  }
  return wallet.request({ method, params } as never);
});
await page.addInitScript(() => { (window as any).ethereum = { request: (ask: object) => (window as any).walletAsks(ask), on() {}, removeListener() {} }; });

try {
  await page.goto(`${SITE}/app`);
  await page.getByLabel('Dollars on another chain', { exact: false }).check({ timeout: 20_000 });
  if (process.env.FLAKY) {
    let refused = false;
    await page.route('**/api/fees', async (route) => {
      const opening = asked.includes('eth_sendTransaction');
      if (!opening || refused) return route.continue();
      refused = true;
      await route.fulfill({ status: 502, json: { success: false, error: 'refused by the test', errorCode: 'ONCHAIN_FAILED' } });
    });
  }
  await page.getByRole('button', { name: 'Pay from my own wallet instead' }).click();
  if (process.env.FLAKY) {
    await page.getByText('refused by the test').waitFor({ timeout: 90_000 });
    const paidBefore = asked.filter((method) => method === 'eth_sendTransaction').length;
    await page.reload();
    await page.getByLabel('Dollars on another chain', { exact: false }).check({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Pay from my own wallet instead' }).click();
    await page.locator('.paid-from').waitFor({ timeout: 90_000 });
    assert.equal(asked.filter((method) => method === 'eth_sendTransaction').length, paidBefore, 'the visitor paid twice');
    console.log('the deposit failed once and the page was reloaded: the same payment was used, not a second one');
  }
  await page.locator('.paid-from').waitFor({ timeout: 90_000 });
  assert.ok(asked.includes('wallet_switchEthereumChain'));
  assert.equal(asked.filter((method) => method === 'eth_sendTransaction').length, 2, 'one approval and one payment');
  console.log((await page.locator('.paid-from').innerText()).replace(/\s+/g, ' '));
  console.log('own wallet: switched network, approved, paid, and the deposit opened');
} catch (error) {
  console.log(await page.locator('.status').allTextContents());
  throw error;
} finally {
  await done();
}
