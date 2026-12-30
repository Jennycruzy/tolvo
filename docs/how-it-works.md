# How Tolvo works

This page uses the technical names. The site and the README say the same things in plain words.

| Plain word | Technical name |
|---|---|
| Deposit in dollars | A pool of the caller's own in our Soroban contract, `contracts/collect` |
| Deposit in XLM | A one-way payment channel contract on Soroban |
| Paying for a second | An ed25519 signature: over the seconds talked in this call (dollars), or over the total the channel may pay (XLM) |
| Set aside | `start` on our contract, before the phone rings |
| Collect | `collect` on our contract, or the channel's `settle` |
| Take the rest back | `stop` on our contract, in one step. For a channel, `close_start`, then `refund` after the waiting period |
| Fingerprint account | A smart account contract whose signer is a passkey (WebAuthn) |
| We pay the fee | Our account is the transaction source; the caller only signs authorization entries |

## The parts

```
packages/meter     Payer (signs), Meter (checks, decides the cut-off, writes the bill)
packages/ledger    readDeposit, checkBill
packages/collect   passes, signed seconds, readHeld (a deposit of either kind), checkCall
apps/server        Desk (call rules), Chain (transactions), fees, prices, phone/
apps/web           the pages; lib/account.ts, lib/deposit.ts, lib/call.ts
```

## A deposit in dollars

A caller's dollars are a pool in [our own contract](../contracts/collect/src/lib.rs), the one that also lets [a company pay](#when-a-company-pays).
The page writes its address as the contract and a number, `CBU7…XCZ6:126`.

| Value given to `open` | What we pass |
|---|---|
| sponsor | the caller's account, the only place the money can go back to |
| collector | our collecting address |
| pass key | a fresh ed25519 key made in the browser for this deposit |
| line | `caller`, which is what tells it from a company's pool, on the ledger |
| price | $0.0005 a second, fixed for as long as the deposit lives. Deposits opened before 30 December 2026 pay $0.0003334 |

That one key is both the pool's key and the only pass. Before each call it signs a pass for itself that lasts an hour, so nobody else can call on
the deposit. Then:

1. `start` moves the most this call could cost from free to held. The phone is dialled only after it succeeds.
2. The browser signs each second, five ahead. Nothing goes to the network.
3. `collect` pays for the exact second the call ended, if it was signed, held and has passed on the ledger's own clock. The rest is free again.
4. `stop`, authorized by the caller's passkey alone, sends every free unit back in that same transaction. `fund` adds more to an open deposit.

If a call is still held when the caller stops the deposit, no second after that moment can be paid for. Our server collects what came before and
sends the rest on with `give_back`. If our server is gone, anyone can call `release` and `give_back` five minutes after the call's last
possible second, and the Money page has a button for it.

[`own.ts`](../packages/collect/src/own.ts) reads both kinds of deposit into the same shape, so the rest of the service does not care which one it has.
A dollar deposit opened in a one-way channel still works exactly as below.

## A deposit in XLM

The price of XLM in dollars moves, so a call paid in XLM has its price set when it starts. A pool's price can never change, and a channel has no price at
all, only a total. So XLM stays in a channel.

The deposit is an instance of `stellar-experimental/one-way-channel`, code hash
`aec4018844380c755946487a0b8d25b9665d17373f75a2e5731f1e0d8f7a3565`, deployed unchanged. The caller's account deploys
it, because the constructor pulls the deposit from the caller. Its constructor takes six values:

| Value | What we pass |
|---|---|
| token | the contract address of USDC or of XLM |
| from | the caller's account |
| commitment key | a fresh ed25519 key made in the browser for this deposit |
| to | our collecting address |
| amount | the deposit |
| refund waiting period | 12 ledgers on the test network |

The contract then allows four things:

- `settle(amount, signature)`: pays `to` the difference between `amount` and what was paid before, if `signature` is
  the commitment key's signature over that amount. Needs `to`.
- `close(amount, signature)`: the same, and sends the rest back to `from` at once. Needs `to`.
- `close_start()`: starts the waiting period. Needs only `from`.
- `refund()`: after the waiting period, sends everything left to `from`. Needs only `from`.

The commitment key cannot be changed after the deposit is opened, and the recipient is fixed. So the most we can ever
take is the highest total the caller's browser signed, and the caller can always leave without us.

Before a call is priced, the server reads the deposit from the ledger and accepts it only if the code hash is the one
above, the recipient is ours, the token is one we take, the waiting period is ours, it is not closing, and it holds enough for
the first minute. [`packages/ledger/src/deposit.ts`](../packages/ledger/src/deposit.ts) does the reading.

