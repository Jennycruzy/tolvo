import { useState } from 'react';
import { askForPass } from '../lib/pool.ts';
import { useSession } from '../lib/session.tsx';
import { friendly } from '../lib/friendly.ts';

/** Companies shown before the reader asks for the rest. */
const SHOWN = 6;

/** Lines with money already behind them, and what it takes to ring one. */
export function useFreeCall() {
  const { config, ringFree } = useSession();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const free = new Set(config?.collect?.freeLines);
  const full = config?.realCallsLeft === 0;
  // Real phones first, the government's clock at the top: it is made to be rung by anyone. The echo line closes the short list.
  const offered = config?.lines.filter((line) => free.has(line.id)) ?? [];
  const real = offered.filter((line) => line.real).sort((a, b) => Number(a.company) - Number(b.company));
  const lines = [...real.slice(0, SHOWN - 1), ...offered.filter((line) => !line.real), ...real.slice(SHOWN - 1)];
  // A line picked in the directory is the one the big button rings.
  const asked = new URLSearchParams(location.search).get('line');
  const ready = lines.filter((line) => !(line.real && full));
  const best = ready.find((line) => line.id === asked) ?? ready[0] ?? null;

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
  return { lines, best, full, busy, problem, call };
}

/** One press and the phone rings: no account, no deposit. */
export function FreeLines({ lines, full, busy, call }: ReturnType<typeof useFreeCall>) {
  const { config } = useSession();
  const [all, setAll] = useState(false);
  if (lines.length === 0) return null;
  const companies = lines.some((line) => line.company);
  const shown = all ? lines : lines.slice(0, SHOWN);

  return (
    <section className="free" aria-label="Call free">
      <h1>Call free, right now</h1>
      <p>No account and no money needed. {config?.friendbotUrl ? 'We pay for these calls with test money.' : 'We pay for these calls.'}</p>
      <ul className="companies">
        {shown.map((line) => (
          <li key={line.id}>
            <p><strong>{line.name}</strong><br />{line.real ? line.about : 'Simulated. A pip each second and your own voice back.'}</p>
            <button type="button" className="plain" aria-label={`Call ${line.name} free`} disabled={busy !== null || (line.real && full)} onClick={() => void call(line.id)}>
              {busy === line.id ? 'One moment' : 'Call free'}
            </button>
          </li>
        ))}
      </ul>
      {lines.length > SHOWN && !all && <button type="button" className="quiet" onClick={() => setAll(true)}>Show {lines.length - SHOWN} more companies</button>}
      {companies && <p>A recorded menu answers the companies' lines. Please hang up before a person picks up unless you need one. We have no connection with these companies.</p>}
    </section>
  );
}
