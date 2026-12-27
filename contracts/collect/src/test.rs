extern crate std;

use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, AuthorizedFunction, EnvTestConfig, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    Address, BytesN, Env, String,
};
use std::vec::Vec;

use super::*;

const PRICE: i128 = 3_334;
const PUT_IN: i128 = 20_000_000;
const NOON: u64 = 1_800_000_000;

struct Caller {
    key: SigningKey,
    pass: BytesN<32>,
    seconds: u32,
    expires: u64,
    invitation: BytesN<64>,
}

struct World {
    env: Env,
    line: CollectClient<'static>,
    token: TokenClient<'static>,
    sponsor: Address,
    collector: Address,
    pool_key: SigningKey,
    pool: u32,
}

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn public(env: &Env, key: &SigningKey) -> BytesN<32> {
    BytesN::from_array(env, &key.verifying_key().to_bytes())
}

fn sign(env: &Env, key: &SigningKey, message: &Bytes) -> BytesN<64> {
    let bytes: Vec<u8> = message.iter().collect();
    BytesN::from_array(env, &key.sign(&bytes).to_bytes())
}

impl World {
    fn new() -> World {
        let env = Env::new_with_config(EnvTestConfig {
            // One file per world would be tens of thousands of files.
            capture_snapshot_at_drop: false,
        });
        env.mock_all_auths();
        env.ledger().set_timestamp(NOON);
        let line = CollectClient::new(&env, &env.register(Collect, ()));
        let issuer = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let token = TokenClient::new(&env, &issuer.address());
        let sponsor = Address::generate(&env);
        let collector = Address::generate(&env);
        StellarAssetClient::new(&env, &token.address).mint(&sponsor, &(PUT_IN * 10));
        let pool_key = key(1);
        let pool = line.open(
            &sponsor,
            &token.address,
            &collector,
            &public(&env, &pool_key),
            &String::from_str(&env, "echo"),
            &PRICE,
            &PUT_IN,
        );
        World {
            env,
            line,
            token,
            sponsor,
            collector,
            pool_key,
            pool,
        }
    }

    fn invite(&self, seed: u8, seconds: u32) -> Caller {
        let key = key(seed);
        let pass = public(&self.env, &key);
        let expires = NOON + 86_400;
        let message = self
            .line
            .pass_message(&self.pool, &pass, &seconds, &expires);
        let invitation = sign(&self.env, &self.pool_key, &message);
        Caller {
            key,
            pass,
            seconds,
            expires,
            invitation,
        }
    }

    fn start(&self, caller: &Caller, seconds: u32) -> Result<u32, Error> {
        flat(self.line.try_start(
            &self.pool,
            &caller.pass,
            &caller.seconds,
            &caller.expires,
            &caller.invitation,
            &seconds,
        ))
    }

    fn talked(&self, caller: &Caller, call: u32, seconds: u32) -> BytesN<64> {
        let message = self
            .line
            .talked_message(&self.pool, &caller.pass, &call, &seconds);
        sign(&self.env, &caller.key, &message)
    }

    fn collect(&self, caller: &Caller, call: u32, seconds: u32) -> Result<i128, Error> {
        let signature = self.talked(caller, call, seconds);
        flat(
            self.line
                .try_collect(&self.pool, &caller.pass, &seconds, &signature),
        )
    }

    fn wait(&self, seconds: u64) {
        self.env
            .ledger()
            .with_mut(|ledger| ledger.timestamp += seconds);
    }

    fn state(&self) -> Pool {
        self.line.pool(&self.pool)
    }

    fn in_contract(&self) -> i128 {
        self.token.balance(&self.line.address)
    }
}

/// The contract's own refusals as they are. Anything else is a bug in a test, except a bad signature.
fn flat<T, C: core::fmt::Debug>(
    result: Result<Result<T, C>, Result<Error, soroban_sdk::InvokeError>>,
) -> Result<T, Error> {
    match result {
        Ok(value) => Ok(value.unwrap()),
        Err(Ok(error)) => Err(error),
        Err(Err(other)) => panic!("the host refused: {other:?}"),
    }
}