## The signed total, for a channel

[`packages/meter/src/totals.ts`](../packages/meter/src/totals.ts) builds the exact bytes the contract checks: the
XDR of a map with four entries.

```
amount    i128     the running total, in the token's smallest unit
channel   address  the deposit contract
domain    symbol   "chancmmt"
network   bytes    SHA-256 of the network passphrase
```

It is 192 bytes. The contract offers the same bytes through `prepare_commitment`; building them in the browser means
nothing is asked of the network while a call is going. A signature is good for one amount, one deposit and one network,
which the tests check one by one.

## The meter

Amounts are whole integers in the token's seven-decimal unit, which USDC and XLM share. Nothing near money is a
floating-point number.

- Rate per second = price per minute ÷ 60, rounded up. In USDC, $0.03 a minute is 300,000 units, so a second costs
  5,000 units. In XLM the dollar price is first converted at the feed's price.
- Total for second `n` = amount collected before this call + rate × `n`.

The browser side ([`Payer`](../packages/meter/src/payer.ts)) signs one total per second and stays five seconds ahead
of the seconds talked. The server side ([`Meter`](../packages/meter/src/meter.ts)) accepts a total only if it is the
next second, the right amount, inside the deposit, inside the call's time limit, and signed by the deposit's key.

Two rules hold at every moment, and a test runs random sequences of signed totals, delays, repeats and drops against
them:

1. **Seconds talked never pass seconds paid.** `cutOffAt` gives the moment the line must drop if no further total
   arrives. The server hangs up both sides at that moment.
2. **The charge is always rate × seconds talked.** Seconds talked run from the far phone answering to the call
   ending, rounded up to a whole second. The server collects the total signed for exactly that second, and throws the
   later ones away.

A second call on the same deposit starts from the amount already collected, so one deposit pays for many calls.

## One call, step by step

1. The browser asks for a price. The server reads the number with a phone-number library, applies the limits, reads
   the XLM price from Reflector's feed on Stellar if the deposit is in XLM, and answers with a quote: rate per second, longest call, and the
   amount already collected. A quote lasts 60 seconds and works once.
2. The browser opens the meter connection and sends signed totals for seconds 1 to 5.
3. The server gives the browser a short-lived phone login. The browser starts the call. The phone company holds it and
   tells our server with a signed message.
4. The server checks that the held call belongs to a paid quote, and for a deposit in our own contract that its money is set aside. If so, it tells the phone company to connect it
   to the number, with a hard time limit. If it does not, it hangs up.
5. When the far phone answers, the clock starts. Each second the browser signs one more total.
6. The call ends when someone hangs up, the paid seconds run out, the deposit runs out, the time limit is reached, or
   the deposit starts closing.
7. The server sends one transaction for the exact second, `collect` or `settle`, and writes the bill.

For the echo line, steps 3 and 4 happen inside the browser and no phone network is used: the page plays a pip each
second and the caller's own voice back after half a second. Everything else is the same code.

## Dollars

USDC on Stellar is an ordinary Stellar asset with a token contract in front of it, so a contract holds it
the same way it holds XLM. Two things differ:

- An ordinary account must open a balance for USDC before it can hold any. Our collecting account does this on
  start-up, or a dollar bill could never be collected. A fingerprint account is a contract and needs no such step.
- New visitors need test dollars. On start-up [`apps/server/src/dollars.ts`](../apps/server/src/dollars.ts) buys
  Circle's test USDC with test XLM on the test network's own market, and buys more when the stock runs low. If the
  market has none, the service says so in its log and offers deposits in XLM only.

The bill check does not take the bill's word for the currency. Horizon names the asset of each transfer, and a bill
that says USDC passes only if USDC is what left the deposit.

## Accounts and fees

[`apps/web/src/lib/account.ts`](../apps/web/src/lib/account.ts) uses Smart Account Kit to make a smart account whose
signer is a passkey. The account code hash is `c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1`.
A passkey is tied to the site's name, so an account made on one address exists only there.

The caller signs authorization entries. Our server wraps them in a transaction it pays for.
[`apps/server/src/fees.ts`](../apps/server/src/fees.ts) reads each request and pays only for:

