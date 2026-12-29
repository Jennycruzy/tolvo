import type { Pool } from '@tolvo/collect';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Receipt } from '../lib/api.ts';
import { amount, short } from '../lib/format.ts';
import { friendly } from '../lib/friendly.ts';
import { forgetPool, linkFor, newPass, openPool, poolOnLedger, findSentPool, rememberedPool, stopPool, type OwnPool } from '../lib/pool.ts';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { tick } from '../lib/tour.ts';
import { SAID } from '../parts/Bill.tsx';
import { CallPhone } from '../parts/LiveCall.tsx';
import { Drums, Payphone, Window } from '../parts/Payphone.tsx';

const OWN = 'own';
const COINS = [100, 200, 500];
const FREE_PARTS = [30, 60, 600];
const freePart = (seconds: number) => (seconds === 0 ? 'All of it' : seconds < 60 ? `First ${seconds} s` : `First ${seconds / 60} min`);

/** The company's side: put in money for a line, watch callers use it, and stop it at any time. */
export function Company() {
  const { config } = useSession();
  const [own, setOwn] = useState<OwnPool | null>(rememberedPool);
  useEffect(() => { if (!own) void findSentPool().then((found) => { if (found) setOwn(found); }).catch(() => undefined); }, [own]);
  if (config && !config.collect) {
    return <div className="sheet"><h1>Not on this network yet</h1><p>Paying for your callers works on {config.otherSite ? <a href={`${config.otherSite}/app/company`}>our free test site</a> : "Stellar's test network"} for now.</p><Link className="button" href="/app">Go to the phone</Link></div>;
  }
  return own ? <Running own={own} again={() => { forgetPool(); setOwn(null); }} /> : <Open opened={setOwn} />;
}

