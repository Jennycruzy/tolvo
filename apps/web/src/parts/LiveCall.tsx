import { useEffect } from 'react';
import { amount, beside, clock, countryName, perMinute } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { Drums, Keypad, PayLine, Payphone, Window } from './Payphone.tsx';

const PHASE = { paying: 'Paying the first 5 seconds', setting_aside: 'Setting the money aside', ringing: 'Ringing. This part is free.', talking: 'Talking', ended: 'Call over', settled: 'Call over', refused: 'Not connected' };

/** The phone during a call and just after it, with what the call is costing beside it. */
export function LiveCall() {
  return <div className="desk"><CallPhone /><CallNotes /></div>;
}

const long = (seconds: number) => (seconds >= 600 ? `${Math.floor(seconds / 60)} minutes` : `${seconds} s`);

/** What both halves of the screen need to know about the call. */
function useCall() {
  const { call, callView, config, putDown } = useSession();
  const view = callView ?? call!.view;
  const { quote } = call!;
  const line = config?.lines.find((one) => one.id === quote.line);
  const live = view.phase === 'talking';
  const over = view.phase === 'ended' || view.phase === 'settled' || view.phase === 'refused';
  // From here on the caller's own money pays, for what comes after the free seconds.
  const own = view.own === 'paying' ? call!.ownQuote : null;
  const before = own ? call!.freeSeconds : 0;
  const seconds = over ? before + (view.seconds ?? 0) : view.talkedMs / 1000;
  const paying = own ?? quote;
  const spent = over ? BigInt(view.charge ?? '0') : BigInt(paying.ratePerSecond) * BigInt(Math.max(0, Math.ceil(seconds) - before));

  return { call: call!, view, quote: paying, line, live, over, seconds, before, spent, config, putDown, free: quote.collect !== undefined && !quote.collect.own && !own };
}

