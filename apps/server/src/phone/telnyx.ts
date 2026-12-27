import { createPublicKey, verify } from 'node:crypto';
import type { SignedNotice } from '@tolvo/ledger';
import type { PhoneCall, PhoneCompany, PhoneEvents } from './phone.ts';

interface Settings {
  apiKey: string;
  connectionId: string;
  publicKey: string;
  callerNumber: string;
  /** Asks the network not to show our number to whoever is rung. */
  hideCaller?: boolean;
}

interface Leg {
  call: PhoneCall;
  credentialId: string;
  /** The browser's side, held by Telnyx until we say where it goes. */
  browserSide: string | null;
  /** The real phone's side. */
  phoneSide: string | null;
  answered: boolean;
  /** When the far phone picked up, by the phone company's clock. */
  answeredAt: number | null;
  over: boolean;
}

interface Webhook {
  data: {
    id: string;
    event_type: string;
    occurred_at: string;
    payload: {
      call_control_id: string; client_state?: string | null; to?: string; hangup_cause?: string;
      billed_duration_secs?: number; total_cost?: string | number;
    };
  };
}

const API = 'https://api.telnyx.com/v2';
const RING_SECONDS = 40;
const OLDEST_WEBHOOK_MS = 5 * 60_000;
/** The cost of a call can arrive a while after it ends. */
const KEEP_LEG_MS = 15 * 60_000;
const HEALTH_LIVES_MS = 60_000;
/** Fixed prefix that turns a raw Ed25519 key into the form Node reads. */
const KEY_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

/** The browser dials this instead of a number. Only our server knows which phone it stands for. */
export const dialName = (callId: string) => `tolvo${callId}`;

export class TelnyxLine implements PhoneCompany {
  readonly real = true;
  readonly #settings: Settings;
  readonly #events: PhoneEvents;
  readonly #legs = new Map<string, Leg>();
  readonly #seen = new Map<string, number>();
  #health: { at: number; up: boolean; credit: string | null } | null = null;

  constructor(settings: Settings, events: PhoneEvents) {
    this.#settings = settings;
    this.#events = events;
  }

