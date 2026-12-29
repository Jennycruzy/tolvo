import type { ReactNode } from 'react';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { seen, type Seen } from '../lib/tour.ts';

interface Step { id: Seen; title: string; what: ReactNode; go: [label: string, href: string] }

/** Everything Tolvo does, in the order that takes the least time. A step is ticked only when it really happened in this browser. */
export function Tour() {
  const { config } = useSession();
  const done = new Set(seen());
  const test = config ? config.friendbotUrl !== null : true;
  const steps: (Step | null)[] = [
    { id: 'free', title: 'Ring a real phone line free', go: ['Go to the phone', '/app'],
      what: <>Press <b>Ring the US time line free</b>. No account and no money. Our own contract pays for the call, and you hear the US government's clock.</> },
    config?.otherChain ? { id: 'arc', title: 'Pay with dollars from another chain', go: ['Choose Arc', '/app'],
      what: <>Under <b>Paid in</b>, pick <b>Dollars on another chain (Arc)</b> and press <b>Start with $2</b>. It is test money. Circle moves it to Stellar in a few seconds, and it lands in a deposit only you can take money out of.</> } : null,
    { id: 'paid', title: 'Pay by the second, then stop', go: ['Make a call', '/app'],
      what: <>{test ? <>Press <b>Call the US time line</b>, or the echo line. </> : <>Put in $0.25 or more and call a line. </>}Then press <b>Stop paying</b>. The line drops about four seconds later, when the seconds you paid for run out.</> },
    { id: 'both', title: 'One call, two payers', go: ['Try it', '/app'],
      what: <>With your deposit open, press the button that ends in <b>first 30 s free</b>. Stay on for forty seconds. Someone else's money pays first, then yours, and the line never drops.</> },
    { id: 'checked', title: 'Check a bill', go: ['Find your bills', '/app'],
      what: <>After a call, press <b>Open the bill and check it</b>, then <b>Check this bill</b>. Your browser asks Stellar about every line of it, and never asks us.</> },
    config?.collect ? { id: 'company', title: 'Be the company', go: ['Pay for your callers', '/app/company'],
      what: <>Put money behind a line and open the link it gives you: whoever has it calls free.{config.collect.ownNumber && ' With a US or Canadian phone beside you, add your own number instead. We ring it and read out a code.'}</> } : null,
    { id: 'back', title: 'Switch Tolvo off and take your money', go: ['Go to Money', '/app/money'],
      what: <>Press <b>Switch Tolvo off</b>, then take what is left. Your browser goes straight to Stellar with your fingerprint. {test ? 'Dollars come back in about ten seconds.' : 'You pay the small network fee yourself.'}</> },
  ];
  const shown = steps.filter((step) => step !== null);
  return (
    <div className="sheet">
      <h1>See everything in five minutes</h1>
      <p>{test ? 'It is all free here. ' : 'Money is real here. The other site has the same steps with free test money. '}Each step gets its tick when it has really happened in this browser. Chrome works best.</p>
      <ol className="exit tour">
        {shown.map(({ id, title, what, go: [label, href] }, index) => (
          <li key={id} className={done.has(id) ? 'exit-done' : ''}>
            <strong>{done.has(id) ? title : `${index + 1}. ${title}`}</strong>
            <p>{what}</p>
            <Link className="quiet" href={href}>{label}</Link>
          </li>
        ))}
      </ol>
      <p role="status">{shown.filter(({ id }) => done.has(id)).length} of {shown.length} done</p>
    </div>
  );
}
