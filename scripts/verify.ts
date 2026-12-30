/**
 * Re-checks every recorded run, and every transaction and contract named in the README, against Stellar.
 * It asks a public node and the public history service. It never asks a Tolvo server.
 *
 *   npm run verify              both networks
 *   node scripts/verify.ts mainnet
 */
import { existsSync, readFileSync } from 'node:fs';
import { rpc, xdr } from '@stellar/stellar-sdk';
import { checkCall, checkCollectBill, readCode, readHeld, readPass, readPool } from '@tolvo/collect';
import { patientFetch } from '@tolvo/ledger';
import { ARC, MAINNET, TESTNET } from '../apps/server/src/network.ts';
import { evidenceFile, readCarried, readCollect, readEvidence } from './evidence.ts';

let failed = 0;
let passed = 0;
globalThis.fetch = patientFetch(globalThis.fetch);
process.on('uncaughtException', (error) => {
  console.log(`\nStopped early: a public service did not answer (${error.message}). ${failed ? `${failed} checks had failed.` : 'Nothing had failed.'} Run it again in a minute.`);
  process.exit(1);
});

const NETWORK = process.argv[2] === 'mainnet' ? MAINNET : TESTNET;
const EVIDENCE_FILE = evidenceFile(NETWORK.name);

const node = new rpc.Server(NETWORK.rpcUrl);
const history = NETWORK.historyUrl;

function line(ok: boolean | null, what: string, detail = ''): void {
  if (ok === false) failed++;
  if (ok === true) passed++;
  console.log(`${ok === null ? 'SKIP' : ok ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`);
}

/** The company's part of a call with two payers has two transactions of its own. */
const ofFirst = (first: { settleHash: string | null; collect?: { startHash: string | null } | undefined } | null | undefined): string[] =>
  first ? [first.collect?.startHash, first.settleHash].filter((hash): hash is string => Boolean(hash)) : [];

interface Past { successful: boolean; ledger: number; fee_account: string; source_account: string }
const seen = new Map<string, Past | null>();
async function past(hash: string): Promise<Past | null> {
  if (!seen.has(hash)) {
    const answer = await fetch(`${history}/transactions/${hash}`, { signal: AbortSignal.timeout(20_000) });
    if (!answer.ok && answer.status !== 404) throw new Error(`The history service answered ${answer.status}`);
    seen.set(hash, answer.ok ? ((await answer.json()) as Past) : null);
  }
  return seen.get(hash)!;
}

const evidence = readEvidence(EVIDENCE_FILE);
if (NETWORK !== TESTNET && evidence.runs.length === 0) process.exit(0);
const latest = (await node.getLatestLedger()).sequence;
const names = { accountMade: 'fingerprint account made', paidElsewhere: 'dollars paid on Arc', arrived: 'the same dollars arrived on Stellar', opened: 'deposit opened', collected: 'bill collected', askedBack: 'caller asked for the rest, alone', returned: 'rest returned to the caller' };

// The test network is wiped from time to time. Old runs then no longer exist, which is not a failure of ours.
const first = evidence.runs.map((run) => run.transactions.opened)[0];
const wiped = first !== undefined && (await past(first)) === null && !(await node.getContractWasmByHash(NETWORK.depositCode, 'hex').then(() => true, () => false));
if (wiped) {
  console.log(`Stellar's test network has been reset since these runs were recorded (it is at ledger ${latest}).`);
  console.log('The recorded transactions no longer exist there. Run `npm run demo -- --record` to make a fresh run, then verify again.');
  process.exit(0);
}