  async prepare(call: PhoneCall): Promise<{ loginToken: string }> {
    const credential = (await this.#ask('/telephony_credentials', {
      connection_id: this.#settings.connectionId,
      name: dialName(call.id),
      expires_at: new Date(Date.now() + 60 * 60_000).toISOString(),
    })) as { data: { id: string } };
    const loginToken = (await this.#ask(`/telephony_credentials/${credential.data.id}/token`, {})) as string;
    this.#legs.set(call.id, {
      call, credentialId: credential.data.id, browserSide: null, phoneSide: null, answered: false, answeredAt: null, over: false,
    });
    return { loginToken };
  }

  async hangUp(callId: string): Promise<void> {
    const leg = this.#legs.get(callId);
    if (!leg || leg.over) return;
    leg.over = true;
    await Promise.allSettled(
      [leg.phoneSide, leg.browserSide].filter((side) => side !== null).map((side) => this.#command(side, 'hangup', {})),
    );
    void this.#forget(callId, leg);
  }

  /** True when the message really came from Telnyx, recently, and has not been handled before. */
  accepts(body: string, signature: string, timestamp: string, now = Date.now()): boolean {
    if (!this.#settings.publicKey || !signature || !timestamp) return false;
    if (Math.abs(now - Number(timestamp) * 1000) > OLDEST_WEBHOOK_MS) return false;
    const key = createPublicKey({
      key: Buffer.concat([KEY_PREFIX, Buffer.from(this.#settings.publicKey, 'base64')]),
      format: 'der',
      type: 'spki',
    });
    return verify(null, Buffer.from(`${timestamp}|${body}`), key, Buffer.from(signature, 'base64'));
  }

  async handle(body: string, now = Date.now(), signed?: Omit<SignedNotice, 'body'>): Promise<void> {
    const { data } = JSON.parse(body) as Webhook;
    for (const [id, at] of this.#seen) if (now - at > 2 * OLDEST_WEBHOOK_MS) this.#seen.delete(id);
    if (this.#seen.has(data.id)) return;
    this.#seen.set(data.id, now);

    const side = data.payload.call_control_id;
    const found = this.#find(side, data.payload);
    if (!found) {
      // Nobody paid for this. A held call with no order behind it is dropped.
      if (data.event_type === 'call.initiated') await this.#command(side, 'hangup', {}).catch(() => undefined);
      return;
    }
    const { id, leg, isPhone } = found;
    const at = Date.parse(data.occurred_at);

    switch (data.event_type) {
      case 'call.initiated':
        if (isPhone) leg.phoneSide = side;
        else await this.#connect(id, leg, side);
        break;
      case 'call.answered':
        if (isPhone && !leg.answered) {
          leg.answered = true;
          leg.answeredAt = at;
          this.#events.answered(id, at);
        }
        break;
      case 'call.hangup':
        if (isPhone && leg.answeredAt !== null) {
          this.#events.record?.(id, { seconds: Math.max(0, Math.ceil((at - leg.answeredAt) / 1000)) });
          leg.answeredAt = null;
        }
        if (isPhone || !leg.answered || leg.phoneSide === null) this.#finish(id, leg, at, data.payload.hangup_cause);
        break;
      case 'call.cost': {
        // Both sides of a call are charged; only the phone side's seconds are the call's length.
        const cost = Number(data.payload.total_cost);
        const billed = data.payload.billed_duration_secs;
        this.#events.record?.(id, {
          billedSeconds: isPhone && Number.isSafeInteger(billed) ? billed : undefined,
          costMicroDollars: Number.isFinite(cost) && cost >= 0 ? Math.round(cost * 1e6) : undefined,
          ...(isPhone && signed && this.#namesNobody(body, leg) ? { notice: { body, ...signed } } : {}),
        });
        break;
      }
    }
  }

  /** Whether the phone company answers us, and how much credit is left. Asked at most once a minute. */
  async health(now = Date.now()): Promise<{ up: boolean; credit: string | null }> {
    if (!this.#health || now - this.#health.at > HEALTH_LIVES_MS) {
      const answer = (await this.#request('GET', '/balance').catch(() => null)) as { data?: { available_credit?: string } } | null;
      this.#health = { at: now, up: answer !== null, credit: answer?.data?.available_credit ?? null };
    }
    return { up: this.#health.up, credit: this.#health.credit };
  }

  /** A signed message can't have a part cut out, so one with a phone number anywhere in it is never kept. */
  #namesNobody(body: string, leg: Leg): boolean {
    const digits = [this.#settings.callerNumber, leg.call.number ?? ''].map((number) => number.replace(/\D/g, '')).filter(Boolean);
    return !/\+\d{7,}/.test(body) && !digits.some((number) => body.includes(number));
  }

  #find(side: string, payload: Webhook['data']['payload']): { id: string; leg: Leg; isPhone: boolean } | null {
    for (const [id, leg] of this.#legs) {
      if (leg.browserSide === side) return { id, leg, isPhone: false };
      if (leg.phoneSide === side) return { id, leg, isPhone: true };
      const state = payload.client_state ? Buffer.from(payload.client_state, 'base64').toString() : '';
      if (state === `phone:${id}`) return { id, leg, isPhone: true };
      if (payload.to?.replace(/^sip:/, '').split('@')[0] === dialName(id)) return { id, leg, isPhone: false };
    }
    return null;
  }

  /** The payment gate: the held browser call is joined to the real number only here. */
  async #connect(id: string, leg: Leg, side: string): Promise<void> {
    if (leg.browserSide || leg.over || !leg.call.number) return;
    leg.browserSide = side;
    try {
      await this.#command(side, 'transfer', {
        to: leg.call.number,
        from: this.#settings.callerNumber,
        privacy: this.#settings.hideCaller ? 'id' : 'none',
        timeout_secs: RING_SECONDS,
        // Even if our server died now, the phone company ends the call by itself.
        time_limit_secs: Math.max(60, leg.call.maxSeconds + 10),
        target_leg_client_state: Buffer.from(`phone:${id}`).toString('base64'),
      });
    } catch (error) {
      console.error('telnyx transfer refused:', (error as Error).message);
      this.#finish(id, leg, Date.now(), 'failed');
    }
  }

  #finish(id: string, leg: Leg, at: number, cause = ''): void {
    const wasOver = leg.over;
    const why = leg.answered ? 'hung_up' : /timeout|no_answer|not_found|busy|rejected/.test(cause) ? 'no_answer' : 'failed';
    this.#events.ended(id, at, why);
    if (!wasOver) void this.hangUp(id);
  }

  async #forget(id: string, leg: Leg): Promise<void> {
    await new Promise((done) => setTimeout(done, 30_000).unref());
    await this.#request('DELETE', `/telephony_credentials/${leg.credentialId}`).catch(() => undefined);
    setTimeout(() => this.#legs.delete(id), KEEP_LEG_MS).unref();
  }

  #command(side: string, name: string, body: object): Promise<unknown> {
    return this.#ask(`/calls/${encodeURIComponent(side)}/actions/${name}`, body);
  }

  #ask(path: string, body: object): Promise<unknown> {
    return this.#request('POST', path, body);
  }

  async #request(method: string, path: string, body?: object): Promise<unknown> {
    const answer = await fetch(API + path, {
      method,
      headers: { authorization: `Bearer ${this.#settings.apiKey}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    const text = await answer.text();
    if (!answer.ok) {
      const { errors } = JSON.parse(text || '{}') as { errors?: { code: string; detail?: string }[] };
      // Error text can repeat the number we dialled, so long runs of digits are hidden.
      const why = errors?.map((e) => `${e.code} ${e.detail ?? ''}`).join('; ') ?? '';
      throw new Error(`${answer.status} ${why.replace(/\d{6,}/g, '[number]')}`);
    }
    return answer.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
  }
}
