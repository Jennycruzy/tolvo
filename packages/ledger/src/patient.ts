/**
 * A public Stellar node sometimes refuses one request and answers the next. This asks again, a little later
 * each time. Use it only for steps that are safe to repeat: reading, or sending one signed transaction again.
 */
export async function patiently<T>(ask: () => Promise<T>, waits: readonly number[] = [500, 1_000, 2_000, 4_000]): Promise<T> {
  for (const wait of waits) {
    try {
      return await ask();
    } catch {
      await new Promise((next) => setTimeout(next, wait));
    }
  }
  return ask();
}

/** The Stellar library throws a node's refusal as a bare { code, message } object, which is not an Error. */
export function isNodeRefusal(error: unknown): boolean {
  return typeof error === 'object' && error !== null && !(error instanceof Error) && 'code' in error;
}

const BUSY = new Set([429, 502, 503, 504]);

/**
 * A fetch for reading public services. When one says it is busy, this waits and asks again, a little longer each
 * time, and in the end hands back whatever the last answer was. An abort or a timeout set by the caller still holds.
 */
export function patientFetch(ask: typeof fetch, waits: readonly number[] = [1_000, 2_000, 4_000, 8_000]): typeof fetch {
  return async (input, init) => {
    for (const wait of waits) {
      const answer = await ask(input, init);
      if (!BUSY.has(answer.status)) return answer;
      await answer.body?.cancel();
      await new Promise((next) => setTimeout(next, wait));
      init?.signal?.throwIfAborted();
    }
    return ask(input, init);
  };
}
