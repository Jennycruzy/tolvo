import { formatAmount } from '@tolvo/meter';
import type { Receipt, SiteConfig } from '../lib/api.ts';
import { countryName, dollars, short } from '../lib/format.ts';

export const SAID: Record<string, string> = {
  YOU_HUNG_UP: 'You hung up',
  THEY_HUNG_UP: 'They hung up',
  PAYMENT_STOPPED: 'Payments stopped',
  DEPOSIT_EMPTY: 'Deposit ran out',
  TIME_LIMIT: 'Time limit reached',
  NO_ANSWER: 'No answer',
  CALL_FAILED: 'Could not connect',
  PHONE_COMPANY_DOWN: 'Phone network problem',
  SERVICE_RESTARTED: 'Our service restarted',
  CARRIED_ON: 'Free part over, the caller carried on',
  LINE_STOPPED: 'The company stopped the line',
  HOLD_FAILED: 'The money could not be set aside',
  SERVICE_GONE: 'Service switched off',
  NOT_NEEDED: 'Over before it was needed',
  DEPOSIT_CLOSING: 'Deposit was being returned',
};

const time = (at: number | null) => (at ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : 'Not answered');

export function Bill({ bill, config }: { bill: Receipt; config: SiteConfig | null }) {
  const rows: [string, string][] = [
    ['Line', bill.real ? `Real phone, ${countryName(bill.country)}` : 'Echo line, simulated'],
    ['Date', new Date(bill.startedAt ?? bill.endedAt ?? Date.now()).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })],
    ['Answered', time(bill.first?.startedAt ?? bill.startedAt)],
    ['Ended', time(bill.endedAt)],
    ['Why it ended', SAID[bill.code ?? ''] ?? 'Still open'],
    ...(bill.first ? [['Free seconds first', `${bill.first.seconds ?? 0}, paid by the owner of the line`] as [string, string]] : []),
    [bill.first ? 'Seconds you paid for' : bill.after ? 'Seconds paid here' : 'Seconds talked', String(bill.seconds ?? 0)],
    ...(bill.after ? [['Then paid by the caller', `${bill.after.seconds ?? 0} seconds`] as [string, string]] : []),
    ['Price per second', `${formatAmount(BigInt(bill.ratePerSecond))} ${bill.currency}`],
  ];
  if (bill.carrier) {
    rows.push([bill.first || bill.after ? "Phone company's seconds, both parts" : "Phone company's seconds", String(bill.carrier.seconds)]);
    if (bill.carrier.billedSeconds !== null) rows.push(['Seconds it billed us', String(bill.carrier.billedSeconds)]);
    if (bill.carrier.cost !== null) rows.push(['What the call cost us', `$${bill.carrier.cost}`]);
  }
  const company = bill.collect && !bill.collect.own ? bill.collect : null;
  if (company) rows.push(['Who paid', 'The owner of this line'], ['The caller paid', bill.after ? 'Nothing for this part' : 'Nothing']);
  const charge = BigInt(bill.charge ?? '0');
  return (
    <article className="bill">
      <h2>Phone bill</h2>
      <dl>
        {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        <div className="bill-total"><dt>Total</dt><dd>{formatAmount(charge)} {bill.currency}</dd></div>
        {bill.currency !== 'USDC' && <div><dt>In dollars at the time</dt><dd>{dollars(charge, bill.price, 4)}</dd></div>}
      </dl>
      <p className="bill-foot">
        {bill.collect
          ? <>{company ? 'Paid by the owner of this line: number' : 'Your deposit, number'} {bill.collect.pool} in <a href={`${config?.explorer}/contract/${bill.collect.contract}`} target="_blank" rel="noreferrer">{short(bill.collect.contract)}</a></>
          : <>Deposit <a href={`${config?.explorer}/contract/${bill.deposit}`} target="_blank" rel="noreferrer">{short(bill.deposit)}</a></>}
        {bill.collect?.startHash && <><br />Set aside in <a href={`${config?.explorer}/tx/${bill.collect.startHash}`} target="_blank" rel="noreferrer">{short(bill.collect.startHash)}</a></>}
        {bill.settleHash
          ? <><br />Collected in <a href={`${config?.explorer}/tx/${bill.settleHash}`} target="_blank" rel="noreferrer">{short(bill.settleHash)}</a></>
          : <><br />{charge === 0n ? 'Nothing to collect.' : 'Being recorded on Stellar.'}</>}
        {bill.first?.settleHash && <><br />The free part was collected from the owner of the line in <a href={`${config?.explorer}/tx/${bill.first.settleHash}`} target="_blank" rel="noreferrer">{short(bill.first.settleHash)}</a></>}
      </p>
    </article>
  );
}
