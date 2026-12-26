import { isNodeRefusal } from '@tolvo/ledger';
import { useEffect, useState } from 'react';
import { Link } from '../lib/router.tsx';
import { hasWallet, type Payer } from '../lib/payment.ts';
import { useSession } from '../lib/session.tsx';
import { PaidFrom } from '../parts/PaidFrom.tsx';
import { amount, beside, countryName, perMinute } from '../lib/format.ts';
import { Drums, Keypad, PayLine, Payphone, Window } from '../parts/Payphone.tsx';
import { SAID } from '../parts/Bill.tsx';

export function Phone() {
  const { deposit, call, held } = useSession();
  if (call) return <LiveCall />;
  if (!deposit) return <FirstVisit />;
  return (
    <div className="desk">
      <Dial />
      <aside className="side">
        <PaidFrom />
        <Companies />
        <h2>Your calls</h2>
        {held?.calls.length ? (
          <ul className="calls">
            {held.calls.slice(0, 8).map((bill) => (
              <li key={bill.id}>
                <Link href={`/app/calls/${bill.id}`}>
                  <span>{bill.real ? countryName(bill.country) : 'Echo line'}</span>
                  <span>{bill.seconds ?? 0} s</span>
                  <span>{amount(BigInt(bill.charge ?? '0'), bill.currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p>Your bills will be listed here after your first call.</p>}
      </aside>
    </div>
  );
}

/** Real company lines this server will ring. */
function Companies() {
  const { config, ring } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const lines = config?.lines.filter((line) => line.company) ?? [];
  if (lines.length === 0) return null;
  const call = async (line: string) => {
    setBusy(line);
    setProblem(null);
    await ring({ line }).catch((error: unknown) => setProblem(friendly(error)));
    setBusy(null);
  };
  return (
    <>
      <h2>Ring a real company</h2>
      <ul className="companies">
        {lines.map((line) => (
          <li key={line.id}>
            <p><strong>{line.name}</strong><br />{line.about}</p>
            <button type="button" className="plain" aria-label={`Call ${line.name}`} disabled={busy !== null || config?.realCallsLeft === 0} onClick={() => void call(line.id)}>{busy === line.id ? 'One moment' : 'Call'}</button>
          </li>
        ))}
      </ul>
      <p>{problem ?? "A recorded menu answers. Use the keypad to move through it, and please hang up before a person picks up unless you need one. We have no connection with these companies."}</p>
    </>
  );
}

function FirstVisit() {
  const { begin, config, offline, address, signIn } = useSession();
  const [coin, setCents] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  // Smaller coins where the money is the visitor's own.
  const coins = config && !config.friendbotUrl ? [25, 50, 100] : [100, 200, 500];
  const cents = coin ?? coins[1]!;
  const offered = config?.currencies ?? [];
  const other = config?.otherChain ?? null;
  const elsewhere = picked === ELSEWHERE && other !== null;
  const currency = offered.find((one) => one.code === (elsewhere ? 'USDC' : picked)) ?? offered[0];
  const [step, setStep] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const start = async (from?: Payer) => {
    setProblem(null);
    try {
      await begin(cents, currency!, setStep, from);
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setStep(null);
    }
  };

  return (
    <div className="desk">
      <Payphone label="Start">
        <Window top={<span>Put in a deposit to start</span>} main={<Drums seconds={0} />} bottom={<span>Nothing paid yet</span>} />
        <fieldset className="coins" disabled={step !== null}>
          <legend>Deposit</legend>
          {coins.map((value) => (
            <label key={value} className="coin">
              <input type="radio" name="coins" checked={cents === value} onChange={() => setCents(value)} />
              <span>{inDollars(value)}</span>
            </label>
          ))}
        </fieldset>
        {offered.length > 1 && (
          <fieldset className="coins coins-two" disabled={step !== null}>
            <legend>Paid in</legend>
            {offered.map((one) => (
              <label key={one.code} className="coin">
                <input type="radio" name="currency" checked={!elsewhere && currency?.code === one.code} onChange={() => setPicked(one.code)} />
                <span>{PAID_IN[one.code] ?? one.code}</span>
              </label>
            ))}
            {other && (
              <label className="coin coin-wide">
                <input type="radio" name="currency" checked={elsewhere} onChange={() => setPicked(ELSEWHERE)} />
                <span>Dollars on another chain ({other.name})</span>
              </label>
            )}
          </fieldset>
        )}
        <button type="button" className="big" disabled={!currency || step !== null} onClick={() => void start(elsewhere ? 'test wallet' : undefined)}>
          {step ? 'One moment' : `Start with ${inDollars(cents)}`}
        </button>
        {elsewhere && step === null && hasWallet() && (
          <button type="button" className="quiet" onClick={() => void start('own wallet')}>Pay from my own wallet instead</button>
        )}
        <p className="status" role="status">{step ?? problem ?? (offline ? "We can't reach our service right now. Try again in a minute." : '')}</p>
      </Payphone>
      <aside className="side">
        <h1>Start your phone</h1>
        <p>Your fingerprint, face or device PIN makes your account. We pay the network fees, so there is nothing to set up.</p>
        {elsewhere && <p>Your dollars are on {other.name}, Circle's own chain, and none are on Stellar. A test wallet in this browser pays from there, Circle moves the dollars across, and they reach your account a few seconds later. You need no Stellar money and no network fee.</p>}
        {config && !config.friendbotUrl && <p>Money is real here. You send your own XLM to your account, and what you don't use comes back to it.</p>}
        {config?.friendbotUrl && <p>This is Stellar's test network. The deposit is free test money, in dollars (Circle's test USDC) or in XLM, and the call price is worked out as if it were real.</p>}
        {config?.realCalls && config.realCallsLeft !== null && (
          <p>{config.realCallsLeft === 0
            ? "This hour's real calls are used up, so try the echo line now. It is simulated, and the payments for it are the same."
            : `Real calls left this hour, for everyone: ${config.realCallsLeft}. The echo line has no such limit.`}</p>
        )}
        <p>The key that pays for each second stays in this browser. If you clear your browser data, that deposit can't pay for more calls, but your fingerprint can still take the money back.</p>
        {!address && config && (
          <button type="button" className="quiet" onClick={() => void signIn().catch((error: unknown) => setProblem(friendly(error)))}>
            I already have an account
          </button>
        )}
      </aside>
    </div>
  );
}

/** Stands for dollars held on another chain in the "Paid in" choice. */
const ELSEWHERE = 'elsewhere';

const inDollars = (cents: number) => `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}`;

const PAID_IN: Record<string, string> = { USDC: 'Dollars (USDC)', XLM: 'XLM' };

/** Set once the visitor has read the rules for calling a number they typed. */
const AGREED = 'tolvo:rules';

function Dial() {
  const { config, held, currency, ring } = useSession();
  // The directory sends people here with a number already chosen.
  const [typed, setTyped] = useState(() => new URLSearchParams(location.search).get('dial') ?? '');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const balance = BigInt(held?.balance ?? '0');
  const lines = config?.lines ?? [];
  // With this hour's real calls used up, the echo line is the one that will answer.
  const main = lines.find((line) => line.real && config?.realCallsLeft !== 0) ?? lines[0];
  const others = lines.filter((line) => line !== main && !line.company);
  const secret = new URLSearchParams(location.search).get('line');
  const chosen = lines.find((line) => line.id === secret);

  const place = async (ask: { line?: string; number?: string }) => {
    setBusy(true);
    setProblem(null);
    try {
      await ring(ask);
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Payphone label="Phone">
      <Window
        top={<><span>Ready</span><Link href="/app/money">Your deposit</Link></>}
        main={
          <input
            className="number" type="tel" inputMode="tel" autoComplete="off" value={typed} placeholder="+1"
            aria-label="Phone number with country code" onChange={(event) => setTyped(event.target.value)}
          />
        }
        bottom={<><span>{held && currency ? amount(balance, currency.code) : ''}</span><span>{held && currency ? beside(balance, currency.code, currency.price) : ''}</span></>}
      />
      <Keypad onKey={(key) => setTyped((now) => now + key)} disabled={busy || asking} />
      {asking ? (
        <div className="rules">
          <p><strong>Before your first call.</strong> Tolvo can't reach emergency services. Don't use it to harass, sell to or mislead anyone. Anyone can ask us <Link href="/app/never-call">never to call their number</Link>.</p>
          <div className="pair">
            <button type="button" className="plain" onClick={() => setAsking(false)}>Cancel</button>
            <button
              type="button" className="plain"
              onClick={() => {
                localStorage.setItem(AGREED, '1');
                setAsking(false);
                void place({ number: typed });
              }}
            >
              I agree, call
            </button>
          </div>
        </div>
      ) : typed.replace(/\D/g, '').length > 3 ? (
        <button type="button" className="big" disabled={busy || !config?.typedCalls} onClick={() => (localStorage.getItem(AGREED) ? void place({ number: typed }) : setAsking(true))}>
          {busy ? 'Getting the price' : 'Call this number'}
        </button>
      ) : main && (
        <button type="button" className="big" disabled={busy} onClick={() => void place({ line: secret ?? main.id })}>
          {busy ? 'Getting the price' : chosen ? `Call ${chosen.name}` : secret ? 'Call the private line' : main.real ? 'Call the US time line' : 'Call the echo line'}
        </button>
      )}
      {!asking && !typed && !secret && others.length > 0 && (
        <div className="others">
          {others.map((line) => (
            <button key={line.id} type="button" className="quiet" disabled={busy} onClick={() => void place({ line: line.id })}>
              Call the {line.real ? line.name : 'echo line'}
            </button>
          ))}
        </div>
      )}
      <p className="status" role="status">
        {problem ?? (typed ? !config?.typedCalls ? "Numbers you type can't be called right now. Clear the number to call a public line or the echo line." : 'US and Canada, $0.02 a minute. Test calls last up to 90 seconds.' : main ? `${(chosen ?? main).about} ${perMinute((chosen ?? main).dollarsPerMinute)}.` : '')}
      </p>
    </Payphone>
  );
}

const PHASE = { paying: 'Paying the first 5 seconds', ringing: 'Ringing. This part is free.', talking: 'Talking', ended: 'Call over', settled: 'Call over', refused: 'Not connected' };

function LiveCall() {
  const { call, callView, putDown, config } = useSession();
  const view = callView ?? call!.view;
  const { quote } = call!;
  const line = config?.lines.find((one) => one.id === quote.line);
  const live = view.phase === 'talking';
  const over = view.phase === 'ended' || view.phase === 'settled' || view.phase === 'refused';
  const seconds = over ? (view.seconds ?? 0) : view.talkedMs / 1000;
  const spent = over ? BigInt(view.charge ?? '0') : BigInt(quote.ratePerSecond) * BigInt(Math.ceil(seconds));

  useEffect(() => {
    if (!live) return;
    const press = (event: KeyboardEvent) => { if (/^[0-9*#]$/.test(event.key)) call!.press(event.key); };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [live, call]);

  return (
    <div className="desk">
      <Payphone label="Call">
        <Window
          dark={over}
          top={<>
            <span>{view.stopped && live ? 'You stopped paying' : PHASE[view.phase]}</span>
            <span>{live ? `Paid until ${Math.floor(view.paidThrough / 60)}:${String(view.paidThrough % 60).padStart(2, '0')}` : quote.real ? countryName(quote.country) : 'Simulated'}</span>
          </>}
          main={<><Drums seconds={seconds} dark={over} /><PayLine alive={live && !view.stopped} /></>}
          bottom={<><span>{amount(spent, quote.currency)}</span><span>{beside(spent, quote.currency, quote.price, 4)}</span></>}
        />
        {over ? (
          <button type="button" className="big" onClick={putDown}>Back to the phone</button>
        ) : (
          <>
            <Keypad onKey={(key) => call!.press(key)} disabled={!live} />
            <div className="pair">
              <button type="button" className="plain" disabled={!live} aria-pressed={view.muted} onClick={() => call!.mute(!view.muted)}>
                {view.muted ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" className="plain" onClick={() => call!.hangUp()}>Hang up</button>
            </div>
            <button type="button" className="stop" disabled={!live || view.stopped} onClick={() => call!.stopPaying()}>
              {view.stopped ? 'No more payments' : 'Stop paying'}
            </button>
          </>
        )}
        <p className="status" role="status">
          {over ? view.sentence : view.stopped ? 'The line dies when the seconds you already paid for run out.' : ''}
        </p>
      </Payphone>
      <aside className="side">
        {over ? (
          <>
            <h1>{view.phase === 'refused' ? 'That call did not start' : seconds === 0 ? 'You paid nothing' : `You paid for ${view.seconds} seconds`}</h1>
            {view.phase !== 'refused' && seconds > 0 && (
              <p>{view.settleHash
                ? <>Collected in one Stellar transaction: <a href={`${config?.explorer}/tx/${view.settleHash}`} target="_blank" rel="noreferrer">see it</a>. The rest is still in your deposit.</>
                : 'Your bill is being recorded on Stellar. This takes a few seconds.'}</p>
            )}
            {view.phase !== 'refused' && <Link className="button" href={`/app/calls/${quote.id}`} onClickCapture={putDown}>Open the bill and check it</Link>}
          </>
        ) : (
          <>
            <h1>{line?.name ?? (quote.real ? 'A real phone line' : 'Echo line')}</h1>
            {quote.real && line && <p>{line.about}</p>}
            {!quote.real && <p>This line is simulated: you hear a pip each second, and your own voice back if your microphone is on. The payments are real test network payments.</p>}
            {view.note && <p className="note" role="status">{view.note}</p>}
            <p>Your browser signs one more second of payment every second, and keeps five seconds ahead. If it stops, the line stops.</p>
            <dl className="facts">
              <div><dt>Price per second</dt><dd>{amount(BigInt(quote.ratePerSecond), quote.currency, 7)}</dd></div>
              <div><dt>Seconds signed</dt><dd>{view.paidThrough}</dd></div>
              <div><dt>Transactions during this call</dt><dd>0</dd></div>
              <div><dt>Longest this call can last</dt><dd>{quote.maxSeconds} s</dd></div>
            </dl>
          </>
        )}
      </aside>
    </div>
  );
}

export function friendly(error: unknown): string {
  if (isNodeRefusal(error)) return "Stellar's public node didn't answer properly. Try again in a minute.";
  const text = error instanceof Error ? error.message : String(error);
  if (/NotAllowedError|not allowed|timed out or was not allowed|cancel/i.test(`${(error as Error)?.name} ${text}`)) {
    return 'Your device did not approve it, so nothing happened. You can try again.';
  }
  return text;
}
export { SAID };