console.log(`Checking ${evidence.runs.length} recorded runs in ${EVIDENCE_FILE} against ${NETWORK.rpcUrl} and ${history}\n`);
for (const [index, run] of evidence.runs.entries()) {
  console.log(`Run ${index + 1}: ${run.kind === 'browser' ? 'a visit in Chrome with a fingerprint account' : 'the headless demo'}${run.bill.carrier ? ', calling a real phone' : ''}, ${run.at.slice(0, 16).replace('T', ' ')} UTC`);
  for (const [name, hash] of Object.entries(run.transactions)) {
    if (name === 'paidElsewhere') {
      const answer = await fetch(ARC.rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [hash] }), signal: AbortSignal.timeout(20_000) });
      const { result } = (await answer.json()) as { result: { status: string; to: string; blockNumber: string } | null };
      line(result?.status === '0x1' && result.to.toLowerCase() === ARC.messenger.toLowerCase(), `${names[name]}: ${hash}`, result ? `Arc block ${Number(result.blockNumber)}` : 'not found');
      continue;
    }
    const found = await past(hash);
    line(found?.successful === true, `${names[name as keyof typeof names]}: ${hash}`, found ? `ledger ${found.ledger}` : 'not found');
  }

  for (const [step, hash] of ofFirst(run.bill.first).entries()) {
    const found = await past(hash);
    line(found?.successful === true, `the company's part ${step === 0 ? 'set aside' : 'collected'}: ${hash}`, found ? `ledger ${found.ledger}` : 'not found');
  }
  const setAside = run.bill.collect?.startHash;
  if (setAside) {
    const found = await past(setAside);
    line(found?.successful === true, `the most the caller could owe set aside, before it rang: ${setAside}`, found ? `ledger ${found.ledger}` : 'not found');
  }
  const findings = await checkCall(run.bill, { passphrase: NETWORK.passphrase, depositCode: NETWORK.depositCode, collectCode: NETWORK.collect?.code ?? '', node: NETWORK.rpcUrl, history });
  for (const finding of findings) line(finding.result === 'unknown' ? null : finding.result === 'yes', `bill: ${finding.what}`, finding.detail);

  const deposit = await readHeld(node, NETWORK.passphrase, run.deposit);
  if (run.transactions.returned) line(deposit !== null && deposit.balance === 0n, 'the deposit is empty: everything not billed went back', deposit ? `${deposit.balance} units left` : 'deposit not found');

  if (run.kind === 'browser' && run.feePayer) {
    line(deposit !== null && deposit.caller.startsWith('C'), 'the caller is a fingerprint account, a contract with no key of its own', deposit?.caller.slice(0, 8) ?? '');
    for (const name of ['accountMade', 'opened'] as const) {
      const hash = run.transactions[name];
      if (!hash) continue;
      const found = await past(hash);
      line(found?.fee_account === run.feePayer, `${names[name]}: the service paid the network fee, the visitor paid none`, `fee account ${found?.fee_account.slice(0, 8) ?? 'unknown'}`);
    }
    for (const name of ['askedBack', 'returned'] as const) {
      const hash = run.transactions[name];
      if (!hash) continue;
      const found = await past(hash);
      line(found !== null && found.fee_account !== run.feePayer && found.source_account !== run.feePayer, `${names[name]}: the service's account took no part`, `sent and paid for by ${found?.fee_account.slice(0, 8) ?? 'unknown'}`);
    }
  }
  console.log('');
}

