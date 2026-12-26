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
