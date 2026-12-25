import { Asset, Networks } from '@stellar/stellar-sdk';

/** Public addresses and code hashes this app relies on. */
export const TESTNET = {
  name: 'testnet',
  passphrase: Networks.TESTNET,
  rpcUrl: 'https://soroban-testnet.stellar.org',
  friendbotUrl: 'https://friendbot.stellar.org',
  /** Keeps every past transaction; a node keeps about a week. */
  historyUrl: 'https://horizon-testnet.stellar.org',
  explorer: 'https://stellar.expert/explorer/testnet',
  /** Account contract controlled by a fingerprint (OpenZeppelin stellar-accounts v0.8.0). */
  accountCode: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
  fingerprintVerifier: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
  /** Deposit contract (stellar-experimental/one-way-channel). */
  depositCode: 'aec4018844380c755946487a0b8d25b9665d17373f75a2e5731f1e0d8f7a3565',
  /** Ledgers between asking for a refund alone and being able to take it: about a minute. */
  refundWait: 12,
  tokens: { XLM: Asset.native().contractId(Networks.TESTNET) },
} as const;

export type Network = typeof TESTNET;
