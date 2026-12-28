/**
 * Checks a Tolvo phone bill against Stellar, without asking the Tolvo service anything.
 *
 *   npm run check-bill -- tolvo-bill-<id>.json            a file saved from the bill page
 *   npm run check-bill -- https://site/app/calls/<id>     or a link; the site is asked only for the bill
 *
 * Options: --node <Stellar RPC address>  --history <history service address>
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { checkCollectBill, type CollectBill } from '@tolvo/collect';
import { checkBill, onceListed, type Bill } from '@tolvo/ledger';
import { MAINNET, TESTNET } from '../apps/server/src/network.ts';

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: { node: { type: 'string' }, history: { type: 'string' } },
});
const [from] = positionals;
if (!from) {
  console.error('Give a saved bill file or a bill link. See the top of scripts/check-bill.ts.');
  process.exit(2);
}

async function load(where: string): Promise<Bill> {
  const link = /^(https?:\/\/[^/]+)\/app\/calls\/([0-9a-f]{24})$/.exec(where);
  if (!link) return JSON.parse(await readFile(where, 'utf8')) as Bill;
  const answer = await fetch(`${link[1]}/api/calls/${link[2]}`);
  if (!answer.ok) throw new Error(`The site answered ${answer.status} for that bill`);
  return (await answer.json()) as Bill;
}

const bill = await load(from);
const network = (bill as { network?: string }).network === 'mainnet' ? MAINNET : TESTNET;
const node = values.node ?? network.rpcUrl;
const history = values.history ?? network.historyUrl;
console.log(`Bill ${bill.id}: ${bill.seconds ?? 0} seconds, deposit ${bill.deposit}`);
console.log(`Asking ${node} and ${history}\n`);

const against = { passphrase: network.passphrase, node, history };
// A bill a company paid is checked against its pool, any other against the caller's deposit.
const code = (bill as Partial<CollectBill>).collect ? network.collect?.code : undefined;
const findings = await onceListed(() => (code
  ? checkCollectBill(bill as CollectBill, { ...against, collectCode: code })
  : checkBill(bill, { ...against, depositCode: network.depositCode })));
const mark = { yes: 'YES       ', no: 'NO        ', unknown: "CAN'T TELL" };
for (const finding of findings) console.log(`${mark[finding.result]}  ${finding.what}\n            ${finding.detail}`);
const wrong = findings.filter((finding) => finding.result === 'no').length;
console.log(wrong ? `\n${wrong} check${wrong > 1 ? 's' : ''} failed.` : '\nNothing on this bill disagrees with Stellar.');
process.exit(wrong ? 1 : 0);
