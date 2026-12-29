import { randomBytes } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { parseAmount } from '@tolvo/meter';
import { ECHO } from './lines.ts';
import { MAINNET, REHEARSAL, TESTNET } from './network.ts';

const env = process.env;

function key(name: string): Keypair {
  const secret = env[name];
  // A clone without settings still runs: it makes throwaway test accounts and funds them itself.
  return secret ? Keypair.fromSecret(secret) : Keypair.random();
}

/** A whole number from the settings. A typing mistake must stop the service, not quietly switch a limit off. */
export function whole(name: string, value: string | undefined, otherwise: number, most: number): number {
  if (!value) return otherwise;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > most) throw new Error(`${name} has to be a whole number from 0 to ${most}`);
  return number;
}

/** Our contract sets money aside for at most this long, so no call can be longer. */
const LONGEST_HOLD = 3_600;

const network = { mainnet: MAINNET, rehearsal: REHEARSAL, testnet: TESTNET }[env.STELLAR_NETWORK || 'testnet'];
if (!network) throw new Error('STELLAR_NETWORK has to be testnet, rehearsal or mainnet');
// Throwaway keys would lose real money at the next restart.
if (!network.friendbotUrl && !(env.COLLECT_KEY && env.FEE_KEY)) throw new Error('Set COLLECT_KEY and FEE_KEY: money is real on this network');

const realMoney = network.friendbotUrl === null;
const typed = env.TYPED_CALLS || 'on';
if (!['on', 'listed', 'off'].includes(typed)) throw new Error('TYPED_CALLS has to be on, listed or off');

export const config = {
  network,
  port: whole('PORT', env.PORT, 8890, 65_535),
  host: env.HOST ?? '127.0.0.1',
  databasePath: env.DATABASE_PATH ?? 'data/tolvo.sqlite',
  webRoot: env.WEB_ROOT ?? 'apps/web/dist',
  /** Collects what callers sign. Holds little; it cannot take more than a signed total. */
  collectKey: key('COLLECT_KEY'),
  /** Pays network fees and hands out test money. */
  feeKey: key('FEE_KEY'),
  numberHashKey: env.NUMBER_HASH_KEY ?? randomBytes(32).toString('hex'),
  telnyx: env.TELNYX_API_KEY && env.TELNYX_CONNECTION_ID
    ? {
        apiKey: env.TELNYX_API_KEY,
        connectionId: env.TELNYX_CONNECTION_ID,
        publicKey: env.TELNYX_PUBLIC_KEY ?? '',
        callerNumber: env.CALLER_NUMBER ?? '',
        hideCaller: env.HIDE_CALLER === 'on',
        codeAppId: env.TELNYX_CODE_APP_ID || null,
      }
    : null,
  /** Real calls stop for the day once they have cost us this much. */
  dailyBudgetCents: whole('DAILY_BUDGET_CENTS', env.DAILY_BUDGET_CENTS, 100, 100_000),
  /** Our phone company refuses calls past an hourly number, so we say so before anyone pays. 0 means no such limit. */
  realCallsPerHour: whole('REAL_CALLS_PER_HOUR', env.REAL_CALLS_PER_HOUR, 0, 10_000),
  /** Calls a day that read a company the code for its own line. 0 switches that off. */
  codeCallsPerDay: whole('CODE_CALLS_PER_DAY', env.CODE_CALLS_PER_DAY, 3, 1_000),
  /** New real calls can be switched off without stopping anything else. */
  realCallsOff: env.REAL_CALLS === 'off',
  /** What visitors may dial themselves: any US or Canadian number, only those in our directory, or none. */
  typedCalls: typed as 'on' | 'listed' | 'off',
  /** Callers who pay real money may wait on hold. On the test network a call is a try-out, and we pay for it. */
  longestCallSeconds: whole('LONGEST_CALL_SECONDS', env.LONGEST_CALL_SECONDS, realMoney ? 2_700 : 90, LONGEST_HOLD),
  /** The echo line costs us nothing. Longer than its usual three minutes is for testing a long wait. */
  echoSeconds: whole('ECHO_SECONDS', env.ECHO_SECONDS, ECHO.maxSeconds, LONGEST_HOLD),
  dialledCallsPerDay: whole('DIALLED_CALLS_PER_DAY', env.DIALLED_CALLS_PER_DAY, realMoney ? 10 : 3, 1_000),
  /** The most we pay in network fees for visitors in a day, in units of XLM. Null where fees are free test money. */
  dailyFees: realMoney ? parseAmount(env.DAILY_FEES_XLM || '5') : null,
  /** Lines we put our own real money behind, as ids separated by commas. The test site does it for every line. */
  ownLines: (env.OWN_LINES ?? '').split(',').filter(Boolean),
  /** The same service with the other kind of money: real beside test, or test beside real. */
  otherSite: env.OTHER_SITE?.replace(/\/$/, '') || null,
  /** Free test money for a new account, per currency. Enough for a deposit and a few top-ups. */
  testMoney: { XLM: parseAmount('60'), USDC: parseAmount('6') },
  maxDepositCents: 500,
} as const;

export type Config = typeof config;
