/**
 * The whole loop without a browser, on Stellar testnet: open a deposit, pay for a call second by second,
 * stop paying, watch the line drop, then take the rest back without the service.
 *
 *   npm run demo                      starts its own server
 *   npm run demo -- https://site      uses a running one
 *   npm run demo -- --dollars         pays in test dollars (USDC), bought on the test network's market
 *   npm run demo -- https://site --record    also writes the run to evidence/testnet.json
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { Address, Asset, Contract, Keypair, Operation, nativeToScVal } from '@stellar/stellar-sdk';
import type { Bill } from '@tolvo/ledger';
import { Payer, formatAmount } from '@tolvo/meter';
import { WebSocket } from 'ws';
import { Chain, ChainError } from '../apps/server/src/chain.ts';
import { TESTNET, TEST_DOLLARS } from '../apps/server/src/network.ts';
import { record, type Run } from './evidence.ts';

const PAY_FOR = 10;
const args = process.argv.slice(2);
const keep = args.includes('--record');
let site = args.find((arg) => !arg.startsWith('--'))?.replace(/\/$/, '');
const proof: Pick<Run, 'transactions' | 'measured'> = { transactions: {}, measured: {} };
const own: { server?: ChildProcess } = {};

const say = (what: string, detail = '') => console.log(`${what.padEnd(34)} ${detail}`);
const link = (hash: string) => `${TESTNET.explorer}/tx/${hash}`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function ask<T>(path: string, body?: object): Promise<T> {
  const answer = await fetch(site + path, body && {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = (await answer.json()) as T & { message?: string };
  if (!answer.ok) throw new Error(data.message ?? `${path} answered ${answer.status}`);
  return data;
}

async function startOwn(): Promise<void> {
  const port = 8899;
  own.server = spawn(process.execPath, ['apps/server/src/main.ts'], {
    env: { ...process.env, PORT: String(port), DATABASE_PATH: ':memory:', NODE_NO_WARNINGS: '1' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  site = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 60; tries++) {
    if (await fetch(`${site}/api/config`).then((r) => r.ok, () => false)) return;
    await sleep(500);
  }
  throw new Error('The server did not start');
}

async function run(): Promise<void> {
  if (!site) await startOwn();
  const chain = new Chain(TESTNET);
  const { recipient, currencies } = await ask<{ recipient: string; currencies: { code: string; token: string; price: object | null }[] }>('/api/config');
  const paidIn = args.includes('--dollars') ? 'USDC' : 'XLM';
  const currency = currencies.find((one) => one.code === paidIn);
  if (!currency) throw new Error('This service is not taking deposits in dollars right now. Run it without --dollars.');
  if (!currency.price) throw new Error('No price feed right now');

  const caller = Keypair.random();
  const payerKey = Keypair.random();
  await fetch(`${TESTNET.friendbotUrl}?addr=${caller.publicKey()}`);
  if (paidIn === 'USDC') {
    // An ordinary account opens a balance for the token first, then buys some with its test XLM.
    const bought = await chain.sendPlain([
      Operation.changeTrust({ asset: TEST_DOLLARS }),
      Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(), sendMax: '200', destination: caller.publicKey(), destAsset: TEST_DOLLARS, destAmount: '5',
      }),
    ], caller);
    say('Bought 5 test dollars on the test market', link(bought.hash));
  }
  const amount = paidIn === 'USDC' ? 20_000_000n : 200_000_000n;
  const opened = await chain.send(
    Operation.createCustomContract({
      address: new Address(caller.publicKey()),
      wasmHash: Buffer.from(TESTNET.depositCode, 'hex'),
      salt: randomBytes(32),
      constructorArgs: [
        new Address(currency.token).toScVal(),
        new Address(caller.publicKey()).toScVal(),
        nativeToScVal(payerKey.rawPublicKey(), { type: 'bytes' }),
        new Address(recipient).toScVal(),
        nativeToScVal(amount, { type: 'i128' }),
        nativeToScVal(TESTNET.refundWait, { type: 'u32' }),
      ],
    }),
    caller,
  );
  const deposit = String(opened.returned);
  proof.transactions.opened = opened.hash;
  say(`Deposit opened: ${formatAmount(amount)} ${paidIn}`, link(opened.hash));
  await ask(`/api/deposits/${deposit}`);

  const quote = await ask<{ id: string; ratePerSecond: string; settledBefore: string; deposited: string; maxSeconds: number }>(
    '/api/quotes', { deposit, line: 'echo' },
  );
  say('Price', `${formatAmount(BigInt(quote.ratePerSecond))} ${paidIn} a second`);

  const payer = new Payer({
    networkPassphrase: TESTNET.passphrase, deposit,
    settledBefore: BigInt(quote.settledBefore), deposited: BigInt(quote.deposited),
    ratePerSecond: BigInt(quote.ratePerSecond), maxSeconds: quote.maxSeconds,
  }, payerKey);

  await new Promise<void>((done, fail) => {
    const ws = new WebSocket(`${site!.replace(/^http/, 'ws')}/api/meter?call=${quote.id}`);
    const pay = (talked: number) => {
      const seconds = payer.signUpTo(talked).map((s) => ({ second: s.second, signature: Buffer.from(s.signature).toString('hex') }));
      if (seconds.length) ws.send(JSON.stringify({ type: 'paid', seconds }));
    };
    let ticking: NodeJS.Timeout;
    let stoppedAt = 0;
    ws.on('open', () => pay(0));
    ws.on('error', fail);
    ws.on('message', (raw) => {
      const message = JSON.parse(String(raw)) as Record<string, string | number>;
      if (message.type === 'dial') say('Echo line is ringing', 'simulated line, real payments');
      if (message.type === 'answered') {
        const since = Date.now() - Number(message.talkedMs);
        ticking = setInterval(() => {
          const talked = (Date.now() - since) / 1000;
          if (talked >= PAY_FOR && !payer.stopped) {
            payer.stop();
            stoppedAt = Date.now();
            say(`Talked ${PAY_FOR} seconds, stopped paying`, `paid until second ${payer.paidThrough}`);
          }
          pay(talked);
        }, 250);
      }
      if (message.type === 'ended') {
        clearInterval(ticking);
        proof.measured.dropAfterStopSeconds = Math.round((Date.now() - stoppedAt) / 100) / 10;
        say('Line dropped', `${proof.measured.dropAfterStopSeconds.toFixed(1)} s later. ${message.sentence}`);
        say(`Bill for ${message.seconds} seconds`, `${formatAmount(BigInt(message.charge!))} ${paidIn}`);
      }
      if (message.type === 'settled') {
        proof.transactions.collected = String(message.hash);
        say('Bill collected in one transaction', link(String(message.hash)));
        ws.close();
        done();
      }
      if (message.type === 'refused') fail(new Error(String(message.message)));
    });
  });

  const bill = await ask<Bill>(`/api/calls/${quote.id}`);
  const recordedSite = own.server ? 'a local copy started by this script' : site!;

  // From here on the service is not involved at all.
  own.server?.kill();
  const started = await chain.send(new Contract(deposit).call('close_start'), caller);
  proof.transactions.askedBack = started.hash;
  say('Asked for the rest back, alone', link(started.hash));
  const since = Date.now();
  for (;;) {
    await sleep(5_000);
    try {
      const refund = await chain.send(new Contract(deposit).call('refund'), caller);
      proof.transactions.returned = refund.hash;
      proof.measured.refundWaitSeconds = Math.round((Date.now() - since) / 1000);
      say(`Rest returned after ${proof.measured.refundWaitSeconds} s`, link(refund.hash));
      break;
    } catch (error) {
      if (!(error instanceof ChainError && error.reason === 'refused') || Date.now() - since > 240_000) throw error;
    }
  }
  const after = await chain.readDeposit(deposit);
  say('Left in the deposit', `${formatAmount(after!.balance)} ${paidIn}. Collected in total: ${formatAmount(after!.settled)} ${paidIn}`);
  if (keep) record({ kind: 'demo', at: new Date().toISOString(), site: recordedSite, deposit, bill, ...proof });
}

try {
  await run();
} finally {
  own.server?.kill();
}