#[test]
fn a_call_costs_its_seconds_and_the_rest_is_free_again() {
    let w = World::new();
    let caller = w.invite(2, 90);
    assert_eq!(w.start(&caller, 60), Ok(1));
    assert_eq!(
        (w.state().free, w.state().held),
        (PUT_IN - 60 * PRICE, 60 * PRICE)
    );
    w.wait(30);
    assert_eq!(w.collect(&caller, 1, 25), Ok(25 * PRICE));
    let after = w.state();
    assert_eq!(
        (after.free, after.held, after.paid),
        (PUT_IN - 25 * PRICE, 0, 25 * PRICE)
    );
    assert_eq!(w.token.balance(&w.collector), 25 * PRICE);
    assert_eq!(
        w.line.pass(&w.pool, &caller.pass),
        Pass {
            calls: 1,
            used: 25,
            started_at: None,
            set_aside: 0
        }
    );
}

#[test]
fn a_call_can_never_cost_more_than_the_clock_allows() {
    let w = World::new();
    let caller = w.invite(2, 90);
    w.start(&caller, 60).unwrap();
    w.wait(24);
    assert_eq!(w.collect(&caller, 1, 25), Err(Error::AheadOfClock));
    w.wait(1);
    assert_eq!(w.collect(&caller, 1, 25), Ok(25 * PRICE));
}

#[test]
fn a_call_can_never_cost_more_than_was_set_aside() {
    let w = World::new();
    let caller = w.invite(2, 90);
    w.start(&caller, 20).unwrap();
    w.wait(100);
    assert_eq!(w.collect(&caller, 1, 21), Err(Error::MoreThanSetAside));
    assert_eq!(w.collect(&caller, 1, 0), Err(Error::BadSeconds));
    assert_eq!(w.collect(&caller, 1, 20), Ok(20 * PRICE));
}

#[test]
fn stopping_returns_free_money_at_once_and_no_later_second_is_paid() {
    let w = World::new();
    let caller = w.invite(2, 90);
    let before = w.token.balance(&w.sponsor);
    w.start(&caller, 60).unwrap();
    w.wait(10);
    assert_eq!(w.line.stop(&w.pool), PUT_IN - 60 * PRICE);
    assert_eq!(w.token.balance(&w.sponsor), before + PUT_IN - 60 * PRICE);
    w.wait(20);
    assert_eq!(w.collect(&caller, 1, 11), Err(Error::AfterStop));
    assert_eq!(w.collect(&caller, 1, 10), Ok(10 * PRICE));
    // Anyone may send the leftover home, and it reaches the sponsor.
    assert_eq!(w.line.give_back(&w.pool), 50 * PRICE);
    assert_eq!(w.token.balance(&w.sponsor), before + PUT_IN - 10 * PRICE);
    assert_eq!(w.in_contract(), 0);
    assert_eq!(w.start(&caller, 10), Err(Error::Stopped));
    assert_eq!(flat(w.line.try_stop(&w.pool)), Err(Error::Stopped));
    assert_eq!(
        flat(w.line.try_fund(&w.pool, &w.sponsor, &1)),
        Err(Error::Stopped)
    );
}

#[test]
fn money_goes_back_uninvited_only_from_a_stopped_line() {
    let w = World::new();
    assert_eq!(flat(w.line.try_give_back(&w.pool)), Err(Error::NotStopped));
}

#[test]
fn a_silent_phone_service_cannot_keep_the_money() {
    let w = World::new();
    let caller = w.invite(2, 90);
    let stranger = Address::generate(&w.env);
    let before = w.token.balance(&w.sponsor);
    w.start(&caller, 60).unwrap();
    w.wait(5);
    w.line.stop(&w.pool);
    w.wait(GRACE_SECONDS - 1);
    assert_eq!(
        flat(w.line.try_release(&w.pool, &caller.pass, &stranger)),
        Err(Error::TooEarly)
    );
    w.wait(1);
    w.line.release(&w.pool, &caller.pass, &stranger);
    w.line.give_back(&w.pool);
    assert_eq!(w.token.balance(&w.sponsor), before + PUT_IN);
}

#[test]
fn an_unanswered_call_costs_nothing_and_is_released_at_once() {
    let w = World::new();
    let caller = w.invite(2, 90);
    w.start(&caller, 60).unwrap();
    w.line.release(&w.pool, &caller.pass, &w.collector);
    assert_eq!((w.state().free, w.state().held), (PUT_IN, 0));
    assert_eq!(
        flat(w.line.try_release(&w.pool, &caller.pass, &w.collector)),
        Err(Error::NotCalling)
    );
    assert_eq!(
        w.start(&caller, 90),
        Ok(2),
        "seconds not talked are not used up"
    );
}

