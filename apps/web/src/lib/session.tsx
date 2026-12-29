import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CallerAccount } from './account.ts';
import { api, ApiError, type Currency, type DepositView, type Quote, type SiteConfig } from './api.ts';
import { Call, type CallView } from './call.ts';
import { bytesToHex, depositOnLedger, findSentDeposit, forgetDeposit, openDeposit, passFor, rememberedDeposit, signerFor, type OpenDeposit } from './deposit.ts';
import { rpc } from '@stellar/stellar-sdk';
import type { Invitation } from '@tolvo/collect';
import { readBalance } from '@tolvo/ledger';
import { amount, centsIn } from './format.ts';
import { tick } from './tour.ts';
import { forgetPayment, keepPayment, rememberedPayment, type Payer, type Payment } from './payment.ts';

export interface Session {
  config: SiteConfig | null;
  offline: boolean;
  account: CallerAccount | null;
  address: string | null;
  deposit: OpenDeposit | null;
  held: DepositView | null;
  /** What the current deposit is held in, with today's price for it. */
  currency: Currency | null;
  call: Call | null;
  callView: CallView | null;
  /** Makes an account if there is none, then opens a deposit. `step` reports progress in plain words. */
  begin(cents: number, currency: Currency, step: (text: string) => void, from?: Payer): Promise<void>;
  /** Makes an account if there is none, and sees that it holds enough: free test money, or the visitor's own. Returns its address. */
  ready(currency: Currency, step: (text: string) => void, cents: number): Promise<string>;
  /** The payment on another chain this deposit came from, if it did. */
  payment: Payment | null;
  signIn(): Promise<void>;
  refresh(): Promise<void>;
  ring(ask: { line?: string; number?: string }): Promise<void>;
  /** Rings with a pass. Somebody else pays, so no account or deposit is needed. With `carryOn`, the caller's own deposit takes over when the pass is used up. */
  ringFree(invitation: Invitation, carryOn?: boolean): Promise<void>;
  putDown(): void;
  letGo(): void;
}

