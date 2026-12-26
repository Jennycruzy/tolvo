import { StrKey } from '@stellar/stellar-sdk';
import {
  concat, createPublicClient, createWalletClient, custom, http, parseAbi, stringToHex, toHex,
  type Chain, type EIP1193Provider, type Hex,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { arcTestnet } from 'viem/chains';
import { api, ApiError, type OtherChain } from './api.ts';
import { keepPayment, rememberedPayment, type Payer, type Payment } from './payment.ts';

const DOLLARS = parseAbi(['function approve(address, uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)']);
const MESSENGER = parseAbi([
  'function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)',
]);
/** Circle's word for a transfer that waits until the sending chain cannot undo it. On Arc that takes about a second. */
const FINAL = 2_000;
const GIVE_UP_MS = 180_000;

type Arrival = { state: 'waiting' } | { state: 'arrived'; hash: string };

/** Names the Stellar account in the payment itself, the way Circle's forwarder contract reads it. */
export function addressedTo(account: string): Hex {
  if (!StrKey.isValidContract(account)) throw new Error('Not a Stellar account.');
  return concat([toHex(0, { size: 28 }), toHex(account.length, { size: 4 }), stringToHex(account)]);
}

/** Pays dollars on the other chain and waits until they are in the visitor's account on Stellar. */
export async function payFrom(payer: Payer, other: OtherChain, account: string, amount: bigint, step: (text: string) => void): Promise<Payment> {
  const before = rememberedPayment();
  // A payment that was sent but not used yet is finished first, never paid twice.
  if (before && before.deposit === null && before.account === account && BigInt(before.amount) >= amount) {
    return before.hash === null ? delivered(before, step) : before;
  }

  const chain: Chain = arcTestnet;
  const reader = createPublicClient({ chain, transport: http(other.rpcUrl) });
  // Stellar counts dollars to seven places, the other chain to six.
  const units = (amount + 9n) / 10n;
  const wallet = payer === 'own wallet' ? await ownWallet(chain) : await testWallet(chain, other, units, step);
  const from = wallet.account.address;
  if ((await reader.readContract({ address: other.usdc, abi: DOLLARS, functionName: 'balanceOf', args: [from] })) <= units) {
    throw new ApiError('OTHER_CHAIN_LOW', `That wallet doesn't hold enough dollars on ${other.name} for this deposit and the fee. Nothing was paid.`);
  }

  step(`Paying on ${other.name}.`);
  const done = async (hash: Hex) => {
    const { status } = await reader.waitForTransactionReceipt({ hash, pollingInterval: 300, timeout: 60_000 });
    if (status !== 'success') throw new ApiError('OTHER_CHAIN', `${other.name} did not accept the payment. Your dollars are still there.`);
    return hash;
  };
  await done(await wallet.writeContract({ address: other.usdc, abi: DOLLARS, functionName: 'approve', args: [other.messenger, units] }));
  const forwarder = toHex(StrKey.decodeContract(other.forwarder));
  const { request } = await reader.simulateContract({
    account: wallet.account, address: other.messenger, abi: MESSENGER, functionName: 'depositForBurnWithHook',
    // The forwarder has to be named twice. With any other address here the dollars could never be collected.
    args: [units, other.stellarDomain, forwarder, other.usdc, forwarder, 0n, FINAL, addressedTo(account)],
  });
  const at = Date.now();
  const paid = await wallet.writeContract(request);
  const payment = keepPayment({ paid, account, amount: (units * 10n).toString(), at, hash: null, seconds: null, deposit: null });
  await done(paid);
  return delivered(payment, step);
}

async function delivered(payment: Payment, step: (text: string) => void): Promise<Payment> {
  step('Paid. Circle is moving your dollars to Stellar.');
  const giveUp = Date.now() + GIVE_UP_MS;
  while (Date.now() < giveUp) {
    const arrival = await api<Arrival>('/arrivals', { paid: payment.paid }).catch(() => null);
    if (arrival?.state === 'arrived') {
      return keepPayment({ ...payment, hash: arrival.hash, seconds: Math.round((Date.now() - payment.at) / 1000) });
    }
    await new Promise((next) => setTimeout(next, 1_200));
  }
  throw new ApiError('STILL_MOVING', 'Your dollars are still on their way. We keep watching for them. Press Start again in a minute; you will not pay twice.');
}

async function testWallet(chain: Chain, other: OtherChain, units: bigint, step: (text: string) => void) {
  const account = privateKeyToAccount(generatePrivateKey());
  step(`Putting free test dollars in a wallet on ${other.name}.`);
  await api('/other-chain-money', { address: account.address, cents: Number((units + 9_999n) / 10_000n) });
  return createWalletClient({ account, chain, transport: http(other.rpcUrl) });
}

async function ownWallet(chain: Chain) {
  const provider = (window as unknown as { ethereum: EIP1193Provider }).ethereum;
  const asking = createWalletClient({ chain, transport: custom(provider) });
  const [address] = await asking.requestAddresses();
  if (!address) throw new ApiError('NO_WALLET', 'Your wallet did not share an address, so nothing was paid.');
  await asking.switchChain({ id: chain.id }).catch(() => asking.addChain({ chain }));
  return createWalletClient({ account: address, chain, transport: custom(provider) });
}
