/**
 * The numbers the README quotes, measured here and now.
 *
 *   npm run measure
 */
import { Keypair, Networks } from '@stellar/stellar-sdk';
import { Meter, Payer, totalMessage } from '@tolvo/meter';
import { readEvidence } from './evidence.ts';

const DEPOSIT = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const SECONDS = 600;
const key = Keypair.random();
const terms = {
  networkPassphrase: Networks.TESTNET, deposit: DEPOSIT, settledBefore: 0n, deposited: 1_000_000_000n,
  ratePerSecond: 3_334n, maxSeconds: SECONDS,
};
const say = (what: string, value: string) => console.log(`${what.padEnd(58)} ${value}`);

let started = performance.now();
const signed = new Payer(terms, key).signUpTo(0, SECONDS);
const signing = performance.now() - started;

const meter = new Meter({ ...terms, payerKey: key.publicKey() });
started = performance.now();
for (const { second, total, signature } of signed) {
  if (meter.accept(second, total, signature)) throw new Error(`Second ${second} was refused`);
}
const checking = performance.now() - started;

say('Signed message, as the deposit contract checks it', `${totalMessage(terms, signed[0]!.total).length} bytes`);
say(`Signing ${SECONDS} one-second totals (a ten-minute call)`, `${signing.toFixed(0)} ms, ${(signing / SECONDS).toFixed(2)} ms each`);
say(`Checking the same ${SECONDS} totals on the receiving side`, `${checking.toFixed(0)} ms, ${(checking / SECONDS).toFixed(2)} ms each`);
say('Transactions sent while a call is going', '0');
say('Transactions for a whole call, however long', '1');

const { runs } = readEvidence();
const range = (values: number[], unit: string) => (values.length ? `${Math.min(...values)} to ${Math.max(...values)} ${unit}, over ${values.length} recorded runs` : 'no recorded runs yet');
const pick = (name: 'dropAfterStopSeconds' | 'refundWaitSeconds') => runs.map((run) => run.measured[name]).filter((value) => value !== undefined);
say('Line drops after the payments stop', range(pick('dropAfterStopSeconds'), 's'));
say('Rest of the deposit back with the caller, without us', range(pick('refundWaitSeconds'), 's'));
