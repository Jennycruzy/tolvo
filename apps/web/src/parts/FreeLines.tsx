import { useState } from 'react';
import { askForPass } from '../lib/pool.ts';
import { useSession } from '../lib/session.tsx';
import { friendly } from '../lib/friendly.ts';

/** Lines with money already behind them. One press and the phone rings: no account, no deposit. */
export function FreeLines() {
  const { config, ringFree } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const free = new Set(config?.collect?.freeLines);
  const lines = config?.lines.filter((line) => free.has(line.id)) ?? [];
  if (lines.length === 0) return null;
  // Companies first: they are what people abroad need. The simulated line comes last.
  const rank = (line: (typeof lines)[number]) => (line.company ? 0 : line.real ? 1 : 2);
  const companies = lines.some((line) => line.company);
  const full = config?.realCallsLeft === 0;

  const call = async (line: string) => {
    setBusy(line);
    setProblem(null);
    try {
      await ringFree(await askForPass(line));
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="free" aria-label="Call free">
      <h1>Call free, right now</h1>
      <p>No account and no money needed. Each line has {config?.friendbotUrl ? 'test ' : ''}money behind it that pays for your call, second by second.</p>
      <ul className="companies">
        {lines.sort((a, b) => rank(a) - rank(b)).map((line) => (
          <li key={line.id}>
            <p><strong>{line.name}</strong><br />{line.real ? line.about : 'Simulated. A pip each second and your own voice back.'}</p>
            <button type="button" className="plain" aria-label={`Call ${line.name} free`} disabled={busy !== null || (line.real && full)} onClick={() => void call(line.id)}>
              {busy === line.id ? 'One moment' : 'Call free'}
            </button>
          </li>
        ))}
      </ul>
      <p role="status">{problem ?? `${full ? "This hour's real calls are used up, but the echo line still answers. " : ''}${companies ? "A recorded menu answers the companies' lines. Please hang up before a person picks up unless you need one." : ''}`}</p>
      {companies && <p>We put the money there ourselves. We have no connection with these companies, and none of them has signed up.</p>}
    </section>
  );
}
