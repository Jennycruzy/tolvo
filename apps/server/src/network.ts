import { Asset, Networks } from '@stellar/stellar-sdk';

/** Circle's test dollars on Stellar's test network. */
export const TEST_DOLLARS = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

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
  tokens: { XLM: Asset.native().contractId(Networks.TESTNET), USDC: TEST_DOLLARS.contractId(Networks.TESTNET) },
} as const;

/**
 * Circle's own route for dollars between Arc's test network and Stellar's. Addresses are from
 * https://developers.circle.com/cctp/references/stellar-contracts and .../references/contract-addresses
 */
export const ARC = {
  name: 'Arc',
  chainId: 5042002,
  rpcUrl: 'https://rpc.testnet.arc.io',
  explorer: 'https://explorer.testnet.arc.io',
  /** Circle's numbers for the two chains. */
  domain: 26,
  stellarDomain: 27,
  /** Dollars on Arc, and the contract that sends them away. */
  usdc: '0x3600000000000000000000000000000000000000',
  messenger: '0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA',
  /** On Stellar: takes in the dollars and passes them on to the account named in the payment. */
  forwarder: 'CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ',
  stellarMessenger: 'CDNG7HXAPBWICI2E3AUBP3YZWZELJLYSB6F5CC7WLDTLTHVM74SLRTHP',
  stellarTransmitter: 'CBJ6MTCKKZG73PMDZCJMSFRD7DQEMI4FKDH7CGDSV4W6FHCRBCQAVVJY',
  attestations: 'https://iris-api-sandbox.circle.com',
} as const;

export type Network = typeof TESTNET;
export type Currency = keyof Network['tokens'];

/** The name of the currency a token address stands for, if it is one we know. */
export function currencyOf(network: Network, token: string): Currency | null {
  return (Object.keys(network.tokens) as Currency[]).find((code) => network.tokens[code] === token) ?? null;
}