- making an account from the known account code,
- opening a deposit from the known deposit code, paying our address, with our waiting period, within the deposit cap,
- `top_up` on a deposit the server has already accepted, as long as no more than $5 is in it afterwards,
- `close_start` and `refund` on such a deposit,
- sending a caller's own money on from their account to any Stellar address,
- putting money behind a line, at our price, for our address, within the same $5,
- `fund` on a caller's own deposit, within the same $5,
- `stop` and `withdraw` on a line or a deposit the server knows.

Each request is simulated first and has a fee ceiling.

A deposit's address is known before it is sent for, because Stellar works it out from the request. The page writes the address and the
new signing key down first, so if the answer is lost, or the page is closed, it finds the deposit on the ledger and carries on.
A browser that has forgotten everything needs only the passkey: the Money page lists what that account put in, and gets it back.

## Leaving without us

A smart account is a contract, so it cannot be the source of a transaction or pay a fee. To leave with our server
gone, the page makes a throwaway account, asks the test network's faucet to fund it, and uses it as the source of
`stop` for dollars, or `close_start` and later `refund` for XLM, each authorized by the caller's passkey. On the main network any funded account can
play that part. The **Switch Tolvo off** button first makes our server refuse that deposit for good, so what
follows is the real thing, and the recorded run shows that our fee account is in neither transaction.

If a caller starts leaving during a call, the server sees the deposit closing, ends the call and collects the seconds
used inside the waiting period.

## Checking a bill

[`packages/ledger/src/check.ts`](../packages/ledger/src/check.ts) runs the same in a browser and in Node. `checkBill`
gathers facts from a Soroban RPC node and from Horizon; `judgeBill` is a pure function over those facts, which is what
the tests exercise.

RPC nodes keep about a week of transactions. So the check does not depend on the node remembering: the deposit's own
state shows the amount collected, and Horizon's operation record for the transaction shows the transfer from the
deposit to the recipient and its amount. If neither source can be reached, the check answers "unknown" for that line
instead of "yes".

## When a company pays

[`contracts/collect`](../contracts/collect/src/lib.rs) is a Soroban contract of our own. It has no owner and no admin key, and
its code can't be changed after it is deployed.

| Step | Who approves it | What happens |
|---|---|---|
| `open` | the sponsor | Money moves into the contract. Price per second, collector, line and pass key are fixed. |
| a pass | nobody on the network | The pool's key signs the pass's public key, its total seconds and its end time. |
| `start` | the collector | Checks the pass, then moves price × seconds from free to held. The phone is dialled only after this succeeds. |
| each second | the pass's key | Signs the pass, the call's number and the seconds so far. Nothing goes to the network. |
| `collect` | the collector | Pays price × seconds if they were signed, held, passed on the ledger's clock, and passed before any stop. The rest is free again. |
| `release` | the collector at once, anyone after the grace time | Frees a call that costs nothing. |
| `stop` | the sponsor | Final. Returns all free money in the same transaction. |
| `give_back` | anyone | Sends a stopped pool's remaining free money to its sponsor, the only place it can go. |

The clock works because `start` lands before the phone rings and `collect` after the call ends, so an honest call always
fits between them. Both signed messages name the network, the contract and the pool, so neither works anywhere else.
[`contracts/collect/messages.txt`](../contracts/collect/messages.txt) holds both as bytes, and the Rust and TypeScript tests
each compare their own against it.

During a call the server reads the pool every two seconds. When it sees a stop it hangs up, collects no second past the
stop, and sends the rest home. An invitation link keeps the pass after the `#`, which browsers never send to a server.

Pools are numbered in order, and a transaction names the records it will touch before it runs. Two `open`s in the same few
seconds therefore expect the same number, and the second one fails with nothing moved. `againIfBeaten` in
[`chain.ts`](../apps/server/src/chain.ts) sends it again after a random wait.

A pool's record is paid up for thirty days whenever it is used. If it ever runs out, Stellar archives it and
restores it unchanged for the next transaction that needs it.

## One call, two payers

A company can choose to pay for only the start of each call: the first 30 seconds, one minute or ten minutes. That is simply how many seconds the
pass is signed for. A caller with a deposit of their own can carry on after that, in the same call. For dollars, our contract pays for both
parts: first from the company's pool, then from the caller's own.

1. During the free part the caller presses **Carry on with my own money after**, or agreed to it before the call. Nothing of theirs is
   used without that.
2. The server reads the deposit and answers with a price. The browser agrees by signing the first five seconds on its own deposit, while
   the company still pays. Only that signature reserves the deposit, so naming somebody else's does nothing. For dollars, the most the caller's
   part could cost is set aside there and then. With fewer than ten free seconds left there is no time for that, and the caller is told so.
