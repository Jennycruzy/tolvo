import { rpc } from '@stellar/stellar-sdk';
import { readDeposit } from '@tolvo/ledger';
import { totalAt, verifyTotal } from '@tolvo/meter';
import type { Receipt, SiteConfig } from './api.ts';
import { hexToBytes } from './deposit.ts';

export interface Finding {
  what: string;
  result: 'yes' | 'no' | 'unknown';
  detail: string;
}

/**
 * Checks a bill in the visitor's own browser against any Stellar node they choose. Our service is not
 * asked anything, so it cannot vouch for itself.
 */
export async function checkBill(bill: Receipt, config: SiteConfig, node: string): Promise<Finding[]> {
  const server = new rpc.Server(node);
  const total = BigInt(bill.total ?? '0');
  const seconds = bill.seconds ?? 0;
  const deposit = await readDeposit(server, config.passphrase, bill.deposit);
  if (!deposit) return [{ what: 'The deposit exists on Stellar', result: 'no', detail: 'This node has no deposit at that address.' }];

  const findings: Finding[] = [];
  const right = deposit.codeHash === config.depositCode;
  findings.push({
    what: 'The deposit runs the public deposit code',
    result: right ? 'yes' : 'no',
    detail: `Code ${deposit.codeHash.slice(0, 12)}…`,
  });

  const sum = totalAt(BigInt(bill.settledBefore), BigInt(bill.ratePerSecond), seconds) === total;
  findings.push({
    what: 'The total is the price per second times the seconds',
    result: sum ? 'yes' : 'no',
    detail: `${bill.ratePerSecond} × ${seconds}, after ${bill.settledBefore} from earlier calls`,
  });

  if (seconds === 0) {
    findings.push({ what: 'Nothing was charged', result: total === BigInt(bill.settledBefore) ? 'yes' : 'no', detail: 'No seconds were talked.' });
    return findings;
  }

  const signed = bill.signature !== null
    && verifyTotal({ networkPassphrase: config.passphrase, deposit: bill.deposit }, total, hexToBytes(bill.signature), deposit.payerKey);
  findings.push({
    what: "The caller's browser signed exactly this total",
    result: signed ? 'yes' : 'no',
    detail: `Checked with key ${deposit.payerKey.slice(0, 8)}…, read from the deposit`,
  });

  findings.push({
    what: 'Stellar shows this amount as collected',
    result: deposit.settled >= total ? 'yes' : bill.state === 'settled' ? 'no' : 'unknown',
    detail: deposit.settled === total ? 'It is the latest total collected.' : `Collected so far: ${deposit.settled} units. Later calls add to it.`,
  });

  if (bill.settleHash) {
    const seen = await server.getTransaction(bill.settleHash).catch(() => null);
    findings.push(seen?.status === rpc.Api.GetTransactionStatus.SUCCESS
      ? { what: 'The transaction went through', result: 'yes', detail: `Ledger ${seen.ledger}` }
      : { what: 'The transaction went through', result: 'unknown', detail: 'This node only keeps about a week of transactions. The amount above is still proof.' });
  }

  if (bill.carrier) {
    const gap = Math.abs(bill.carrier.seconds - seconds);
    findings.push({
      what: "Our seconds match the phone company's",
      result: gap <= 1 ? 'yes' : 'no',
      detail: `Ours ${seconds}, theirs ${bill.carrier.seconds}. This is our copy of their record; they do not sign it.`,
    });
  }
  return findings;
}
