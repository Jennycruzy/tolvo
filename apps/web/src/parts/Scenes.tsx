import { useEffect, useState } from 'react';
import { stillness, useScene } from '../lib/scene.ts';
import { Drums, PayLine, Payphone, Window } from './Payphone.tsx';

/** Two cents a minute, for the pictures on the home page only. */
const PER_SECOND = 0.02 / 60;
const AHEAD = 5;
const STOPS_ITSELF_AT = 9;
const REST = 4;

const clockOf = (second: number) => `0:${String(second).padStart(2, '0')}`;

/** A call that plays by itself until the reader presses the red button. Then it is theirs. */
export function ExampleCall() {
  const [second, setSecond] = useState(0);
  const [stoppedAt, setStoppedAt] = useState<number | null>(null);
  const [mine, setMine] = useState(false);
  const deadAt = stoppedAt === null ? null : stoppedAt + AHEAD;
  const dead = deadAt !== null && second >= deadAt;
  const shown = deadAt === null ? second : Math.min(second, deadAt);

  useEffect(() => {
    if (stillness()) {
      setStoppedAt(STOPS_ITSELF_AT);
      setSecond(STOPS_ITSELF_AT + AHEAD);
      setMine(true);
    }
  }, []);

  useEffect(() => {
    if (mine && dead) return;
    const timer = window.setTimeout(() => {
      const next = second + 1;
      if (!mine && deadAt !== null && next > deadAt + REST) {
        setSecond(0);
        setStoppedAt(null);
        return;
      }
      if (stoppedAt === null && (next === STOPS_ITSELF_AT && !mine || next >= 54)) setStoppedAt(next);
      setSecond(next);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [second, stoppedAt, deadAt, dead, mine]);

  const press = () => {
    setMine(true);
    if (dead) {
      setSecond(0);
      setStoppedAt(null);
    } else if (stoppedAt === null) setStoppedAt(second);
  };
  const cost = shown * PER_SECOND;

  return (
    <Payphone label="Example of a call">
      <Window
        dark={dead}
        top={<><span>{dead ? 'Line dead' : stoppedAt !== null ? 'Payments stopped' : 'Talking'}</span><span>Paid until {clockOf(deadAt ?? second + AHEAD)}</span></>}
        main={<><Drums seconds={shown} dark={dead} /><PayLine alive={stoppedAt === null} /></>}
        bottom={<><span>${cost.toFixed(4)}</span><span>of $2.00</span></>}
      />
      <button type="button" className={dead ? 'big' : `stop${stoppedAt !== null ? ' pressed' : ''}`} onClick={press} aria-disabled={stoppedAt !== null && !dead}>
        {dead ? 'Ring again' : stoppedAt !== null ? 'No more payments' : 'Stop paying'}
      </button>
      <p className="status">
        {dead ? <>The line is dead. ${(2 - cost).toFixed(4)} is still yours.</>
          : stoppedAt !== null ? 'The seconds already paid for are running out.'
            : 'Example at 2 cents a minute. Press the button and see what happens.'}
      </p>
    </Payphone>
  );
}

const Replay = ({ scene, children = 'Play again' }: { scene: { canPlay: boolean; playing: boolean; play: () => void }; children?: string }) =>
  (scene.canPlay ? <button type="button" className="quiet" disabled={scene.playing} onClick={scene.play}>{children}</button> : null);

const HANG_UP = 12;
const SECONDS = 20;
const HOW = [
  ['Put in a dollar or two, in USDC or XLM.', 'It sits in a contract on Stellar that can only pay us for seconds you approve.'],
  ['Talk.', 'Your browser signs a new total each second. Nothing goes to the network while you speak.'],
  ['Hang up.', 'One transaction collects the seconds you used. The rest waits for your next call, or goes back to you.'],
  ['Or just stop paying.', 'The line dies by itself. You are never more than five seconds ahead.'],
] as const;

/** Seconds being signed a few ahead of the talking, and the one transaction at the end. */
export function SignedSeconds() {
  const scene = useScene<HTMLDivElement>(HANG_UP + 2, 420);
  const over = scene.step > HANG_UP;
  const talked = Math.min(scene.step, HANG_UP);
  const paid = over ? HANG_UP : talked + AHEAD;
  const at = over ? 2 : scene.step === 0 ? 0 : 1;
  return (
    <div className="signing" ref={scene.ref}>
      <div className="tape" aria-hidden="true">
        {Array.from({ length: SECONDS }, (_, index) => (
          <span key={index} className={`tick${index < talked ? ' talked' : index < paid ? ' signed' : ''}`}>{index + 1}</span>
        ))}
      </div>
      <div className="tape-key">
        <p aria-hidden="true"><i className="talked" /> talked <i className="signed" /> signed, not talked yet</p>
        <p className={`stamp${over ? ' on' : ''}`}><strong>1 transaction</strong> for {HANG_UP} seconds: ${(HANG_UP * PER_SECOND).toFixed(4)}</p>
        <Replay scene={scene} />
      </div>
      <ol className="steps steps-how">
        {HOW.map(([title, text], index) => <li key={title} className={scene.playing && index === at ? 'now' : ''}><strong>{title}</strong>{text}</li>)}
      </ol>
    </div>
  );
}

const FUND = 5;
const CALLERS = [0, 2, 3];
/** Each step of the picture is five minutes of calls. */
const MINUTES = 5;
const LINE_STOPS = 10;

/** A company's money going down as people ring, and the rest coming back when it stops the line. */
export function CompanyMoney() {
  const scene = useScene<HTMLDivElement>(LINE_STOPS + 1, 700);
  const [stopped, setStopped] = useState<number | null>(null);
  useEffect(() => { if (scene.step === 0) setStopped(null); }, [scene.step]);
  const end = stopped ?? LINE_STOPS;
  const over = scene.step > end || stopped !== null;
  const step = Math.min(scene.step, end);
  const minutes = CALLERS.map((from) => Math.max(0, step - from) * MINUTES);
  const left = FUND - minutes.reduce((sum, one) => sum + one, 0) * 0.02;
  return (
    <div className="pool" ref={scene.ref} role="group" aria-label="Example of a company's line">
      <div className="pool-top"><span>{over ? 'Back with the company' : 'Behind the line'}</span><strong>${left.toFixed(2)}</strong></div>
      <div className={`meter${over ? ' back' : ''}`} aria-hidden="true"><span style={{ transform: `scaleX(${left / FUND})` }} /></div>
      <ul>
        {minutes.map((long, index) => (
          <li key={index} className={over ? 'dead' : long > 0 ? 'on' : ''}>
            <span>Caller {index + 1}</span><span>{long === 0 ? 'Not calling yet' : `${long} minutes`}</span><span>pays $0</span>
          </li>
        ))}
      </ul>
      {scene.playing && !over
        ? <button type="button" className="stop" onClick={() => { setStopped(scene.step); scene.setStep(LINE_STOPS + 1); }}>Stop the line</button>
        : scene.canPlay && <button type="button" className="plain" onClick={scene.play}>Open the line again</button>}
      <p className="status">Example of $5 behind a line, sped up.</p>
    </div>
  );
}

const CHECKS = [
  'The deposit runs the public code',
  'Total is price times seconds',
  "The caller's browser signed this total",
  'Stellar shows it collected',
  'The transaction went through',
  'It moved exactly this amount',
  "Our seconds match the phone company's",
  'The phone company signed its charge',
];

/** The bill of the call the page talks about, as recorded in evidence/mainnet.json, and what a check of it answers. */
export function PrintedBill({ bill, transaction }: { bill: string; transaction: string }) {
  const scene = useScene<HTMLDivElement>(CHECKS.length + 2, 260);
  return (
    <div className="printer" ref={scene.ref}>
      <div className={`slot${scene.step === 0 ? ' waiting' : ''}`}>
        <article className="bill">
          <h3>Phone bill</h3>
          <dl>
            <div><dt>Line</dt><dd>US time line, Colorado</dd></div>
            <div><dt>Date</dt><dd>27 December 2026</dd></div>
            <div><dt>Seconds talked</dt><dd>30</dd></div>
            <div><dt>Phone company's seconds</dt><dd>30</dd></div>
            <div><dt>Price per second</dt><dd>0.0003334 USDC</dd></div>
            <div className="bill-total"><dt>Total</dt><dd>0.010002 USDC</dd></div>
          </dl>
          <ul className="ticks">
            {CHECKS.map((check, index) => <li key={check} className={scene.step > index + 1 ? 'yes' : ''}><span>{check}</span><b>Yes</b></li>)}
          </ul>
        </article>
      </div>
      <p className="printer-links"><a href={bill}>Open this bill and check it yourself</a> <a href={transaction} target="_blank" rel="noreferrer">See it on Stellar</a></p>
    </div>
  );
}