#[test]
fn a_forgotten_call_does_not_lock_the_pass() {
    let w = World::new();
    let caller = w.invite(2, 90);
    w.start(&caller, 60).unwrap();
    assert_eq!(w.start(&caller, 30), Err(Error::AlreadyCalling));
    w.wait(60 + GRACE_SECONDS);
    assert_eq!(w.start(&caller, 30), Ok(2));
    assert_eq!(w.state().held, 30 * PRICE);
}

#[test]
fn a_pass_pays_for_its_own_seconds_and_no_more() {
    let w = World::new();
    let caller = w.invite(2, 50);
    assert_eq!(w.start(&caller, 51), Err(Error::PassUsedUp));
    w.start(&caller, 50).unwrap();
    w.wait(40);
    w.collect(&caller, 1, 30).unwrap();
    assert_eq!(w.start(&caller, 21), Err(Error::PassUsedUp));
    assert_eq!(w.start(&caller, 20), Ok(2));
}

#[test]
fn a_pass_expires() {
    let w = World::new();
    let caller = w.invite(2, 50);
    w.wait(86_400);
    assert_eq!(w.start(&caller, 10), Err(Error::PassExpired));
}

#[test]
fn calls_cannot_promise_more_than_the_pool_holds() {
    let w = World::new();
    let (one, two) = (w.invite(2, 3_600), w.invite(3, 3_600));
    w.start(&one, 3_600).unwrap();
    let left = (w.state().free / PRICE) as u32;
    assert_eq!(w.start(&two, left + 1), Err(Error::NotEnoughMoney));
    assert_eq!(w.start(&two, left), Ok(1));
    let free = w.state().free;
    assert_eq!(
        flat(w.line.try_withdraw(&w.pool, &(free + 1))),
        Err(Error::NotEnoughMoney)
    );
}

#[test]
fn the_length_of_a_call_has_limits() {
    let w = World::new();
    let caller = w.invite(2, u32::MAX);
    assert_eq!(w.start(&caller, 0), Err(Error::BadSeconds));
    assert_eq!(w.start(&caller, LONGEST_CALL + 1), Err(Error::BadSeconds));
}

#[test]
fn the_sponsor_can_take_some_back_while_the_line_is_open() {
    let w = World::new();
    let before = w.token.balance(&w.sponsor);
    w.line.withdraw(&w.pool, &5_000_000);
    assert_eq!(w.token.balance(&w.sponsor), before + 5_000_000);
    assert_eq!(
        flat(w.line.try_withdraw(&w.pool, &0)),
        Err(Error::BadAmount)
    );
    w.line.fund(&w.pool, &w.sponsor, &1_000);
    assert_eq!(w.state().free, PUT_IN - 5_000_000 + 1_000);
}

#[test]
fn a_pool_needs_money_and_a_price() {
    let w = World::new();
    let open = |price: i128, amount: i128| {
        flat(w.line.try_open(
            &w.sponsor,
            &w.token.address,
            &w.collector,
            &public(&w.env, &w.pool_key),
            &String::from_str(&w.env, "echo"),
            &price,
            &amount,
        ))
    };
    assert_eq!(open(0, 1), Err(Error::BadPrice));
    assert_eq!(open(1, 0), Err(Error::BadAmount));
    assert_eq!(open(1, 1), Ok(2));
    assert_eq!(flat(w.line.try_pool(&9)), Err(Error::NoSuchPool));
}

/// A wrong signature ends the whole transaction, so nothing is set aside or paid.
mod signatures {
    use super::*;

    fn refuses_start(w: &World, caller: &Caller) -> bool {
        let tried = w.line.try_start(
            &w.pool,
            &caller.pass,
            &caller.seconds,
            &caller.expires,
            &caller.invitation,
            &10,
        );
        matches!(tried, Err(Err(_))) && w.state().held == 0
    }

    #[test]
    fn a_pass_nobody_signed_is_refused() {
        let w = World::new();
        let mut caller = w.invite(2, 90);
        let message = w
            .line
            .pass_message(&w.pool, &caller.pass, &caller.seconds, &caller.expires);
        caller.invitation = sign(&w.env, &key(9), &message);
        assert!(refuses_start(&w, &caller));
    }