const Context = createContext<Session | null>(null);
export const useSession = () => use(Context)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [offline, setOffline] = useState(false);
  const [account, setAccount] = useState<CallerAccount | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [deposit, setDeposit] = useState<OpenDeposit | null>(rememberedDeposit);
  const [held, setHeld] = useState<DepositView | null>(null);
  const [call, setCall] = useState<Call | null>(null);
  const [callView, setCallView] = useState<CallView | null>(null);
  const [payment, setPayment] = useState<Payment | null>(rememberedPayment);
  const sound = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let gone = false;
    api<SiteConfig>('/config').then(
      async (loaded) => {
        if (gone) return;
        const mine = new CallerAccount(loaded);
        setConfig(loaded);
        setAccount(mine);
        const restored = await mine.restore().catch(() => null);
        if (!gone) setAddress(restored);
      },
      () => setOffline(true),
    );
    return () => { gone = true; };
  }, []);

  // A deposit whose answer got lost on the way here is still on Stellar, and its key is in this browser.
  useEffect(() => {
    if (!config || deposit) return;
    let gone = false;
    void findSentDeposit((one) => depositOnLedger(config, one).then((read) => read.deposit))
      .then((found) => { if (found && !gone) setDeposit(found); }).catch(() => undefined);
    return () => { gone = true; };
  }, [config, deposit]);

  const refresh = useCallback(async () => {
    if (deposit) setHeld(await api<DepositView>(`/deposits/${deposit.address}`));
  }, [deposit]);

  useEffect(() => { void refresh().catch(() => undefined); }, [refresh]);
  useEffect(() => { if (callView?.phase === 'settled') void refresh().catch(() => undefined); }, [callView?.phase, refresh]);

  // Ticks on the page that shows a visitor around.
  useEffect(() => {
    if (!call || callView?.phase !== 'settled' || !callView.seconds) return;
    const own = callView.own === 'paying';
    tick(call.quote.collect && !call.quote.collect.own ? 'free' : 'paid', ...(own ? ['both' as const] : []));
  }, [call, callView?.phase, callView?.own, callView?.seconds]);

  const code = held?.currency ?? deposit?.currency;
  const currency = useMemo(
    () => (code ? (config?.currencies.find((one) => one.code === code) ?? { code, token: '', price: null }) : null),
    [config, code],
  );

  const value = useMemo<Session>(() => {
    const ownAccount = async (step: (text: string) => void): Promise<string> => {
      // A quick press after a reload can come before the account is picked up again. Never make a second one.
      let mine = address ?? await account!.restore().catch(() => null);
      if (!mine) {
        step('Making your account. Your device will ask for your fingerprint, face or PIN.');
        mine = await account!.create();
      }
      setAddress(mine);
      return mine;
    };
    /** Where money is real, it has to come from the visitor. */
    const needs = async (mine: string, chosen: Currency, wanted: bigint) => {
      const has = await readBalance(new rpc.Server(config!.rpcUrl), config!.passphrase, chosen.token, mine);
      if (has < wanted) throw new ApiError('ACCOUNT_LOW', `Your account is ready. Send it ${amount(wanted - has, chosen.code)} at ${mine}, then press Start again. Your wallet has to be able to send to an address that starts with C, and many exchanges can't.`);
    };
    return {
    config, offline, account, address, deposit, held, currency, call, callView, refresh,
    payment,
    async begin(cents, chosen, step, from) {
      if (!config || !account) throw new ApiError('OFFLINE', "We can't reach our service. Try again in a minute.");
      if (!chosen.price) throw new ApiError('PRICE_TOO_OLD', "We couldn't get a fresh price. Try again in a minute.");
      const mine = await ownAccount(step);
      let used: Payment | null = null;
      const wanted = centsIn(cents, chosen.price);
      if (from) {
        // Loaded only now: nobody else needs the other chain's code.
        const { payFrom } = await import('./otherchain.ts');
        used = await payFrom(from, config.otherChain!, mine, wanted, step);
        setPayment(used);
      } else if (!config.friendbotUrl) {
        await needs(mine, chosen, wanted);
      } else {
        step('Putting free test money in your account.');
        await api('/test-money', { account: mine, currency: chosen.code });
        forgetPayment();
        setPayment(null);
      }
      step('Moving your deposit. Approve it once more on your device.');
      const opened = await openDeposit(account, config, wanted, chosen);
      if (used) tick('arc');
      if (used) setPayment(keepPayment({ ...used, deposit: opened.address }));
      setDeposit(opened);
    },
    async ready(chosen, step, cents) {
      if (!config || !account) throw new ApiError('OFFLINE', "We can't reach our service. Try again in a minute.");
      const mine = await ownAccount(step);
      if (config.friendbotUrl) {
        step('Putting free test money in your account.');
        await api('/test-money', { account: mine, currency: chosen.code });
      } else if (chosen.price) await needs(mine, chosen, centsIn(cents, chosen.price));
      return mine;
    },
    async signIn() {
      if (!account) return;
      setAddress(await account.signIn());
    },
    async ring(ask) {
      if (!config || !deposit) return;
      const quote = await api<Quote>('/quotes', { deposit: deposit.address, pass: passFor(config, deposit), ...ask });
      setCall(new Call(config, signerFor(config, deposit.key, quote), quote, sound.current!, setCallView));
    },
    async ringFree({ pool, key, seconds, expires, signature }, carryOn = false) {
      if (!config?.collect) throw new ApiError('OFFLINE', "We can't reach our service. Try again in a minute.");
      const pass = key.publicKey();
      const quote = await api<Quote>('/free-quotes', { pool, pass, seconds, expires, signature: bytesToHex(signature), mayCarryOn: deposit !== null });
      setCall(new Call(config, signerFor(config, key, quote), quote, sound.current!, setCallView, deposit && { deposit: deposit.address, key: deposit.key, agreed: carryOn }));
    },
    putDown() {
      setCall(null);
      setCallView(null);
    },
    letGo() {
      forgetDeposit();
      setDeposit(null);
      setHeld(null);
    },
    };
  }, [config, offline, account, address, deposit, held, currency, call, callView, payment, refresh]);

  return (
    <Context value={value}>
      {children}
      <audio ref={sound} autoPlay />
    </Context>
  );
}
