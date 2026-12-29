import { fromLink, type Pool } from '@tolvo/collect';
import { useEffect, useMemo, useState } from 'react';
import { amount } from '../lib/format.ts';
import { friendly } from '../lib/friendly.ts';
import { poolOnLedger } from '../lib/pool.ts';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { LiveCall } from '../parts/LiveCall.tsx';
import { Drums, Payphone, Window } from '../parts/Payphone.tsx';

/** Where a company's link leads. The pass is in the part after the #, which is never sent to us. */
export function FreeCall() {
  const { config, call, deposit, ringFree } = useSession();
  const invitation = useMemo(() => fromLink(location.hash), []);
  const [pool, setPool] = useState<Pool | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (config?.collect && invitation) poolOnLedger(config, invitation.pool).then(setPool, () => setProblem("Stellar's public node didn't answer. You can still try the call."));
  }, [config, invitation, call]);

  if (call) return <LiveCall />;
  if (!invitation) {
    return <div className="sheet"><h1>This link has no free call in it</h1><p>Part of it may be missing. Ask whoever sent it for the whole link, or ring one of the lines anyone can call free.</p><Link className="button" href="/app">See the free lines</Link></div>;
  }
  const line = config?.lines.find((one) => one.id === pool?.line);
  const stopped = pool?.stoppedAt != null;

  const ring = async () => {
    setBusy(true);
    setProblem(null);
    await ringFree(invitation).catch((error: unknown) => setProblem(friendly(error)));
    setBusy(false);
  };

  return (
    <div className="desk">
      <Payphone label="Free call">
        <Window top={<span>{stopped ? 'This line has been stopped' : 'Someone is paying for this call'}</span>} main={<Drums seconds={0} dark={stopped} />} bottom={<span>You pay nothing</span>} dark={stopped} />
        <button type="button" className="big" disabled={busy || !config || stopped} onClick={() => void ring()}>{busy ? 'One moment' : `Call ${line?.name ?? 'the line'} free`}</button>
        <p className="status" role="status">{problem ?? (stopped ? 'Whoever paid for this line has taken the rest of the money back.' : '')}</p>
      </Payphone>
      <aside className="side">
        <h1>You've been given a free call</h1>
        <p>Someone is paying for you to call this line. Press the button to call. You don't need an account and you pay nothing.</p>
        {line ? <p>{line.about}</p> : pool?.line.startsWith('own-') && <p>It is a real phone. Whoever added it proved the number is theirs by hearing a code on it.</p>}
        {invitation.seconds <= 600 && <p>The first {invitation.seconds < 120 ? `${invitation.seconds} seconds` : `${Math.floor(invitation.seconds / 60)} minutes`} are free. {deposit ? 'After that you can carry on in the same call with your own deposit. The button for it shows once you are talking.' : <>To talk longer in the same call, <Link href="/app">start your own deposit</Link> first, then open this link again.</>}</p>}
        {pool && !stopped && <p>There is {amount(pool.free, config?.collect?.currency ?? '')} left for calls to this line. Only the seconds you talk are paid from it.</p>}
      </aside>
    </div>
  );
}