    #[test]
    fn a_pass_cannot_be_stretched() {
        let w = World::new();
        let mut longer = w.invite(2, 90);
        longer.seconds = 900;
        assert!(refuses_start(&w, &longer));
        let mut later = w.invite(2, 90);
        later.expires += 1;
        assert!(refuses_start(&w, &later));
    }

    #[test]
    fn a_pass_works_on_its_own_pool_and_contract_only() {
        let w = World::new();
        let mut caller = w.invite(2, 90);
        let message = w
            .line
            .pass_message(&7, &caller.pass, &caller.seconds, &caller.expires);
        caller.invitation = sign(&w.env, &w.pool_key, &message);
        assert!(refuses_start(&w, &caller));

        let twin = CollectClient::new(&w.env, &w.env.register(Collect, ()));
        let message = twin.pass_message(&w.pool, &caller.pass, &caller.seconds, &caller.expires);
        caller.invitation = sign(&w.env, &w.pool_key, &message);
        assert!(refuses_start(&w, &caller));
    }

    #[test]
    fn a_pass_from_another_network_is_refused() {
        let w = World::new();
        let caller = w.invite(2, 90);
        w.env.ledger().set_network_id([7; 32]);
        assert!(refuses_start(&w, &caller));
    }

    #[test]
    fn only_the_callers_own_seconds_for_this_call_are_paid() {
        let w = World::new();
        let caller = w.invite(2, 90);
        w.start(&caller, 30).unwrap();
        w.wait(40);
        w.collect(&caller, 1, 10).unwrap();
        w.start(&caller, 30).unwrap();
        w.wait(40);
        let refused = |seconds: u32, signature: &BytesN<64>| {
            matches!(
                w.line
                    .try_collect(&w.pool, &caller.pass, &seconds, signature),
                Err(Err(_))
            )
        };
        assert!(
            refused(10, &w.talked(&caller, 1, 10)),
            "a signature from the call before"
        );
        assert!(
            refused(11, &w.talked(&caller, 2, 10)),
            "more seconds than were signed"
        );
        let other = w.invite(3, 90);
        let forged = sign(
            &w.env,
            &other.key,
            &w.line.talked_message(&w.pool, &caller.pass, &2, &10),
        );
        assert!(refused(10, &forged), "someone else's key");
        assert_eq!(w.state().paid, 10 * PRICE);
        assert_eq!(w.collect(&caller, 2, 10), Ok(10 * PRICE));
        assert_eq!(
            w.collect(&caller, 2, 10),
            Err(Error::NotCalling),
            "one call is paid once"
        );
    }
}

/// Who has to approve each step. Read from what the contract itself asked for.
#[test]
fn each_step_asks_the_right_party() {
    let w = World::new();
    let caller = w.invite(2, 90);
    let asked = |who: &Address, name: &str| {
        let auths = w.env.auths();
        assert_eq!(auths.len(), 1, "{name}: exactly one approval");
        assert_eq!(&auths[0].0, who, "{name}");
        match &auths[0].1.function {
            AuthorizedFunction::Contract((_, function, _)) => {
                assert_eq!(function, &Symbol::new(&w.env, name));
            }
            other => panic!("{other:?}"),
        }
    };
    w.start(&caller, 60).unwrap();
    asked(&w.collector, "start");
    w.wait(20);
    w.collect(&caller, 1, 10).unwrap();
    asked(&w.collector, "collect");
    w.line.withdraw(&w.pool, &5);
    asked(&w.sponsor, "withdraw");
    w.line.stop(&w.pool);
    asked(&w.sponsor, "stop");
    w.line.give_back(&w.pool);
    assert!(
        w.env.auths().is_empty(),
        "sending the rest home needs nobody"
    );
}

/// The browser and the server build these bytes themselves. packages/collect/test holds the same values.
#[test]
fn messages_have_the_bytes_the_app_signs() {
    let env = Env::default();
    env.ledger().set_network_id([5; 32]);
    let at = Address::from_str(
        &env,
        "CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6",
    );
    let line = CollectClient::new(&env, &env.register_at(&at, Collect, ()));
    let pass = BytesN::from_array(&env, &[6; 32]);
    let hex = |bytes: Bytes| {
        bytes
            .iter()
            .map(|byte| std::format!("{byte:02x}"))
            .collect::<std::string::String>()
    };
    let file = include_str!("../messages.txt");
    let mut lines = file.lines();
    assert_eq!(
        lines.next().unwrap(),
        hex(line.pass_message(&3, &pass, &90, &1_800_000_000))
    );
    assert_eq!(
        lines.next().unwrap(),
        hex(line.talked_message(&3, &pass, &2, &25))
    );
}

