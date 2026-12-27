import { StrKey, rpc } from '@stellar/stellar-sdk';
import { patiently, readBalance } from '@tolvo/ledger';
import { useCallback, useEffect, useState } from 'react';
import { hasFeeAccount } from '../lib/account.ts';
import { sendOut } from '../lib/deposit.ts';
import { amount, short } from '../lib/format.ts';
import { friendly } from '../lib/friendly.ts';
import { useSession } from '../lib/session.tsx';

type Held = { code: string; token: string; units: bigint };

/** What is in the visitor's own account, outside any deposit, and a way to send it to their wallet. */
export function SendOut() {
  const { config, account, address, signIn } = useSession();
  const [held, setHeld] = useState<Held[]>([]);
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<{ text: string; hash: string }[]>([]);

  const look = useCallback(async () => {
    if (!config || !address) return;
    const server = new rpc.Server(config.rpcUrl);
    setHeld(await Promise.all(config.currencies.map(async ({ code, token }) => ({ code, token, units: await readBalance(server, config.passphrase, token, address) }))));
  }, [config, address]);
  useEffect(() => {
    void look().catch(() => undefined);
    const timer = window.setInterval(() => void look().catch(() => undefined), 8_000);
    return () => window.clearInterval(timer);
  }, [look]);

  // Test money is worth nothing, so there is nowhere to send it.
  if (!config || config.friendbotUrl || !address) return null;
  const target = to.trim();
  const valid = StrKey.isValidEd25519PublicKey(target) || StrKey.isValidContract(target);
  const some = held.filter(({ units }) => units > 0n);

  const send = async ({ code, token }: Held) => {
    setBusy(code);
    setProblem(null);
    try {
      if (!account!.address) await signIn();
      // Read again now: money may have come back since the page last looked, and "all" has to mean all.
      const units = await patiently(() => readBalance(new rpc.Server(config.rpcUrl), config.passphrase, token, address));
      const { hash } = await sendOut(account!, token, target, units);
      setSent((before) => [...before, { text: `${amount(units, code)} sent to ${short(target)}`, hash }]);
      await look();
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };

  const closeFees = async () => {
    setBusy('fees');
    setProblem(null);
    try {
      const { hash } = await account!.closeFeeAccount(target);
      setSent((before) => [...before, { text: `The rest of the fee account sent to ${short(target)}`, hash }]);
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };
  const fees = hasFeeAccount();

  return (
    <section className="send-out" aria-label="Your account">
      <h2>In your account</h2>
      <p>{some.length ? some.map(({ units, code }) => amount(units, code)).join(' and ') : 'Nothing outside your deposit.'}</p>
      {(some.length > 0 || fees) && (
        <>
          <label className="field">
            <span>Send it to a Stellar address</span>
            <input value={to} autoComplete="off" spellCheck={false} placeholder="G… or C…" onChange={(event) => setTo(event.target.value)} />
          </label>
          <div className="pair">
            {some.map((one) => (
              <button key={one.code} type="button" className="plain" disabled={!valid || busy !== null} onClick={() => void send(one)}>
                {busy === one.code ? 'Sending' : `Send all ${one.code}`}
              </button>
            ))}
            {fees && <button type="button" className="plain" disabled={!StrKey.isValidEd25519PublicKey(target) || busy !== null} onClick={() => void closeFees()}>{busy === 'fees' ? 'Sending' : 'Send what is left for fees'}</button>}
          </div>
          <p>Check the address first. If it belongs to an exchange that asks for a memo, send to your own wallet instead. A wallet has to accept USDC before it can receive any.</p>
        </>
      )}
      <p className="status" role="status">{problem ?? ''}</p>
      {sent.length > 0 && <ul className="done">{sent.map(({ text, hash }) => <li key={hash}>{text}. <a href={`${config.explorer}/tx/${hash}`} target="_blank" rel="noreferrer">See it on Stellar</a></li>)}</ul>}
    </section>
  );
}
