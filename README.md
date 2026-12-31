# Tolvo

**Call real phones from your browser and pay by the second. When you hang up, you keep the money you didn't use.**

![A call on the echo line. Stop paying is pressed, the seconds already paid for run out, and the call ends](docs/img/line-dies.gif)

**[Watch the video, 2 min 40 s](https://youtu.be/5GEopZwSGB8)** · [Try it in 30 seconds](#try-it-in-30-seconds) · **[See everything in five minutes](https://usetolvo.space/app/tour)** · **[For the judges](#for-the-judges)** · [How it uses Stellar](#how-tolvo-uses-stellar) · [How to run](#how-to-run) · [What is real](#what-is-real-and-what-is-simulated) · [Live site, free test money](https://usetolvo.space) · [Live site, real money, with a free call](https://real.usetolvo.space/app) · [How it works](docs/how-it-works.md) · [Recorded runs](docs/recorded-runs.md) · [Passing checks](https://app.circleci.com/pipelines/github/Jennycruzy/tolvo/1/workflows/5295d2eb-6585-4d41-8142-fd788b0a451d)

**You can use it today, with real money.** [real.usetolvo.space](https://real.usetolvo.space/app) runs on Stellar's main network and can ring any of 74 bank,
tax, airline and exam lines. Thirty seconds on a real phone line cost [0.010002 USDC](https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2), at the two cents a
minute we charged then (it is three now). We compare our seconds with the phone company's. Over all 74 real calls on both sites, 73 matched exactly
and one was a second apart. [Every call is here](evidence/calls.json), and `npm run verify` checks each one on Stellar.

Ringing a bank, airline or tax office in another country is hard. Toll-free numbers often don't connect, a normal call can cost dollars a minute,
chat apps can't ring a company's phone line, and Skype, which could, closed in 2025. Calling credit is usually sold by card, which is no help to
someone paid in digital dollars, or whose bank has just frozen that card.

**Tolvo takes the digital dollars you already hold.** Open a web page, tap once with your fingerprint, put in a dollar or two (USDC or XLM), and
dial. No app, no card, no email, no password. Forty minutes on hold costs $1.20.

**Who it is for:** people paid in digital dollars who have to ring a bank, tax office, airline or exam board in another country. Tolvo rings
**the US, Canada, Australia, New Zealand and Germany**, at one price. The UN counts [304 million people](https://www.un.org/en/global-issues/migration) living outside their home country.

**And the companies they ring.** Big US banks already offer to pay for these calls: [Bank of America](https://www.bankofamerica.com/customer-service/contact-us/international/),
[Capital One](https://www.capitalone.com/support-center/credit-cards/call-us-outside-US/) and [U.S. Bank](https://www.usbank.com/customer-service/knowledge-base/KB0072919.html)
each publish a number for customers abroad to call collect. The customer first has to find a phone operator who will place the call. With Tolvo a company
adds its number, puts in some USDC and shares a link, and anyone who opens the link can call for free. [More on both](#who-it-is-for).

- **The call lasts only while you pay.** Your browser approves the payment for each second as you talk. If you stop paying, the call ends
  about four seconds later.
- **A company can pay instead.** It adds its own number by hearing a code on it, puts in some money and shares a link. Anyone with
  the link can call for free, without an account.
  That runs on [our own Stellar contract](contracts/collect/src/lib.rs), live on the main network.
- **One call can have two payers.** A company pays for the start, for example while you wait on hold, and then your own money carries on in the
  same call. The line never drops, no second is charged twice, and one bill shows who paid for what. [How](docs/how-it-works.md#one-call-two-payers)
- **Your money is safe if we shut down.** Your dollars sit in [our own Stellar contract](contracts/collect/src/lib.rs). We can only collect the
  seconds you approved, you can take the rest back without us, in one step and with no waiting time, and you can check every bill in your own browser.

**You can't be on a call you haven't paid for, and we can't charge you for more than you approved.** Our server hangs up when the seconds you
paid for are used up, and the contract on Stellar refuses to pay us for more seconds than you signed.

## Try it in 30 seconds

No account, no wallet, no money, any browser:

1. Open **[usetolvo.space/app](https://usetolvo.space/app)**.
2. Press **Call free** beside **US time line, Colorado**. A real phone line answers in about fifteen seconds, and you hear the US government's clock.
3. Press **Hang up**, then **Open the bill and check it**. Your own browser checks the bill against Stellar and against the phone company's signed charge.

Real calls are limited to a few each hour. If this hour's are used up, the **Echo line** beside it is simulated but paid for on Stellar in the
same way.

**The same free call with real money behind it, on Stellar's main network:** open **[real.usetolvo.space/app](https://real.usetolvo.space/app)** and press
**Ring the US time line free**. You need no money and no account there either. [Our own contract](contracts/collect/src/lib.rs) pays for the call in real XLM, and
the bill links both main network transactions. Its check compares our seconds with the phone company's, so you can confirm that match on your own call.

**To pay for a call yourself:** in Chrome, press **Start with $2** on the [free site](https://usetolvo.space/app). Your fingerprint makes the account and the test
money is free. Start a call, press **Stop paying**, and the call ends about four seconds later.

**To see one call with two payers:** with that deposit open, press **Call the US time line, first 30 s free**. Tolvo's money pays for 30 seconds, then yours takes
over without a break. The bill has two Stellar transactions, one from each payer, and your browser checks both.

**To pay with dollars from another chain:** on the start screen, under **Paid in**, pick **Dollars on another chain (Arc)** and press **Start with $2**. No wallet
is needed. Test USDC leaves Arc and is in your deposit on Stellar seconds later. The [five-minute tour](https://usetolvo.space/app/tour) has these and four more
things to see, with the buttons to press.

## See everything in five minutes

**[usetolvo.space/app/tour](https://usetolvo.space/app/tour)** lists the seven things worth seeing, in the order that takes the least time, each with the exact
buttons to press. A step gets its tick when it has really happened in your browser. It is all free test money, and Chrome works best.

| | Step | What you see happen |
|---|---|---|
| 1 | Ring a real phone line free | The US government's clock answers, with no account and no money |
| 2 | Pay with dollars from another chain | Test USDC leaves Arc and is in your deposit on Stellar seconds later |
| 3 | Pay by the second, then stop | The line drops about four seconds after the payments do |
| 4 | One call, two payers | Our money pays for 30 seconds, then yours, and the line never drops |
| 5 | Check a bill | Your browser asks Stellar about every line of it, and never asks us |
| 6 | Be the company | You put money behind a line and get a link that lets anyone call free. With a US or Canadian phone beside you, add your own number |
| 7 | Switch Tolvo off and take your money | Your dollars are back in about ten seconds, with our service refusing to help |

`REAL=1 node e2e/tour.ts https://usetolvo.space` does all seven in real Chrome, real phone calls included, in about two and a half minutes.

## For the judges

| Judged on | Where to see it |
|---|---|
| **Working product** (30) | [Ring a real phone free](#try-it-in-30-seconds), with no account. [Seven steps in five minutes](https://usetolvo.space/app/tour). [Five calls paid with real money](#five-calls-paid-with-real-money-on-stellars-main-network). `npm install && npm start` runs your own copy, and [what is real and what is simulated](#what-is-real-and-what-is-simulated) is listed |
| **Innovation** (25) | A live phone call paid by the second that ends when you stop paying, and [one call that changes payer while you talk](docs/how-it-works.md#one-call-two-payers). [What each part of Stellar does here](#how-tolvo-uses-stellar) |
| **Market fit** (25) | [The person calling and the company being called](#who-it-is-for), [74 lines people abroad have to ring](https://usetolvo.space/app/directory), and [what a call brings in and costs us](#what-a-call-costs-us), country by country |
| **Code quality** (20) | [Seven files to read, in order](#reading-the-code). 240 app tests and 26 contract tests [run on every push](https://app.circleci.com/pipelines/github/Jennycruzy/tolvo). [Each way it could go wrong, with the test that covers it](#who-can-lose-what) |

## How Tolvo uses Stellar

Stellar does the part a phone company would otherwise ask you to trust it with: it holds the money, limits what we can take, and gives the
rest back. **Nothing is sent to Stellar while you talk**, however long the call, and one transaction collects it at the end. On the main network the [30-second call](https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2) collected one cent of USDC.

**Contracts to look up:**

| | Main network | Test network |
|---|---|---|
| **Our own contract.** It holds callers' dollars, and lets a company pay for the people who ring it | [`CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T`](https://stellar.expert/explorer/public/contract/CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T) | [`CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6`](https://stellar.expert/explorer/testnet/contract/CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6) |
| Fingerprint checker for accounts | [`CCLA3LADZQQOLQKU64J3WQPNSRNHMGLGEDSORU6CQGFYZBKUUPCF72X6`](https://stellar.expert/explorer/public/contract/CCLA3LADZQQOLQKU64J3WQPNSRNHMGLGEDSORU6CQGFYZBKUUPCF72X6) | [`CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`](https://stellar.expert/explorer/testnet/contract/CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F) |
| One deposit in the one-way channel contract, from a recorded call | [`CAUJDF56GRLUKA4KAOQGNZ6Q6R2AWG2PLKGV6KDLAGWVXRTPRVL36GLJ`](https://stellar.expert/explorer/public/contract/CAUJDF56GRLUKA4KAOQGNZ6Q6R2AWG2PLKGV6KDLAGWVXRTPRVL36GLJ) | [`CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V`](https://stellar.expert/explorer/testnet/contract/CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V) |

Our contract's code on both networks is byte for byte what [`contracts/collect`](contracts/collect/src/lib.rs) builds. The transactions are under
[Check it yourself](#check-it-yourself), and `npm run verify` looks all of it up again.

### Built on what Stellar shipped in 2026

This is what each one does in Tolvo.

| From the 2026 list | What Tolvo does with it |
|---|---|
| **Machine payments (MPP)** | Stellar's kit for software paying software uses the [one-way channel contract](https://github.com/stellar-experimental/one-way-channel). Tolvo uses it for a person making a phone call and paying in XLM: the call lasts as long as they keep paying, and they can stop at any time. Tolvo uses the contract, not the MPP protocol. |
| **Smart Account Kit** | One fingerprint makes the caller's account. No wallet to install and no words to write down. |
| **OpenZeppelin Contracts v0.8** | The account itself, on both networks. It holds the caller's money, and only their fingerprint can move it. |
| **Circle CCTP** | A caller who holds USDC on Arc pays from there, with no Stellar money first. The dollars are burned on Arc and minted into the caller's own Stellar account, on the test networks. We pay the fee on Stellar and cannot change who receives them. |
| **On-chain price feeds** | Reflector sets the dollar price of every call paid in XLM, on both networks. A price older than ten minutes starts no call. |

On top of these we wrote [our own Soroban contract](contracts/collect/src/lib.rs), built with the Protocol 30 SDK and live on the main network. It holds
a caller's dollars, or one company's money for many callers, and Stellar's own clock limits what we can collect from either.

### What each part does, and what would break without it

| Part | Where | Without it |
|---|---|---|
| **Our own contract, holding a caller's dollars.** The price is fixed when the deposit opens. Before the phone rings, the most this call can cost is set aside. Afterwards the contract pays only for seconds the caller signed and that Stellar's clock has seen pass. The caller can take the rest out at any moment, with no waiting time and no help from us. | [`contracts/collect`](contracts/collect/src/lib.rs), opened in [`apps/web/src/lib/deposit.ts`](apps/web/src/lib/deposit.ts), read in [`packages/collect/src/own.ts`](packages/collect/src/own.ts) | We would hold your money, and you would have to trust us to give it back. |
| **The same contract, paid by a company.** One pool pays for many callers, each with a pass that has its own limits. | [`packages/collect`](packages/collect/src), [`apps/server/src/collect.ts`](apps/server/src/collect.ts) | A company would have to prepay us and trust our bill, and could stop paying only by asking us. |
| **Deposits in XLM.** A one-way payment channel: it pays one fixed address, only up to a total signed by the caller's key, and gives the rest back after a wait of about a minute. The dollar price of XLM moves, so its price per second is set for each call, which a channel allows and a pool with a fixed price does not. We use the public code from `stellar-experimental/one-way-channel` unchanged, and refuse any deposit running other code. | Read in [`packages/ledger/src/deposit.ts`](packages/ledger/src/deposit.ts), collected in [`apps/server/src/chain.ts`](apps/server/src/chain.ts) | Someone who holds only XLM would have to change it into dollars before calling. |
| **Dollars on Stellar.** A deposit can be held in USDC, Circle's dollar token on Stellar. A dollar deposit pays $0.0005 a second with no exchange rate anywhere. A fresh copy of the service buys its own test dollars on the test network's market. | [`apps/server/src/dollars.ts`](apps/server/src/dollars.ts), [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | Someone paid in dollars would have to buy another coin first, and carry its price swings while on hold. |
| **Signed running totals.** Each second the browser signs the very bytes the contract checks. Signing takes about a millisecond and costs nothing. | [`packages/meter`](packages/meter/src), [`packages/collect`](packages/collect/src) | Paying by the second would mean a transaction every second. A ten-minute call would need 600. This needs one to collect it, and one before it rings where our own contract holds the money. |
| **Fingerprint accounts.** The account is a contract on Stellar whose key is a passkey, made with Smart Account Kit and OpenZeppelin's account code. | [`apps/web/src/lib/account.ts`](apps/web/src/lib/account.ts) | A wallet install and a recovery phrase before the first call. |
| **Fees paid for the caller.** Our server pays the network fee for exactly ten kinds of request about an account, its deposit, its money and a company's line, and refuses everything else. | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) | A new caller would have to buy XLM before they could deposit. |
| **Price feed.** For deposits in XLM, the price is read from Reflector's feed on Stellar. A price older than ten minutes starts no call. | [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | The dollar price would be our word. |
| **Fast, cheap finality.** A call is collected in one transaction a few seconds after it ends, and dollars taken back arrive in about ten seconds. | [`e2e/loop.ts`](e2e/loop.ts), [`scripts/demo.ts`](scripts/demo.ts) | A two-cent call would cost more to collect than it earned. |
| **Public history.** The bill check looks the transaction up on a node and, when the node has dropped it, in Stellar's public history. | [`packages/ledger/src/check.ts`](packages/ledger/src/check.ts) | A bill could be checked for a week, then never again. |

### What is ours and what is not

Used unchanged: the one-way channel contract, OpenZeppelin's account code with Smart Account Kit, Reflector's price
feed, Circle's USDC and its transfer contracts (CCTP), and Telnyx's phone network.

Built here: the [contract that holds callers' dollars and companies' money](contracts/collect/src/lib.rs), the meter that ties a live phone line to signed seconds and drops it when they run out, the gate that
leaves a call unconnected until it is paid for, exact-second billing, the handover from a company's money to the caller's in the middle of a call, the bill check that runs in the caller's
browser, the service that pays only the fees it should, the refund that needs nothing from us, and the phone itself.

## How to run

You need **Node 22.18 or newer** and git. No keys, no accounts, no settings, no database.

```
git clone https://github.com/Jennycruzy/tolvo && cd tolvo
npm install
npm start
```

**`npm start` is the one command that starts the demo.** It builds the pages and starts the server, in about a minute. When it prints
`Tolvo is on http://localhost:8890`, open that address:

1. Press **Call free** beside **Echo line**. It is a simulated line, so nothing is phoned, and the call is paid for on Stellar's test network.
2. Press **Hang up**, then **Open the bill and check it**, then **Check this bill**.
3. In Chrome, press **Start with $2** to make a fingerprint account and pay for a call yourself.

Your copy makes and funds its own test accounts and buys its own test dollars. It also moves some to Arc for the other-chain button, which is ready after
about a minute. If port 8890 is taken, use `PORT=9000 npm start`.

### Settings

All of them are optional. Copy [`.env.example`](.env.example) to `.env` to change any; every setting is explained there. No secret is in this repository.

| Setting | What it is for | Without it |
|---|---|---|
| `COLLECT_KEY`, `FEE_KEY` | Two Stellar accounts: one collects, one pays network fees | Throwaway test accounts, made at each start |
| `STELLAR_NETWORK` | `testnet`, `mainnet` or `rehearsal` | `testnet` |
| `TELNYX_API_KEY`, `TELNYX_CONNECTION_ID`, `TELNYX_PUBLIC_KEY`, `CALLER_NUMBER` | Real phone calls | The echo line only |
| `TELNYX_CODE_APP_ID` | Lets a company add its own number by hearing a code on it | Our lines only |
| `NUMBER_HASH_KEY` | Turns dialled numbers into marks, so none is stored, and encrypts the numbers companies add | Random, made at each start |
| `PORT`, `HOST`, `DATABASE_PATH` | Where it listens and keeps its records | `8890`, `127.0.0.1`, `data/tolvo.sqlite` |

<details><summary><strong>Every other command</strong></summary>

```
npm run demo                              # the whole loop without a browser
npm run demo -- --dollars                 # the same, paid in test dollars it buys on the test market
npm run demo -- https://your.site --record   # against a running site, and keep the run as evidence
npm run verify                            # re-check the recorded runs, all 74 real calls and this README
npm run check-bill -- saved-bill.json     # re-check one bill
npm run measure                           # the numbers under Measured
npm test                                  # 240 tests
(cd contracts/collect && cargo test)      # 26 tests of our own contract (needs Rust)
npm run soak                              # work the deployed contract hard on the test network, about two minutes
node e2e/home.ts http://localhost:8890    # the home page, with scripts off and on
node e2e/collect.ts http://localhost:8890 # call free, then be the company, in Chrome
node e2e/carry.ts http://localhost:8890   # one call, two payers: first 30 seconds free, then the caller's own deposit
node e2e/loop.ts http://localhost:8890    # the whole loop in Chrome with a virtual fingerprint (needs Chrome)
CURRENCY=ARC node e2e/loop.ts http://localhost:8890   # the same, paid with dollars held on Arc
node e2e/wallet.ts http://localhost:8890  # paid from a visitor's own wallet on Arc
node e2e/money.ts http://localhost:8890   # add to a deposit, send it all back, start again in the other currency
```

</details>

### Real phone calls

Copy `.env.example` to `.env`, add a Telnyx key, and run `node scripts/telnyx-setup.ts` once. It
creates the phone connection with calls held by default and prints the two values to add. If your Telnyx account has an
hourly cap on calls, set `REAL_CALLS_PER_HOUR` and visitors are told before they pay.

### Real money

Set `STELLAR_NETWORK=mainnet` with your own two funded keys and run `node scripts/network-setup.ts`. It
says what the network is missing and what that costs, and does it with `--pay`; `--collect` adds our own contract. Nothing
is given away there: visitors who pay for their own calls send in USDC or XLM, and the Money page sends what is left to any Stellar address.
Calls can last 45 minutes instead of 90 seconds, for the wait on hold. We pay at most `DAILY_FEES_XLM` (5) a day in network
fees for new visitors, and keep as much again for people taking their money out. `TYPED_CALLS=listed` opens only the numbers in
the directory. `OTHER_SITE` links a real-money copy and a free one. `STELLAR_NETWORK=rehearsal` is the test network with the
main network's rules, and `e2e/real-money.ts` is the whole visit in Chrome.

## What is real and what is simulated

| | |
|---|---|
| Money behind the lines | Ours: test money on the free site, real XLM on the real-money one. The companies listed are not partners. A company can add its own number, or try it with the echo line or a US time line. Nobody can put money behind a listed company's line. |
| Accounts, deposits, signed totals, collection, refunds | Real. The free site runs on Stellar's test network and the real-money site on its main network. Every one has a transaction you can look up. |
| The echo line | Simulated, and labelled so on every screen. You hear a pip each second and your own voice back, all inside the browser, and no phone network is used. It works with no microphone. The payments for it are real test network payments. |
| The phone network | Real. Calls go through Telnyx. The free site rings thirteen company lines from the directory (Wells Fargo, Bank of America, RBC, Scotiabank, Western Union, Xoom, WorldRemit, College Board, JetBlue and Air Canada, then CommBank in Australia, ANZ in New Zealand and Deutsche Bank in Germany), each up to 90 seconds a call and 20 calls a day, and two public lines: the US government's time service in Colorado and in Hawaii, whose numbers are on [its own page](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/telephone-time-day-service). The [status page](https://usetolvo.space/app/status) says whether they are switched on right now, how many are left this hour, how much of today's budget is left and when the last call was. |
| Dollars paid on Arc | Real test USDC, moved by Circle's own contracts on both test networks. The test wallet is a throwaway key made in your browser, and we give it the test dollars. |
| The phone company's record on a bill | Its charge for the call is signed by Telnyx and checked in your browser. The exact second it recorded is our copy. Calls made before 27 December carry only the copy. |

Tolvo makes outgoing calls to the US, Canada, Australia, New Zealand and Germany. The free site rings fifteen real lines and the echo line. The real-money site rings all 74 lines
in the directory. Each site sets its own number of real calls an hour. Dialling any other number is a setting (`TYPED_CALLS=on`), and it is on in your
own copy once you add a Telnyx key. Dollars from Arc work on the test networks. Deposits are capped at $5, because the contracts are unaudited.
Never use it for emergency calls.

## Judges: everything else you can try

| Path | Time | What you will see |
|---|---|---|
| **[See everything](https://usetolvo.space/app/tour)** in Chrome | 5 minutes, free | The seven steps [above](#see-everything-in-five-minutes), ticked off as they happen. |
| **[Call a company free](https://usetolvo.space/app)** in any browser | 30 seconds, no account | Press **Call free** beside a line. The most the call can cost is set aside on Stellar, then the phone rings. Hang up, open the bill and check it. |
| **[Be the company](https://usetolvo.space/app/company)** in Chrome | 1 minute | Add $2 of test money to a line. Ring it as your own caller, on the same screen, then press **Stop the line** while the call is going. The caller's call ends and the rest of the money comes straight back. |
| **[Pay for your own call](https://usetolvo.space/app)** in Chrome | 2 minutes, nothing to install | Tap **Start with $2**: your fingerprint (or device PIN) makes an account and opens a deposit on Stellar's test network, in dollars (USDC) or XLM. Test money is given to you. Then, under **Ring a real company**, press **Call** beside one of thirteen companies, Bank of America, CommBank in Australia or Deutsche Bank for example, and a real phone line answers. (**Call the US time line** rings the US government's clock.) Press **Stop paying**, hear the line die, then **Open the bill and check it**. No microphone is needed. The echo line beside it does the same with no phone network. |
| **Pay from another chain**: on the start screen pick **Dollars on another chain (Arc)** | 40 seconds, no wallet needed | A test wallet in your browser pays USDC on Arc, and Circle's transfer brings it to your Stellar account, usually in about ten seconds. The page links both transactions. If you have a browser wallet with test USDC on Arc, you can pay from that. |
| **One call, two payers**: open a deposit, then press **Call the US time line, first 30 s free** | 2 minutes, Chrome | Our contract pays for the first 30 seconds and your deposit for the rest, in one unbroken call. The bill has a transaction from each, and your browser checks both and compares the whole call with the phone company's seconds. |
| **[Ring free on the main network](https://real.usetolvo.space/app)** in any browser | 1 minute, no account and no money | Press **Ring the US time line free**. Our own contract pays for the call in real XLM. The bill links both transactions and compares our seconds with the phone company's. |
| **[Pay with real money](https://real.usetolvo.space/app)** in Chrome | 3 minutes, and a wallet that can send to an address starting with C | The same phone on Stellar's main network. Send in your own USDC or XLM, dial any of the 74 lines in the directory, talk for up to 45 minutes, and send what is left back to your wallet. The US time line there is free to ring. |
| **Switch Tolvo off**, on the [Money](https://usetolvo.space/app/money) page | 20 seconds | One button makes our server refuse you for good. You then take the rest of your deposit back using only Stellar and your fingerprint. Dollars come back in one step. A deposit in XLM has a wait of about a minute. |
| `npm run verify` | about 30 seconds | Every transaction here and in the [recorded runs](docs/recorded-runs.md) is looked up again in Stellar's public history, and all 19 bills are re-checked. Then come all [74 real phone calls](evidence/calls.json): each bill on Stellar, our seconds beside the phone company's, and its signature on 52 of the charges. Our server is never asked. |
| `npm install && npm start` | 1 minute, no keys or accounts | The same app on `http://localhost:8890`, on the test network, with accounts it makes and funds itself. |
| `npm run demo` | 2 minutes | The whole loop with no browser: open a deposit, pay for 10 seconds, stop paying, watch the drop, collect, refund. It prints each transaction. Add `-- --dollars` to pay in USDC. |
| `npm test` | under a minute | 240 tests of the money rules, the call rules, the fees we pay and the bill check. |
| [The same checks on CircleCI](https://app.circleci.com/pipelines/github/Jennycruzy/tolvo/1/workflows/5295d2eb-6585-4d41-8142-fd788b0a451d) | nothing to install | Every push runs the app tests and the 26 contract tests on CircleCI's machines, then rebuilds the contract and fails unless it is byte for byte the code on Stellar. Settings: [`config.yml`](.circleci/config.yml). |

## Check it yourself

### Five calls paid with real money, on Stellar's main network

We rang real phone lines through the live site and paid with real money on Stellar. In all five calls our seconds matched the phone company's
exactly, and every transaction is here for you to look up.

**A caller pays in dollars.** A Chrome visit to the real-money site sent in 0.251 USDC and rang the US government's time line. The browser stopped
paying and the phone line dropped 4.3 seconds later. We billed 30 seconds, the phone company recorded 30, and one transaction collected
0.010002 USDC. The caller took back the other 0.240998 USDC without our service taking part, and sent it to their own wallet.

**A caller pays in XLM.** Another Chrome visit to the real-money site sent in its own XLM and rang JetBlue's published line. The browser stopped
paying and the phone line dropped 4.3 seconds later. We billed 25 seconds, the phone company recorded 25, and one transaction collected
0.0723525 XLM. The caller then took back the rest, 2.0991475 XLM, without our service taking part, and sent it to their own wallet.

**The line pays.** A visitor with no account and no money rang the time line. [Our own contract](https://stellar.expert/explorer/public/contract/CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T) set the
most the call could cost aside before the phone rang, then paid for the 21 seconds talked. The phone company recorded 21.

**One call, two payers.** Another visit sent in 0.25 USDC and rang the time line with the first 30 seconds free. Our contract paid 0.086649 XLM for those 30
seconds. Then, with the call still going, the caller's own deposit paid 0.0056678 USDC for the next 17. The phone company recorded one call of 47
seconds. The caller took back the rest without our service taking part.

**One call, two payers, with both sides in our own contract.** On 30 December another visit sent in 0.25 USDC and made the same kind of call. This time the caller's
dollars sat in our own contract too. It paid 0.086649 XLM for the 30 free seconds, then 0.0056678 USDC from the caller's deposit for the next 17. The
phone company recorded one call of 47 seconds. The browser stopped paying and the line dropped 4.4 seconds later. One transaction then gave the caller back the other
0.2443322 USDC, and they sent it to their own wallet.

| | Paid in USDC, 30 seconds | Paid in XLM, 25 seconds |
|---|---|---|
| Fingerprint account made, we paid the fee | [`de3a46be…62796a`](https://stellar.expert/explorer/public/tx/de3a46becc32d7f29f75f0bedda1de6ad2c0ea99073cab1029d3dee79162796a) | [`d0f96b73…6dd7aa`](https://stellar.expert/explorer/public/tx/d0f96b73486952b2e02f1a92800355a1273fec9703e7c7135405a971386dd7aa) |
| Deposit opened | [`12cd6524…ee4c02`](https://stellar.expert/explorer/public/tx/12cd6524b425c7a2623657493e4e5815025a506201b24d2d9b0763644cee4c02) | [`3ee45aef…d06cd3`](https://stellar.expert/explorer/public/tx/3ee45aef4d8ff850a963fe01455a38e4a80f7f513b994c0a8c23547ee6d06cd3) |
| Call collected | [`eed7b17e…6807b2`](https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2) | [`aacae025…fc9271`](https://stellar.expert/explorer/public/tx/aacae025333a998c6a5e6a5ceb0c6b52e0f9f9292f9a11b5c7171a9782fc9271) |
| Caller asked for the rest, alone | [`53e2120c…88b570`](https://stellar.expert/explorer/public/tx/53e2120c166acafefea8e18346d1e4afa00293f6bffbbb948ef2766daf88b570) | [`dfc8d913…6a16a7`](https://stellar.expert/explorer/public/tx/dfc8d91375b310d1f30a9b14664787be1302cbbd1cc05f8d47460ad3666a16a7) |
| The rest returned | [`d5159e8f…1e9599`](https://stellar.expert/explorer/public/tx/d5159e8f0674d3dfdde9f91a37ba82429ddd7f0784c1a585612fc5b6611e9599) | [`39b80784…afba8e`](https://stellar.expert/explorer/public/tx/39b807848569090873f665eaf145a656736934637dfe37d91a77c2d6b5afba8e) |

| The line pays, 21 seconds | |
|---|---|
| Our contract set the free call's money aside | [`aa201ab1…7b90b2`](https://stellar.expert/explorer/public/tx/aa201ab1344729a6eaa858e67a461c5ec74f3d447617a177f25bd69d697b90b2) |
| Our contract paid for 21 seconds | [`dd17e360…a34a76`](https://stellar.expert/explorer/public/tx/dd17e360774172fcb6edb7cd313bd993a798084d52c044f655b313a3a8a34a76) |

| One call, two payers, 47 seconds | |
|---|---|
| Our contract set the free part's money aside | [`2df48992…dbfe1e`](https://stellar.expert/explorer/public/tx/2df489924efc31f45888d41bc03f094beecdaaad52a66ce62b8e3eb2b6dbfe1e) |
| Our contract paid for the first 30 seconds, in XLM | [`37425f42…86c69c`](https://stellar.expert/explorer/public/tx/37425f421963e70dbe860bbdec40ed50b3b865181ef20e9570d9e279ba86c69c) |
| The caller's deposit opened | [`0b40181d…0189e1`](https://stellar.expert/explorer/public/tx/0b40181dff6a2f787590cff3b003f544bf57e5d9d4d6a38683a79211eb0189e1) |
| The caller's deposit paid for the next 17 seconds, in USDC | [`b1d6414e…c7e20b`](https://stellar.expert/explorer/public/tx/b1d6414eae1dd029c9481e15e52499dc8d233141272f353a087ea8ba6fc7e20b) |
| Caller asked for the rest, alone | [`01e4bd9e…9bd53d`](https://stellar.expert/explorer/public/tx/01e4bd9e000ea74477b8c9eef9deadf57a6ea1b08c51fdd49a98148e139bd53d) |
| The rest returned | [`ca77d63c…d28070`](https://stellar.expert/explorer/public/tx/ca77d63cd883cef8751263e9815d370b5333f99d3dfa4315126f5343bdd28070) |

| One call, two payers, all in our own contract, 47 seconds | |
|---|---|
| Fingerprint account made, we paid the fee | [`a71c2cdb…5bb0ba`](https://stellar.expert/explorer/public/tx/a71c2cdb5c9ca8ad3958d522d3f9b69a61ad18b50db89d9f0c2a8b78885bb0ba) |
| The caller's dollars put in our contract | [`31aaad46…d4851a`](https://stellar.expert/explorer/public/tx/31aaad4680f3e651f1aa216c3e790c71f59c3cccc86c2b7acd394e5775d4851a) |
| The free part's money set aside | [`41929d01…c326d7`](https://stellar.expert/explorer/public/tx/41929d018ee1e29fa710dbbf577207277cca2e19b03633708c126b5c4ec326d7) |
| The first 30 seconds paid for, in XLM | [`d591e7aa…4a3665`](https://stellar.expert/explorer/public/tx/d591e7aa834879ce57d97882d99dbce0fb416277e96911ed75cbbeb1e54a3665) |
| The caller's part set aside | [`83f57cf4…1c88ca`](https://stellar.expert/explorer/public/tx/83f57cf42d56d6b82c952eb2816e644edcaf4a70125863203efd2983bc1c88ca) |
| The next 17 seconds paid for, in USDC | [`718aa565…0fe1cb`](https://stellar.expert/explorer/public/tx/718aa56558590d8892319c503480318ca18a3ed8fb2b3837841c6a43520fe1cb) |
| Everything left returned, in one step | [`cbbf37f8…d3ee5c`](https://stellar.expert/explorer/public/tx/cbbf37f8383abe52120ac473d8fbb15a5e1e6db6fa381062cb320e538ed3ee5c) |

These are our recorded runs. `node scripts/verify.ts mainnet` checks all five again
on public Stellar servers, without asking ours.

### Every bill can be checked by the person who paid it

![A phone bill with six checks, each answered Yes](docs/img/bill-check.png)

Each call ends with a bill. **Check this bill** runs in your own browser against a Stellar node you can change. It
never asks our server. It answers six questions, and two more for a real call: whether our seconds
match the phone company's record, and whether the phone company itself signed a charge for this call.

1. Does the deposit run the public deposit code?
2. Is the total the price per second times the seconds?
3. Did the caller's browser sign exactly this total? The key is read from the deposit on Stellar.
4. Does Stellar show this amount as collected?
5. Did the transaction go through?
6. Did that transaction move exactly this amount, to the only address this deposit can pay?

For a call paid from our own contract, the browser also asks whether Stellar's own clock allows that many seconds between setting the money
aside and collecting it.

**The phone company's signature.** Telnyx signs the charge it sends us when a call ends. That message names this bill, the
seconds it charged for and what they cost, and it travels with the bill exactly as it arrived. Your browser checks the signature
against [the key Telnyx gives our account](packages/ledger/src/carrier.ts), so a call or its charge can't be made up without Telnyx's own private key. Telnyx
charges by the started minute, so its signature proves the minute and our own record gives the second. Its other messages carry
phone numbers, so those are never kept.

**Save this bill** downloads it as a file. `npm run check-bill -- saved-bill.json` gives the same answers from this
code, with our site switched off. A bill padded by a single second fails three of the six checks, and a
bill that names one currency when another moved fails the last.

## Our own contract

One contract does two jobs with the same rules. It holds a caller's own dollars, and it lets a company pay for the people who ring it.

**A caller's dollars.** The caller's account opens a deposit under a key only their browser has. For each call that key allows itself onto
the deposit and then signs every second. A bill can never pass what was set aside, the seconds signed, or Stellar's own clock. **Take my money** empties the
deposit in one transaction that needs only the caller's fingerprint. If a call is still being billed at that moment, the few cents set aside for
it follow by themselves.

### Collect calls

Bank of America [tells customers abroad](https://www.bankofamerica.com/customer-service/contact-us/international/) to
call collect through their own country's operator, so that the bank pays. Seven more banks and card companies publish a number to call collect:
[Wells Fargo](https://www.wellsfargo.com/help/contact-us/), [Capital One](https://www.capitalone.com/support-center/credit-cards/call-us-outside-US/),
[U.S. Bank](https://www.usbank.com/customer-service/knowledge-base/KB0072919.html), [American Express](https://www.americanexpress.com/us/customer-service/faq.contact-american-express-overseas.html),
[RBC](https://www.rbcroyalbank.com/customer-service/index.html), [Scotiabank](https://www.scotiabank.com/ca/en/personal/contact-us.html) and
[TD](https://www.td.com/ca/en/personal-banking/contact-us). We have no connection with any of them.

[`contracts/collect`](contracts/collect/src/lib.rs) does the same job without the operator. A company (or anyone) opens a
pool for one line at a price per second that can never change, and gives out **passes**. A pass is a signature,
so making one is free and touches no network. The caller's browser holds the pass's key and signs each second of the call.

| The worry | What the contract does |
|---|---|
| Too many calls promise more than the pool holds | `start` sets a call's largest possible price aside before the phone rings, or refuses |
| The phone service bills too much | `collect` takes seconds, not an amount. They must be signed by the caller, set aside, and **already passed on Stellar's own clock** |
| The company wants out | `stop` returns all free money in the same transaction, and no second after it is ever paid for |
| The phone service goes silent | Five minutes after a call's last possible second, anyone can free its money. The company needs nobody's help |
| A pass is passed around | One call at a time, a limit on its total seconds, and an end date |

What it can't do: a contract can't hear a phone call. A caller working together with the phone service could bill
silence, up to that pass's seconds and no faster than the clock. The company chooses who gets passes and how long they are.
One pool paying many people is an old idea on other networks. What we built is this use of it, with the clock
and the stop as part of the payment rule.

It lives at `CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6` on the test network and, with the same code, at
`CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T` on the main network. To compare it with this repository, run
`stellar contract build --locked` in `contracts/collect` (Stellar CLI 30.1.0) and check the file's SHA-256 against the `code` in
[`network.ts`](apps/server/src/network.ts); `npm run verify` checks that same hash on Stellar. The 26 contract tests include every possible order of nine events four steps deep (6,561 of them),
a thief who keeps every signature ever made and tries each one everywhere, and thousands of random steps after which the money must still
add up exactly.

`npm run soak` does the same to the deployed contract, on Stellar's own clock. In the [recorded run](evidence/soak.json), five lines worked at
once took 50 calls and 155 attempts to cheat: seconds that had not passed, someone else's signature, an old signature again, money already set
aside. All 155 were refused, and Stellar matched a separate count after each of the 110 steps. The soak also found a fault, now fixed: two
lines opened within the same few seconds were promised the same number and the second one failed. It is now sent again and gets the next.

**A company adds its own line** on [the company page](https://usetolvo.space/app/company). It types a US or Canadian number, we ring it
and read out six digits, and it types them back. Only the account that proved the number can put money behind it: the pool on Stellar names
that account, and our server refuses any other. Whoever answers can press 9 and is never rung again.

The [recorded runs](docs/recorded-runs.md#collect-calls) show it on Stellar, call by call.

## Who it is for

### The person calling

Someone paid in digital dollars who has to ring a company in another country. A freelancer with a question for the US tax office.
A nurse who has left Australia and still has a bank account there. A student applying to a German university. A traveller whose flight was cancelled. A customer whose bank locked the account and will only sort it
out by phone.

That call is harder than it should be:

- Toll-free numbers often cannot be reached from abroad.
- A normal international call can cost dollars a minute, and much of it is spent on hold.
- A chat app cannot ring a bank. Skype did this job for about twenty years and closed in May 2025.
- Calling credit is bought in advance, usually by card. Someone paid in digital dollars may not have one, and a frozen account takes it away.

With Tolvo they keep a small deposit in the dollars they are already paid in, dial, wait on hold, talk, hang up, and
see what it cost. Every number
costs $0.03 a minute, charged by the second, so forty minutes on hold costs $1.20. For comparison, EE in the UK
[lists £4.64 a minute](https://ee.co.uk/help/mobile/roaming/call-abroad/countries/usa) as its standard pay monthly rate for calling the USA, before any add-on.

The [directory](https://usetolvo.space/app/directory) lists 74 lines people abroad really have to ring, 57 of them in the US and Canada, nine in Australia, four in New Zealand and four in Germany:
banks and card companies, money transfer services, tax and immigration offices, airlines, exam boards. Each number
was read from the organisation's own page, and each entry links to that page. An entry with no official page is not
listed. We have no connection with any of them.

Browser calling is not new. [Yadaphone](https://www.capterra.co.uk/software/1079396/Yadaphone), for one, sells it at a
similar price, from credit that starts at $5, paid through Stripe. The first difference is what you need to have: Tolvo needs no card and no
bank account, only USDC or XLM. The second is who holds the money. With calling credit, you pay
first and the company keeps the balance and the meter. Here the balance stays in a contract that pays only for seconds
your browser signed, the bill can be checked without us, and what is left comes back without asking us.

### What a call costs us

One price covers every country: **$0.03 a minute, billed by the second.** It has to pay the phone company and Stellar. These are the charges on our own
bills. The phone company's charge comes with each call and is printed on that call's bill, and the fees are on Stellar:

| | |
|---|---|
| Phone company, US and Canada | $0.0070 for each minute started |
| Phone company, Australia | $0.0172 for each minute started |
| Phone company, New Zealand | $0.0220 for each minute started |
| Phone company, Germany | $0.0251 for each minute started |
| Phone company, the browser's side of any call | $0.002 a minute, by the second |
| Stellar's fees for a call paid in dollars, on the main network: [set aside](https://stellar.expert/explorer/public/tx/83f57cf42d56d6b82c952eb2816e644edcaf4a70125863203efd2983bc1c88ca), then [collect](https://stellar.expert/explorer/public/tx/718aa56558590d8892319c503480318ca18a3ed8fb2b3837841c6a43520fe1cb) | 0.0425 XLM, about $0.0047 |
| Stellar's fee for a call paid in XLM, on the main network: [collect](https://stellar.expert/explorer/public/tx/aacae025333a998c6a5e6a5ceb0c6b52e0f9f9292f9a11b5c7171a9782fc9271) | 0.0102 XLM, about $0.0011 |

What that means for a call paid in dollars:

| | Forty minutes brings in | Forty minutes costs us | Covers its costs once it is longer than |
|---|---|---|---|
| US and Canada | $1.20 | $0.36 | 26 seconds |
| Australia | $1.20 | $0.77 | about a minute and a half |
| New Zealand | $1.20 | $0.96 | about four minutes |
| Germany | $1.20 | $1.09 | about ten minutes |

Tolvo is made for time on hold, which is where it earns. A shorter call costs us three cents at the very most. There is still no minimum charge, so a
caller who gets a recorded message pays only for those seconds. A new account and its first deposit cost us about 0.29 XLM ($0.03), once.

**A country opens only when a real test call connects and a minute there costs us less than a caller pays.** The list and each country's cost are in
[`numbers.ts`](apps/server/src/numbers.ts), and a test fails if one of them stops paying its way. The daily budget counts each country at its own cost.

**Until 30 December the price was $0.02 a minute.** The recorded runs and the video's paid call are from before that. A deposit keeps the price it was
opened at for as long as it lives, because our contract has no way to change one: `a pool opened at our first price keeps it, and one below that is refused`.

### The company being called

A company with customers abroad wants them to get through, above all when a card is lost or an account is locked. Banks
already pay for that with collect calls. [Bank of America](https://www.bankofamerica.com/customer-service/contact-us/international/) tells
customers they must use their own country's operator, and [Capital One](https://www.capitalone.com/support-center/credit-cards/call-us-outside-US/)
sends them to a list of operators to find one.

On Tolvo the company proves a number is its own, puts USDC behind it and shares a link. Its customer opens the link and rings,
with no operator, account or money of their own. Each call has a most it can cost, the company pays only for seconds the caller signed, it can stop
the line at any moment, and the money nobody used comes back. This is [our own contract](#our-own-contract), live on
Stellar's main network. We have no connection with the banks named here.

## How a call works

```
 Your browser                    Tolvo server                 Stellar              Phone company
 ────────────                    ────────────                 ───────              ─────────────
 fingerprint: open a deposit ─────────────────────────────▶  our contract
 ask the price ────────────────▶ price per second, fixed
 sign seconds 1 to 5 ──────────▶ meter checks each total
 start the call ──────────────────────────────────────────────────────────────▶  held, not connected
                                 the most it can cost ─────▶  set aside
                                 paid for? then connect ──────────────────────▶  rings the number
 sign one more second,
 every second ─────────────────▶ talked must never pass paid
 stop paying                     paid seconds run out:
                                 hang up ─────────────────────────────────────▶  both sides drop
                                 collect the exact second ─▶  one transaction
 take the rest back ──────────────────────────────────────▶  contract pays you
```

1. **One tap makes your account.** Your fingerprint, face or device PIN is the key. We pay the network fees.
2. **You put in a small deposit, in dollars (USDC) or XLM.** It sits in a contract on Stellar that can pay only us, and
   only for seconds your browser has signed.
3. **You see the price per second before you call.** In dollars it is three cents a minute, flat, in every country we ring. In XLM it is fixed for
   that call from a price feed on Stellar.
4. **You talk, and your browser signs a new running total each second,** staying five seconds ahead. Nothing is sent
   to Stellar while you talk. The call screen shows it: "Transactions while you talk: 0".
5. **You hang up, and one transaction collects the seconds you used.** What was set aside for the rest is free again. The rest waits for your next call, or goes back
   to you.

Ringing is free. The clock starts when the far phone answers. A call nobody answers costs nothing.

## Who can lose what

| What could go wrong | Why it does not | Test |
|---|---|---|
| We collect more than you talked | The contract pays only for seconds your browser signed, and we collect the exact second the call ended, not the furthest one we hold. For dollars, the contract also refuses any second that Stellar's own clock has not seen pass. The bill check shows it either way. | `bills the exact second, not the furthest one signed` · `hanging up early never collects the seconds paid ahead` |
| You talk without paying | The line is not connected until five seconds are paid for, and it drops when talked reaches paid. | `nothing rings until five seconds are paid for` · `talked never passes paid, and the charge is always rate times seconds` |
| A company is billed for a call that was over, or never happened | The contract compares the seconds with its own clock and with the moment the company stopped the line. A call nobody answers is released at once. If Stellar's answer to our own request is lost, the server looks on the ledger for the money and frees it. | `a_call_can_never_cost_more_than_the_clock_allows` · `seconds after the stop are never billed, even if the caller signed them` |
| Our fee account is drained | Fees are paid only for making an account, opening a deposit or a company's line set up our way, and the owner's own few requests on it. Paying a fee means signing the transaction, so every one is checked after its trial run and refused if our signature would also approve moving our money. | `refuses any deposit setting we did not choose` · `paying a stranger's fee never approves moving our own money` |
| Our server crashes during a call | Every transfer carries a hard time limit at the phone company. After a restart the server hangs up both sides and settles the bill in the caller's favour. | `after a crash mid-call the bill leans in the caller's favour` · `after a restart the phone company is told to end what was going on` |
| Your connection drops during a call | The page opens a new one and sends its last signed seconds again. The call goes on if its paid seconds have not run out, and nobody else can take it over. | `a dropped connection can be picked up again, only with the key given to that browser` |
| The answer to your payment never arrives | The page writes the deposit's address and key down before the money leaves, then finds the deposit on Stellar by itself. | `the page closing before the answer loses nothing: the key was kept, and the deposit is found on Stellar` |
| Your browser forgets everything | The Money page finds what your account put in with your fingerprint alone, and sends it back. `node e2e/recover.ts <site>` runs this row and the two above in real Chrome. | `a passkey leads to the account it made, from any browser` |
| Our service disappears | You take the rest straight from the contract: dollars in one step, XLM after a wait of about a minute. If we vanish in the middle of a call, what was set aside for it is yours again five minutes after that call's last possible second. Eight of the nine recorded runs on the test network end this way (the other stops at the bill), and in the six Chrome runs among them `npm run verify` confirms that our service's account took no part. | `npm run verify` |
| The service is used to pester someone | A private number someone types is rung at most four times a day by everyone together, never twice within two minutes, and its owner can put it on a [never-call list](https://usetolvo.space/app/never-call). Published lines (the directory and the time lines) are there to be rung by many people, so these two limits and the list do not cover them. The company lines the site rings have their own cap of 20 calls a day each, and the hourly and daily caps cover every real call. Emergency, premium and satellite numbers are never dialled. | `one number is rung at most four times a day, by everyone together` · `never dials emergency services, in any shape` |

The [full list](docs/safety.md) has 27 of these, each with the test that holds it.

### The limits, in one place

The [status page](https://usetolvo.space/app/status) shows the numbers in force on each site, read from the server that enforces them.

| | Free site | Real-money site |
|---|---|---|
| Real calls an hour, everyone together | 6 | 4 |
| Longest call to a company | 90 seconds | 45 minutes |
| Numbers a visitor may dial themselves | The listed lines only | Ten a day, from the directory |
| Calls to any one company | 20 a day | 20 a day |
| New company lines, each proved by a code | 3 a day | 3 a day |
| Largest deposit | $5 | $5 |
| Network fees we pay | Free test money | 5 XLM a day for new visitors, and as much again for people taking money out |

In your own copy with `TYPED_CALLS=on`, a private number is rung at most four times a day, never twice within two minutes, and never at all once
it is on the never-call list.

What you do trust us with: we hold signatures for up to five seconds past the end of your call, worth a quarter of
a cent. If we ever collected them, your bill check would say so.

### Phone rules

Our calls go through Telnyx, whose [acceptable use policy](https://telnyx.com/acceptable-use-policy) bans harassment, misleading caller
numbers and unwanted automatic calls. This is how Tolvo is built to keep to it:

- **Who can be rung.** On both live sites, only the listed lines and lines whose owner proved the number with a code. A private person's
  number can't be dialled. Emergency, premium and satellite numbers are always refused.
- **No bulk calling.** There is no way to load a list of numbers. A deposit holds one call at a time, and the hourly and daily limits above cover everyone.
- **No false caller number.** Every call goes out from Tolvo's own number, marked private. A caller can't choose or fake one.
- **A way out.** Anyone can put their phone on the [never-call list](https://usetolvo.space/app/never-call), and pressing 9 on a code call does the same.
- **Privacy.** We don't record calls, and the numbers people dial are never stored.
- **Emergencies.** Tolvo can't reach emergency services, and says so before a caller's first dialled call.

## Measured

From `npm run measure`, on a small shared server. The two timings are the range over two runs:

| | |
|---|---|
| Signed message for a deposit in XLM, as its contract checks it | 192 bytes |
| Signing 600 one-second totals, a ten-minute call | 411 to 722 ms, about 1 ms each |
| Checking the same 600 totals on the receiving side | 1.2 to 1.6 s, 2 to 3 ms each |
| Transactions sent while a call is going | 0 |
| Transactions for a whole call, however long | 2 in dollars (one before it rings, one after), 1 in XLM |
| Longest call paid second by second, on the echo line | 2,465 seconds (41 minutes), collected in [one transaction](https://stellar.expert/explorer/testnet/tx/f831121080fcdf723302efb1b9bf486a4016c525cfb11978a98c6205f2ebaa9d). `npm run verify` checks its bill; `ECHO_SECONDS=2700` lets your own copy repeat it |
| Line drops after the payments stop | 3.7 to 5.0 s, over the recorded runs |
| Rest of the deposit back with the caller, without us | About 10 s in dollars. 65 to 75 s from the one-way channel that XLM uses |

## Reading the code

Seven files hold the rules that matter. In this order:

| | File | What to look for |
|---|---|---|
| 1 | [`contracts/collect/src/lib.rs`](contracts/collect/src/lib.rs) | Our contract. `start` sets money aside, `collect` pays for seconds, `stop` ends it. The rule is in the comment at the top. |
| 2 | [`packages/meter/src/meter.ts`](packages/meter/src/meter.ts) | Seconds talked never pass seconds paid. No network, no clock of its own, no phone. |
| 3 | [`apps/server/src/desk.ts`](apps/server/src/desk.ts) | One call from its price to its bill, and what happens at every way it can end, a restart included. |
| 4 | [`apps/server/src/limits.ts`](apps/server/src/limits.ts) | Who may ring what, and how often. Asked when the price is given and again when the call begins. |
| 5 | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) and [`chain.ts`](apps/server/src/chain.ts) | What we pay fees for, and why our signature on a visitor's request can never move our money. |
| 6 | [`packages/ledger/src/check.ts`](packages/ledger/src/check.ts) | The bill check, which runs without us. |

Three habits hold everywhere: money is a whole number of the smallest unit, never a decimal; anything about to be sent to Stellar that sets
money aside is written down first, so a lost answer can be put right; and every refusal has a code and one plain sentence, in
[`codes.ts`](apps/server/src/codes.ts). The tests beside each part are named after the rule they hold.

To change something, run `npm run typecheck && npm test`. Neither needs a key.

## Layout

```
contracts/collect  our own contract: holds callers' dollars, and lets a company pay for the people who call it
packages/collect   passes, signed seconds, a caller's own deposit in our contract, and the check of its bills
packages/meter     the money rules: one signed total per second, the cut-off, the exact bill
packages/ledger    read a deposit from Stellar and check a bill, in a browser or in Node
apps/server        prices, call rules, limits, fees, the phone company, the status and directory
apps/web           the phone, the bill, the money page, the directory
scripts            demo, verify, check-bill, soak, measure, phone connection setup
e2e                the whole loop in a real Chrome, at desktop and phone widths
evidence           recorded runs
```

`packages/meter` has no knowledge of phones or of any one currency. It meters anything sold by the second against a
deposit of this kind.

## Licence

MIT. See [LICENSE](LICENSE).