// Calls a company paid for, through Tolvo's own contract.
if (NETWORK.collect) {
  const { contract, code } = NETWORK.collect;
  const runs = readCollect(NETWORK.name);
  console.log(`Tolvo's own contract, and ${runs.length} calls it paid for`);
  line((await readCode(node, contract)) === code, 'the contract runs the code this repository builds', `code ${code.slice(0, 12)}…, rebuild it with: stellar contract build --locked`);
  const did = { opened: 'money put behind the line', setAside: 'the most this call could cost set aside, before it rang', stopped: 'the company stopped the line', collected: 'the seconds talked collected' };
  for (const run of runs) {
    console.log(`\n${run.kind === 'company' ? 'A company stops its line during a call' : 'A caller with no account rings free'}${run.bill.carrier ? ', calling a real phone' : ''}, ${run.at.slice(0, 16).replace('T', ' ')} UTC`);
    for (const [name, hash] of Object.entries(run.transactions)) {
      const found = await past(hash);
      line(found?.successful === true, `${did[name as keyof typeof did]}: ${hash}`, found ? `ledger ${found.ledger}` : 'not found');
    }
    const findings = await checkCollectBill(run.bill, { passphrase: NETWORK.passphrase, collectCode: code, node: NETWORK.rpcUrl, history });
    for (const finding of findings) line(finding.result === 'unknown' ? null : finding.result === 'yes', `bill: ${finding.what}`, finding.detail);
    const pass = await readPass(node, contract, run.bill.collect.pool, run.bill.collect.pass);
    line(pass.live === null, 'nothing is left set aside for the call');
    if (run.kind === 'company') {
      const pool = await readPool(node, contract, run.bill.collect.pool);
      line(pool !== null && pool.stoppedAt !== null && pool.free + pool.held === 0n, 'the line is stopped and all money it did not use is back with the company', pool ? `${pool.free + pool.held} units left` : 'not found');
    }
  }
  console.log('');
}

// Calls with two payers: the start from a company's money in our contract, the rest from the caller's own deposit.
for (const { at, bill } of NETWORK.collect ? readCarried(NETWORK.name) : []) {
  console.log(`One call, two payers${bill.carrier ? ', calling a real phone' : ''}, ${at.slice(0, 16).replace('T', ' ')} UTC`);
  line(bill.first?.endedAt === bill.startedAt, 'the caller\'s part begins the moment the company\'s part ends', `${bill.first?.seconds} s, then ${bill.seconds} s`);
  const findings = await checkCall(bill, { passphrase: NETWORK.passphrase, depositCode: NETWORK.depositCode, collectCode: NETWORK.collect!.code, node: NETWORK.rpcUrl, history });
  for (const finding of findings) line(finding.result === 'unknown' ? null : finding.result === 'yes', `bill: ${finding.what}`, finding.detail);
  console.log('');
}

// Whatever the README and the recorded runs show must exist. A hash or address nobody can find is treated as a failure.
if (NETWORK === TESTNET && existsSync('README.md')) {
  const text = ['README.md', 'docs/recorded-runs.md'].filter((file) => existsSync(file)).map((file) => readFileSync(file, 'utf8')).join('\n');
  const known = new Set([...evidence.runs, ...readEvidence(evidenceFile('mainnet')).runs].flatMap((run) => [...Object.values(run.transactions), run.deposit, ...ofFirst(run.bill.first), ...(run.bill.collect?.startHash ? [run.bill.collect.startHash] : [])]).concat(['testnet', 'mainnet'].flatMap(readCollect).flatMap((run) => Object.values(run.transactions))));
  const hashes = [...new Set(text.match(/\b[0-9a-f]{64}\b/g) ?? [])];
  // Main network contracts named in the README are checked in the main network's own half.
  const contracts = [...new Set(text.match(/\bC[A-Z2-7]{55}\b/g) ?? [])].filter((address) => address !== MAINNET.collect!.contract && address !== MAINNET.fingerprintVerifier);
  console.log(`README and recorded runs: ${hashes.length} hashes and ${contracts.length} contract addresses`);
  for (const hash of hashes) {
    if (known.has(hash)) line(true, `${hash}`, 'a recorded run, checked above');
    else if ((await past(hash))?.successful) line(true, `${hash}`, `transaction in ledger ${(await past(hash))!.ledger}`);
    else line(await node.getContractWasmByHash(hash, 'hex').then(() => true, () => false), `${hash}`, 'contract code on the ledger');
  }
  for (const address of contracts) {
    if (known.has(address)) line(true, address, 'a recorded deposit, checked above');
    else line(await node.getContractData(address, xdr.ScVal.scvLedgerKeyContractInstance()).then(() => true, () => false), address, 'contract on the ledger');
  }
  console.log('');
}

console.log(failed ? `${failed} FAILED, ${passed} passed.` : `All ${passed} checks passed.`);
process.exit(failed ? 1 : 0);
