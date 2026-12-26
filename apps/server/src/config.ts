import { randomBytes } from 'node:crypto';
import { Keypair } from '@stellar/stellar-sdk';
import { parseAmount } from '@tolvo/meter';
import { MAINNET, REHEARSAL, TESTNET } from './network.ts';

const env = process.env;

function key(name: string): Keypair {
  const secret = env[name];
  // A clone without settings still runs: it makes throwaway test accounts and funds them itself.
  return secret ? Keypair.fromSecret(secret) : Keypair.random();
}

const network = { mainnet: MAINNET, rehearsal: REHEARSAL, testnet: TESTNET }[env.STELLAR_NETWORK || 'testnet'];
if (!network) throw new Error('STELLAR_NETWORK has to be testnet, rehearsal or mainnet');
// Throwaway keys would lose real money at the next restart.
if (!network.friendbotUrl && !(env.COLLECT_KEY && env.FEE_KEY)) throw new Error('Set COLLECT_KEY and FEE_KEY: money is real on this network');

export const config = {
  network,
  port: Number(env.PORT ?? 8890),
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
      }
    : null,
  /** Real calls stop for the day once they have cost us this much. */
  dailyBudgetCents: Number(env.DAILY_BUDGET_CENTS ?? 100),
  /** Our phone company refuses calls past an hourly number, so we say so before anyone pays. 0 means no such limit. */
  realCallsPerHour: Number(env.REAL_CALLS_PER_HOUR || 0),
  /** New real calls can be switched off without stopping anything else. */
  realCallsOff: env.REAL_CALLS === 'off',
  /** With typed calls off, visitors can ring only the lines this server lists. */
  typedCallsOff: env.TYPED_CALLS === 'off',
  /** Free test money for a new account, per currency. Enough for a deposit and a few top-ups. */
  testMoney: { XLM: parseAmount('60'), USDC: parseAmount('6') },
  maxDepositCents: 500,
} as const;

export type Config = typeof config;