/// Thousands of random steps on one pool with five callers. Whatever happens, no money appears or is lost.
#[test]
fn money_always_adds_up() {
    for seed in 1..=12u64 {
        let w = World::new();
        w.env.cost_estimate().budget().reset_unlimited();
        let mut state = seed;
        let mut roll = |below: u64| {
            // splitmix64: small, repeatable, and good enough to wander.
            state = state.wrapping_add(0x9E37_79B9_7F4A_7C15);
            let mut z = state;
            z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
            z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
            (z ^ (z >> 31)) % below
        };
        let callers: Vec<Caller> = (0..5).map(|n| w.invite(20 + n, 2_000)).collect();
        let (mut put_in, mut taken) = (PUT_IN, 0i128);
        let mut paid_calls = 0;
        for _ in 0..300 {
            let caller = &callers[roll(5) as usize];
            let holder = w.line.pass(&w.pool, &caller.pass);
            match roll(40) {
                0..=11 => {
                    let _ = w.start(caller, 1 + roll(400) as u32);
                }
                12..=25 => {
                    if let Some(started_at) = holder.started_at {
                        let seconds = 1 + roll(u64::from(holder.set_aside) + 20) as u32;
                        let clock = w.env.ledger().timestamp() - started_at;
                        let until = w.state().stopped_at.map_or(u64::MAX, |at| at - started_at);
                        let allowed = u64::from(holder.set_aside).min(clock).min(until);
                        let got = w.collect(caller, holder.calls, seconds);
                        assert_eq!(got.is_ok(), u64::from(seconds) <= allowed, "seed {seed}");
                        paid_calls += u32::from(got.is_ok());
                    }
                }
                26..=28 => {
                    let _ = w.line.try_release(&w.pool, &caller.pass, &w.sponsor);
                }
                29..=31 => {
                    let amount = 1 + roll(3_000_000) as i128;
                    if flat(w.line.try_withdraw(&w.pool, &amount)).is_ok() {
                        taken += amount;
                    }
                }
                32..=34 => {
                    let amount = 1 + roll(3_000_000) as i128;
                    if flat(w.line.try_fund(&w.pool, &w.sponsor, &amount)).is_ok() {
                        put_in += amount;
                    }
                }
                35 => {
                    if roll(6) == 0 {
                        taken += flat(w.line.try_stop(&w.pool)).unwrap_or(0);
                    }
                    taken += flat(w.line.try_give_back(&w.pool)).unwrap_or(0);
                }
                _ => w.wait(roll(200)),
            }
            let now = w.state();
            assert!(now.free >= 0 && now.held >= 0);
            assert_eq!(
                put_in,
                now.paid + taken + now.free + now.held,
                "seed {seed}"
            );
            assert_eq!(w.in_contract(), now.free + now.held, "seed {seed}");
            assert_eq!(w.token.balance(&w.collector), now.paid, "seed {seed}");
            let live: i128 = callers
                .iter()
                .map(|one| i128::from(w.line.pass(&w.pool, &one.pass).set_aside) * PRICE)
                .sum();
            assert_eq!(now.held, live, "seed {seed}");
        }
        assert!(
            paid_calls > 0,
            "seed {seed} never paid for a call, so it tested nothing"
        );
        // However it went, the sponsor gets everything not paid for calls.
        if w.state().stopped_at.is_none() {
            taken += w.line.stop(&w.pool);
        }
        w.wait(LONGEST_CALL as u64 + GRACE_SECONDS);
        for caller in &callers {
            let _ = w.line.try_release(&w.pool, &caller.pass, &w.sponsor);
        }
        taken += w.line.give_back(&w.pool);
        assert_eq!(put_in, taken + w.state().paid);
        assert_eq!(w.in_contract(), 0);
    }
}

/// How far the two searches below go. `SOAK=6 cargo test --release` looks much further than CI does.
fn effort(usual: usize) -> usize {
    std::env::var("SOAK")
        .ok()
        .and_then(|more| more.parse().ok())
        .unwrap_or(usual)
}

