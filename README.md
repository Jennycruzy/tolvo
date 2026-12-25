# Tolvo

**Call real phones from your browser and pay by the second. Hang up, and the rest of your money is still yours.**

[Live site](https://tolvo.38.49.219.205.sslip.io) · [How it works](docs/how-it-works.md) · [Recorded runs](evidence/testnet.json)

You open a web page, tap once with your fingerprint, put in a dollar or two, and dial. There is no app, no card, no
email and no password. While you talk, your browser pays for one more second, every second. When the payments stop,
the line drops. Whatever you did not use never left your control, and you can take it back even if we are gone.

![The call screen a few seconds after Stop paying was pressed](docs/img/stopped-paying.png)

Press **Stop paying** during a call and the line dies about four seconds later, because the seconds you had already
paid for ran out. Nobody at Tolvo decides that. It is the one rule the whole product is built on:
**seconds talked never pass seconds paid.**

## Judges: start here

| Path | Time | What you will see |
|---|---|---|
| **[Open the live site](https://tolvo.38.49.219.205.sslip.io/app)** in Chrome | 2 minutes, nothing to install | Tap **Start with $2**: your fingerprint (or device PIN) makes an account and opens a deposit on Stellar's test network. Test money is given to you. Call, press **Stop paying**, hear the line drop, then **Open the bill and check it**. |
| **Make the service vanish**, on the [Money](https://tolvo.38.49.219.205.sslip.io/app/money) page | 90 seconds | One button makes our server refuse you for good. You then take the rest of your deposit back using only Stellar and your fingerprint. |
| `npm run verify` | 10 seconds | Every transaction in the table below is looked up again in Stellar's public history, and both bills are re-checked. Our server is never asked. |
| `npm install && npm start` | 1 minute, no keys or accounts | The same app on `http://localhost:8890`, on the test network, with accounts it makes and funds itself. |
| `npm run demo` | 2 minutes | The whole loop with no browser: open a deposit, pay for 10 seconds, stop paying, watch the drop, collect, refund. It prints each transaction. |
| `npm test` | 15 seconds | 91 tests of the money rules, the call rules and the bill check. |

## Check it yourself

Two whole runs are recorded in [`evidence/testnet.json`](evidence/testnet.json): one made by the headless demo and one
made by a real Chrome visit to the live site with a fingerprint account. Every line is on Stellar's test network.

| Step | Headless demo | Chrome visit with a fingerprint account |
|---|---|---|
| Fingerprint account made, our service paid the fee | | [`2233af63…84ba63`](https://stellar.expert/explorer/testnet/tx/2233af636ac4351e4ada544d083d642d70e6c573f5a3e7171fd6c64adf84ba63) |
| Deposit opened | [`81a940f9…e5c6db`](https://stellar.expert/explorer/testnet/tx/81a940f9ba0154bf6ff44bb614a77cae5f672ef0287e8952629062ce10e5c6db) | [`cf9df5f9…13fae7`](https://stellar.expert/explorer/testnet/tx/cf9df5f96a27018d237f8486472a5f2d47453fd2fe8e40f8a6fcc7b0b513fae7) |
| 14 seconds collected, in one transaction | [`9cbb3e25…03e6d5`](https://stellar.expert/explorer/testnet/tx/9cbb3e2519946edda259909077a3921cf9954a6a6bc6bc996e19dcd06d03e6d5) | [`9f9cd5e2…df694a`](https://stellar.expert/explorer/testnet/tx/9f9cd5e2ee78b43f2d9374c1f87e915f792431249b45b8cf46c755758ddf694a) |
| Caller asked for the rest, with our service switched off | [`9f645870…f0a755`](https://stellar.expert/explorer/testnet/tx/9f645870d1115ebfde05c5f222ad68e067001dbbcd183d7ff57b69cf1ef0a755) | [`6e56ae34…d777ae`](https://stellar.expert/explorer/testnet/tx/6e56ae34d1e2f8a490d1166a324768c7af9c88e3b29361d15aee81f49ed777ae) |
| The rest returned to the caller | [`2fad8f3b…10680a`](https://stellar.expert/explorer/testnet/tx/2fad8f3be85a17b8114c2f5ba6506371468ec113c3158903913e7c37f310680a) | [`633d43ca…5e2cfb`](https://stellar.expert/explorer/testnet/tx/633d43ca203a8ef93f8fd4d8b2dd9106f12b4a5237ce21899959aaf1595e2cfb) |
| The deposit | [`CBDOOUIG…NWYNF`](https://stellar.expert/explorer/testnet/contract/CBDOOUIGW6WMOHRS6LEOYWBANFSFAK3IDRFFZAHD6Q4CQGX7KO7NWYNF) | [`CCHC4EWR…PMSWF`](https://stellar.expert/explorer/testnet/contract/CCHC4EWRTDUFZXGGDD6VDLAWTHNXOARLOQTQNHHKQHSNO4SWHV7PMSWF) |

Full values, so the verify script can find them:

```
81a940f9ba0154bf6ff44bb614a77cae5f672ef0287e8952629062ce10e5c6db   deposit opened (demo)
9cbb3e2519946edda259909077a3921cf9954a6a6bc6bc996e19dcd06d03e6d5   bill collected (demo)
9f645870d1115ebfde05c5f222ad68e067001dbbcd183d7ff57b69cf1ef0a755   asked for the rest (demo)
2fad8f3be85a17b8114c2f5ba6506371468ec113c3158903913e7c37f310680a   rest returned (demo)
2233af636ac4351e4ada544d083d642d70e6c573f5a3e7171fd6c64adf84ba63   fingerprint account made (Chrome)
cf9df5f96a27018d237f8486472a5f2d47453fd2fe8e40f8a6fcc7b0b513fae7   deposit opened (Chrome)
9f9cd5e2ee78b43f2d9374c1f87e915f792431249b45b8cf46c755758ddf694a   bill collected (Chrome)
6e56ae34d1e2f8a490d1166a324768c7af9c88e3b29361d15aee81f49ed777ae   asked for the rest (Chrome)
633d43ca203a8ef93f8fd4d8b2dd9106f12b4a5237ce21899959aaf1595e2cfb   rest returned (Chrome)
CBDOOUIGW6WMOHRS6LEOYWBANFSFAK3IDRFFZAHD6Q4CQGX7KO7NWYNF           deposit (demo)
CCHC4EWRTDUFZXGGDD6VDLAWTHNXOARLOQTQNHHKQHSNO4SWHV7PMSWF           deposit (Chrome)
aec4018844380c755946487a0b8d25b9665d17373f75a2e5731f1e0d8f7a3565   deposit contract code
c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1   fingerprint account code
CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63           price feed
```

`npm run verify` prints PASS or FAIL for each of these, and for each run it also confirms that the deposit ended
empty, that our service paid the fees while the visitor signed up, and that our service's account took no part in the
refund. It reads a public Stellar node and Stellar's public history service, so it keeps working after a node has
dropped old transactions. If the test network is reset, it says so instead of failing.

### Every bill can be checked by the person who paid it

![A phone bill with six checks, each answered Yes](docs/img/bill-check.png)

Each call ends with a bill. **Check this bill** runs in your own browser against a Stellar node you can change. It
never asks our server. It answers six questions:

1. Does the deposit run the public deposit code?
2. Is the total the price per second times the seconds?
3. Did the caller's browser sign exactly this total? The key is read from the deposit on Stellar.
4. Does Stellar show this amount as collected?
5. Did the transaction go through?
6. Did that transaction move exactly this amount, to the only address this deposit can pay?

**Save this bill** downloads it as a file. `npm run check-bill -- saved-bill.json` gives the same answers from this
code, with our site switched off. A bill padded by a single second fails three of the six checks.

## Who it is for

A freelancer outside the US, paid in digital dollars, who has to ring a US or Canadian company: the bank that locked
their account, the tax office, an airline, an exam board. As an example, picture a designer paid in USDC whose payment
account is frozen and whose only way back in is a phone line that opens at 8 a.m. Eastern.

That call is harder than it should be. Toll-free numbers often cannot be reached from abroad. A chat app cannot ring a
bank. Calling credit is bought in advance, by card, in blocks you may never use. Skype did this job for about twenty
years and closed in May 2025.

With Tolvo they keep a small deposit, dial, wait on hold, talk, hang up, and see what it cost. US and Canadian numbers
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
2. **You put in a small deposit.** It sits in a contract on Stellar that can pay only us, and only up to a total your
   browser has signed.
3. **You see the price per second before you call.** It is fixed for that call from a price feed on Stellar.
4. **You talk, and your browser signs a new running total each second,** staying five seconds ahead. Nothing is sent
   to Stellar during the call. The call screen shows it: "Transactions during this call: 0".
5. **You hang up, and one transaction collects the seconds you used.** The rest waits for your next call, or goes back
   to you.

Ringing is free. The clock starts when the far phone answers. A call nobody answers costs nothing.

## What Stellar does here

| Part | Where | Without it |
|---|---|---|
| **Deposit contract.** A one-way payment channel: it pays one fixed address, only up to a total signed by the caller's key, and gives the rest back to the caller after a wait, with no help from us. We use the public code from `stellar-experimental/one-way-channel` unchanged, and refuse any deposit running other code. | Opened in [`apps/web/src/lib/deposit.ts`](apps/web/src/lib/deposit.ts), read in [`packages/ledger/src/deposit.ts`](packages/ledger/src/deposit.ts), collected in [`apps/server/src/chain.ts`](apps/server/src/chain.ts) | We would hold your money, and you would have to trust us to give it back. |
| **Signed running totals.** Each second the browser signs the 192 bytes the contract itself checks. Signing takes under a millisecond and costs nothing. | [`packages/meter`](packages/meter/src) | Paying by the second would mean a transaction every second. A ten-minute call would need 600. This needs one. |
| **Fingerprint accounts.** The account is a contract on Stellar whose key is a passkey, made with Smart Account Kit and OpenZeppelin's account code. | [`apps/web/src/lib/account.ts`](apps/web/src/lib/account.ts) | A wallet install and a recovery phrase before the first call. |
| **Fees paid for the caller.** Our server pays the network fee for exactly five kinds of request and refuses everything else. | [`apps/server/src/fees.ts`](apps/server/src/fees.ts) | A new caller would have to buy XLM before they could deposit. |
| **Price feed.** The XLM price is read from Reflector's feed on Stellar. A price older than ten minutes starts no call. | [`apps/server/src/prices.ts`](apps/server/src/prices.ts) | The dollar price would be our word. |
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
| Our service disappears | You ask the contract for the rest and take it after the wait. Recorded twice above, with our service's account taking no part. | `npm run verify` |
| The service is used to pester someone | One number is rung at most four times a day by everyone together, never twice within two minutes, and anyone can put their own number on a [never-call list](https://tolvo.38.49.219.205.sslip.io/app/never-call). Emergency, premium and satellite numbers are never dialled. | `one number is rung at most four times a day, by everyone together` · `never dials emergency services, in any shape` |
| Your dialled numbers leak | They are never stored. Limits use a keyed one-way mark. No number appears on a bill, in a log or in this repository. | `real lines are limited, and the dialled number is stored nowhere` |

What you do trust us with: we hold signatures for up to five seconds past the end of your call, worth under a fifth of
a cent at the US rate. If we ever collected them, your bill check would say so.

## Measured

From `npm run measure`, on a small shared server:

| | |
|---|---|
| Signed message, as the deposit contract checks it | 192 bytes |
| Signing 600 one-second totals, a ten-minute call | 411 ms, 0.69 ms each |
| Checking the same 600 totals on the receiving side | 1,186 ms, 1.98 ms each |
| Transactions sent while a call is going | 0 |
| Transactions for a whole call, however long | 1 |
| Line drops after the payments stop | 3.7 to 4.5 s, over the recorded runs |
| Rest of the deposit back with the caller, without us | 65 to 75 s, over the recorded runs |

## Run it

Node 22.18 or newer.

```
git clone https://github.com/Jennycruzy/tolvo && cd tolvo
npm install
npm start
```

Open `http://localhost:8890`. With no settings at all it runs on Stellar's test network, makes and funds its own
accounts, and offers the echo line.

```
npm run demo                              # the whole loop without a browser
npm run demo -- https://your.site --record   # against a running site, and keep the run as evidence
npm run verify                            # re-check the recorded runs and this README
npm run check-bill -- saved-bill.json     # re-check one bill
npm run measure                           # the numbers above
npm test                                  # 91 tests
node e2e/loop.ts http://localhost:8890    # the whole loop in Chrome with a virtual fingerprint (needs Chrome)
```

For real phone calls, copy `.env.example` to `.env`, add a Telnyx key, and run `node scripts/telnyx-setup.ts` once. It
creates the phone connection with calls held by default and prints the two values to add.

## What is real and what is simulated

| | |
|---|---|
| Accounts, deposits, signed totals, collection, refunds | Real, on Stellar's test network. Every one has a transaction you can look up. |
| The echo line | Simulated, and labelled so on every screen. Your own voice comes back inside the browser and no phone network is used. The payments for it are real test network payments. |
| The phone network | Real calls go through Telnyx. The [status page](https://tolvo.38.49.219.205.sslip.io/app/status) says whether they are switched on right now, how much of today's budget is left and when the last call was. |
| The phone company's record on a bill | Our copy of what the phone company told us. It is not signed by them, and the bill says so. |

Limits: outgoing calls only, to the US and Canada. No text messages, no incoming calls, no number of your own, no
emergency calls. Test calls to typed numbers last up to 90 seconds, three a day per visitor. Deposits are capped at $5.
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

`packages/meter` has no knowledge of phones. It meters anything sold by the second against a deposit of this kind.

## Licence

MIT. See [LICENSE](LICENSE).
