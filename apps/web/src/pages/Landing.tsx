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
            <p>When you hang up, you keep the money you didn't use.</p>
            <div className="hero-actions">
              <Link href="/app" className="button">Make a free call now</Link>
              <a href="/real" className="quiet">Pay with real USDC or XLM</a>
              <Link href="/app/tour" className="quiet">See everything in five minutes</Link>
            </div>
          </div>
          <ExampleCall />
        </section>

        <section className="proof" aria-label="A real call, paid with real money">
          <p><strong>A real 30-second phone call for one cent of real USDC.</strong> We billed 30 seconds and the phone company counted 30. The price was two cents a minute then, and is three now. It's <a href={PAID_CALL} target="_blank" rel="noreferrer">on Stellar's main network</a> for anyone to check.</p>
        </section>

        <section className="band split story">
          <h2>Ringing a company in another country is harder than it should be.</h2>
          <div>
            <p>Toll-free numbers often can't be reached from another country, a normal call can cost dollars a minute, and a chat app can't ring a company's phone line. Calling credit is usually sold by card, which is no help if you're paid in digital dollars or your bank has just frozen that card.</p>
            <p>With Tolvo you pay with the digital dollars you already have. Open the page and call your bank, airline or tax office. You pay only for the time you are on the call, and you don't need a card.</p>
          </div>
          <ul className="numbers">
            <li><strong>74</strong> bank, tax, airline and exam lines in five countries, in <Link href="/app/directory">the directory</Link>, each with the official page its number came from</li>
            <li><strong>23</strong> of them are toll-free numbers, which often can't be reached from abroad</li>
            <li><strong>$1.20</strong> for forty minutes on hold</li>
          </ul>
        </section>

        <section className="band ink" id="how">
          <h2>How paying by the second works</h2>
          <SignedSeconds />
        </section>

        <section className="band split paper with-picture" id="companies">
          <h2>Or let the company pay</h2>
          <div>
            <p>Bank of America tells customers abroad to <a href="https://www.bankofamerica.com/customer-service/contact-us/international/" target="_blank" rel="noreferrer">call collect through their country's operator</a>, so the bank pays for the call. You have to find an operator who still does that.</p>
            <p>With Tolvo a company adds its phone number, puts in some money and shares a link. Anyone with the link can call for free. The company can stop whenever it wants and gets the unused money back.</p>
            <p>It can also pay for only the start, say the first ten minutes on hold. Then your own money carries on in the same call, and the line never drops.</p>
            <p>It takes about a minute: type your number, we ring it with a code, and it's your line. <Link href="/app/company">Add your own number</Link>, or try it with one of ours.</p>
          </div>
          <CompanyMoney />
        </section>

        <section className="band trust">
          <div>
            <h2>You can check every bill yourself</h2>
            <p>This is the bill from the one-cent call. When you check a bill, your own browser looks up the payment on Stellar. We can only charge for the seconds your browser approved.</p>
            <p>If Tolvo ever shuts down, you can still get your money back with your fingerprint. You can <Link href="/app/money">test that on the Money page</Link>.</p>
          </div>
          <PrintedBill bill={PAID_BILL} transaction={PAID_CALL} />
        </section>

        <section className="band ink">
          <h2>Built on what Stellar shipped in 2026</h2>
          <div className="steps steps-three">
            <p><strong>Machine payments.</strong> Your call is paid through the same kind of contract that software uses to pay other software on Stellar. You can stop paying at any time.</p>
            <p><strong>Dollars from another chain.</strong> Pay with USDC you hold on Arc. Circle's transfer brings it to your Stellar account in seconds, and we pay the fee on Stellar.</p>
            <p><strong>An account from your fingerprint.</strong> You don't need to install a wallet or write down a recovery phrase.</p>
          </div>
        </section>

        <section className="band split paper small-print" id="limits">
          <h2>What it doesn't do</h2>
          <ul className="limits">
            <li>It can't reach emergency services. Use a normal phone.</li>
            <li>It doesn't receive calls or send texts.</li>
            <li>It won't ring a number that asked not to be rung. <Link href="/app/never-call">Ask us never to call your number.</Link></li>
            <li>This site gives you free test money, and rings two US government time lines, thirteen company lines and a simulated echo line, a few times an hour. <a href="/real">With your own USDC or XLM</a> you can dial any line in the directory and talk for up to 45 minutes.</li>
            <li>Deposits are capped at $5, because the contracts are unaudited.</li>
          </ul>
        </section>

        <section className="band finish">
          <h2>Call a real phone line for free.</h2>
          <Link href="/app" className="button">Make a free call</Link>
          <p>No account and no card. The US government's clock usually picks up in about fifteen seconds.</p>
        </section>
      </main>
      <footer className="bar"><span>Tolvo</span><Link href="/app/tour">See everything</Link><Link href="/app">Make a call</Link></footer>
    </div>
  );
}
