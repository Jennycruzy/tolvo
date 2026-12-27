/**
 * Gets a network ready for this service, once: puts the public deposit code there if it is missing, starts the
 * collecting account, and deploys the public fingerprint checker and, with --collect, our own contract. Needs COLLECT_KEY and a funded FEE_KEY.
 *
 *   STELLAR_NETWORK=mainnet node scripts/network-setup.ts          says what is missing and what it costs
 *   STELLAR_NETWORK=mainnet node scripts/network-setup.ts --pay    does it
 *   ... --pay --collect    and puts our own contract there, for calls a company pays for
 */
import { randomBytes } from 'node:crypto';
import { Address, Operation, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import { Chain } from '../apps/server/src/chain.ts';
import { config } from '../apps/server/src/config.ts';
import { takesDollars } from '../apps/server/src/dollars.ts';
import { TESTNET } from '../apps/server/src/network.ts';

/** OpenZeppelin's public fingerprint checker, the code the test network's one runs. */
const CHECKER_CODE = 'e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76';
const FEE_AT_MOST = { deposit: 130_000_000n, collect: 230_000_000n };
const pay = process.argv.includes('--pay');
const { network, feeKey, collectKey } = config;
const chain = new Chain(network);
const there = (code: string) => chain.rpc.getContractWasmByHash(code, 'hex').then(() => true, () => false);

console.log(`${network.name}, paid by ${feeKey.publicKey()}`);
/** Copies public contract code from the test network, where it runs already. Its name on Stellar is its own hash. */
async function copyCode(name: string, code: string, atMost: bigint): Promise<void> {
  if (await there(code)) return console.log(`${name}: already there`);
  const wasm = await new rpc.Server(TESTNET.rpcUrl).getContractWasmByHash(code, 'hex');
  const upload = Operation.uploadContractWasm({ wasm });
  const draft = new TransactionBuilder(await chain.rpc.getAccount(feeKey.publicKey()), { fee: '10000', networkPassphrase: network.passphrase }).addOperation(upload).setTimeout(60).build();
  const trial = await chain.rpc.simulateTransaction(draft);
  if (rpc.Api.isSimulationError(trial)) throw new Error(trial.error);
  console.log(`${name}: missing, costs up to ${Number(trial.minResourceFee) / 1e7} XLM`);
  if (pay) console.log(`  uploaded in ${(await chain.send(upload, feeKey, atMost)).hash}`);
}

await copyCode('Deposit code', network.depositCode, FEE_AT_MOST.deposit);
if (await chain.rpc.getAccount(collectKey.publicKey()).then(() => true, () => false)) console.log('Collecting account: already there');
else {
  console.log('Collecting account: missing, needs 3 XLM');
  if (pay) console.log(`  started in ${(await chain.sendPlain([Operation.createAccount({ destination: collectKey.publicKey(), startingBalance: '3' })], feeKey)).hash}`);
}
if (pay || (await chain.rpc.getAccount(collectKey.publicKey()).then(() => true, () => false))) {
  if (await takesDollars(chain, collectKey)) console.log('Dollars: the collecting account can hold them');
  else {
    console.log('Dollars: the collecting account has to accept them first, which sets 0.5 XLM aside');
    if (pay) console.log(`  accepted in ${(await chain.sendPlain([Operation.changeTrust({ asset: network.dollar })], collectKey)).hash}`);
  }
}
if (process.env.FINGERPRINT_VERIFIER) console.log('Fingerprint checker: set');
else if (!(await there(CHECKER_CODE))) console.log('Fingerprint checker: its code is not on this network');
else {
  console.log('Fingerprint checker: not set');
  if (pay) {
    const made = await chain.send(Operation.createCustomContract({ address: new Address(feeKey.publicKey()), wasmHash: Buffer.from(CHECKER_CODE, 'hex'), salt: randomBytes(32) }), feeKey);
    console.log(`  deployed in ${made.hash}\n  FINGERPRINT_VERIFIER=${String(made.returned)}`);
  }
}
if (process.argv.includes('--collect')) {
  const { code } = TESTNET.collect!;
  await copyCode('Our own contract', code, FEE_AT_MOST.collect);
  if (network.collect) console.log(`Our own contract: running at ${network.collect.contract}`);
  else if (pay) {
    const made = await chain.send(Operation.createCustomContract({ address: new Address(feeKey.publicKey()), wasmHash: Buffer.from(code, 'hex'), salt: randomBytes(32) }), feeKey);
    console.log(`  deployed in ${made.hash}\n  COLLECT_CONTRACT=${String(made.returned)}`);
  }
}
