# Tolvo

**Call real phones from your browser and pay by the second. Hang up, and the rest of your money is still yours.**

[Try it in 30 seconds](#try-it-in-30-seconds) · [How it uses Stellar](#how-tolvo-uses-stellar) · [How to run](#how-to-run) · [What is real](#what-is-real-and-what-is-simulated) · [Live site, free test money](https://tolvo.38.49.219.205.sslip.io) · [Live site, real money](https://tolvo-real.38.49.219.205.sslip.io/app) · [How it works](docs/how-it-works.md) · [Recorded runs](evidence/testnet.json) · [Passing checks](https://app.circleci.com/pipelines/github/Jennycruzy/tolvo/1/workflows/5295d2eb-6585-4d41-8142-fd788b0a451d)

Your bank froze your card while you live abroad. The only way back in is a US phone line, and calling credit is usually sold by card: the one that
just stopped working. **Tolvo takes the digital dollars you already hold.** Open a web page, tap once with your fingerprint, put in a dollar or
two (USDC or XLM), and dial. No app, no card, no email, no password. Forty minutes on hold costs $0.80.

**Who it is for:** people who live outside the US, are paid in digital dollars, and have to ring a US or Canadian bank, tax office, airline or exam
board. And companies that want those people to reach them free. [More on them](#who-it-is-for).

- **It works with real money.** Thirty seconds on a real phone line cost one cent of real USDC. That is one of
  [three real calls](#three-calls-paid-with-real-money-on-stellars-main-network) paid for on Stellar's main network, and our seconds matched
  the phone company's in all three.
- **The payment is the phone line.** Your browser signs for one more second, every second. Stop paying and a real phone line drops
  about four seconds later.
- **A company can pay instead.** It adds its own number by hearing a code on it, puts money behind the line and shares a link. Anyone with
  the link rings free, with no account.
  That runs on [our own Stellar contract](contracts/collect/src/lib.rs), live on the main network.
- **You don't have to trust us.** We can never collect more than you signed, you can take the rest back even if we are gone, and every bill
  can be checked in your own browser.

![The call screen a few seconds after Stop paying was pressed](docs/img/stopped-paying.png)

The seconds already paid for run out, our server hangs up at that moment, and the contract on Stellar holds us to what you signed. It is
the one rule the whole product is built on: **seconds talked never pass seconds paid.**

## Try it in 30 seconds

No account, no wallet, no money, any browser:

1. Open **[tolvo.38.49.219.205.sslip.io/app](https://tolvo.38.49.219.205.sslip.io/app)**.
2. Press **Call free** beside **US time line, Colorado**. A real phone line answers in about ten seconds, and you hear the US government's clock.
3. Press **Hang up**, then **Open the bill and check it**. Your own browser checks the bill against Stellar and against the phone company's signed charge.

Real calls are limited to a few each hour. If this hour's are used up, the **Echo line** beside it is simulated but paid for on Stellar in the
same way.

**Want to see the payment hold up the line?** In Chrome, press **Start with $2** on the same page. Your fingerprint makes the account and the test
money is free. Start a call, press **Stop paying**, and the line dies about four seconds later.

## How Tolvo uses Stellar

Stellar does the part a phone company would otherwise ask you to trust it with: it holds the money, limits what we can take, and gives the
rest back. A call needs **one transaction, not one a second**, and on the main network the [30-second call](https://stellar.expert/explorer/public/tx/eed7b17ebbe8cfa6647b17594248436692eed3f0b5f8693400917c00516807b2) collected one cent of USDC.

**Contracts to look up:**

| | Main network | Test network |
|---|---|---|
| Our own collect-calls contract, which lets a company pay for the people who ring it | [`CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T`](https://stellar.expert/explorer/public/contract/CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T) | [`CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6`](https://stellar.expert/explorer/testnet/contract/CBU7X4VJJKKRLDNBQXOBZX2TW5D3N5FWT4UBA5FSSZCLPCDQ2R3MXCZ6) |
| Fingerprint checker for accounts | [`CCLA3LADZQQOLQKU64J3WQPNSRNHMGLGEDSORU6CQGFYZBKUUPCF72X6`](https://stellar.expert/explorer/public/contract/CCLA3LADZQQOLQKU64J3WQPNSRNHMGLGEDSORU6CQGFYZBKUUPCF72X6) | [`CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F`](https://stellar.expert/explorer/testnet/contract/CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F) |
| One caller's deposit, from a recorded call | [`CAUJDF56GRLUKA4KAOQGNZ6Q6R2AWG2PLKGV6KDLAGWVXRTPRVL36GLJ`](https://stellar.expert/explorer/public/contract/CAUJDF56GRLUKA4KAOQGNZ6Q6R2AWG2PLKGV6KDLAGWVXRTPRVL36GLJ) | [`CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V`](https://stellar.expert/explorer/testnet/contract/CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V) |

Our contract's code on both networks is byte for byte what [`contracts/collect`](contracts/collect/src/lib.rs) builds. The transactions are under
[Check it yourself](#check-it-yourself), and `npm run verify` looks all of it up again.

### Built on what Stellar shipped in 2026

- **Payment channels, for a person.** The [one-way channel contract](https://github.com/stellar-experimental/one-way-channel) is what
  Stellar's kit for machine payments (MPP) uses, so that software can pay software in tiny steps. Tolvo uses it for a person: a live phone
  line stays up only while they keep paying, and they hold the stop button. Tolvo does not speak the MPP protocol itself.
- **Dollars from another chain, through Circle CCTP.** A caller who holds USDC elsewhere does not have to get Stellar money first.
  The dollars are burned on Arc and minted on Stellar into the caller's own account. We hand Circle's signed message to
  Stellar and pay that fee, but the account is named inside the payment and we cannot change it.
- **Smart accounts.** Smart Account Kit and OpenZeppelin's v0.8 account code turn a fingerprint into an account.

### What each part does, and what would break without it

| Part | Where | Without it |
|---|---|---|
| **Deposit contract.** A one-way payment channel: it pays one fixed address, only up to a total signed by the caller's key, and gives the rest back to the caller after a wait, with no help from us. We use the public code from `stellar-experimental/one-way-channel` unchanged, and refuse any deposit running other code. | Opened in [`apps/web/src/lib/deposit.ts`](apps/web/src/lib/deposit.ts), read in [`packages/ledger/src/deposit.ts`](packages/ledger/src/deposit.ts), collected in [`apps/server/src/chain.ts`](apps/server/src/chain.ts) | We would hold your money, and you would have to trust us to give it back. |
| **Collect-calls contract, our own.** One pool pays for many callers. It sets each call's largest price aside first, then pays only for seconds that were signed and that Stellar's clock has seen pass. | [`contracts/collect`](contracts/collect/src/lib.rs), [`packages/collect`](packages/collect/src), [`apps/server/src/collect.ts`](apps/server/src/collect.ts) | A company would have to prepay us and trust our bill, and could stop paying only by asking us. |
| **Dollars on Stellar.** A deposit can be held in USDC, Circle's dollar token on Stellar. The deposit contract takes any Stellar token, so a dollar deposit pays $0.0003334 a second with no exchange rate anywhere. A fresh copy of the service buys its own test dollars on the test network's market. | [`apps/server/src/dollars.ts`](apps/server/src/dollars.ts), [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | Someone paid in dollars would have to buy another coin first, and carry its price swings while on hold. |
| **Signed running totals.** Each second the browser signs the 192 bytes the contract itself checks. Signing takes about a millisecond and costs nothing. | [`packages/meter`](packages/meter/src) | Paying by the second would mean a transaction every second. A ten-minute call would need 600. This needs one. |
| **Fingerprint accounts.** The account is a contract on Stellar whose key is a passkey, made with Smart Account Kit and OpenZeppelin's account code. | [`apps/web/src/lib/account.ts`](apps/web/src/lib/account.ts) | A wallet install and a recovery phrase before the first call. |
| **Fees paid for the caller.** Our server pays the network fee for exactly nine kinds of request (six about an account, its deposit and its money, three about a company's line) and refuses everything else. | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) | A new caller would have to buy XLM before they could deposit. |
| **Price feed.** For deposits in XLM, the price is read from Reflector's feed on Stellar. A price older than ten minutes starts no call. | [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | The dollar price would be our word. |
| **Fast, cheap finality.** A call is collected in one transaction a few seconds after it ends. The refund wait is twelve ledgers, about a minute. | [`scripts/demo.ts`](scripts/demo.ts) | A two-cent call would cost more to collect than it earned. |
| **Public history.** The bill check looks the transaction up on a node and, when the node has dropped it, in Stellar's public history. | [`packages/ledger/src/check.ts`](packages/ledger/src/check.ts) | A bill could be checked for a week, then never again. |

### What is ours and what is not

Used unchanged: the one-way channel contract, OpenZeppelin's account code with Smart Account Kit, Reflector's price
feed, Circle's USDC and its transfer contracts (CCTP), and Telnyx's phone network.

Built here: the [collect-calls contract](contracts/collect/src/lib.rs), the meter that ties a live phone line to signed seconds and drops it when they run out, the gate that
leaves a call unconnected until it is paid for, exact-second billing, the bill check that runs in the caller's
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

### Other commands

```
npm run demo                              # the whole loop without a browser
npm run demo -- --dollars                 # the same, paid in test dollars it buys on the test market
npm run demo -- https://your.site --record   # against a running site, and keep the run as evidence
npm run verify                            # re-check the recorded runs and this README
npm run check-bill -- saved-bill.json     # re-check one bill
npm run measure                           # the numbers above
npm test                                  # 183 tests
(cd contracts/collect && cargo test)      # 26 tests of our own contract (needs Rust)
npm run soak                              # work the deployed contract hard on the test network, about two minutes
node e2e/home.ts http://localhost:8890    # the home page, with scripts off and on
node e2e/collect.ts http://localhost:8890 # call free, then be the company, in Chrome
node e2e/loop.ts http://localhost:8890    # the whole loop in Chrome with a virtual fingerprint (needs Chrome)
CURRENCY=ARC node e2e/loop.ts http://localhost:8890   # the same, paid with dollars held on Arc
node e2e/wallet.ts http://localhost:8890  # paid from a visitor's own wallet on Arc
node e2e/money.ts http://localhost:8890   # add to a deposit, send it all back, start again in the other currency
```

### Real phone calls

Copy `.env.example` to `.env`, add a Telnyx key, and run `node scripts/telnyx-setup.ts` once. It
creates the phone connection with calls held by default and prints the two values to add. If your Telnyx account has an
hourly cap on calls, set `REAL_CALLS_PER_HOUR` and visitors are told before they pay.

### Real money

Set `STELLAR_NETWORK=mainnet` with your own two funded keys and run `node scripts/network-setup.ts`. It
says what the network is missing and what that costs, and does it with `--pay`; `--collect` adds our own contract. Nothing
is given away there: visitors send their own USDC or XLM, and the Money page sends what is left to any Stellar address.
Calls can last ten minutes instead of 90 seconds, for the wait on hold. We pay at most `DAILY_FEES_XLM` (5) a day in network
fees for new visitors, and keep as much again for people taking their money out. `TYPED_CALLS=listed` opens only the numbers in
the directory. `OTHER_SITE` links a real-money copy and a free one. `STELLAR_NETWORK=rehearsal` is the test network with the
main network's rules, and `e2e/real-money.ts` is the whole visit in Chrome.

## What is real and what is simulated

| | |
|---|---|
| Money behind the lines | Ours: test money on the free site, real XLM on the real-money one. The companies listed are not partners. A company can add its own number, or try it with the echo line or a US time line. Nobody can put money behind a listed company's line. |
| Accounts, deposits, signed totals, collection, refunds | Real. The free site runs on Stellar's test network and the real-money site on its main network. Every one has a transaction you can look up. |
| The echo line | Simulated, and labelled so on every screen. You hear a pip each second and your own voice back, all inside the browser, and no phone network is used. It works with no microphone. The payments for it are real test network payments. |
| The phone network | Real. Calls go through Telnyx. The free site rings ten company lines from the directory (Wells Fargo, Bank of America, RBC, Scotiabank, Western Union, Xoom, WorldRemit, College Board, JetBlue and Air Canada), each up to 90 seconds a call and 20 calls a day, and two public lines: the US government's time service in Colorado and in Hawaii, whose numbers are on [its own page](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/telephone-time-day-service). The [status page](https://tolvo.38.49.219.205.sslip.io/app/status) says whether they are switched on right now, how many are left this hour, how much of today's budget is left and when the last call was. |
| Dollars paid on Arc | Real test USDC, moved by Circle's own contracts on both test networks. The test wallet is a throwaway key made in your browser, and we give it the test dollars. |
| The phone company's record on a bill | Its charge for the call is signed by Telnyx and checked in your browser. The exact second it recorded is our copy. Calls made before 27 December carry only the copy. |

Tolvo makes outgoing calls to the US and Canada. The free site rings twelve real lines and the echo line. The real-money site rings all 57 lines
in the directory. Each site sets its own number of real calls an hour. Dialling any other number is a setting (`TYPED_CALLS=on`), and it is on in your
own copy once you add a Telnyx key. Dollars from Arc work on the test networks. Deposits are capped at $5, because the contracts are unaudited.
Never use it for emergency calls.

## Judges: everything else you can try

| Path | Time | What you will see |
|---|---|---|
| **[Call a company free](https://tolvo.38.49.219.205.sslip.io/app)** in any browser | 30 seconds, no account | Press **Call free** beside a line. The most the call can cost is set aside on Stellar, then the phone rings. Hang up, open the bill and check it. |
| **[Be the company](https://tolvo.38.49.219.205.sslip.io/app/company)** in Chrome | 1 minute | Put $2 of test money behind a line. Ring it as your own caller, on the same screen, then press **Stop the line** while the call is going. The caller's line dies and the rest of the money comes straight back. |
| **[Pay for your own call](https://tolvo.38.49.219.205.sslip.io/app)** in Chrome | 2 minutes, nothing to install | Tap **Start with $2**: your fingerprint (or device PIN) makes an account and opens a deposit on Stellar's test network, in dollars (USDC) or XLM. Test money is given to you. Then, under **Ring a real company**, press **Call** beside one of ten companies, Bank of America, Western Union or JetBlue for example, and a real phone line answers. (**Call the US time line** rings the US government's clock.) Press **Stop paying**, hear the line die, then **Open the bill and check it**. No microphone is needed. The echo line beside it does the same with no phone network. |
| **Pay from another chain**: on the start screen pick **Dollars on another chain (Arc)** | 40 seconds, no wallet needed | A test wallet in your browser pays USDC on Arc, and Circle's transfer brings it to your Stellar account, usually in about ten seconds. The page links both transactions. If you have a browser wallet with test USDC on Arc, you can pay from that. |
| **[Pay with real money](https://tolvo-real.38.49.219.205.sslip.io/app)** in Chrome | 3 minutes, and a wallet that can send to an address starting with C | The same phone on Stellar's main network. Send in your own USDC or XLM, dial any of the 57 lines in the directory, talk for up to ten minutes, and send what is left back to your wallet. The US time line there is free to ring. |
| **Make the service vanish**, on the [Money](https://tolvo.38.49.219.205.sslip.io/app/money) page | 90 seconds | One button makes our server refuse you for good. You then take the rest of your deposit back using only Stellar and your fingerprint. |
| `npm run verify` | about 25 seconds | Every transaction in the tables below is looked up again in Stellar's public history, and all 14 bills are re-checked. Our server is never asked. |
| `npm install && npm start` | 1 minute, no keys or accounts | The same app on `http://localhost:8890`, on the test network, with accounts it makes and funds itself. |
| `npm run demo` | 2 minutes | The whole loop with no browser: open a deposit, pay for 10 seconds, stop paying, watch the drop, collect, refund. It prints each transaction. Add `-- --dollars` to pay in USDC. |
| `npm test` | under a minute | 183 tests of the money rules, the call rules, the fees we pay and the bill check. |
| [The same checks on CircleCI](https://app.circleci.com/pipelines/github/Jennycruzy/tolvo/1/workflows/5295d2eb-6585-4d41-8142-fd788b0a451d) | nothing to install | Every push runs the app tests and the 26 contract tests on CircleCI's machines, then rebuilds the contract and fails unless it is byte for byte the code on Stellar. Settings: [`config.yml`](.circleci/config.yml). |

## Check it yourself

### Three calls paid with real money, on Stellar's main network

**A caller pays in dollars.** A Chrome visit to the real-money site sent in 0.251 USDC and rang the US government's time line. The browser stopped
paying and the phone line dropped 4.3 seconds later. We billed 30 seconds, the phone company recorded 30, and one transaction collected
0.010002 USDC. The caller took back the other 0.240998 USDC without our service taking part, and sent it to their own wallet.

**A caller pays in XLM.** Another Chrome visit to the real-money site sent in its own XLM and rang JetBlue's published line. The browser stopped
paying and the phone line dropped 4.3 seconds later. We billed 25 seconds, the phone company recorded 25, and one transaction collected
0.0723525 XLM. The caller then took back the rest, 2.0991475 XLM, without our service taking part, and sent it to their own wallet.

**The line pays.** A visitor with no account and no money rang the time line. [Our own contract](https://stellar.expert/explorer/public/contract/CCSC2VKHHQBW3MJPNJM4UXI4BHJKRYWJYACF7VXFV7XEOFR3AIWC243T) set the
most the call could cost aside before the phone rang, then paid for the 21 seconds talked. The phone company recorded 21.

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

These are our recorded runs. `node scripts/verify.ts mainnet` checks all three again
on public Stellar servers, without asking ours.

### A real phone call, paid in test dollars

A Chrome visit to the free site rang the US government's time line in Colorado. The browser stopped paying and the real
phone line dropped 4.7 seconds later. We billed 14 seconds, the phone company recorded 14, and one Stellar
transaction collected 0.0046676 USDC. Then the visitor took the rest back with our service switched off.

| Account made | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|
| [`58264e0a…283eab`](https://stellar.expert/explorer/testnet/tx/58264e0a432dc0c28868aafc8c610d5cd87d67959d5a317aa6feed3865283eab) | [`45b19d5a…b76a2d`](https://stellar.expert/explorer/testnet/tx/45b19d5a3d7e104a668a8259c43537a3b23b876cbef2762f6d9c8ff39ab76a2d) | [`98c7aa98…29715e`](https://stellar.expert/explorer/testnet/tx/98c7aa984c6da9dc4fbbb99c94f4a9b75c891dc9c07bc12c773f9a197229715e) | [`e6cc08af…db893f`](https://stellar.expert/explorer/testnet/tx/e6cc08af78f22ba63bdc10bff440bb5c3248205f813ae33c94f4df7d60db893f) | [`65bc5d00…44f2fe`](https://stellar.expert/explorer/testnet/tx/65bc5d009ea1c0d91fb43810353b9df8644bfe8397716f9249f370ff6944f2fe) |

![The bill for a call to a real phone line, with seven checks, each answered Yes](docs/img/real-call-bill.png)

### A call to a real company line

The same page then rang a line from our directory: Wells Fargo's number for credit card customers outside the US. A
recorded voice answered with "Thank you for calling Wells Fargo" and read out its menu. Then the browser stopped paying,
and the line dropped 4.1 seconds later. We billed 25 seconds, the phone company recorded 25, and
the caller paid 0.008335 USDC. We have no connection with Wells Fargo.

| Account made | Deposit opened | Call collected |
|---|---|---|
| [`4d8bfd65…1c7d9c`](https://stellar.expert/explorer/testnet/tx/4d8bfd65f360a034f396762ca23d9d44fffa4610be310c31fb6c7275ec1c7d9c) | [`9a158a96…fc7d31`](https://stellar.expert/explorer/testnet/tx/9a158a9672dd8e5d76c0cff19aefadc724ae4b4d02d3309f1f774f32dffc7d31) | [`19407e8c…9c0914`](https://stellar.expert/explorer/testnet/tx/19407e8cb17714cd1a1676f6734e8b93eece796b9b9504a9c0685b036c9c0914) |

This visit ends at the bill: a public Stellar node refused a request when the refund was asked for, and the page gave up.
It now asks again, and `FLAKY=1 node e2e/loop.ts` runs a whole visit in which the node
refuses the first request of each kind while the money is taken back.

### Paid from another chain

This caller had no money on Stellar. They paid 2 USDC on Arc, and 12 seconds later it was in their account on Stellar, paying
for a call by the second. They needed no XLM and paid no transfer fee. This run rang the echo line.

| Paid on Arc | Arrived on Stellar | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|---|
| [`0x0dac9603…9bb9c4`](https://explorer.testnet.arc.io/tx/0x0dac9603908163e00979a61b3487bdd045ffa2d4cdc23ac74eeff479629bb9c4) | [`de4cc6a1…785fd7`](https://stellar.expert/explorer/testnet/tx/de4cc6a12c9bd84b89c46911c4d9140952b9d5d85a1d54f4752d25e04f785fd7) | [`40c5317a…021128`](https://stellar.expert/explorer/testnet/tx/40c5317a61ea6cd1f2f90d5354a16e309840d4ed5baa5a0c43bf979d36021128) | [`ba787c0b…b513e5`](https://stellar.expert/explorer/testnet/tx/ba787c0b45024ca5ca6108acce3ff3a957fd84182a197928c6fe983896b513e5) | [`68c626b0…a7f974`](https://stellar.expert/explorer/testnet/tx/68c626b06000a946daecd021bb24d284d642e2d91e0b6c02f9eadfce28a7f974) | [`3328456c…494bea`](https://stellar.expert/explorer/testnet/tx/3328456cf778bbfd620ebdc7241343f5b0e5b1ad30d45d6537fc074857494bea) |

### The whole loop, in dollars and in XLM

Four more runs, on the echo line, are recorded in [`evidence/testnet.json`](evidence/testnet.json): two made by real Chrome visits to the
live site with a fingerprint account, and two made by the headless demo. One of each paid in dollars and one in XLM.
Every line is on Stellar's test network.

| Step | Chrome visit, dollars (USDC) | Chrome visit, XLM | Headless demo, dollars (USDC) | Headless demo, XLM |
|---|---|---|---|---|
| Fingerprint account made, our service paid the fee | [`bee1d31b…452d55`](https://stellar.expert/explorer/testnet/tx/bee1d31b9d0e6a7d30b37c1d8caa429f078cee3c772cfe09dc93284d62452d55) | [`2233af63…84ba63`](https://stellar.expert/explorer/testnet/tx/2233af636ac4351e4ada544d083d642d70e6c573f5a3e7171fd6c64adf84ba63) |  |  |
| Deposit opened | [`47ed34ef…9ae026`](https://stellar.expert/explorer/testnet/tx/47ed34efcb7b6d3064b93d5eddf029e9aa06d9bb9dcffb249e997fea7c9ae026) | [`cf9df5f9…13fae7`](https://stellar.expert/explorer/testnet/tx/cf9df5f96a27018d237f8486472a5f2d47453fd2fe8e40f8a6fcc7b0b513fae7) | [`3660a7ce…c472e4`](https://stellar.expert/explorer/testnet/tx/3660a7ce6ac2f693620e5b0248fae5bfdaeed55a294bff0fbf68a3bd62c472e4) | [`81a940f9…e5c6db`](https://stellar.expert/explorer/testnet/tx/81a940f9ba0154bf6ff44bb614a77cae5f672ef0287e8952629062ce10e5c6db) |
| 14 seconds collected, in one transaction | [`5e55ed0c…2c893b`](https://stellar.expert/explorer/testnet/tx/5e55ed0ca6f7bcdfb3905e921bb7dc479c289ff6710bd59e980bcd05572c893b) | [`9f9cd5e2…df694a`](https://stellar.expert/explorer/testnet/tx/9f9cd5e2ee78b43f2d9374c1f87e915f792431249b45b8cf46c755758ddf694a) | [`bd99718c…ad5f7b`](https://stellar.expert/explorer/testnet/tx/bd99718c5628cca90e48338f962129e6a9bcd464cf0bbc2c2478d47ba8ad5f7b) | [`9cbb3e25…03e6d5`](https://stellar.expert/explorer/testnet/tx/9cbb3e2519946edda259909077a3921cf9954a6a6bc6bc996e19dcd06d03e6d5) |
| Caller asked for the rest, with our service switched off | [`3014ed1e…f7045f`](https://stellar.expert/explorer/testnet/tx/3014ed1e1f54624b86e30c49048c2cc9b311f4bd612761a2605933c521f7045f) | [`6e56ae34…d777ae`](https://stellar.expert/explorer/testnet/tx/6e56ae34d1e2f8a490d1166a324768c7af9c88e3b29361d15aee81f49ed777ae) | [`f8edfa91…8e9ea0`](https://stellar.expert/explorer/testnet/tx/f8edfa91d4d5c1ec13f2384fa1949ca51196a3a2adbf2460629a9a938c8e9ea0) | [`9f645870…f0a755`](https://stellar.expert/explorer/testnet/tx/9f645870d1115ebfde05c5f222ad68e067001dbbcd183d7ff57b69cf1ef0a755) |
| The rest returned to the caller | [`5bb2c6ff…ab8cdd`](https://stellar.expert/explorer/testnet/tx/5bb2c6ff694aa9a7a663e2d57f800a89e55d361bace52aa8ecec722f7cab8cdd) | [`633d43ca…5e2cfb`](https://stellar.expert/explorer/testnet/tx/633d43ca203a8ef93f8fd4d8b2dd9106f12b4a5237ce21899959aaf1595e2cfb) | [`faea559f…6aba07`](https://stellar.expert/explorer/testnet/tx/faea559f208d99d6afe44e70ceca5410f1d75549ffb5bf9d7dcbd254326aba07) | [`2fad8f3b…10680a`](https://stellar.expert/explorer/testnet/tx/2fad8f3be85a17b8114c2f5ba6506371468ec113c3158903913e7c37f310680a) |
| The deposit | [`CCVKAJ27…YFJL7`](https://stellar.expert/explorer/testnet/contract/CCVKAJ272N3ORJ5JERKBNNRJSKQTOGUL32XWY7HCC5AKW3NI557YFJL7) | [`CCHC4EWR…PMSWF`](https://stellar.expert/explorer/testnet/contract/CCHC4EWRTDUFZXGGDD6VDLAWTHNXOARLOQTQNHHKQHSNO4SWHV7PMSWF) | [`CANKTE42…GVXNV`](https://stellar.expert/explorer/testnet/contract/CANKTE42FGTXRG62KJDABKVZIFMOHX726XTBUPMXVOWCUZSDT37GVXNV) | [`CBDOOUIG…NWYNF`](https://stellar.expert/explorer/testnet/contract/CBDOOUIGW6WMOHRS6LEOYWBANFSFAK3IDRFFZAHD6Q4CQGX7KO7NWYNF) |
| The bill | 0.0046676 USDC | 0.0389746 XLM | 0.0046676 USDC | 0.0390474 XLM |

What the runs stand on: deposit contract code `aec4018844380c755946487a0b8d25b9665d17373f75a2e5731f1e0d8f7a3565`,
fingerprint account code `c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`, test USDC
`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` and the XLM price feed
`CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63`. The real call's deposit is
`CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V`.

`npm run verify` prints PASS or FAIL for every transaction and address above, and for each run it also confirms that the deposit ended
empty, that our service paid the fees while the visitor signed up, and that our service's account took no part in the
refund. It reads a public Stellar node and Stellar's public history service, so it keeps working after a node has
dropped old transactions. If the test network is reset, it says so instead of failing.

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

**The phone company's signature.** Telnyx signs the charge it sends us when a call ends. That message names this bill, the
seconds it charged for and what they cost, and it travels with the bill exactly as it arrived. Your browser checks the signature
against [the key Telnyx gives our account](packages/ledger/src/carrier.ts), so a call or its charge can't be made up without Telnyx's own private key. Telnyx
charges by the started minute, so its signature proves the minute and our own record gives the second. Its other messages carry
phone numbers, so those are never kept.

**Save this bill** downloads it as a file. `npm run check-bill -- saved-bill.json` gives the same answers from this
code, with our site switched off. A bill padded by a single second fails three of the six checks, and a
bill that names one currency when another moved fails the last.

## Collect calls, on our own contract

Bank of America [tells customers abroad](https://www.bankofamerica.com/customer-service/contact-us/international/) to
call collect through their own country's operator, so that the bank pays. In our recordings, the greetings of
Wells Fargo, Bank of America, RBC and Scotiabank all say they accept collect calls.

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

**A company adds its own line** on [the company page](https://tolvo.38.49.219.205.sslip.io/app/company). It types a US or Canadian number, we ring it
and read out six digits, and it types them back. Only the account that proved the number can put money behind it: the pool on Stellar names
that account, and our server refuses any other. Whoever answers can press 9 and is never rung again.

Four recorded calls on the free site, which `npm run verify` checks again:

| | Set aside before ringing | Stopped | Collected | Measured |
|---|---|---|---|---|
| A caller with no account rings a real phone, the US time line, free | [`b4215812…`](https://stellar.expert/explorer/testnet/tx/b4215812ee4bed68c76f2f210c399cd159660606729965266aec7a3892a2bcdd) | | [`19ea8b8a…`](https://stellar.expert/explorer/testnet/tx/19ea8b8a0264f71a58461023bc6ce96e4de987fef4464d317fa53e0eff5bf15b) | Answered 13 s after the first press |
| A company stops its line during a call | [`2bc9bbe4…`](https://stellar.expert/explorer/testnet/tx/2bc9bbe4b8d1628d7612dddc65fa631bc207fc4deae704358d3f6f2c32c6e8f5) | [`8ff842ba…`](https://stellar.expert/explorer/testnet/tx/8ff842ba3aca872aad59f594142a39975db779a3479a8a224b37a75b96a92b75) | [`0130670d…`](https://stellar.expert/explorer/testnet/tx/0130670d37ca08b4a04546204562ed3b717b83fb4a3d21299b9295625c23df74) | The caller's line dropped 5.9 s after the stop was pressed |
| The time line again, with the phone company's signature on the bill | [`9822742e…`](https://stellar.expert/explorer/testnet/tx/9822742e64e57ee293c52d4e2ce4106a5c1c92c866dc401ce9e8788230d49105) | | [`276fe488…`](https://stellar.expert/explorer/testnet/tx/276fe488c3007c0a3f313c68f2e4d8049e0f0b6e550176001493956e5cccf2eb) | 13 seconds by our count and by theirs, eight checks answered Yes |
| A company stops its line again | [`d46fa188…`](https://stellar.expert/explorer/testnet/tx/d46fa1888c053adc9f4d91ad289f24640707b64fb43df2e67813eaffcc448eab) | [`37271ce4…`](https://stellar.expert/explorer/testnet/tx/37271ce463bd28592885bc9e077249d9e6d8f0124a52273fa1de372f4476df04) | [`e59477c5…`](https://stellar.expert/explorer/testnet/tx/e59477c5e30ec0ebe1bccbe7eb748baab0372d246710d63105c6f69fb1abc972) | Dropped 6.0 s after the stop |

## Who it is for

A freelancer outside the US, paid in digital dollars, who has to ring a US or Canadian company: the bank that locked
their account, the tax office, an airline, an exam board. As an example, picture a designer paid in USDC whose payment
account is frozen and whose only way back in is a phone line that opens at 8 a.m. Eastern.

That call is harder than it should be. Toll-free numbers often cannot be reached from abroad. A chat app cannot ring a
bank. Skype did this job for about twenty years and closed in May 2025. Calling credit is bought in advance, usually by card, and
the card is exactly what a frozen account takes away. The dollars in their wallet still work.

With Tolvo they keep a small deposit in the dollars they are already paid in, dial, wait on hold, talk, hang up, and
see what it cost. US and Canadian numbers
cost $0.02 a minute, charged by the second, so forty minutes on hold costs $0.80.

The [directory](https://tolvo.38.49.219.205.sslip.io/app/directory) lists 57 lines people abroad really have to ring:
banks and card companies, money transfer services, tax and immigration offices, airlines, exam boards. Each number
was read from the organisation's own page, and each entry links to that page. An entry with no official page is not
listed. We have no connection with any of them.

Browser calling is not new. [Yadaphone](https://www.capterra.co.uk/software/1079396/Yadaphone), for one, sells it at a
similar price, from credit that starts at $5, paid through Stripe. The first difference is what you need to have: Tolvo needs no card and no
bank account, only USDC or XLM. The second is who holds the money. With calling credit, you pay
first and the company keeps the balance and the meter. Here the balance stays in a contract that pays only for seconds
your browser signed, the bill can be checked without us, and what is left comes back without asking us.

## How a call works

```
 Your browser                    Tolvo server                 Stellar              Phone company
 ────────────                    ────────────                 ───────              ─────────────
 fingerprint: open a deposit ─────────────────────────────▶  deposit contract
 ask the price ────────────────▶ price per second, fixed
 sign seconds 1 to 5 ──────────▶ meter checks each total
 start the call ──────────────────────────────────────────────────────────────▶  held, not connected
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
   only up to a total your browser has signed.
3. **You see the price per second before you call.** In dollars it is two cents a minute, flat. In XLM it is fixed for
   that call from a price feed on Stellar.
4. **You talk, and your browser signs a new running total each second,** staying five seconds ahead. Nothing is sent
   to Stellar during the call. The call screen shows it: "Transactions during this call: 0".
5. **You hang up, and one transaction collects the seconds you used.** The rest waits for your next call, or goes back
   to you.

Ringing is free. The clock starts when the far phone answers. A call nobody answers costs nothing.

## Who can lose what

| What could go wrong | Why it does not | Test |
|---|---|---|
| We collect more than you talked | The contract pays only a total your browser signed, and we collect the total for the exact second the call ended, not the furthest one we hold. The bill check shows it either way. | `bills the exact second, not the furthest one signed` · `hanging up early never collects the seconds paid ahead` |
| You talk without paying | The line is not connected until five seconds are paid for, and it drops when talked reaches paid. | `nothing rings until five seconds are paid for` · `talked never passes paid, and the charge is always rate times seconds` |
| You take the deposit back in the middle of a call | The server re-reads the deposit before the phone rings, when it is answered, and every ten seconds after that. When it sees money leaving it ends the call and collects the seconds used, well inside the waiting time. | `taking the money back mid-call ends the call and still collects it` · `the deposit is looked at again before the phone rings, and once more when it is answered` |
| Someone saves up a price and uses it after another call, so its first seconds are already paid for | A price holds only while nothing has happened to the deposit since it was given. | `a price given before another call cannot be used after it, or its first seconds would be free` |
| Someone opens a look-alike deposit | The code and every setting are read from Stellar before a call is priced. | `refuses look-alike deposits` |
| We invent a real call, or change what it cost us | The phone company's signed charge names the bill, and the check refuses a changed, borrowed or home-made one. | `a changed, borrowed or home-made charge is refused` |
| Someone forges a message from the phone company | Messages count only with the phone company's signature and a fresh time. | `accepts only fresh messages signed by the phone company` |
| A company is billed for a call that was over, or never happened | The contract compares the seconds with its own clock and with the moment the company stopped the line. A call nobody answers is released at once. If Stellar's answer to our own request is lost, the server looks on the ledger for the money and frees it. | `a_call_can_never_cost_more_than_the_clock_allows` · `seconds after the stop are never billed, even if the caller signed them` |
| Someone uses the browser phone without paying | Every browser call is held by the phone company until our server, having seen payment, connects it. | `hangs up a browser call that nobody paid for` |
| Our fee account is drained | Fees are paid only for making an account, opening a deposit or a company's line set up our way, and the owner's own few requests on it. Paying a fee means signing the transaction, so every one is checked after its trial run and refused if our signature would also approve moving our money. | `refuses any deposit setting we did not choose` · `paying a stranger's fee never approves moving our own money` |
| Someone makes accounts all day at our cost, where fees are real money | Three accounts a day for one visitor, and a daily ceiling for everyone. Above it new visitors wait, and taking money out still works. Requests still on their way count too. | `where fees are real money, a day has a ceiling, and taking money out still works above it` · `many requests at once cannot slip under the day's fee ceiling together` |
| One visitor stops the service for everyone | A malformed address or an oversized message closes that visitor's own connection and nothing else. | `no address, however malformed, can stop the service` · `a message that is too long closes its own connection and nothing else` |
| Our server crashes during a call | Every transfer carries a hard time limit at the phone company, and after a restart the bill is settled in the caller's favour. | `after a crash mid-call the bill leans in the caller's favour` |
| Our service disappears | You ask the contract for the rest and take it after the wait. Six of the seven recorded runs end this way (the other stops at the bill), and in the four Chrome runs among them `npm run verify` confirms that our service's account took no part. | `npm run verify` |
| The service is used to pester someone | A private number someone types is rung at most four times a day by everyone together, never twice within two minutes, and its owner can put it on a [never-call list](https://tolvo.38.49.219.205.sslip.io/app/never-call). Published lines (the directory and the time lines) are there to be rung by many people, so these two limits and the list do not cover them. The company lines the site rings have their own cap of 20 calls a day each, and the hourly and daily caps cover every real call. Emergency, premium and satellite numbers are never dialled. | `one number is rung at most four times a day, by everyone together` · `never dials emergency services, in any shape` |
| Dollars paid on another chain get lost on the way | The browser keeps the payment until it is used, and the server keeps trying to deliver it after the visitor has gone. A failed step or a reload uses the same payment again. A payment not addressed through Circle's forwarder to a Stellar account is never delivered by us. | `a payment is delivered once, however many times the browser asks` · `FLAKY=1 node e2e/wallet.ts` |
| Someone adds a phone that isn't theirs | The code is read out on that phone, works for ten minutes and allows five tries. One phone is rung with a code at most twice a day, everyone together gets three a day on each site, and pressing 9 stops them for good. | `a number becomes a line only after its code is typed back` · `nobody can be pestered with codes` · `pressing 9 stops every later call to that phone, even on a line already added` |
| A company's own number leaks | It is kept encrypted, because callers have to reach it. The contract and the bill carry a random name instead. | `the number is sealed in the database, and its line does not give it away` |
| Your dialled numbers leak | They are never stored. Limits use a keyed one-way mark. No number appears on a bill, in a log or in this repository. | `real lines are limited, and the dialled number is stored nowhere` |

### The limits, in one place

The [status page](https://tolvo.38.49.219.205.sslip.io/app/status) shows the numbers in force on each site, read from the server that enforces them.

| | Free site | Real-money site |
|---|---|---|
| Real calls an hour, everyone together | 6 | 4 |
| Longest call to a company | 90 seconds | 10 minutes |
| Numbers a visitor may dial themselves | The listed lines only | Ten a day, from the directory |
| Calls to any one company | 20 a day | 20 a day |
| New company lines, each proved by a code | 3 a day | 3 a day |
| Largest deposit | $5 | $5 |
| Network fees we pay | Free test money | 5 XLM a day for new visitors, and as much again for people taking money out |

In your own copy with `TYPED_CALLS=on`, a private number is rung at most four times a day, never twice within two minutes, and never at all once
it is on the never-call list.

What you do trust us with: we hold signatures for up to five seconds past the end of your call, worth under a fifth of
a cent at the US rate. If we ever collected them, your bill check would say so.

## Measured

From `npm run measure`, on a small shared server. The two timings are the range over two runs:

| | |
|---|---|
| Signed message, as the deposit contract checks it | 192 bytes |
| Signing 600 one-second totals, a ten-minute call | 411 to 722 ms, about 1 ms each |
| Checking the same 600 totals on the receiving side | 1.2 to 1.6 s, 2 to 3 ms each |
| Transactions sent while a call is going | 0 |
| Transactions for a whole call, however long | 1 |
| Line drops after the payments stop | 3.7 to 4.7 s, over the recorded runs |
| Rest of the deposit back with the caller, without us | 65 to 75 s, over the recorded runs |

## Reading the code

Six files hold the rules that matter. In this order:

| | File | What to look for |
|---|---|---|
| 1 | [`contracts/collect/src/lib.rs`](contracts/collect/src/lib.rs) | Our contract. `start` sets money aside, `collect` pays for seconds, `stop` ends it. The rule is in the comment at the top. |
| 2 | [`packages/meter/src/meter.ts`](packages/meter/src/meter.ts) | Seconds talked never pass seconds paid. No network, no clock of its own, no phone. |
| 3 | [`apps/server/src/desk.ts`](apps/server/src/desk.ts) | One call from its price to its bill, and what happens at every way it can end, a restart included. |
| 4 | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) and [`chain.ts`](apps/server/src/chain.ts) | What we pay fees for, and why our signature on a visitor's request can never move our money. |
| 5 | [`packages/ledger/src/check.ts`](packages/ledger/src/check.ts) | The bill check, which runs without us. |

Three habits hold everywhere: money is a whole number of the smallest unit, never a decimal; anything about to be sent to Stellar that sets
money aside is written down first, so a lost answer can be put right; and every refusal has a code and one plain sentence, in
[`codes.ts`](apps/server/src/codes.ts). The tests beside each part are named after the rule they hold.

To change something, run `npm run typecheck && npm test`. Neither needs a key.

## Layout

```
contracts/collect  our own contract: a company pays for the people who call it
packages/collect   passes, signed seconds, and the check of a bill a company paid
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
