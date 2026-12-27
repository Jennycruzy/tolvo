//! Collect calls: a company puts money behind its phone line, and the people it invites ring free.
//!
//! The company (the sponsor) opens a pool for one line at a fixed price per second and hands out passes.
//! A pass is a key signed by the pool's own key, so making one costs nothing and touches no network.
//! Each call sets its largest possible price aside before the phone rings. When it is over, the phone
//! service collects seconds, never an amount of its own choosing, and only as many as
//!   - the caller's key signed,
//!   - were set aside,
//!   - have passed on Stellar's clock since the call started, and
//!   - had passed when the sponsor stopped the line.
//!
//! The sponsor can stop the line, or take back any money no live call is using, without asking anyone.
#![no_std]
// Opening a pool names every setting once, and none can change later.
#![allow(clippy::too_many_arguments)]

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, symbol_short,
    token::TokenClient, xdr::ToXdr, Address, Bytes, BytesN, Env, String, Symbol,
};

/// Time after a call's last possible second in which it can still be collected before anyone may
/// release its money. It is also the longest a silent phone service can keep a sponsor waiting.
pub const GRACE_SECONDS: u64 = 300;
/// No call may set aside more than an hour.
pub const LONGEST_CALL: u32 = 3_600;

/// A pool's record is kept paid up for a month whenever it is touched. Passes and the code keep the
/// network's own minimum. A record that runs out is archived, not lost: Stellar restores it, unchanged,
/// for the next transaction that needs it, so no money and no used second can be forgotten.
const DAY_IN_LEDGERS: u32 = 17_280;
const KEEP_FOR: u32 = 30 * DAY_IN_LEDGERS;
const RENEW_BELOW: u32 = 15 * DAY_IN_LEDGERS;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    NoSuchPool = 1,
    BadAmount = 2,
    BadPrice = 3,
    BadSeconds = 4,
    Stopped = 5,
    NotStopped = 6,
    PassExpired = 7,
    PassUsedUp = 8,
    AlreadyCalling = 9,
    NotCalling = 10,
    NotEnoughMoney = 11,
    MoreThanSetAside = 12,
    AheadOfClock = 13,
    AfterStop = 14,
    TooEarly = 15,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pool {
    /// Whoever pays. Only this address can stop the line or take money back.
    pub sponsor: Address,
    pub token: Address,
    /// The phone service. The only address calls can pay.
    pub collector: Address,
    /// The key that signs passes.
    pub pass_key: BytesN<32>,
    /// Which phone line the money is for, in the phone service's own words.
    pub line: String,
    pub price_per_second: i128,
    /// Money no call is using.
    pub free: i128,
    /// Money set aside for calls going on now.
    pub held: i128,
    /// Everything calls have cost so far.
    pub paid: i128,
    pub stopped_at: Option<u64>,
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Pass {
    /// Calls started with this pass. Also the number of the latest one.
    pub calls: u32,
    /// Seconds paid for with this pass, over all its calls.
    pub used: u32,
    /// Stellar's clock when the live call's money was set aside. The phone rings after this.
    pub started_at: Option<u64>,
    /// Seconds set aside for the live call.
    pub set_aside: u32,
}

/// A call going on now.
struct Call {
    started_at: u64,
    seconds: u32,
}

impl Pass {
    fn live(&self) -> Option<Call> {
        self.started_at.map(|started_at| Call {
            started_at,
            seconds: self.set_aside,
        })
    }

    /// Ends the live call and returns it.
    fn end(&mut self) -> Result<Call, Error> {
        let call = self.live().ok_or(Error::NotCalling)?;
        self.started_at = None;
        self.set_aside = 0;
        Ok(call)
    }
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Count,
    Pool(u32),
    Pass(u32, BytesN<32>),
}

/// What the pool's key signs to invite someone.
#[contracttype]
#[derive(Clone)]
struct PassTerms {
    contract: Address,
    domain: Symbol,
    expires: u64,
    network: BytesN<32>,
    pass: BytesN<32>,
    pool: u32,
    seconds: u32,
}

/// What the caller's key signs, once for every second of talking.
#[contracttype]
#[derive(Clone)]
struct Talked {
    call: u32,
    contract: Address,
    domain: Symbol,
    network: BytesN<32>,
    pass: BytesN<32>,
    pool: u32,
    seconds: u32,
}

#[contractevent(topics = ["opened"])]
pub struct Opened {
    #[topic]
    pub pool: u32,
    #[topic]
    pub sponsor: Address,
    pub line: String,
    pub amount: i128,
}

#[contractevent(topics = ["started"])]
pub struct Started {
    #[topic]
    pub pool: u32,
    #[topic]
    pub pass: BytesN<32>,
    pub call: u32,
    pub seconds: u32,
}

#[contractevent(topics = ["collected"])]
pub struct Collected {
    #[topic]
    pub pool: u32,
    #[topic]
    pub pass: BytesN<32>,
    pub call: u32,
    pub seconds: u32,
    /// Seconds Stellar's clock would have allowed.
    pub clock: u64,
    pub amount: i128,
}

#[contractevent(topics = ["stopped"])]
pub struct LineStopped {
    #[topic]
    pub pool: u32,
    pub returned: i128,
}

#[contract]
pub struct Collect;

#[contractimpl]
impl Collect {
    /// Puts `amount` behind a line and returns the pool's number. The price can never change.
    pub fn open(
        env: Env,
        sponsor: Address,
        token: Address,
        collector: Address,
        pass_key: BytesN<32>,
        line: String,
        price_per_second: i128,
        amount: i128,
    ) -> Result<u32, Error> {
        sponsor.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if price_per_second <= 0 {
            return Err(Error::BadPrice);
        }
        let id: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
        env.storage().instance().set(&Key::Count, &id);
        TokenClient::new(&env, &token).transfer(&sponsor, env.current_contract_address(), &amount);
        let pool = Pool {
            sponsor: sponsor.clone(),
            token,
            collector,
            pass_key,
            line: line.clone(),
            price_per_second,
            free: amount,
            held: 0,
            paid: 0,
            stopped_at: None,
        };
        save_pool(&env, id, &pool);
        Opened {
            pool: id,
            sponsor,
            line,
            amount,
        }
        .publish(&env);
        Ok(id)
    }

    /// Adds money. Anyone may pay for more calls; only the sponsor can take money out.
    pub fn fund(env: Env, pool: u32, from: Address, amount: i128) -> Result<(), Error> {
        from.require_auth();
        let mut open = load_pool(&env, pool)?;
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if open.stopped_at.is_some() {
            return Err(Error::Stopped);
        }
        TokenClient::new(&env, &open.token).transfer(
            &from,
            env.current_contract_address(),
            &amount,
        );
        open.free += amount;
        save_pool(&env, pool, &open);
        Ok(())
    }

    /// Sets a call's largest possible price aside, before the phone rings. Returns the call's number.
    ///
    /// `pass_seconds` and `expires` are the pass's own terms, as the pool's key signed them.
    pub fn start(
        env: Env,
        pool: u32,
        pass: BytesN<32>,
        pass_seconds: u32,
        expires: u64,
        invitation: BytesN<64>,
        seconds: u32,
    ) -> Result<u32, Error> {
        let mut open = load_pool(&env, pool)?;
        open.collector.require_auth();
        if open.stopped_at.is_some() {
            return Err(Error::Stopped);
        }
        let now = env.ledger().timestamp();
        if now >= expires {
            return Err(Error::PassExpired);
        }
        if seconds == 0 || seconds > LONGEST_CALL {
            return Err(Error::BadSeconds);
        }
        env.crypto().ed25519_verify(
            &open.pass_key,
            &pass_message(&env, pool, &pass, pass_seconds, expires),
            &invitation,
        );

        let mut holder = load_pass(&env, pool, &pass);
        if let Some(old) = holder.live() {
            // A call nobody collected in time does not lock the pass for good.
            if now < releasable_at(&open, &old) {
                return Err(Error::AlreadyCalling);
            }
            let_go(&mut open, &old);
        }
        if holder.used.saturating_add(seconds) > pass_seconds {
            return Err(Error::PassUsedUp);
        }
        let most = open.price_per_second * i128::from(seconds);
        if most > open.free {
            return Err(Error::NotEnoughMoney);
        }
        open.free -= most;
        open.held += most;
        holder.calls += 1;
        holder.started_at = Some(now);
        holder.set_aside = seconds;
        save_pool(&env, pool, &open);
        save_pass(&env, pool, &pass, &holder);
        Started {
            pool,
            pass,
            call: holder.calls,
            seconds,
        }
        .publish(&env);
        Ok(holder.calls)
    }

    /// Pays for the seconds of a finished call and frees what it did not use.
    pub fn collect(
        env: Env,
        pool: u32,
        pass: BytesN<32>,
        seconds: u32,
        signature: BytesN<64>,
    ) -> Result<i128, Error> {
        let mut open = load_pool(&env, pool)?;
        open.collector.require_auth();
        let mut holder = load_pass(&env, pool, &pass);
        let call = holder.end()?;
        if seconds == 0 {
            return Err(Error::BadSeconds);
        }
        if seconds > call.seconds {
            return Err(Error::MoreThanSetAside);
        }
        let clock = env.ledger().timestamp() - call.started_at;
        if u64::from(seconds) > clock {
            return Err(Error::AheadOfClock);
        }
        if let Some(stopped_at) = open.stopped_at {
            if u64::from(seconds) > stopped_at.saturating_sub(call.started_at) {
                return Err(Error::AfterStop);
            }
        }
        env.crypto().ed25519_verify(
            &pass,
            &talked_message(&env, pool, &pass, holder.calls, seconds),
            &signature,
        );

        let amount = open.price_per_second * i128::from(seconds);
        let_go(&mut open, &call);
        open.free -= amount;
        open.paid += amount;
        holder.used += seconds;
        save_pool(&env, pool, &open);
        save_pass(&env, pool, &pass, &holder);
        TokenClient::new(&env, &open.token).transfer(
            &env.current_contract_address(),
            &open.collector,
            &amount,
        );
        Collected {
            pool,
            pass,
            call: holder.calls,
            seconds,
            clock,
            amount,
        }
        .publish(&env);
        Ok(amount)
    }

    /// Frees the money set aside for a call that costs nothing. The phone service can do this at once,
    /// for a call nobody answered. Anyone can once the time to collect is over.
    pub fn release(env: Env, pool: u32, pass: BytesN<32>, by: Address) -> Result<(), Error> {
        by.require_auth();
        let mut open = load_pool(&env, pool)?;
        let mut holder = load_pass(&env, pool, &pass);
        let call = holder.end()?;
        if by != open.collector && env.ledger().timestamp() < releasable_at(&open, &call) {
            return Err(Error::TooEarly);
        }
        let_go(&mut open, &call);
        save_pool(&env, pool, &open);
        save_pass(&env, pool, &pass, &holder);
        Ok(())
    }

    /// Stops the line for good and returns all free money in the same transaction. No call can start
    /// after this, and no second after it is ever paid for.
    pub fn stop(env: Env, pool: u32) -> Result<i128, Error> {
        let mut open = load_pool(&env, pool)?;
        open.sponsor.require_auth();
        if open.stopped_at.is_some() {
            return Err(Error::Stopped);
        }
        open.stopped_at = Some(env.ledger().timestamp());
        let returned = pay_back(&env, pool, open);
        LineStopped { pool, returned }.publish(&env);
        Ok(returned)
    }

    /// Takes back some of the free money while the line stays open.
    pub fn withdraw(env: Env, pool: u32, amount: i128) -> Result<(), Error> {
        let mut open = load_pool(&env, pool)?;
        open.sponsor.require_auth();
        if amount <= 0 {
            return Err(Error::BadAmount);
        }
        if amount > open.free {
            return Err(Error::NotEnoughMoney);
        }
        open.free -= amount;
        save_pool(&env, pool, &open);
        TokenClient::new(&env, &open.token).transfer(
            &env.current_contract_address(),
            &open.sponsor,
            &amount,
        );
        Ok(())
    }

    /// Sends a stopped line's free money to its sponsor. Anyone may ask, since it can go nowhere else:
    /// what the last call did not use comes back without the sponsor doing anything.
    pub fn give_back(env: Env, pool: u32) -> Result<i128, Error> {
        let open = load_pool(&env, pool)?;
        if open.stopped_at.is_none() {
            return Err(Error::NotStopped);
        }
        Ok(pay_back(&env, pool, open))
    }

    pub fn pool(env: Env, pool: u32) -> Result<Pool, Error> {
        env.storage()
            .persistent()
            .get(&Key::Pool(pool))
            .ok_or(Error::NoSuchPool)
    }

    pub fn pass(env: Env, pool: u32, pass: BytesN<32>) -> Pass {
        env.storage()
            .persistent()
            .get(&Key::Pass(pool, pass))
            .unwrap_or_default()
    }

    /// The exact bytes the pool's key signs for a pass.
    pub fn pass_message(
        env: Env,
        pool: u32,
        pass: BytesN<32>,
        seconds: u32,
        expires: u64,
    ) -> Bytes {
        pass_message(&env, pool, &pass, seconds, expires)
    }

    /// The exact bytes the caller's key signs for a number of seconds.
    pub fn talked_message(env: Env, pool: u32, pass: BytesN<32>, call: u32, seconds: u32) -> Bytes {
        talked_message(&env, pool, &pass, call, seconds)
    }
}

/// Moves a call's money from held back to free.
fn let_go(pool: &mut Pool, call: &Call) {
    let most = pool.price_per_second * i128::from(call.seconds);
    pool.held -= most;
    pool.free += most;
}

/// From this moment anyone may release the call.
fn releasable_at(pool: &Pool, call: &Call) -> u64 {
    let last_second = call.started_at + u64::from(call.seconds);
    pool.stopped_at
        .map_or(last_second, |stopped| stopped.min(last_second))
        + GRACE_SECONDS
}

fn pay_back(env: &Env, id: u32, mut pool: Pool) -> i128 {
    let amount = pool.free;
    pool.free = 0;
    save_pool(env, id, &pool);
    if amount > 0 {
        TokenClient::new(env, &pool.token).transfer(
            &env.current_contract_address(),
            &pool.sponsor,
            &amount,
        );
    }
    amount
}

fn pass_message(env: &Env, pool: u32, pass: &BytesN<32>, seconds: u32, expires: u64) -> Bytes {
    PassTerms {
        contract: env.current_contract_address(),
        domain: symbol_short!("collpass"),
        expires,
        network: env.ledger().network_id(),
        pass: pass.clone(),
        pool,
        seconds,
    }
    .to_xdr(env)
}

fn talked_message(env: &Env, pool: u32, pass: &BytesN<32>, call: u32, seconds: u32) -> Bytes {
    Talked {
        call,
        contract: env.current_contract_address(),
        domain: symbol_short!("colltalk"),
        network: env.ledger().network_id(),
        pass: pass.clone(),
        pool,
        seconds,
    }
    .to_xdr(env)
}

fn load_pool(env: &Env, id: u32) -> Result<Pool, Error> {
    env.storage()
        .persistent()
        .get(&Key::Pool(id))
        .ok_or(Error::NoSuchPool)
}

fn save_pool(env: &Env, id: u32, pool: &Pool) {
    let key = Key::Pool(id);
    env.storage().persistent().set(&key, pool);
    env.storage()
        .persistent()
        .extend_ttl(&key, RENEW_BELOW, KEEP_FOR);
}

fn load_pass(env: &Env, pool: u32, pass: &BytesN<32>) -> Pass {
    env.storage()
        .persistent()
        .get(&Key::Pass(pool, pass.clone()))
        .unwrap_or_default()
}

fn save_pass(env: &Env, pool: u32, pass: &BytesN<32>, holder: &Pass) {
    let key = Key::Pass(pool, pass.clone());
    env.storage().persistent().set(&key, holder);
}

#[cfg(test)]
mod test;
