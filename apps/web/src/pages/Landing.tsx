import { Link } from '../lib/router.tsx';
import { CompanyMoney, ExampleCall, PrintedBill, SignedSeconds } from '../parts/Scenes.tsx';

/** The call paid with real dollars that this page talks about. The run is in evidence/mainnet.json. */
const PAID_CALL = 'https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2';
const PAID_BILL = '/real/calls/d652a769ff7623c97469b58a';

export function Landing() {
  return (
    <div className="landing">
      <header className="bar">
        <Link href="/" className="logo">Tolvo</Link>
        <nav aria-label="Main"><a href="#how">How it works</a><a href="#companies">For companies</a><a href="#limits">Limits</a><Link href="/app">Open the phone</Link></nav>
      </header>
      <main>
        <section className="hero">
          <div>
            <h1>Call real phones from your browser and pay by the second.</h1>
            <p>Hang up, and the rest of your money is still yours.</p>
            <div className="hero-actions">
              <Link href="/app" className="button">Make a free call now</Link>
              <a href="/real" className="quiet">Pay with real USDC or XLM</a>
            </div>
          </div>
          <ExampleCall />
        </section>

        <section className="proof" aria-label="A real call, paid with real money">
          <p><strong>A real 30-second phone call for one cent of real USDC.</strong> We billed 30 seconds and the phone company counted 30. It's <a href={PAID_CALL} target="_blank" rel="noreferrer">on Stellar's main network</a> for anyone to check.</p>
        </section>

        <section className="band split story">
          <h2>Your bank froze your card. That's the card you'd buy calling credit with.</h2>
          <div>
            <p>You live abroad and you're paid in digital dollars. The only way back into your account is a US phone line. A chat app can't ring it, toll-free numbers often can't be reached from another country, and calling credit is usually sold by card.</p>
            <p>Tolvo takes the dollars you already hold. Open a page, dial, wait on hold and get it sorted. You pay only for the time you were on the line, and no card is involved.</p>
          </div>
          <ul className="numbers">
            <li><strong>57</strong> bank, tax, airline and exam lines in <Link href="/app/directory">the directory</Link>, each with the official page its number came from</li>
            <li><strong>23</strong> of them are toll-free numbers, which often can't be reached from abroad</li>
            <li><strong>$0.80</strong> for forty minutes on hold</li>
          </ul>
        </section>

        <section className="band ink" id="how">
          <h2>The payment is what keeps the line alive</h2>
          <SignedSeconds />
        </section>

        <section className="band split paper with-picture" id="companies">
          <h2>Or let the company pay</h2>
          <div>
            <p>Bank of America tells customers abroad to <a href="https://www.bankofamerica.com/customer-service/contact-us/international/" target="_blank" rel="noreferrer">call collect through their country's operator</a>, so the bank pays for the call. You have to find an operator who still does that.</p>
            <p>With Tolvo a company puts money behind its line on Stellar and shares a link. Anyone with the link rings free. The company can stop at any moment, and what callers didn't use comes straight back.</p>
            <p>It takes about a minute: type your number, we ring it with a code, and it's your line. <Link href="/app/company">Add your own number</Link>, or try it with one of ours.</p>
          </div>
          <CompanyMoney />
        </section>

        <section className="band trust">
          <div>
            <h2>You don't have to trust us with the money</h2>
            <p>We can't take more than your browser signed. This is the bill from that one-cent call. Every bill can be checked like this, in your own browser, against a public Stellar node.</p>
            <p>If we vanished tomorrow, your fingerprint alone gets the rest back. <Link href="/app/money">There's a button</Link> that lets you try exactly that.</p>
          </div>
          <PrintedBill bill={PAID_BILL} transaction={PAID_CALL} />
        </section>

        <section className="band ink">
          <h2>Built on what Stellar shipped in 2026</h2>
          <div className="steps steps-three">
            <p><strong>Payment channels, for a person.</strong> The contract behind Stellar's machine payments pays for your call, one second at a time, and you hold the stop button.</p>
            <p><strong>Dollars from another chain.</strong> Pay with USDC you hold on Arc. Circle's transfer brings it to your Stellar account in seconds, and you never buy a network token.</p>
            <p><strong>An account from your fingerprint.</strong> Smart accounts mean no wallet to install and no words to write down.</p>
          </div>
        </section>

        <section className="band split paper small-print" id="limits">
          <h2>What it doesn't do</h2>
          <ul className="limits">
            <li>It can't reach emergency services. Use a normal phone.</li>
            <li>It doesn't receive calls or send texts.</li>
            <li>It won't ring a number that asked not to be rung. <Link href="/app/never-call">Take your number off our reach.</Link></li>
            <li>This site gives you free test money, and rings two US government time lines, ten company lines and a simulated echo line, a few times an hour. <a href="/real">With your own USDC or XLM</a> you can dial any line in the directory and talk for ten minutes.</li>
            <li>Deposits are capped at $5, because the contracts are unaudited.</li>
          </ul>
        </section>

        <section className="band finish">
          <h2>Ring a real phone. This one's on us.</h2>
          <Link href="/app" className="button">Make a free call</Link>
          <p>No account and no card. The US government's clock usually picks up in about fifteen seconds.</p>
        </section>
      </main>
      <footer className="bar"><span>Tolvo</span><Link href="/app">Make a call</Link></footer>
    </div>
  );
}
