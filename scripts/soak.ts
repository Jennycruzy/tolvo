/**
 * Works our own contract hard on Stellar's test network, against the deployed code and Stellar's real clock.
 * Several companies open lines at once. Each line gets calls that are paid, dropped or cheated on, in random
 * order, and after every step the pool on Stellar must be exactly what a separate count here says it is.
 *
 *   npm run soak                              3 lines, 4 calls each: about two minutes
 *   npm run soak -- --lines 5 --calls 10 --record    also writes evidence/soak.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Address, Contract, Keypair, nativeToScVal, type xdr } from '@stellar/stellar-sdk';
import { invite, readCode, readPool, signTalked, type PoolRef } from '@tolvo/collect';
import { Chain, ChainError, againIfBeaten, type Sent } from '../apps/server/src/chain.ts';
import { TESTNET } from '../apps/server/src/network.ts';

const { values } = parseArgs({ options: { lines: { type: 'string', default: '3' }, calls: { type: 'string', default: '4' }, record: { type: 'boolean', default: false } } });
const { contract, code } = TESTNET.collect!;
const PRICE = 3_334n;
const PUT_IN = 20_000_000n;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const u32 = (value: number) => nativeToScVal(value, { type: 'u32' });
const i128 = (value: bigint) => nativeToScVal(value, { type: 'i128' });
const raw = (value: Uint8Array) => nativeToScVal(Buffer.from(value), { type: 'bytes' });
const account = (key: Keypair) => new Address(key.publicKey()).toScVal();
const pick = (below: number) => Math.floor(Math.random() * below);

const chain = new Chain(TESTNET);
const count = { paid: 0, dropped: 0, cheatsTried: 0, cheatsRefused: 0, poolChecks: 0, opensSentAgain: 0 };
const transactions: string[] = [];

/** A public node now and then refuses a request or lags. That is the network's weather, not the contract. */
async function patient<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await work();
    } catch (error) {
      // Once the network has taken a transaction, sending it again could do the thing twice.
      if (tries === 5 || (error instanceof ChainError && (error.hash !== null || error.reason === 'refused'))) throw error;
      await sleep(1_500 * tries);
    }
  }
}

async function send(fn: string, args: xdr.ScVal[], payer: Keypair): Promise<Sent> {
  const sent = await patient(() => chain.send(new Contract(contract).call(fn, ...args), payer));
  transactions.push(sent.hash);
  return sent;
}

async function fund(): Promise<Keypair> {
  const key = Keypair.random();
  await patient(async () => {
    const answer = await fetch(`${TESTNET.friendbotUrl}?addr=${key.publicKey()}`);
    if (!answer.ok) throw new Error(`Test accounts: ${answer.status}`);
  });
  return key;
}

