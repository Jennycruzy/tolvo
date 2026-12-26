/**
 * Gets a network ready for this service, once: puts the public deposit code there if it is missing, starts the
 * collecting account, and deploys the public fingerprint checker. Needs COLLECT_KEY and a funded FEE_KEY.
 *
 *   STELLAR_NETWORK=mainnet node scripts/network-setup.ts          says what is missing and what it costs
 *   STELLAR_NETWORK=mainnet node scripts/network-setup.ts --pay    does it
 */
import { randomBytes } from 'node:crypto';
import { Address, Operation, TransactionBuilder, rpc } from '@stellar/stellar-sdk';
import { Chain } from '../apps/server/src/chain.ts';
import { config } from '../apps/server/src/config.ts';
import { TESTNET } from '../apps/server/src/network.ts';

/** OpenZeppelin's public fingerprint checker, the code the test network's one runs. */
const CHECKER_CODE = 'e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76';
const FEE_AT_MOST = 130_000_000n;
const pay = process.argv.includes('--pay');
const { network, feeKey, collectKey } = config;
const chain = new Chain(network);
const there = (code: string) => chain.rpc.getContractWasmByHash(code, 'hex').then(() => true, () => false);

console.log(`${network.name}, paid by ${feeKey.publicKey()}`);
if (await there(network.depositCode)) console.log('Deposit code: already there');
else {
  const wasm = await new rpc.Server(TESTNET.rpcUrl).getContractWasmByHash(network.depositCode, 'hex');
  const upload = Operation.uploadContractWasm({ wasm });
  const draft = new TransactionBuilder(await chain.rpc.getAccount(feeKey.publicKey()), { fee: '10000', networkPassphrase: network.passphrase }).addOperation(upload).setTimeout(60).build();
  const trial = await chain.rpc.simulateTransaction(draft);
  if (rpc.Api.isSimulationError(trial)) throw new Error(trial.error);
  console.log(`Deposit code: missing, costs up to ${Number(trial.minResourceFee) / 1e7} XLM`);
  if (pay) console.log(`  uploaded in ${(await chain.send(upload, feeKey, FEE_AT_MOST)).hash}`);
}
if (await chain.rpc.getAccount(collectKey.publicKey()).then(() => true, () => false)) console.log('Collecting account: already there');
else {
  console.log('Collecting account: missing, needs 1.5 XLM');
  if (pay) console.log(`  started in ${(await chain.sendPlain([Operation.createAccount({ destination: collectKey.publicKey(), startingBalance: '1.5' })], feeKey)).hash}`);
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