export function CallPhone() {
  const { call, view, quote, live, over, seconds, before, spent, putDown, free } = useCall();
  // On a small screen the call may have been started far down a list. Hanging up must never need a search.
  useEffect(() => {
    const phone = document.querySelector('.payphone');
    const { top = 0, bottom = 0 } = phone?.getBoundingClientRect() ?? {};
    if (top < 0 || bottom > window.innerHeight) phone?.scrollIntoView({ block: 'start' });
  }, []);
  useEffect(() => {
    if (!live) return;
    const press = (event: KeyboardEvent) => { if (/^[0-9*#]$/.test(event.key)) call.press(event.key); };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [live, call]);

  return (
    <Payphone label="Call">
      <Window
        dark={over}
        top={<>
          <span>{free && view.phase === 'paying' ? 'Approving the first 5 seconds' : view.stopped && live ? 'You stopped paying' : before && live ? 'On your own money' : PHASE[view.phase]}</span>
          <span>{live ? `${free ? 'Approved' : 'Paid'} until ${Math.floor(view.paidThrough / 60)}:${String(view.paidThrough % 60).padStart(2, '0')}` : quote.real ? countryName(quote.country) : 'Simulated'}</span>
        </>}
        main={<><Drums seconds={seconds} dark={over} /><PayLine alive={live && !view.stopped} /></>}
        bottom={free
          ? <><span>You pay nothing</span><span>{amount(spent, quote.currency)}</span></>
          : <><span>{amount(spent, quote.currency)}</span><span>{beside(spent, quote.currency, quote.price, 4)}</span></>}
      />
      {over ? (
        <button type="button" className="big" onClick={putDown}>Back to the phone</button>
      ) : (
        <>
          <Keypad onKey={(key) => call.press(key)} disabled={!live} />
          <div className="pair">
            <button type="button" className="plain" disabled={!live} aria-pressed={view.muted} onClick={() => call.mute(!view.muted)}>
              {view.muted ? 'Unmute' : 'Mute'}
            </button>
            <button type="button" className="plain" onClick={() => call.hangUp()}>Hang up</button>
          </div>
          {free && call.canCarryOn && (view.own === 'ready' ? (
            <button type="button" className="plain" onClick={() => call.stayFree()}>End the call when the free part ends</button>
          ) : (
            <button type="button" className="big" disabled={!live || view.own === 'asked'} onClick={() => call.carryOn()}>{view.own === 'asked' ? 'One moment' : 'Carry on with my own money after'}</button>
          ))}
          {!free && (
            <button type="button" className="stop" disabled={!live || view.stopped} onClick={() => call.stopPaying()}>
              {view.stopped ? 'No more payments' : 'Stop paying'}
            </button>
          )}
        </>
      )}
      <p className="status" role="status">
        {over ? view.sentence : view.stopped ? 'The call will end when the seconds you already paid for are used up.'
          : free && live && view.own === 'ready' ? `Free until ${clock(call.freeSeconds)}. Then your own deposit pays, ${perMinute(call.ownQuote!.dollarsPerMinute)}, and the call goes on.`
          : free && live && call.canCarryOn ? `Free until ${clock(call.freeSeconds)}, then the call ends unless you carry on.`
          : view.phase === 'setting_aside' ? 'The most this call can cost is being set aside on Stellar. The phone rings after that, in about five seconds.' : ''}
      </p>
    </Payphone>
  );
}

function CallNotes() {
  const { call, view, quote, line, over, seconds, before, putDown, config, free } = useCall();
  return (
    <aside className="side">
      {over ? (
        <>
          <h1>{view.phase === 'refused' ? 'That call did not start' : seconds === 0 || free ? 'You paid nothing' : before ? `${before} seconds free, then you paid for ${view.seconds}` : `You paid for ${view.seconds} seconds`}</h1>
          {view.phase !== 'refused' && seconds > 0 && (
            <p>{view.settleHash
              ? <>Collected on Stellar: <a href={`${config?.explorer}/tx/${view.settleHash}`} target="_blank" rel="noreferrer">see it</a>. {free ? 'The owner of this line paid for it.' : before ? 'It is for your own seconds. The free ones were collected from whoever paid for them.' : 'The rest is still in your deposit.'}</>
              : 'Your bill is being recorded on Stellar. This takes a few seconds.'}</p>
          )}
          {view.phase !== 'refused' && <Link className="button" href={`/app/calls/${call.billId}`} onClickCapture={putDown}>Open the bill and check it</Link>}
        </>
      ) : (
        <>
          <h1>{line?.name ?? (quote.real ? "The company's own phone" : 'Echo line')}</h1>
          {quote.real && line && <p>{line.about}</p>}
          {!quote.real && <p>This line is simulated: you hear a pip each second, and your own voice back if your microphone is on. The payments are real test network payments.</p>}
          {view.note && <p className="note" role="status">{view.note}</p>}
          <p>{free
            ? 'You pay nothing. Your browser approves each second as you talk, and Tolvo can only charge the owner of this line for the seconds you approved.'
            : before ? `The first ${before} seconds were free. Now your own deposit pays, a second at a time, and the line never dropped. If you stop paying, the call ends.`
            : 'Your browser approves the payment for each second, about five seconds ahead. If you stop paying, the call ends.'}</p>
          <dl className="facts">
            <div><dt>Price per second</dt><dd>{amount(BigInt(quote.ratePerSecond), quote.currency, 7)}</dd></div>
            <div><dt>Seconds approved</dt><dd>{view.paidThrough}</dd></div>
            <div><dt>{free ? 'Who pays' : 'Transactions while you talk'}</dt><dd>{free ? 'The owner of this line' : 0}</dd></div>
            <div><dt>{before || view.own === 'ready' ? 'Longest you can carry on' : 'Longest this call can last'}</dt><dd>{long(before ? quote.maxSeconds : (view.own === 'ready' ? call.ownQuote! : quote).maxSeconds)}</dd></div>
          </dl>
        </>
      )}
    </aside>
  );
}
