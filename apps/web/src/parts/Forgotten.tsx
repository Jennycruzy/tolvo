import { Contract } from '@stellar/stellar-sdk';
import { OWN_CALLS } from '@tolvo/collect';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import { depositOnLedger, sendEitherWay } from '../lib/deposit.ts';
import { amount } from '../lib/format.ts';
import { friendly } from '../lib/friendly.ts';
import { poolOnLedger, stopPool } from '../lib/pool.ts';
import { useSession } from '../lib/session.tsx';

interface Found {
  id: string;
  what: string;
  money: string;
  /** The next step that brings it home, or null while Stellar makes us wait. */
  step: { button: string; done: string; take: () => Promise<{ hash: string }> } | null;
}

/** Money this account put in from a browser that has since forgotten it. Only the account itself is needed to get it back. */
export function Forgotten() {
  const { config, account, address, signIn } = useSession();
  const [found, setFound] = useState<Found[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<{ text: string; hash?: string } | null>(null);

  const look = useCallback(async () => {
    if (!config || !account || !address) return;
    const code = (token: string) => config.currencies.find((one) => one.token === token)?.code ?? 'XLM';
    const { deposits, pools } = await api<{ deposits: string[]; pools: number[] }>(`/accounts/${address}/opened`);
    const inDeposits = deposits.map(async (one): Promise<Found | null> => {
      const { deposit, ledger } = await depositOnLedger(config, one);
      if (!deposit || deposit.balance === 0n) return null;
      const call = (fn: string) => () => sendEitherWay(account, () => new Contract(one).call(fn));
      const step = deposit.closesAt === null ? { button: 'Ask for it', done: 'Asked. It is yours to take in about a minute.', take: call('close_start') }
        : deposit.closesAt <= ledger ? { button: 'Take it', done: 'It is back in your account.', take: call('refund') } : null;
      return { id: one, what: 'A deposit for calls', money: amount(deposit.balance, code(deposit.token)), step };
    });
    const inPools = pools.map(async (one): Promise<Found | null> => {
      const pool = await poolOnLedger(config, one);
      if (!pool || pool.stoppedAt !== null || pool.free + pool.held === 0n) return null;
      const mine = pool.line === OWN_CALLS;
      return { id: String(one), what: mine ? 'A deposit for calls' : 'A line you pay for', money: amount(pool.free + pool.held, code(pool.token)), step: { button: mine ? 'Take it back' : 'Stop the line', done: mine ? 'It is back in your account.' : 'The line is stopped, and its money is back in your account.', take: () => stopPool(account, config, one) } };
    });
    setFound((await Promise.all([...inDeposits, ...inPools])).filter((one) => one !== null));
  }, [config, account, address]);

  useEffect(() => {
    void look().catch(() => undefined);
    const timer = window.setInterval(() => void look().catch(() => undefined), 10_000);
    return () => window.clearInterval(timer);
  }, [look]);

  const act = async (id: string, what: () => Promise<{ text: string; hash?: string } | null>) => {
    setBusy(id);
    setSaid(null);
    try {
      setSaid(await what());
      await look().catch(() => undefined);
    } catch (error) {
      setSaid({ text: friendly(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <h2>Put money in before?</h2>
      {!address ? (
        <>
          <p>If this browser forgot it, your fingerprint, face or PIN still gets it back.</p>
          <button type="button" className="plain" disabled={!account || busy !== null} onClick={() => void act('sign', async () => { await signIn(); return null; })}>Find my money</button>
        </>
      ) : found === null ? <p>Looking on Stellar.</p> : found.length === 0 ? <p>Nothing of yours is waiting here.</p> : (
        <ul className="companies">
          {found.map(({ id, what, money, step }) => (
            <li key={id}>
              <p><strong>{money}</strong><br />{what}</p>
              {step ? <button type="button" className="plain" disabled={busy !== null} onClick={() => void act(id, async () => ({ text: step.done, hash: (await step.take()).hash }))}>{busy === id ? 'One moment' : step.button}</button>
                : <p>Ready in about a minute</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="status" role="status">{said?.text}{said?.hash && <> <a href={`${config?.explorer}/tx/${said.hash}`} target="_blank" rel="noreferrer">See it on Stellar</a></>}</p>
    </>
  );
}
