import { readAddress, type Held } from '@tolvo/collect';
import { useCallback, useEffect, useState } from 'react';
import { addToDeposit, closeNow, depositOnLedger, heldForCall, makeServiceVanish, startLeaving, takeAllBack, takeHeldBack, takeRest } from '../lib/deposit.ts';
import { amount, beside, centsIn, short } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { Forgotten } from '../parts/Forgotten.tsx';
import { PaidFrom } from '../parts/PaidFrom.tsx';
import { SendOut } from '../parts/SendOut.tsx';
import { tick } from '../lib/tour.ts';
import { friendly } from '../lib/friendly.ts';

const LEDGER_SECONDS = 5;
const ADD_CENTS = 50;

export function Money() {
  const { config, account, address, deposit, held, currency, refresh, letGo, signIn } = useSession();
  const [onLedger, setOnLedger] = useState<{ deposit: Held | null; ledger: number; freeFrom: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; hash: string }[]>([]);

  // Read from Stellar directly, so this page keeps working when our service does not.
  const look = useCallback(async () => {
    if (!config || !deposit) return;
    const read = await depositOnLedger(config, deposit.address);
    const { pool } = read.deposit ?? {};
    const held = pool?.stoppedAt && pool.held > 0n ? await heldForCall(config, deposit, pool.stoppedAt) : null;
    setOnLedger({ ...read, freeFrom: held?.freeFrom ?? null });
  }, [config, deposit]);
  useEffect(() => {
    void look().catch(() => undefined);
    const timer = window.setInterval(() => void look().catch(() => undefined), 5_000);
    return () => window.clearInterval(timer);
  }, [look]);

  if (!deposit) {
    return <div className="sheet"><h1>No deposit yet</h1><p>Put one in from the phone. You can take it back at any time.</p><Link className="button" href="/app">Go to the phone</Link><Forgotten /><SendOut /></div>;
  }
  const now = onLedger?.deposit ?? null;
  const gone = held?.serviceGone ?? false;
  const wait = now?.closesAt != null && onLedger ? Math.max(0, now.closesAt - onLedger.ledger) : null;
  const at = readAddress(deposit.address);
  /** Taken back from our own contract. A call that was going on may still have some of it set aside. */
  const stopped = now?.pool?.stoppedAt != null;
  const empty = now !== null && now.balance === 0n;
  const paidIn = currency?.code ?? deposit.currency;

  const feePaidBy = config?.friendbotUrl ? 'A free test account pays the network fee.' : 'You pay the network fee, from a small account this browser keeps for it.';

  const run = (name: string, text: string, what: () => Promise<{ hash: string }>) => async () => {
    setBusy(name);
    setProblem(null);
    try {
      if (!address) await signIn();
      const { hash } = await what();
      setDone((before) => [...before, { text, hash }]);
      if (name === 'take') tick('back');
      await Promise.allSettled([look(), refresh()]);
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };

  const vanish = async () => {
    setBusy('vanish');
    setProblem(null);
    try {
      await makeServiceVanish(deposit);
      await refresh();
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="desk">
      <section className="panel">
        <h1>Your deposit</h1>
        <p className="amount">{now ? amount(now.balance, paidIn) : '…'} <small>{now && currency ? beside(now.balance, paidIn, currency.price) : ''}</small></p>
        <p>
          Held by a contract on Stellar, <a href={`${config?.explorer}/contract/${at?.contract ?? deposit.address}`} target="_blank" rel="noreferrer">{short(at?.contract ?? deposit.address)}</a>{at ? `, number ${at.pool}` : ''}.
          {now ? ` We have collected ${amount(now.settled, paidIn)} from it for calls.` : ''}
        </p>
        {!gone && now?.closesAt == null && !empty && !stopped && (
          <div className="pair">
            <button type="button" className="plain" disabled={busy !== null || !currency?.price} onClick={() => void run('add', 'Added to your deposit', () => addToDeposit(account!, deposit.address, centsIn(ADD_CENTS, currency!.price!)))()}>
              {busy === 'add' ? 'Adding' : `Add $${(ADD_CENTS / 100).toFixed(2)}`}
            </button>
            <button type="button" className="plain" disabled={busy !== null} onClick={() => void run('close', 'Closed. The rest is in your account', () => closeNow(account!, deposit, config!))()}>
              {busy === 'close' ? 'Sending it back' : 'Send it all back now'}
            </button>
          </div>
        )}
        {stopped && !empty && (
          <>
            <p>This is set aside for the call you were on. The part you didn't talk comes back when that call is collected, usually within a minute.</p>
            {onLedger?.freeFrom != null && (Date.now() / 1000 > onLedger.freeFrom
              ? <button type="button" className="plain" disabled={busy !== null} onClick={() => void run('held', 'The rest is in your account', () => takeHeldBack(account!, deposit))()}>{busy === 'held' ? 'Taking it' : 'Nobody collected it. Take it back'}</button>
              : <p>If nobody collects it, you can take it back yourself from {new Date(onLedger.freeFrom * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>)}
          </>
        )}
        {empty && <button type="button" className="big" onClick={letGo}>Put in a new deposit</button>}
        <PaidFrom />
        <SendOut />
        <p className="status" role="status">{problem ?? ''}</p>
        {done.length > 0 && (
          <ul className="done">
            {done.map(({ text, hash }) => <li key={hash}>{text}. <a href={`${config?.explorer}/tx/${hash}`} target="_blank" rel="noreferrer">See it on Stellar</a></li>)}
          </ul>
        )}
      </section>
      <aside className="side">
        <h2>What if Tolvo shuts down?</h2>
        {empty ? <p>This deposit is empty. Everything we did not collect for calls went back to your account.</p> : !gone ? (
          <>
            <p>You can still get your money back. To test it, press this button and our server stops working with this deposit for good. Then you take your money out using only Stellar and your fingerprint.</p>
            <button type="button" className="stop" disabled={busy !== null || !now} onClick={() => void vanish()}>
              {busy === 'vanish' ? 'Switching off' : 'Switch Tolvo off'}
            </button>
          </>
        ) : (
          <ol className="exit">
            <li className="exit-done"><strong>Tolvo is off.</strong> Our server no longer works with this deposit.</li>
            {at ? (
              <li className={stopped ? 'exit-done' : ''}>
                <strong>Take it.</strong> Your browser goes straight to Stellar, and there is no wait. {feePaidBy}
                {!stopped && (
                  <button type="button" className="button" disabled={busy !== null || !now} onClick={() => void run('take', 'The rest is in your account', () => takeAllBack(account!, deposit.address))()}>
                    {busy === 'take' ? 'Taking it' : 'Take my money'}
                  </button>
                )}
              </li>
            ) : <>
            <li className={now?.closesAt != null ? 'exit-done' : ''}>
              <strong>Ask for the rest.</strong> Your browser goes straight to Stellar. {feePaidBy}
              {now?.closesAt == null && (
                <button type="button" className="button" disabled={busy !== null || !now} onClick={() => void run('ask', 'Asked for the rest', () => startLeaving(account!, deposit.address))()}>
                  {busy === 'ask' ? 'Asking' : 'Ask for my money'}
                </button>
              )}
            </li>
            <li>
              <strong>Take it.</strong>{' '}
              {wait === null ? 'There is a wait of about a minute, so we could still collect a call you really made.'
                : wait > 0 ? `Ready in about ${wait * LEDGER_SECONDS} seconds.` : 'The wait is over.'}
              {wait === 0 && (
                <button type="button" className="button" disabled={busy !== null} onClick={() => void run('take', 'The rest is in your account', () => takeRest(account!, deposit.address))()}>
                  {busy === 'take' ? 'Taking it' : 'Take my money'}
                </button>
              )}
            </li>
            </>}
          </ol>
        )}
      </aside>
    </div>
  );
}
