/**
 * Re-checks every real phone call on both sites against Stellar, and works out again what the README says about them.
 * It asks public nodes and the public history services. It never asks a Tolvo server.
 *
 *   npm run verify             runs this last
 *   npm run verify:calls       only this
 */
import { readFileSync } from 'node:fs';
import { checkCall } from '@tolvo/collect';
import { patientFetch, type Finding } from '@tolvo/ledger';
import { MAINNET, TESTNET } from '../apps/server/src/network.ts';
import { ourSeconds, readCalls, tally, type RealCall } from './calls.ts';

globalThis.fetch = patientFetch(globalThis.fetch);

const AT_ONCE = 5;
const calls = readCalls();
const found: Finding[][] = [];

function check({ network, bill }: RealCall): Promise<Finding[]> {
  const on = network === 'mainnet' ? MAINNET : TESTNET;
  return checkCall(bill, { passphrase: on.passphrase, node: on.rpcUrl, history: on.historyUrl, depositCode: on.depositCode, collectCode: on.collect!.code });
}

/** A public service that is busy gets a second and a third chance before a check counts as unanswered. An answer that never comes is never a pass. */
async function patiently(call: RealCall): Promise<Finding[]> {
  for (const wait of [2_000, 6_000]) {
    const findings = await check(call).catch(() => null);
    if (findings?.every((finding) => finding.result !== 'unknown')) return findings;
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  return check(call).catch((error: unknown) => [{ what: 'Is this call on Stellar?', result: 'unknown', detail: `nobody answered: ${error instanceof Error ? error.message : 'the node refused'}` }]);
}

console.log(`Every real phone call on both sites: ${calls.length}, each looked up on Stellar\n`);
let next = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let index = next++; index < calls.length; index = next++) found[index] = await patiently(calls[index]!);
}));

let failed = 0;
let unanswered = 0;
for (const [index, { at, network, bill }] of calls.entries()) {
  const wrong = found[index]!.filter((finding) => finding.result === 'no');
  const unknown = found[index]!.filter((finding) => finding.result === 'unknown');
  if (wrong.length) failed++;
  else if (unknown.length) unanswered++;
  console.log(`${wrong.length ? 'FAIL' : unknown.length ? 'SKIP' : 'PASS'}  ${at.slice(0, 16).replace('T', ' ')}  ${network}  ours ${ourSeconds(bill)} s${bill.first ? ' by two payers' : ''}, the phone company's ${bill.carrier?.seconds} s${bill.carrier?.notice ? ', its charge signed' : ''}  ${bill.settleHash}`);
  for (const finding of [...wrong, ...unknown]) console.log(`      ${finding.what}: ${finding.detail}`);
}

const { exact, oneApart, further, signed } = tally(calls);
console.log(`\n${calls.length} calls: ${exact} match to the second, ${oneApart} one second apart, ${further} further apart. ${signed} carry the phone company's own signed charge.`);
const said = /Over all (\d+) real calls on both sites, (\d+) matched exactly/.exec(readFileSync('README.md', 'utf8').replace(/\s+/g, ' '));
if (Number(said?.[1]) !== calls.length || Number(said?.[2]) !== exact) {
  failed++;
  console.log('FAIL  The README gives other numbers.');
} else console.log('PASS  The README gives the same numbers.');
console.log(failed ? `${failed} FAILED.` : unanswered ? `Nothing disagrees. ${unanswered} calls had a check nobody answered; run it again.` : `All ${calls.length} calls hold.`);
process.exit(failed ? 1 : 0);
