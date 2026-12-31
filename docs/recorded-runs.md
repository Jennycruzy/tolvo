# Recorded runs on the test network

The calls paid with real money are in the [README](../README.md#five-calls-paid-with-real-money-on-stellars-main-network). These are from the free site. `npm run verify` looks up every
transaction here again on public Stellar servers. They were made at $0.02 a minute, our price until 30 December 2026.

## A real phone call, paid from our own contract

A Chrome visit to the free site put two test dollars into our own contract and rang the US government's time line. The most the call could cost was
set aside before the phone rang. The browser stopped paying and the real phone line dropped 4.2 seconds later. We billed 25 seconds, the phone company
recorded 25, and one transaction collected 0.008335 USDC. With our service switched off, the rest was back in the visitor's account 9 seconds
after they asked for it, in one step.

| Account made | Deposit opened | Set aside before ringing | Call collected | Rest returned |
|---|---|---|---|---|
| [`8c910566…6f90b3`](https://stellar.expert/explorer/testnet/tx/8c910566354ab43541367a2e3da52a6294c5b20e29fea785e1958f8ef46f90b3) | [`9b7d7903…2b5dcb`](https://stellar.expert/explorer/testnet/tx/9b7d79037f141971e6d9e6064ed61710b2405ebb17e1b8369ed5f2406e2b5dcb) | [`d805520d…779200`](https://stellar.expert/explorer/testnet/tx/d805520d4b8a41c762f2c97dedeb051e17c8a54fb915c97567cc8e086e779200) | [`82ed5ed2…ef315c`](https://stellar.expert/explorer/testnet/tx/82ed5ed2a70d8e1949d537cc41d50caef394ec31f3926f77555cdf2154ef315c) | [`a215ff2e…4cd317`](https://stellar.expert/explorer/testnet/tx/a215ff2e42f4018f78657dcdd3ff0b39b36bb418e81d2831dbeb2fee674cd317) |

The dollar runs below were made earlier, when dollars were held in the one-way channel that XLM still uses. Those deposits still work.

## A real phone call, paid in test dollars

A Chrome visit to the free site rang the US government's time line in Colorado. The browser stopped paying and the real
phone line dropped 4.7 seconds later. We billed 14 seconds, the phone company recorded 14, and one Stellar
transaction collected 0.0046676 USDC. Then the visitor took the rest back with our service switched off.

| Account made | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|
| [`58264e0a…283eab`](https://stellar.expert/explorer/testnet/tx/58264e0a432dc0c28868aafc8c610d5cd87d67959d5a317aa6feed3865283eab) | [`45b19d5a…b76a2d`](https://stellar.expert/explorer/testnet/tx/45b19d5a3d7e104a668a8259c43537a3b23b876cbef2762f6d9c8ff39ab76a2d) | [`98c7aa98…29715e`](https://stellar.expert/explorer/testnet/tx/98c7aa984c6da9dc4fbbb99c94f4a9b75c891dc9c07bc12c773f9a197229715e) | [`e6cc08af…db893f`](https://stellar.expert/explorer/testnet/tx/e6cc08af78f22ba63bdc10bff440bb5c3248205f813ae33c94f4df7d60db893f) | [`65bc5d00…44f2fe`](https://stellar.expert/explorer/testnet/tx/65bc5d009ea1c0d91fb43810353b9df8644bfe8397716f9249f370ff6944f2fe) |

![The bill for a call to a real phone line, with seven checks, each answered Yes](img/real-call-bill.png)

## A call to a real company line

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

## A 41-minute call, paid second by second

A Chrome visit to our own copy of the service kept the echo line open for 2,465 seconds, as long as a bad wait on hold. The browser
signed every second, and one transaction collected 0.821831 USDC. Our copy ran with `ECHO_SECONDS=2700`; the live sites end an echo call after three minutes.

| Account made | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|
| [`326d2782…2998e8`](https://stellar.expert/explorer/testnet/tx/326d2782810891ac332f059a89c93b915e57e939c9dac0b0519f237a9d2998e8) | [`da98a3f5…0970ac`](https://stellar.expert/explorer/testnet/tx/da98a3f59833b27f69d4a23852fa1e217f2f843a6e1f7c79474cb6f1160970ac) | [`f8311210…ebaa9d`](https://stellar.expert/explorer/testnet/tx/f831121080fcdf723302efb1b9bf486a4016c525cfb11978a98c6205f2ebaa9d) | [`5cf2d5ba…3d0adc`](https://stellar.expert/explorer/testnet/tx/5cf2d5babdd6bfd6d06028b906e85e0dc16e20a73041e93b54cca0faa73d0adc) | [`59b0a3c6…fef88b`](https://stellar.expert/explorer/testnet/tx/59b0a3c653e4dc0e26ebf7d49a968686f2f4d174474b681ab3e53f315efef88b) |

## Paid from another chain

This caller had no money on Stellar. They paid 2 USDC on Arc, and 12 seconds later it was in their account on Stellar, paying
for a call by the second. They needed no XLM and paid no transfer fee. This run rang the echo line.

| Paid on Arc | Arrived on Stellar | Deposit opened | Call collected | Asked for the rest | Rest returned |
|---|---|---|---|---|---|
| [`0x0dac9603…9bb9c4`](https://explorer.testnet.arc.io/tx/0x0dac9603908163e00979a61b3487bdd045ffa2d4cdc23ac74eeff479629bb9c4) | [`de4cc6a1…785fd7`](https://stellar.expert/explorer/testnet/tx/de4cc6a12c9bd84b89c46911c4d9140952b9d5d85a1d54f4752d25e04f785fd7) | [`40c5317a…021128`](https://stellar.expert/explorer/testnet/tx/40c5317a61ea6cd1f2f90d5354a16e309840d4ed5baa5a0c43bf979d36021128) | [`ba787c0b…b513e5`](https://stellar.expert/explorer/testnet/tx/ba787c0b45024ca5ca6108acce3ff3a957fd84182a197928c6fe983896b513e5) | [`68c626b0…a7f974`](https://stellar.expert/explorer/testnet/tx/68c626b06000a946daecd021bb24d284d642e2d91e0b6c02f9eadfce28a7f974) | [`3328456c…494bea`](https://stellar.expert/explorer/testnet/tx/3328456cf778bbfd620ebdc7241343f5b0e5b1ad30d45d6537fc074857494bea) |

## The whole loop, in dollars and in XLM

Four more runs, on the echo line, are recorded in [`evidence/testnet.json`](../evidence/testnet.json): two made by real Chrome visits to the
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

## One call, two payers

A Chrome visit to the free site opened a deposit and rang the US time line with the first 30 seconds free. Our contract paid for 30 seconds
([`a5d7d3c1…18b20c`](https://stellar.expert/explorer/testnet/tx/a5d7d3c1a1b9c8d97cee109b26e209a2fbfe20b6af29574bad782896d918b20c)) and the caller's deposit for the next 13 ([`9a2c76ab…3e061e`](https://stellar.expert/explorer/testnet/tx/9a2c76ab1549236ec3288a5f2fecfd6faeeb70a5b03ac9c45093a18a673e061e)). The phone company recorded one call of 43 seconds and signed its charge.
The same on the main network is in the [README](../README.md#five-calls-paid-with-real-money-on-stellars-main-network).

## Every real phone call

[`evidence/calls.json`](../evidence/calls.json) holds all 78 real phone calls that both sites had settled by 18:00 on 31 December 2026 (UTC): the bill, the
transaction that collected it, and the seconds the phone company recorded for the same call. `npm run verify:calls` looks each one up on Stellar and
counts them: 76 match to the second and two are a second apart. The phone company's own signed charge is there for 56 of them. For a call to a company, the bill's number
and signed charge are left out, because they would show whom somebody rang.

## The first calls to Australia, New Zealand and Germany

Three Chrome visits to the free site on 30 December, at $0.03 a minute, each paid for by our own contract. We made these calls ourselves, so their bills are complete:

| | We billed | The phone company counted | What it cost us | Collected |
|---|---|---|---|---|
| Australia, CommBank | 65 s | 65 s | $0.0366 | [`a6684f3b…15b718`](https://stellar.expert/explorer/testnet/tx/a6684f3b75ad922c6f6ea0c80b32eaf68e65f8f6eeadd91d2a2ef4d24015b718) |
| New Zealand, ANZ | 13 s | 13 s | $0.0224 | [`6379d6a5…c78e65`](https://stellar.expert/explorer/testnet/tx/6379d6a52213c2d104d704318cfe27cee9f38e540756c8c066754d42bac78e65) |
| Germany, Deutsche Bank | 13 s | 13 s | $0.0257 | [`d6b6ea3b…68316b`](https://stellar.expert/explorer/testnet/tx/d6b6ea3b48300ee9245affc67b97970d22d3f2847843cca9d8885bf34768316b) |

These are where the costs in the [README](../README.md#what-a-call-costs-us) come from. The 65-second call was charged as two started minutes.

## Collect calls

Four recorded calls on the free site, which `npm run verify` checks again:

| | Set aside before ringing | Stopped | Collected | Measured |
|---|---|---|---|---|
| A caller with no account rings a real phone, the US time line, free | [`b4215812…`](https://stellar.expert/explorer/testnet/tx/b4215812ee4bed68c76f2f210c399cd159660606729965266aec7a3892a2bcdd) | | [`19ea8b8a…`](https://stellar.expert/explorer/testnet/tx/19ea8b8a0264f71a58461023bc6ce96e4de987fef4464d317fa53e0eff5bf15b) | Answered 13 s after the first press |
| A company stops its line during a call | [`2bc9bbe4…`](https://stellar.expert/explorer/testnet/tx/2bc9bbe4b8d1628d7612dddc65fa631bc207fc4deae704358d3f6f2c32c6e8f5) | [`8ff842ba…`](https://stellar.expert/explorer/testnet/tx/8ff842ba3aca872aad59f594142a39975db779a3479a8a224b37a75b96a92b75) | [`0130670d…`](https://stellar.expert/explorer/testnet/tx/0130670d37ca08b4a04546204562ed3b717b83fb4a3d21299b9295625c23df74) | The caller's line dropped 5.9 s after the stop was pressed |
| The time line again, with the phone company's signature on the bill | [`9822742e…`](https://stellar.expert/explorer/testnet/tx/9822742e64e57ee293c52d4e2ce4106a5c1c92c866dc401ce9e8788230d49105) | | [`276fe488…`](https://stellar.expert/explorer/testnet/tx/276fe488c3007c0a3f313c68f2e4d8049e0f0b6e550176001493956e5cccf2eb) | 13 seconds by our count and by theirs, eight checks answered Yes |
| A company stops its line again | [`d46fa188…`](https://stellar.expert/explorer/testnet/tx/d46fa1888c053adc9f4d91ad289f24640707b64fb43df2e67813eaffcc448eab) | [`37271ce4…`](https://stellar.expert/explorer/testnet/tx/37271ce463bd28592885bc9e077249d9e6d8f0124a52273fa1de372f4476df04) | [`e59477c5…`](https://stellar.expert/explorer/testnet/tx/e59477c5e30ec0ebe1bccbe7eb748baab0372d246710d63105c6f69fb1abc972) | Dropped 6.0 s after the stop |