function Open({ opened }: { opened: (own: OwnPool) => void }) {
  const { config, account, ready } = useSession();
  const [cents, setCents] = useState(200);
  const [picked, setPicked] = useState<string | null>(null);
  /** Seconds of each call the company pays for. Zero is the whole call. */
  const [each, setEach] = useState(0);
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const lines = config?.collect?.companyLines.map((id) => config.lines.find((line) => line.id === id)!) ?? [];
  const line = picked ?? lines[0]?.id;
  const [number, setNumber] = useState('');
  const [code, setCode] = useState('');
  /** Set while a code we read out is waiting to be typed back. */
  const [claim, setClaim] = useState<{ claim: string; ending: string } | null>(null);
  /** The company's number, once proved. Kept if the payment after it fails, so nobody is rung twice. */
  const [proved, setProved] = useState<{ line: string; ending: string } | null>(null);

  const start = async () => {
    setProblem(null);
    try {
      const currency = config!.currencies.find((one) => one.code === config!.collect!.currency)!;
      const mine = await ready(currency, setStep, cents);
      let own = line === OWN ? proved : null;
      if (line === OWN && !own) {
        if (!claim) {
          setStep('Asking our phone company to ring you');
          setClaim(await api<{ claim: string; ending: string }>('/own-lines', { number, account: mine }));
          return;
        }
        setStep('Checking the code');
        own = await api<{ line: string; ending: string }>(`/own-lines/${claim.claim}/code`, { code });
        setProved(own);
      }
      setStep('Adding the money. Approve it once more on your device.');
      opened(await openPool(account!, config!, own?.line ?? line!, cents, currency, { ending: own?.ending, each: each || undefined }));
      tick('company');
    } catch (error) {
      if (error instanceof ApiError && error.code === 'CODE_GONE') { setClaim(null); setCode(''); }
      setProblem(friendly(error));
    } finally {
      setStep(null);
    }
  };

  return (
    <div className="desk">
      <section className="panel">
        <h1>Pay for the people who call you</h1>
        <fieldset className="coins" disabled={step !== null}>
          <legend>Money for your callers</legend>
          {COINS.map((value) => (
            <label key={value} className="coin">
              <input type="radio" name="behind" checked={cents === value} onChange={() => setCents(value)} />
              <span>${value / 100}</span>
            </label>
          ))}
        </fieldset>
        <fieldset className="choices" disabled={step !== null}>
          <legend>Which line</legend>
          {lines.map((one) => (
            <label key={one.id}>
              <input type="radio" name="line" checked={line === one.id} onChange={() => setPicked(one.id)} />
              <span>{one.name}{one.real ? '' : ', simulated'}</span>
            </label>
          ))}
          {config?.collect?.ownNumber && (
            <label>
              <input type="radio" name="line" checked={line === OWN} onChange={() => setPicked(OWN)} />
              <span>Your own number</span>
            </label>
          )}
        </fieldset>
        <fieldset className="coins" disabled={step !== null}>
          <legend>How much of each call you pay for</legend>
          {[...FREE_PARTS.filter((seconds) => seconds < (config?.longestCall ?? 0)), 0].map((seconds) => (
            <label key={seconds} className="coin">
              <input type="radio" name="each" checked={each === seconds} onChange={() => setEach(seconds)} />
              <span>{freePart(seconds)}</span>
            </label>
          ))}
        </fieldset>
        {each > 0 && <p>After that, a caller with their own deposit can carry on in the same call and pay for the rest.</p>}
        {line === OWN && !proved && (claim ? (
          <label className="field">
            <span>The code we read out on the phone ending {claim.ending}</span>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={step !== null} onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
            <small>It is ringing now, from a hidden number. The code works for ten minutes.</small>
          </label>
        ) : (
          <label className="field">
            <span>Your phone number in the US or Canada</span>
            <input type="tel" inputMode="tel" autoComplete="tel" placeholder="+1 303 555 0123" value={number} disabled={step !== null} onChange={(event) => setNumber(event.target.value)} />
            <small>We ring it once and read out a code, to be sure it is yours. We keep it encrypted, so your callers can reach you.</small>
          </label>
        ))}
        {line === OWN && proved && <p>The phone ending {proved.ending} is yours.</p>}
        <button type="button" className="big" disabled={!line || !account || step !== null || (line === OWN && !proved && (claim ? code.length !== 6 : number.replace(/\D/g, '').length < 10))} onClick={() => void start()}>{step ? 'One moment' : line === OWN && !proved && !claim ? 'Ring me with a code' : `Add $${cents / 100} to ${line === OWN ? 'my' : 'this'} line`}</button>
        <p className="status" role="status">{step ?? problem ?? ''}</p>
      </section>
      <aside className="side">
        <h2>Let your customers call you free</h2>
        <p>Banks tell customers abroad to call collect, so the bank pays. That means finding an operator in your own country who still connects such calls.</p>
        <p>With Tolvo, you put in some money and share a link. Anyone with the link can call your existing number from a browser for free.</p>
        <p>Try it as the company. {config?.friendbotUrl ? 'The money is free test money, and what' : 'The money is your own, and what'} callers don't use comes back when you stop the line.</p>
        <p>{config?.collect?.ownNumber ? 'Add your own number and your callers reach you on it. Or pick one of our lines to see how it works.' : 'Pick one of our lines to see how it works.'}</p>
      </aside>
    </div>
  );
}

