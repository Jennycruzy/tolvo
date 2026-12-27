import { Asset, Networks } from '@stellar/stellar-sdk';

/** Circle's test dollars on Stellar's test network. */
export const TEST_DOLLARS = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');

/** Circle's dollars on the main network. */
const REAL_DOLLARS = new Asset('USDC', 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN');

export type Currency = 'XLM' | 'USDC';

export interface Network {
  name: string; passphrase: string; rpcUrl: string; friendbotUrl: string | null; historyUrl: string; explorer: string;
  accountCode: string; fingerprintVerifier: string; depositCode: string; refundWait: number; priceFeed: string;
  tokens: Record<Currency, string>;
  /** The dollars above as an ordinary asset, which an ordinary account has to accept before it can hold them. */
  dollar: Asset;
  /** Our own contract, for calls a company pays for (contracts/collect). Null where it is not deployed. */
  collect: { contract: string; code: string } | null;
}

/** Public addresses and code hashes this app relies on. */
export const TESTNET: Network = {
  name: 'testnet',
  passphrase: Networks.TESTNET,
  rpcUrl: 'https://soroban-testnet.stellar.org',
  /** Makes free test accounts. Null where money is real. */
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
  /** Reflector's public price feed for tokens outside Stellar. */
  priceFeed: 'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63',
  tokens: { XLM: Asset.native().contractId(Networks.TESTNET), USDC: TEST_DOLLARS.contractId(Networks.TESTNET) },
  dollar: TEST_DOLLARS,
  collect: {
    contract: 'CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6',
    code: '132f413770f04c053c7d589aeeab3795fc39fd16529bbba8ea75f30e500fb3d4',
  },
};

/** Stellar's main network, where money is real: no free accounts, no test money, and the same contract code. */
export const MAINNET: Network = {
  ...TESTNET,
  name: 'mainnet',
  passphrase: Networks.PUBLIC,
  /** Any public node will do. The browser uses the same one, and a bill can be checked against any other. */
  rpcUrl: process.env.RPC_URL || 'https://mainnet.sorobanrpc.com',
  friendbotUrl: null,
  historyUrl: 'https://horizon.stellar.org',
  explorer: 'https://stellar.expert/explorer/public',
  fingerprintVerifier: process.env.FINGERPRINT_VERIFIER || 'CCLA3LADZQQOLQKU64J3WQPNSRNHMGLGEDSORU6CQGFYZBKUUPCF72X6',
  priceFeed: 'CAFJZQWSED6YAWZU3GWRTOCNPPCGBN32L7QV43XX5LZLFTK6JLN34DLN',
  tokens: {
    XLM: Asset.native().contractId(Networks.PUBLIC),
    USDC: REAL_DOLLARS.contractId(Networks.PUBLIC),
  },
  dollar: REAL_DOLLARS,
  collect: { contract: process.env.COLLECT_CONTRACT || 'CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T', code: TESTNET.collect!.code },
};

/** The test network with the main network's rules, for trying a real-money run without real money. */
export const REHEARSAL: Network = {
  ...TESTNET, friendbotUrl: null, fingerprintVerifier: process.env.FINGERPRINT_VERIFIER ?? TESTNET.fingerprintVerifier,
};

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


/** The name of the currency a token address stands for, if it is one we know. */
export function currencyOf(network: Network, token: string): Currency | null {
  return (Object.keys(network.tokens) as Currency[]).find((code) => network.tokens[code] === token) ?? null;
}
