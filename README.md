# Tolvo

**Call real phones from your browser and pay by the second. Hang up, and the rest of your money is still yours.**

[Live site](https://tolvo.38.49.219.205.sslip.io) · [How it works](docs/how-it-works.md) · [Recorded runs](evidence/testnet.json)

You open a web page, tap once with your fingerprint, put in a dollar or two (in USDC or XLM), and dial. There is no app, no card, no
email and no password. While you talk, your browser pays for one more second, every second. When the payments stop,
the line drops. Whatever you did not use never left your control, and you can take it back even if we are gone.

![The call screen a few seconds after Stop paying was pressed](docs/img/stopped-paying.png)

Press **Stop paying** during a call and the line dies about four seconds later, because the seconds you had already
paid for ran out. Nobody at Tolvo decides that. It is the one rule the whole product is built on:
**seconds talked never pass seconds paid.**

## Judges: start here

| Path | Time | What you will see |
|---|---|---|
| **[Open the live site](https://tolvo.38.49.219.205.sslip.io/app)** in Chrome | 2 minutes, nothing to install | Tap **Start with $2**: your fingerprint (or device PIN) makes an account and opens a deposit on Stellar's test network, in dollars (USDC) or XLM. Test money is given to you. Press **Call the US time line** and a real phone rings in Colorado: the US government's clock, ticking. Press **Stop paying**, hear the line die, then **Open the bill and check it**. No microphone is needed. The echo line beside it does the same with no phone network. |
| **Make the service vanish**, on the [Money](https://tolvo.38.49.219.205.sslip.io/app/money) page | 90 seconds | One button makes our server refuse you for good. You then take the rest of your deposit back using only Stellar and your fingerprint. |
| `npm run verify` | 10 seconds | Every transaction in the tables below is looked up again in Stellar's public history, and all five bills are re-checked. Our server is never asked. |
| `npm install && npm start` | 1 minute, no keys or accounts | The same app on `http://localhost:8890`, on the test network, with accounts it makes and funds itself. |
| `npm run demo` | 2 minutes | The whole loop with no browser: open a deposit, pay for 10 seconds, stop paying, watch the drop, collect, refund. It prints each transaction. Add `-- --dollars` to pay in USDC. |
| `npm test` | 15 seconds | 105 tests of the money rules, the call rules and the bill check. |

## Check it yourself

### A real phone call, paid by the second

A Chrome visit to the live site rang the US government's time line in Colorado. The browser stopped paying and the real
phone line dropped 4.7 seconds later. We billed 14 seconds, the phone company recorded 14, and one Stellar
transaction collected 0.0046676 USDC. Then the visitor took the rest back with our service switched off.

| Account made | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|
| [`58264e0a…283eab`](https://stellar.expert/explorer/testnet/tx/58264e0a432dc0c28868aafc8c610d5cd87d67959d5a317aa6feed3865283eab) | [`45b19d5a…b76a2d`](https://stellar.expert/explorer/testnet/tx/45b19d5a3d7e104a668a8259c43537a3b23b876cbef2762f6d9c8ff39ab76a2d) | [`98c7aa98…29715e`](https://stellar.expert/explorer/testnet/tx/98c7aa984c6da9dc4fbbb99c94f4a9b75c891dc9c07bc12c773f9a197229715e) | [`e6cc08af…db893f`](https://stellar.expert/explorer/testnet/tx/e6cc08af78f22ba63bdc10bff440bb5c3248205f813ae33c94f4df7d60db893f) | [`65bc5d00…44f2fe`](https://stellar.expert/explorer/testnet/tx/65bc5d009ea1c0d91fb43810353b9df8644bfe8397716f9249f370ff6944f2fe) |

![The bill for a call to a real phone line, with seven checks, each answered Yes](docs/img/real-call-bill.png)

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

Full values, so the verify script can find them:

```
58264e0a432dc0c28868aafc8c610d5cd87d67959d5a317aa6feed3865283eab   fingerprint account made (real call)
45b19d5a3d7e104a668a8259c43537a3b23b876cbef2762f6d9c8ff39ab76a2d   deposit opened (real call)
98c7aa984c6da9dc4fbbb99c94f4a9b75c891dc9c07bc12c773f9a197229715e   bill collected (real call)
e6cc08af78f22ba63bdc10bff440bb5c3248205f813ae33c94f4df7d60db893f   asked for the rest (real call)
65bc5d009ea1c0d91fb43810353b9df8644bfe8397716f9249f370ff6944f2fe   rest returned (real call)
bee1d31b9d0e6a7d30b37c1d8caa429f078cee3c772cfe09dc93284d62452d55   fingerprint account made (Chrome, dollars)
47ed34efcb7b6d3064b93d5eddf029e9aa06d9bb9dcffb249e997fea7c9ae026   deposit opened (Chrome, dollars)
5e55ed0ca6f7bcdfb3905e921bb7dc479c289ff6710bd59e980bcd05572c893b   bill collected (Chrome, dollars)
3014ed1e1f54624b86e30c49048c2cc9b311f4bd612761a2605933c521f7045f   asked for the rest (Chrome, dollars)
5bb2c6ff694aa9a7a663e2d57f800a89e55d361bace52aa8ecec722f7cab8cdd   rest returned (Chrome, dollars)
2233af636ac4351e4ada544d083d642d70e6c573f5a3e7171fd6c64adf84ba63   fingerprint account made (Chrome, XLM)
cf9df5f96a27018d237f8486472a5f2d47453fd2fe8e40f8a6fcc7b0b513fae7   deposit opened (Chrome, XLM)
9f9cd5e2ee78b43f2d9374c1f87e915f792431249b45b8cf46c755758ddf694a   bill collected (Chrome, XLM)
6e56ae34d1e2f8a490d1166a324768c7af9c88e3b29361d15aee81f49ed777ae   asked for the rest (Chrome, XLM)
633d43ca203a8ef93f8fd4d8b2dd9106f12b4a5237ce21899959aaf1595e2cfb   rest returned (Chrome, XLM)
3660a7ce6ac2f693620e5b0248fae5bfdaeed55a294bff0fbf68a3bd62c472e4   deposit opened (demo, dollars)
bd99718c5628cca90e48338f962129e6a9bcd464cf0bbc2c2478d47ba8ad5f7b   bill collected (demo, dollars)
f8edfa91d4d5c1ec13f2384fa1949ca51196a3a2adbf2460629a9a938c8e9ea0   asked for the rest (demo, dollars)
faea559f208d99d6afe44e70ceca5410f1d75549ffb5bf9d7dcbd254326aba07   rest returned (demo, dollars)
81a940f9ba0154bf6ff44bb614a77cae5f672ef0287e8952629062ce10e5c6db   deposit opened (demo, XLM)
9cbb3e2519946edda259909077a3921cf9954a6a6bc6bc996e19dcd06d03e6d5   bill collected (demo, XLM)
9f645870d1115ebfde05c5f222ad68e067001dbbcd183d7ff57b69cf1ef0a755   asked for the rest (demo, XLM)
2fad8f3be85a17b8114c2f5ba6506371468ec113c3158903913e7c37f310680a   rest returned (demo, XLM)
CAQA75KEB33HTD63QIJW2BXNFKNN3NF52XU5MHE6FSGUVDLP7IYVDE6V           deposit (real call)
CCVKAJ272N3ORJ5JERKBNNRJSKQTOGUL32XWY7HCC5AKW3NI557YFJL7           deposit (Chrome, dollars)
CCHC4EWRTDUFZXGGDD6VDLAWTHNXOARLOQTQNHHKQHSNO4SWHV7PMSWF           deposit (Chrome, XLM)
CANKTE42FGTXRG62KJDABKVZIFMOHX726XTBUPMXVOWCUZSDT37GVXNV           deposit (demo, dollars)
CBDOOUIGW6WMOHRS6LEOYWBANFSFAK3IDRFFZAHD6Q4CQGX7KO7NWYNF           deposit (demo, XLM)
aec4018844380c755946487a0b8d25b9665d17373f75a2e5731f1e0d8f7a3565   deposit contract code
c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1   fingerprint account code
CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA           USDC on the test network
CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63           XLM price feed
```

`npm run verify` prints PASS or FAIL for each of these, and for each run it also confirms that the deposit ended
empty, that our service paid the fees while the visitor signed up, and that our service's account took no part in the
refund. It reads a public Stellar node and Stellar's public history service, so it keeps working after a node has
dropped old transactions. If the test network is reset, it says so instead of failing.

### Every bill can be checked by the person who paid it

![A phone bill with six checks, each answered Yes](docs/img/bill-check.png)

Each call ends with a bill. **Check this bill** runs in your own browser against a Stellar node you can change. It
never asks our server. It answers six questions, and for a real call a seventh: whether our seconds match the phone company's record.

1. Does the deposit run the public deposit code?
2. Is the total the price per second times the seconds?
3. Did the caller's browser sign exactly this total? The key is read from the deposit on Stellar.
4. Does Stellar show this amount as collected?
5. Did the transaction go through?
6. Did that transaction move exactly this amount, to the only address this deposit can pay?

**Save this bill** downloads it as a file. `npm run check-bill -- saved-bill.json` gives the same answers from this
code, with our site switched off. A bill padded by a single second fails three of the six checks, and a
bill that names one currency when another moved fails the last.

## Who it is for

A freelancer outside the US, paid in digital dollars, who has to ring a US or Canadian company: the bank that locked
their account, the tax office, an airline, an exam board. As an example, picture a designer paid in USDC whose payment
account is frozen and whose only way back in is a phone line that opens at 8 a.m. Eastern.

That call is harder than it should be. Toll-free numbers often cannot be reached from abroad. A chat app cannot ring a
bank. Calling credit is bought in advance, by card, in blocks you may never use. Skype did this job for about twenty
years and closed in May 2025.

With Tolvo they keep a small deposit in the dollars they are already paid in, dial, wait on hold, talk, hang up, and
see what it cost. US and Canadian numbers
cost $0.02 a minute, charged by the second, so forty minutes on hold costs $0.80.

The [directory](https://tolvo.38.49.219.205.sslip.io/app/directory) lists 57 lines people abroad really have to ring:
banks and card companies, money transfer services, tax and immigration offices, airlines, exam boards. Each number
was read from the organisation's own page, and each entry links to that page. An entry with no official page is not
listed. We have no connection with any of them.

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

## What Stellar does here

| Part | Where | Without it |
|---|---|---|
| **Deposit contract.** A one-way payment channel: it pays one fixed address, only up to a total signed by the caller's key, and gives the rest back to the caller after a wait, with no help from us. We use the public code from `stellar-experimental/one-way-channel` unchanged, and refuse any deposit running other code. | Opened in [`apps/web/src/lib/deposit.ts`](apps/web/src/lib/deposit.ts), read in [`packages/ledger/src/deposit.ts`](packages/ledger/src/deposit.ts), collected in [`apps/server/src/chain.ts`](apps/server/src/chain.ts) | We would hold your money, and you would have to trust us to give it back. |
| **Dollars on Stellar.** A deposit can be held in USDC, Circle's dollar token on Stellar. The deposit contract takes any Stellar token, so a dollar deposit pays $0.0003334 a second with no exchange rate anywhere. A fresh copy of the service buys its own test dollars on the test network's market. | [`apps/server/src/dollars.ts`](apps/server/src/dollars.ts), [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | Someone paid in dollars would have to buy another coin first, and carry its price swings while on hold. |
| **Signed running totals.** Each second the browser signs the 192 bytes the contract itself checks. Signing takes about a millisecond and costs nothing. | [`packages/meter`](packages/meter/src) | Paying by the second would mean a transaction every second. A ten-minute call would need 600. This needs one. |
| **Fingerprint accounts.** The account is a contract on Stellar whose key is a passkey, made with Smart Account Kit and OpenZeppelin's account code. | [`apps/web/src/lib/account.ts`](apps/web/src/lib/account.ts) | A wallet install and a recovery phrase before the first call. |
| **Fees paid for the caller.** Our server pays the network fee for exactly five kinds of request and refuses everything else. | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) | A new caller would have to buy XLM before they could deposit. |
| **Price feed.** For deposits in XLM, the price is read from Reflector's feed on Stellar. A price older than ten minutes starts no call. | [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | The dollar price would be our word. |
| **Fast, cheap finality.** A call is collected in one transaction a few seconds after it ends. The refund wait is twelve ledgers on the test network. | [`scripts/demo.ts`](scripts/demo.ts) | A two-cent call would cost more to collect than it earned. |
| **Public history.** The bill check looks the transaction up on a node and, when the node has dropped it, in Stellar's public history. | [`packages/ledger/src/check.ts`](packages/ledger/src/check.ts) | A bill could be checked for a week, then never again. |

## Who can lose what

| What could go wrong | Why it does not | Test |
|---|---|---|
| We collect more than you talked | The contract pays only a total your browser signed, and we collect the total for the exact second the call ended, not the furthest one we hold. The bill check shows it either way. | `bills the exact second, not the furthest one signed` · `hanging up early never collects the seconds paid ahead` |
| You talk without paying | The line is not connected until five seconds are paid for, and it drops when talked reaches paid. | `nothing rings until five seconds are paid for` · `talked never passes paid, and the charge is always rate times seconds` |
| You take the deposit back in the middle of a call | The server re-reads the deposit every ten seconds during a call. When it sees the deposit closing it ends the call and collects the seconds used, well inside the waiting time. | `taking the money back mid-call ends the call and still collects it` |
| Someone opens a look-alike deposit | The code and every setting are read from Stellar before a call is priced. | `refuses look-alike deposits` |
| Someone forges a message from the phone company | Messages count only with the phone company's signature and a fresh time. | `accepts only fresh messages signed by the phone company` |
| Someone uses the browser phone without paying | Every browser call is held by the phone company until our server, having seen payment, connects it. | `hangs up a browser call that nobody paid for` |
| Our fee account is drained | Fees are paid only for making an account, opening a deposit set up our way, and the caller's own three requests on it. | `refuses any deposit setting we did not choose` |
| Our server crashes during a call | Every transfer carries a hard time limit at the phone company, and after a restart the bill is settled in the caller's favour. | `after a crash mid-call the bill leans in the caller's favour` |
| Our service disappears | You ask the contract for the rest and take it after the wait. Recorded three times above, with our service's account taking no part. | `npm run verify` |
| The service is used to pester someone | One number is rung at most four times a day by everyone together, never twice within two minutes, and anyone can put their own number on a [never-call list](https://tolvo.38.49.219.205.sslip.io/app/never-call). Emergency, premium and satellite numbers are never dialled. | `one number is rung at most four times a day, by everyone together` · `never dials emergency services, in any shape` |
| Your dialled numbers leak | They are never stored. Limits use a keyed one-way mark. No number appears on a bill, in a log or in this repository. | `real lines are limited, and the dialled number is stored nowhere` |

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

## Run it

Node 22.18 or newer.

```
git clone https://github.com/Jennycruzy/tolvo && cd tolvo
npm install
npm start
```

Open `http://localhost:8890`. With no settings at all it runs on Stellar's test network, makes and funds its own
accounts, buys its own test dollars, and offers the echo line.

```
npm run demo                              # the whole loop without a browser
npm run demo -- --dollars                 # the same, paid in test dollars it buys on the test market
npm run demo -- https://your.site --record   # against a running site, and keep the run as evidence
npm run verify                            # re-check the recorded runs and this README
npm run check-bill -- saved-bill.json     # re-check one bill
npm run measure                           # the numbers above
npm test                                  # 105 tests
node e2e/loop.ts http://localhost:8890    # the whole loop in Chrome with a virtual fingerprint (needs Chrome)
node e2e/money.ts http://localhost:8890   # add to a deposit, send it all back, start again in the other currency
```

For real phone calls, copy `.env.example` to `.env`, add a Telnyx key, and run `node scripts/telnyx-setup.ts` once. It
creates the phone connection with calls held by default and prints the two values to add. If your Telnyx account has an
hourly cap on calls, set `REAL_CALLS_PER_HOUR` and visitors are told before they pay.

## What is real and what is simulated

| | |
|---|---|
| Accounts, deposits, signed totals, collection, refunds | Real, on Stellar's test network. Every one has a transaction you can look up. |
| The echo line | Simulated, and labelled so on every screen. You hear a pip each second and your own voice back, all inside the browser, and no phone network is used. It works with no microphone. The payments for it are real test network payments. |
| The phone network | Real. Calls go through Telnyx to two public lines anyone may ring on the live site: the US government's time service in Colorado and in Hawaii, whose numbers are on [its own page](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/telephone-time-day-service). The [status page](https://tolvo.38.49.219.205.sslip.io/app/status) says whether they are switched on right now, how many are left this hour, how much of today's budget is left and when the last call was. |
| The phone company's record on a bill | Our copy of what the phone company told us. It is not signed by them, and the bill says so. |

Limits: outgoing calls only, to the US and Canada. No text messages, no incoming calls, no number of your own, no
emergency calls. Real calls cost real money while the deposits are test money, so the live site rings the two time lines and
the echo line. Calling a number you type, or one from the directory, is built and tested and is switched off there. In your own
copy with your own Telnyx key it is on, with calls of up to 90 seconds and three a day per visitor. Deposits are capped at $5.
Fingerprint accounts run on the test network. The deposit contract and the account code are public and have not been
audited, which is the reason for the small cap.

## Layout

```
packages/meter     the money rules: one signed total per second, the cut-off, the exact bill
packages/ledger    read a deposit from Stellar and check a bill, in a browser or in Node
apps/server        prices, call rules, limits, fees, the phone company, the status and directory
apps/web           the phone, the bill, the money page, the directory
scripts            demo, verify, check-bill, measure, phone connection setup
e2e                the whole loop in a real Chrome, at desktop and phone widths
evidence           recorded runs
```

`packages/meter` has no knowledge of phones or of any one currency. It meters anything sold by the second against a
deposit of this kind.

## Licence

MIT. See [LICENSE](LICENSE).
