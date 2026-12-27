import { useEffect, useState } from 'react';
import { Link } from '../lib/router.tsx';
import { Drums, PayLine, Payphone, Window } from '../parts/Payphone.tsx';

/** Example rate, two cents a minute, for the picture on this page only. */
const EXAMPLE_PER_SECOND = 0.02 / 60;
/** The transaction that collected a call paid with real dollars. Its bill is in evidence/mainnet.json. */
const PAID_CALL = 'https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2';
const STOP_AT = 9;
const DEAD_AT = 14;

function ExampleCall() {
  const [second, setSecond] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setSecond(DEAD_AT);
    const timer = window.setInterval(() => setSecond((now) => (now >= DEAD_AT + 4 ? 0 : now + 1)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const stopped = second >= STOP_AT;
  const dead = second >= DEAD_AT;
  const shown = Math.min(second, DEAD_AT);
  return (
    <Payphone label="Example of a call">
      <Window
        dark={dead}
        top={<><span>{dead ? 'Line dead' : stopped ? 'Payments stopped' : 'Talking'}</span><span>Paid until 0:{String(Math.min(shown + 5, DEAD_AT)).padStart(2, '0')}</span></>}
        main={<><Drums seconds={shown} dark={dead} /><PayLine alive={!stopped} /></>}
        bottom={<><span>${(shown * EXAMPLE_PER_SECOND).toFixed(4)}</span><span>of $2.00</span></>}
      />
      <div className={`stop stop-picture${stopped ? ' pressed' : ''}`} aria-hidden="true">Stop paying</div>
      <p className="status">Example of a call at 2 cents a minute.</p>
    </Payphone>
  );
}

export function Landing() {
  return (
    <div className="landing">
      <header className="bar">
        <Link href="/" className="logo">Tolvo</Link>
        <nav aria-label="Main"><a href="#how">How it works</a><a href="#limits">Limits</a><Link href="/app">Open the phone</Link></nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Call real phones from your browser and pay by the second.</h1>
            <p>Hang up, and the rest of your money is still yours.</p>
            <div className="hero-actions">
              <Link href="/app" className="button">Call a company free</Link>
              <a href="/real" className="quiet">Pay with real USDC or XLM</a>
            </div>
          </div>
          <ExampleCall />
        </section>

        <section className="proof" aria-label="A real call, paid with real money">
          <p><strong>A real 30-second phone call for one cent of real USDC.</strong> We billed 30 seconds and the phone company counted 30. It was our own test call, and it's <a href={PAID_CALL} target="_blank" rel="noreferrer">on Stellar's main network</a> for anyone to check.</p>
        </section>

        <section className="band split story">
          <h2>Your bank locked your account, and the only way back in is a US phone line</h2>
          <div>
            <p>You live abroad and you're paid in digital dollars. A chat app can't ring a bank. Many of these numbers are toll-free, and those often can't be reached from another country. Skype did this job until it closed in May 2025.</p>
            <p>Open a page, dial, wait on hold and get it sorted. You pay from the dollars you already hold, only for the time you were on the line.</p>
            <ul className="numbers">
              <li><strong>57</strong> bank, tax, airline and exam lines in <Link href="/app/directory">the directory</Link>, each with the official page its number came from</li>
              <li><strong>23</strong> of them are toll-free numbers</li>
              <li><strong>$0.80</strong> for forty minutes on hold</li>
            </ul>
          </div>
        </section>

        <section className="band ink" id="how">
          <h2>The payment is what keeps the line alive</h2>
          <div className="steps">
            <p><strong>Put in a dollar or two, in USDC or XLM.</strong> It sits in a contract on Stellar that can only pay us for seconds you approve.</p>
            <p><strong>Talk.</strong> Your browser signs a new total each second. Nothing goes to the network while you speak.</p>
            <p><strong>Stop paying and the line dies.</strong> You are never more than five seconds ahead.</p>
            <p><strong>Hang up.</strong> One transaction collects the seconds you used. The rest waits for your next call, or goes back to you.</p>
          </div>
        </section>

        <section className="band split paper" id="companies">
          <h2>Or let the company pay</h2>
          <div>
            <p>Bank of America tells customers abroad to <a href="https://www.bankofamerica.com/customer-service/contact-us/international/" target="_blank" rel="noreferrer">call collect through their country's operator</a>, so the bank pays for the call. You have to find an operator who still does that.</p>
            <p>With Tolvo a company puts money behind its line on Stellar and shares a link. Anyone with the link rings free. The company can stop at any moment, and what callers didn't use comes straight back.</p>
            <p>No company has signed up. We put test money behind ten of their lines ourselves, so you can try it. <Link href="/app/company">Be the company</Link> and see the other side.</p>
          </div>
        </section>

        <section className="band ink">
          <h2>Built on what Stellar shipped in 2026</h2>
          <div className="steps steps-three">
            <p><strong>Payment channels, for a person.</strong> The contract behind Stellar's machine payments pays for your call, one second at a time, and you hold the stop button.</p>
            <p><strong>Dollars from another chain.</strong> Pay with USDC you hold on Arc. Circle's transfer brings it to your Stellar account in seconds, and you never buy a network token.</p>
            <p><strong>An account from your fingerprint.</strong> Smart accounts mean no wallet to install and no words to write down.</p>
          </div>
        </section>

        <section className="band split paper">
          <h2>You don't have to trust us with the money</h2>
          <div>
            <p>We can't take more than your browser signed. Every bill can be checked in your own browser against a public Stellar node.</p>
            <p>If we vanished tomorrow, your fingerprint alone gets the rest back. There's a button that lets you try exactly that.</p>
          </div>
        </section>

        <section className="band split" id="limits">
          <h2>What it doesn't do</h2>
          <ul className="limits">
            <li>It can't reach emergency services. Use a normal phone.</li>
            <li>It doesn't receive calls or send texts.</li>
            <li>It won't ring a number that asked not to be rung. <Link href="/app/never-call">Take your number off our reach.</Link></li>
            <li>This site gives you free test money, and rings ten company lines, two US government time lines and a simulated echo line, a few times an hour. <a href="/real">With your own USDC or XLM</a> you can dial any line in the directory and talk for ten minutes.</li>
            <li>The contracts that hold the money are public code that hasn't been audited, so nobody can put in more than $5.</li>
          </ul>
        </section>
      </main>
      <footer className="bar"><span>Tolvo</span><Link href="/app">Make a call</Link></footer>
    </div>
  );
}