3. When the last free second is used up, the first bill closes at that moment and the second opens at the same moment. The phone company is
   told nothing: to it, this is one call.
4. Each part is collected in its own transaction, from its own payer.

If the caller changes their mind, has too little in the deposit or stops paying, the line drops when the paid seconds end, as in any other
call. If they hang up during the free part, whatever was set aside is free again
and they are billed nothing. If it could not be set aside, the page says so and the free part runs to its end.

The caller's bill holds both parts, and the check covers both contracts and both signatures. The phone company's seconds are compared with the two
parts added together, so a second billed twice or left out would show. The company's own copy says how long the caller went on, and
nothing about whose money that was. The code is `carryOn` and `#goOn` in [`desk.ts`](../apps/server/src/desk.ts) and `checkCall` in
[`check.ts`](../packages/collect/src/check.ts); the tests are at the end of [`collect.test.ts`](../apps/server/test/collect.test.ts).

## The phone company

[`apps/server/src/phone/phone.ts`](../apps/server/src/phone/phone.ts) is a small interface with two versions: the
echo line and Telnyx. For Telnyx, browser calls arrive on a connection that parks every call. Parked calls go nowhere
until our server transfers them, so a stolen phone login cannot ring anyone. Webhooks are accepted only with a valid
ed25519 signature and a timestamp inside five minutes. The phone company's own record of seconds, billed seconds and
cost is stored beside ours and printed on the bill.

The `call.cost` webhook for the phone's side is kept byte for byte with its timestamp and signature, and goes out with the bill.
[`carrier.ts`](../packages/ledger/src/carrier.ts) checks it in the browser: Telnyx's key is written in the code, `client_state`
must name this bill, and our seconds must fit in the minutes charged. A signed body can't have a part removed, so a
webhook with a phone number anywhere in it is never kept (`#namesNobody` in `telnyx.ts`); in practice that means only `call.cost` is.

A hang-up that Telnyx doesn't confirm is tried again, and the names of both sides of a call are written down, so a restart in the
middle of one ends it too. Telnyx also has the call's time limit from the start and would end it without us.

If the browser's connection drops during a call, it opens another and sends its last signed seconds again. The call goes on if
its paid seconds have not run out. Only the browser that made the call can do this: it holds a key we gave it when the phone was answered.

## Countries and the price

We ring five countries at one price: the US, Canada, Australia, New Zealand and Germany. [`numbers.ts`](../apps/server/src/numbers.ts) holds the price and
what a started minute costs us in each. It is the only place either is written, and three things read it:

- a number in any other country is refused with `COUNTRY_CLOSED` before a price is given,
- the daily budget counts every call at its own country's cost, by the started minute, as the phone company does,
- a test fails if a country costs as much as we charge.

The phone company has a list of allowed countries as well, which `scripts/telnyx-setup.ts` sets from `COUNTRIES`. So a new country needs both, and
one real call to show that it connects. A company can still add only a US or Canadian number of its own, because reading out the code has been tested only there.

**When the price changes.** A pool on Stellar keeps the price it was opened at. A caller's deposit or a company's line opened at our first price is honoured
at that price. Our own free lines are different: when their price is more than a tenth away from today's, `stock` in
[`collect.ts`](../apps/server/src/collect.ts) stops the pool, which returns its money in the same transaction, and opens a new one. It waits if a call is going on.
This also covers a move in the price of XLM on the real-money site.

## Limits that protect other people

[`limits.ts`](../apps/server/src/limits.ts) checks every real call twice, when we give the price and again when the call begins.

Numbers are never stored. A keyed HMAC of the number, called a mark, is kept instead and is enough to enforce:

- at most four calls a day to one number, from everyone together,
- two minutes between calls to one number,
- a never-call list anyone can add their own number to,
- a code read out on the phone before a company can add it as its own line, at most twice a day on one phone,
- where the phone company caps calls per hour, the same cap at our end, and four real calls an hour per visitor,
- three typed-number calls a day per visitor (ten where the caller pays with real money), and a share of the daily budget that typed numbers cannot exceed.

The status page shows the limits in force, from the same settings that enforce them.

Lines in the directory are published company lines and are not held to the per-number limits. They cannot be put on
the never-call list by a stranger.

## Codes

Every refusal and every ending has a code and one plain sentence, in
[`apps/server/src/codes.ts`](../apps/server/src/codes.ts). The bill shows the sentence.
