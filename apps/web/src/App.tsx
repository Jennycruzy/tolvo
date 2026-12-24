import { formatAmount, UNITS_PER_TOKEN } from '@tolvo/meter';
import { useEffect, useRef, useState } from 'react';
import { CallerAccount } from './lib/account.ts';
import { api, type DepositView, type Quote, type SiteConfig } from './lib/api.ts';
import { Call, type CallView } from './lib/call.ts';
import { openDeposit, rememberedDeposit, type OpenDeposit } from './lib/deposit.ts';

export function App() {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [account, setAccount] = useState<CallerAccount | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<OpenDeposit | null>(rememberedDeposit);
  const [held, setHeld] = useState<DepositView | null>(null);
  const [view, setView] = useState<CallView | null>(null);
  const [note, setNote] = useState('');
  const call = useRef<Call | null>(null);
  const sound = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    void api<SiteConfig>('/config').then(async (loaded) => {
      setConfig(loaded);
      const mine = new CallerAccount(loaded);
      setAccount(mine);
      setAddress(await mine.restore().catch(() => null));
    });
  }, []);

  const run = (what: () => Promise<string>) => () => {
    setNote('Working…');
    what().then(setNote, (error: Error) => setNote(`Failed: ${error.message}`));
  };

  const start = run(async () => {
    const made = address ?? (await account!.create());
    setAddress(made);
    await api('/test-money', { account: made });
    const opened = await openDeposit(account!, config!, 20n * UNITS_PER_TOKEN);
    setDeposit(opened);
    setHeld(await api<DepositView>(`/deposits/${opened.address}`));
    return `Deposit ready ${opened.hash}`;
  });

  const ring = (line: string) => run(async () => {
    const quote = await api<Quote>('/quotes', { deposit: deposit!.address, line });
    call.current = new Call(config!, deposit!, quote, sound.current!, setView);
    return `Calling ${line}`;
  });

  const secret = new URLSearchParams(location.search).get('line');
  return (
    <main>
      <h1>Tolvo</h1>
      <p id="address">{address ?? 'no account'}</p>
      <p id="deposit">{deposit?.address ?? 'no deposit'} {held && `${formatAmount(BigInt(held.balance))} XLM`}</p>
      <p id="note">{note}</p>
      <button id="start" disabled={!account} onClick={start}>Make account and deposit</button>
      <button id="echo" disabled={!deposit || !config} onClick={ring('echo')}>Call the echo line</button>
      {secret && <button id="phone" disabled={!deposit || !config} onClick={ring(secret)}>Call the real phone</button>}
      <button id="hangup" onClick={() => call.current?.hangUp()}>Hang up</button>
      <button id="stop" onClick={() => call.current?.stopPaying()}>Stop paying</button>
      <pre id="view">{view && JSON.stringify(view, null, 1)}</pre>
      <audio ref={sound} autoPlay />
    </main>
  );
}
