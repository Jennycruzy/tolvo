import type { PhoneCall, PhoneCompany, PhoneEvents } from './phone.ts';

/** No phone network: rings for a moment, answers, and the browser plays the caller's own voice back. */
export class EchoLine implements PhoneCompany {
  readonly real = false;
  readonly #events: PhoneEvents;
  readonly #ringMs: number;
  readonly #live = new Map<string, NodeJS.Timeout>();

  constructor(events: PhoneEvents, ringMs = 1500) {
    this.#events = events;
    this.#ringMs = ringMs;
  }

  async prepare(call: PhoneCall): Promise<{ loginToken: null }> {
    const ring = setTimeout(() => this.#events.answered(call.id, Date.now()), this.#ringMs);
    this.#live.set(call.id, ring);
    return { loginToken: null };
  }

  async hangUp(callId: string): Promise<void> {
    clearTimeout(this.#live.get(callId));
    if (this.#live.delete(callId)) this.#events.ended(callId, Date.now(), 'hung_up');
  }
}
