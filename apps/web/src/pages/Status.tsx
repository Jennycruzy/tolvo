import { useEffect, useState } from 'react';
import { api, type Status as StatusData } from '../lib/api.ts';
import { ago } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { SAID } from '../parts/Bill.tsx';

const REFRESH_MS = 15_000;
const cents = (value: number) => `$${(value / 100).toFixed(2)}`;

/** The limits our server holds calls to, in its own numbers. A limit that does not apply here is left out. */
function limitRows({ limits }: StatusData): [string, string][] {
  const long = limits.callSeconds % 60 === 0 ? `${limits.callSeconds / 60} minutes` : `${limits.callSeconds} seconds`;
  const rows: [string, string | null][] = [
    ['Longest call', long],
    ['Real calls an hour', limits.callsAnHour === null ? null : `${limits.callsAnHour} for everyone, ${limits.callsAnHourEach} for one visitor`],
    ['Numbers you dial yourself', limits.dialledADayEach === null ? null : `${limits.dialledADayEach} a day`],
    ['Calls to one company', `${limits.callsADayToCompany} a day`],
    ['Calls to one private number', limits.callsADayToPrivate === null ? null : `${limits.callsADayToPrivate} a day`],
    ['New company lines', limits.codesADay === null ? null : `${limits.codesADay} a day`],
    ['Largest deposit', cents(limits.depositCents)],
  ];
  return rows.filter((row): row is [string, string] => row[1] !== null);
}

function headline(status: StatusData | null, failed: boolean): string {
  if (failed) return "We can't reach our service right now.";
  if (!status) return 'Checking.';
  if (status.phoneCompany === 'none') return 'The echo line is answering. No phone company is connected to this copy.';
  if (status.phoneCompany === 'down') return "The phone network isn't answering us. The echo line still works.";
  if (!status.realCalls) return 'Real calls are switched off right now. The echo line still works.';
  if (status.linesFree === 0) return 'Both phone lines are in use. The echo line still works.';
  if (status.budgetLeftCents === 0) return "Today's money for real calls is used up. The echo line still works.";
  if (status.hourLeft === 0) return "This hour's real calls are used up. The echo line still works.";
  return 'Everything is answering.';
}

export function Status() {
  const [status, setStatus] = useState<StatusData | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const load = () => api<StatusData>('/status').then(
      (loaded) => { setStatus(loaded); setFailed(false); setNow(Date.now()); },
      () => setFailed(true),
    );
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const phone = { up: 'Answering', down: 'Not answering', none: 'Not connected' };
  const rows: [string, string][] = status ? [
    ['Our service', failed ? 'Not answering' : 'Answering'],
    ['Stellar', status.ledger === null ? 'Not answering' : `${status.network}, ledger ${status.ledger.toLocaleString('en')}`],
    ['Price of XLM', status.priceAt === null ? 'Too old to start a call' : `Read ${ago(now - status.priceAt * 1000)}`],
    ['Phone company', phone[status.phoneCompany]],
    ...(status.phoneCompany === 'none' ? [] : [
      ['Real calls', status.realCalls ? 'On' : 'Switched off'],
      ['Phone lines free', `${status.linesFree} of ${status.lines}`],
      ["Today's money for real calls", `${cents(status.budgetLeftCents)} of ${cents(status.budgetCents)} left`],
      ...(status.hourLeft === null ? [] : [['Real calls left this hour', String(status.hourLeft)]]),
      ...(status.credit === null ? [] : [['Credit with the phone company', `$${Number(status.credit).toFixed(2)}`]]),
    ] as [string, string][]),
    ['Calls in the last 24 hours', `${status.today.calls}, of which ${status.today.realCalls} to real phones`],
    ['Seconds billed in the last 24 hours', status.today.seconds.toLocaleString('en')],
    ['Last call', status.last
      ? `${ago(now - status.last.at)}, ${status.last.seconds} s, ${status.last.real ? 'real phone' : 'echo line'}, ${(SAID[status.last.code ?? ''] ?? 'ended').toLowerCase()}`
      : 'None yet'],
  ] : [];

  return (
    <div className="desk">
      <section className="panel">
        <h1>Status</h1>
        <p className="lead" role="status">{headline(status, failed)}</p>
        {status && (
          <dl className="facts">
            {rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
          </dl>
        )}
        {status && (
          <>
            <h2>The limits here</h2>
            <dl className="facts">
              {limitRows(status).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
            </dl>
            <p>Emergency, premium and satellite numbers are never dialled. Anyone can <Link href="/app/never-call">keep their phone from being rung</Link>.</p>
          </>
        )}
      </section>
      <aside className="side">
        <h2>Why there are limits</h2>
        <p>Every call costs us money with the phone company{status?.network === 'mainnet' ? '' : ', while the deposits here are test money'}. So real calls run on two lines, with a few calls an hour and a daily budget. The limits also keep anyone from using us to pester someone. When any of these runs out, the echo line still shows the whole loop: paying by the second, the cut-off, the bill and the refund.</p>
        <p>This page asks our service, so it can only tell you what we say. A bill is different: <Link href="/app">make a call</Link>, open its bill and check it against Stellar without us.</p>
        <p>This page updates every 15 seconds.</p>
      </aside>
    </div>
  );
}
