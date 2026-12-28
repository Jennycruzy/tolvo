import { useEffect, useState } from 'react';
import { api, type Receipt as BillData } from '../lib/api.ts';
import { checkCollectBill } from '@tolvo/collect';
import { checkBill, onceListed, type Finding } from '@tolvo/ledger';
import { useSession } from '../lib/session.tsx';
import { Bill } from '../parts/Bill.tsx';
import { friendly } from '../lib/friendly.ts';

const MARK = { yes: 'Yes', no: 'No', unknown: "Can't tell" };

export function ReceiptPage({ id }: { id: string }) {
  const { config } = useSession();
  const [bill, setBill] = useState<BillData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [node, setNode] = useState('');
  const [found, setFound] = useState<Finding[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let timer = 0;
    const load = () => api<BillData>(`/calls/${id}`).then((loaded) => {
      setBill(loaded);
      if (loaded.state !== 'settled') timer = window.setTimeout(load, 2500);
    }, (error: unknown) => setProblem(friendly(error)));
    void load();
    return () => window.clearTimeout(timer);
  }, [id]);

  if (problem) return <div className="sheet"><h1>We can't show that bill</h1><p>{problem}</p></div>;
  if (!bill || !config) return <div className="sheet"><p>Fetching the bill.</p></div>;

  const check = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const against = { passphrase: config.passphrase, node: node || config.rpcUrl, history: config.historyUrl };
      setFound(await onceListed(() => (bill.collect
        ? checkCollectBill({ ...bill, collect: bill.collect }, { ...against, collectCode: config.collect!.code })
        : checkBill(bill, { ...against, depositCode: config.depositCode }))));
    } catch {
      setFound([{ what: 'The node answered', result: 'no', detail: "That Stellar node didn't reply. Try another address." }]);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    const file = URL.createObjectURL(new Blob([JSON.stringify(bill, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = file;
    link.download = `tolvo-bill-${bill.id}.json`;
    link.click();
    URL.revokeObjectURL(file);
  };

  return (
    <div className="desk">
      <Bill bill={bill} config={config} />
      <aside className="side">
        <h1>Check this bill yourself</h1>
        <p>This runs in your browser. It asks a public Stellar node and Stellar's public history service, never us. Use a different node if you like.</p>
        <label className="field">
          <span>Stellar node</span>
          <input type="url" value={node} placeholder={config.rpcUrl} onChange={(event) => setNode(event.target.value)} />
        </label>
        <button type="button" className="button" disabled={busy || bill.state !== 'settled'} onClick={() => void check()}>
          {busy ? 'Checking' : 'Check this bill'}
        </button>
        {found && (
          <ul className="findings">
            {found.map((finding) => (
              <li key={finding.what} className={`finding-${finding.result}`}>
                <strong>{MARK[finding.result]}</strong>
                <span>{finding.what}<small>{finding.detail}</small></span>
              </li>
            ))}
          </ul>
        )}
        <p>
          Keep a copy. With the saved file, <code>npm run check-bill</code> from our public code gives the same answers when our service is switched off.
        </p>
        <button type="button" className="quiet" onClick={save}>Save this bill</button>
      </aside>
    </div>
  );
}