async function line(name: number): Promise<void> {
  const [sponsor, collector] = await Promise.all([fund(), fund()]);
  const poolKey = Keypair.random();
  let opens = 0;
  const opened = await againIfBeaten(() => { opens++; return send('open', [
    account(sponsor), new Address(TESTNET.tokens.XLM).toScVal(), account(collector), raw(poolKey.rawPublicKey()),
    nativeToScVal('soak', { type: 'string' }), i128(PRICE), i128(PUT_IN),
  ], sponsor); });
  count.opensSentAgain += opens - 1;
  const ref: PoolRef = { networkPassphrase: TESTNET.passphrase, contract, pool: Number(opened.returned) };
  const terms = invite(ref, poolKey, { seconds: 3_600, expires: Math.floor(Date.now() / 1000) + 7_200 });
  const pass = raw(terms.key.rawPublicKey());
  const mine = { free: PUT_IN, held: 0n, paid: 0n };

  const agree = async (after: string): Promise<void> => {
    let seen = '';
    const want = `free ${mine.free}, held ${mine.held}, paid ${mine.paid}`;
    // A second node behind the same address can be a ledger or two late.
    for (let tries = 0; tries < 10; tries++) {
      const pool = await patient(() => readPool(chain.rpc, contract, ref.pool));
      seen = pool ? `free ${pool.free}, held ${pool.held}, paid ${pool.paid}` : 'no pool';
      if (seen === want) {
        count.poolChecks++;
        return;
      }
      await sleep(1_500);
    }
    throw new Error(`Line ${name}, after ${after}: Stellar says ${seen}; it should be ${want}`);
  };
  /** Something the contract has to refuse, whatever the reason. */
  const cheat = async (what: string, fn: string, args: xdr.ScVal[], payer = collector): Promise<void> => {
    count.cheatsTried++;
    try {
      await send(fn, args, payer);
    } catch (error) {
      if (!(error instanceof ChainError) || error.reason !== 'refused') throw error;
      count.cheatsRefused++;
      return;
    }
    throw new Error(`Line ${name}: the contract allowed ${what}`);
  };
  const talked = (call: number, seconds: number, key = terms.key) => raw(signTalked(ref, call, seconds, key));
  const start = (seconds: number) => [u32(ref.pool), pass, u32(terms.seconds), nativeToScVal(terms.expires, { type: 'u64' }), raw(terms.signature), u32(seconds)];

  await agree('opening');
  let last: { call: number; seconds: number } | null = null;
  for (let turn = 1; turn <= Number(values.calls); turn++) {
    const most = 60 + pick(120);
    const call = Number((await send('start', start(most), collector)).returned);
    mine.free -= PRICE * BigInt(most);
    mine.held += PRICE * BigInt(most);
    await agree('a start');

    const waited = 8 + pick(8);
    await sleep(waited * 1_000);
    const seconds = 1 + pick(3);
    const cheats: [string, string, xdr.ScVal[], Keypair?][] = [
      ['seconds that have not passed yet', 'collect', [u32(ref.pool), pass, u32(most), talked(call, most)]],
      ['more than was set aside', 'collect', [u32(ref.pool), pass, u32(most + 1), talked(call, most + 1)]],
      ['seconds signed by someone else', 'collect', [u32(ref.pool), pass, u32(seconds), talked(call, seconds, Keypair.random())]],
      ['more seconds than were signed', 'collect', [u32(ref.pool), pass, u32(seconds + 1), talked(call, seconds)]],
      ['two calls at once on one pass', 'start', start(20)],
      ['taking money set aside for a call', 'withdraw', [u32(ref.pool), i128(mine.free + 1n)], sponsor],
      ['the company freeing a live call early', 'release', [u32(ref.pool), pass, account(sponsor)], sponsor],
    ];
    if (last) cheats.push(["an earlier call's signature again", 'collect', [u32(ref.pool), pass, u32(last.seconds), talked(last.call, last.seconds)]]);
    for (let tries = 0; tries < 3; tries++) await cheat(...cheats.splice(pick(cheats.length), 1)[0]!);

    if (pick(4) === 0) {
      await send('release', [u32(ref.pool), pass, account(collector)], collector);
      count.dropped++;
    } else {
      await send('collect', [u32(ref.pool), pass, u32(seconds), talked(call, seconds)], collector);
      mine.free -= PRICE * BigInt(seconds);
      mine.paid += PRICE * BigInt(seconds);
      last = { call, seconds };
      count.paid++;
    }
    mine.free += PRICE * BigInt(most);
    mine.held -= PRICE * BigInt(most);
    await agree('a call');
    console.log(`line ${name}, call ${turn} of ${values.calls}: Stellar agrees to the last unit`);
  }
  await send('stop', [u32(ref.pool)], sponsor);
  mine.free = 0n;
  await agree('stopping');
  await cheat('a call on a stopped line', 'start', start(20));
}

const onStellar = await patient(() => readCode(chain.rpc, contract));
if (onStellar !== code) throw new Error(`The contract runs ${onStellar}, not the code this repository builds`);
const begun = Date.now();
const results = await Promise.allSettled(Array.from({ length: Number(values.lines) }, (_, index) => line(index + 1)));
const broken = results.flatMap((result) => (result.status === 'rejected' ? [(result.reason as Error).message] : []));
const summary = { at: new Date(begun).toISOString(), contract, code, lines: Number(values.lines), minutes: Math.round((Date.now() - begun) / 6_000) / 10, ...count, transactions: transactions.length };
console.log(summary);
for (const problem of broken) console.error(`BROKEN: ${problem}`);
if (!broken.length && values.record) {
  mkdirSync('evidence', { recursive: true });
  writeFileSync('evidence/soak.json', `${JSON.stringify({ ...summary, hashes: transactions }, null, 2)}\n`);
}
console.log(broken.length ? `${broken.length} lines failed.` : 'Every pool added up after every step, and every cheat was refused.');
process.exit(broken.length ? 1 : 0);