function Running({ own, again }: { own: OwnPool; again: () => void }) {
  const { config, account, address, signIn, call, ringFree } = useSession();
  const [pool, setPool] = useState<Pool | null>(null);
  const [calls, setCalls] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState<'call' | 'stop' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [stopHash, setStopHash] = useState<string | null>(null);
  const [link, setLink] = useState<{ text: string; copied: boolean } | null>(null);

  const look = useCallback(async () => {
    if (!config) return;
    await Promise.allSettled([
      poolOnLedger(config, own.pool).then(setPool),
      api<Receipt[]>(`/pools/${own.pool}/calls`).then(setCalls),
    ]);
  }, [config, own.pool]);
  useEffect(() => {
    void look();
    const timer = window.setInterval(() => void look(), 2_500);
    return () => window.clearInterval(timer);
  }, [look]);

  const stopped = pool?.stoppedAt != null;
  const line = config?.lines.find((one) => one.id === own.line);
  const money = (units: bigint | undefined) => (units === undefined ? '…' : amount(units, own.currency));

  const run = (name: 'call' | 'stop', what: () => Promise<void>) => async () => {
    setBusy(name);
    setProblem(null);
    try {
      await what();
      await look();
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };
  const ring = run('call', () => ringFree(newPass(config!, own)));
  const stop = run('stop', async () => {
    if (!address) await signIn();
    setStopHash((await stopPool(account!, config!, own.pool)).hash);
  });
  const share = () => {
    const text = linkFor(newPass(config!, own));
    const show = (copied: boolean) => setLink({ text, copied });
    if (navigator.clipboard) void navigator.clipboard.writeText(text).then(() => show(true), () => show(false));
    else show(false);
  };

  return (
    <div className="desk">
      <section className="panel" aria-label="The company">
        <h2>You are the company</h2>
        <p className="amount">{money(pool ? pool.free + pool.held : undefined)}</p>
        <p>{stopped ? 'You stopped the line. Nobody can use your money for calls now.' : `For calls to ${own.ending ? `your phone ending ${own.ending}` : line?.name ?? 'one we list'}. ${own.each ? `You pay for the ${freePart(own.each).toLowerCase()} of each call.` : 'Anyone with your link can call it free.'}`}</p>
        <dl className="facts">
          <div><dt>Free to use</dt><dd>{money(pool?.free)}</dd></div>
          <div><dt>Set aside for calls going on</dt><dd>{money(pool?.held)}</dd></div>
          <div><dt>Paid for calls</dt><dd>{money(pool?.paid)}</dd></div>
        </dl>
        {stopped ? (
          <>
            <p>{pool.free + pool.held === 0n ? 'Everything callers did not use is back in your account.' : 'The rest of the last call comes back to you by itself in a few seconds.'}</p>
            <button type="button" className="big" onClick={again}>Add money to a line again</button>
          </>
        ) : (
          <>
            <button type="button" className="stop" disabled={busy !== null || !pool || !account} onClick={() => void stop()}>{busy === 'stop' ? 'Stopping the line' : 'Stop the line'}</button>
            <button type="button" className="plain" onClick={share}>Copy a link for a caller</button>
            {link && <p className="link-text"><a href={link.text} target="_blank" rel="noreferrer">This link</a> is one free pass, good for a day.{link.copied ? ' It is on your clipboard.' : ' Open it, or copy its address.'}</p>}
          </>
        )}
        <p className="status" role="status">{problem ?? ''}</p>
        <ul className="done">
          {own.opened && <li>Money added to the line. <a href={`${config?.explorer}/tx/${own.opened}`} target="_blank" rel="noreferrer">See it on Stellar</a></li>}
          {calls.map((bill) => (
            <li key={bill.id}><Link href={`/app/calls/${bill.id}`}>{SAID[bill.code ?? ''] ?? 'On a call'}: {bill.seconds ?? 0} s, {money(BigInt(bill.charge ?? '0'))}</Link></li>
          ))}
          {stopHash && <li>Line stopped and unused money returned. <a href={`${config?.explorer}/tx/${stopHash}`} target="_blank" rel="noreferrer">See it on Stellar</a></li>}
        </ul>
        {config?.collect && <p>Held by <a href={`${config.explorer}/contract/${config.collect.contract}`} target="_blank" rel="noreferrer">{short(config.collect.contract)}</a>, number {own.pool}. This panel reads it from Stellar, not from us.</p>}
      </section>
      <section className="caller" aria-label="A caller">
        <h2>This is your caller</h2>
        {call ? <CallPhone /> : (
          <Payphone label="A caller's phone">
            <Window top={<span>{stopped ? 'This line has been stopped' : 'A caller with your pass'}</span>} main={<Drums seconds={0} dark={stopped} />} bottom={<span>They pay nothing</span>} dark={stopped} />
            <button type="button" className="big" disabled={busy !== null || !pool || stopped} onClick={() => void ring()}>{busy === 'call' ? 'One moment' : 'Ring as the caller'}</button>
            <p className="status">{stopped ? '' : 'Ring, then stop the line on the company\'s side while the call is going.'}</p>
          </Payphone>
        )}
      </section>
    </div>
  );
}