impl World {
    /// A second company's pool in the same contract, for the same token.
    fn next_door(&self) -> World {
        let pool_key = key(2);
        let sponsor = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.token.address).mint(&sponsor, &(PUT_IN * 10));
        let pool = self.line.open(
            &sponsor,
            &self.token.address,
            &self.collector,
            &public(&self.env, &pool_key),
            &String::from_str(&self.env, "echo"),
            &PRICE,
            &PUT_IN,
        );
        World {
            env: self.env.clone(),
            line: CollectClient::new(&self.env, &self.line.address),
            token: TokenClient::new(&self.env, &self.token.address),
            sponsor,
            collector: self.collector.clone(),
            pool_key,
            pool,
        }
    }
}

/// Every possible order of the nine things that can happen to a line, a few steps deep: not a sample, all of them.
#[test]
fn no_order_of_events_breaks_the_rules() {
    const EVENTS: usize = 9;
    let depth = effort(4) as u32;
    let mut paid_for = 0;
    for path in 0..EVENTS.pow(depth) {
        let w = World::new();
        w.env.cost_estimate().budget().reset_unlimited();
        let caller = w.invite(7, 25);
        let opened = w.env.ledger().timestamp();
        let (mut taken, mut calls, mut collected) = (0, 0u32, 0u32);
        let mut stopped_after = None;
        let mut rest = path;
        for _ in 0..depth {
            let before = w.state();
            let holder = w.line.pass(&w.pool, &caller.pass);
            match rest % EVENTS {
                0 => calls += u32::from(w.start(&caller, 10).is_ok()),
                1 => w.wait(6),
                2 => w.wait(400),
                3 => collected += u32::from(w.collect(&caller, holder.calls, 5).is_ok()),
                4 => {
                    // One second more than was set aside is never paid.
                    assert!(w.collect(&caller, holder.calls, 11).is_err());
                }
                5 => {
                    let _ = w.line.try_release(&w.pool, &caller.pass, &w.collector);
                }
                6 => {
                    let early = holder.started_at.is_some_and(|at| {
                        w.env.ledger().timestamp() < at.min(before.stopped_at.unwrap_or(at)) + 300
                    });
                    let done = w.line.try_release(&w.pool, &caller.pass, &w.sponsor);
                    assert!(!(early && done.is_ok()), "path {path}");
                }
                7 => {
                    if let Ok(back) = flat(w.line.try_stop(&w.pool)) {
                        taken += back;
                        stopped_after = Some(w.env.ledger().timestamp() - opened);
                    }
                }
                _ => {
                    taken += flat(w.line.try_withdraw(&w.pool, &1_000_000))
                        .map(|()| 1_000_000)
                        .unwrap_or(0);
                }
            }
            rest /= EVENTS;
            let now = w.state();
            assert!(now.free >= 0 && now.held >= 0, "path {path}");
            assert_eq!(
                PUT_IN,
                now.paid + taken + now.free + now.held,
                "path {path}"
            );
            assert_eq!(w.in_contract(), now.free + now.held, "path {path}");
            assert!(collected <= calls, "path {path}: a call was paid twice");
            assert_eq!(now.paid, PRICE * 5 * i128::from(collected), "path {path}");
            let clock = stopped_after.unwrap_or(w.env.ledger().timestamp() - opened);
            assert!(now.paid <= PRICE * i128::from(clock), "path {path}");
        }
        paid_for += collected;
    }
    assert!(paid_for > 0, "no path ever paid for a call");
}

/// Two companies share the contract, the token, the phone service and the same callers. Someone keeps every
/// signature ever made and tries each one everywhere.
#[test]
fn a_signature_pays_once_and_only_where_it_was_meant() {
    struct Kept {
        pool: u32,
        pass: usize,
        call: u32,
        seconds: u32,
        signature: BytesN<64>,
    }
    for seed in 1..=effort(6) as u64 {
        let first = World::new();
        first.env.cost_estimate().budget().reset_unlimited();
        let pools = [first.next_door(), first];
        let callers: Vec<Vec<Caller>> = pools
            .iter()
            .map(|w| (0..3).map(|n| w.invite(30 + n, 50_000)).collect())
            .collect();
        let mut kept: Vec<Kept> = Vec::new();
        let mut state = seed;
        let mut roll = |below: u64| {
            state = state
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            (state >> 33) % below
        };
        let (mut paid, mut refused) = (0, 0);
        for _ in 0..250 {
            let (at, who) = (roll(2) as usize, roll(3) as usize);
            let (w, caller) = (&pools[at], &callers[at][who]);
            let holder = w.line.pass(&w.pool, &caller.pass);
            match roll(4) {
                0 => {
                    let seconds = 1 + roll(60) as u32;
                    if let Ok(call) = w.start(caller, seconds) {
                        let seconds = 1 + roll(u64::from(seconds)) as u32;
                        let signature = w.talked(caller, call, seconds);
                        kept.push(Kept {
                            pool: w.pool,
                            pass: who,
                            call,
                            seconds,
                            signature,
                        });
                    }
                    // An invitation from one company never opens the other's line.
                    let other = &callers[1 - at][who];
                    let stolen = w.line.try_start(
                        &w.pool,
                        &other.pass,
                        &other.seconds,
                        &other.expires,
                        &other.invitation,
                        &1,
                    );
                    assert!(stolen.is_err(), "seed {seed}");
                }
                1 => w.wait(roll(40)),
                _ if kept.is_empty() => {}
                _ => {
                    let one = &kept[roll(kept.len() as u64) as usize];
                    // Now and then the thief also lies about the seconds.
                    let seconds = one.seconds + u32::from(roll(4) == 0);
                    let clock = holder
                        .started_at
                        .map_or(0, |at| w.env.ledger().timestamp() - at);
                    let meant = one.pool == w.pool
                        && one.pass == who
                        && one.call == holder.calls
                        && one.seconds == seconds
                        && holder.started_at.is_some()
                        && u64::from(seconds) <= clock;
                    let got = w
                        .line
                        .try_collect(&w.pool, &caller.pass, &seconds, &one.signature)
                        .is_ok();
                    assert_eq!(got, meant, "seed {seed}");
                    if got {
                        paid += 1;
                    } else {
                        refused += 1;
                    }
                }
            }
            let states = [pools[0].state(), pools[1].state()];
            for now in &states {
                assert_eq!(PUT_IN, now.paid + now.free + now.held, "seed {seed}");
            }
            let inside: i128 = states.iter().map(|now| now.free + now.held).sum();
            assert_eq!(pools[0].in_contract(), inside, "seed {seed}");
        }
        assert!(paid > 0 && refused > 0, "seed {seed} tried too little");
    }
}

/// A price nobody could pay stops calls from starting. It never locks the money behind the line.
#[test]
fn an_absurd_price_harms_nobody() {
    for price in [i128::MAX, i128::MAX / 3_600 + 1, PUT_IN + 1] {
        let mut w = World::new();
        w.pool = w.line.open(
            &w.sponsor,
            &w.token.address,
            &w.collector,
            &public(&w.env, &w.pool_key),
            &String::from_str(&w.env, "echo"),
            &price,
            &PUT_IN,
        );
        let caller = w.invite(8, LONGEST_CALL);
        let before = w.state();
        for seconds in [1, 2, LONGEST_CALL] {
            let started = w.line.try_start(
                &w.pool,
                &caller.pass,
                &caller.seconds,
                &caller.expires,
                &caller.invitation,
                &seconds,
            );
            assert!(started.is_err());
        }
        assert_eq!(w.state(), before);
        assert_eq!(w.line.stop(&w.pool), PUT_IN);
    }
}

/// A call on a line with a hundred behind it costs the network what a call on a new line does, so a busy
/// line never becomes too dear to collect.
#[test]
fn a_busy_line_costs_no_more_to_run() {
    let busy = World::new();
    let one_call = |w: &World, caller: &Caller| {
        let call = w.start(caller, 30).unwrap();
        w.wait(20);
        let signature = w.talked(caller, call, 10);
        w.line.collect(&w.pool, &caller.pass, &10, &signature);
        let used = w.env.cost_estimate().resources();
        (used.instructions, used.write_bytes)
    };
    let caller = busy.invite(9, 100_000);
    for _ in 0..100 {
        one_call(&busy, &caller);
    }
    // Both are measured in the same world: the test world itself slows a little with every step taken in it.
    let quiet = busy.next_door();
    let newcomer = quiet.invite(10, 100_000);
    one_call(&quiet, &newcomer);
    let (new, new_bytes) = one_call(&quiet, &newcomer);
    let (old, old_bytes) = one_call(&busy, &caller);
    std::println!("new line {new}/{new_bytes}, busy line {old}/{old_bytes}");
    assert!(old <= new + new / 50, "{new} became {old}");
    assert!(
        old_bytes <= new_bytes + 16,
        "{new_bytes} became {old_bytes}"
    );
}
