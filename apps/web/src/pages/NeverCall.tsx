import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import { friendly } from '../lib/friendly.ts';

export function NeverCall() {
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await api('/never-call', { number });
      setDone(true);
      setNumber('');
    } catch (error) {
      setProblem(friendly(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet">
      <h1>Never call my number</h1>
      <p>If a call from Tolvo reached you and you don't want another, put your number here. From that moment nobody can ring it through us.</p>
      <p>We don't keep the number. We keep a one-way mark of it, which is enough to refuse the call and can't be turned back into your number.</p>
      <form className="sheet-form" onSubmit={(event) => void send(event)}>
        <label className="field">
          <span>Your phone number, with country code</span>
          <input type="tel" inputMode="tel" autoComplete="tel" required value={number} placeholder="+1 303 555 0123" onChange={(event) => { setNumber(event.target.value); setDone(false); }} />
        </label>
        <button type="submit" className="button" disabled={busy || number.replace(/\D/g, '').length < 7}>
          {busy ? 'Saving' : 'Never call this number'}
        </button>
      </form>
      <p className="status" role="status">{problem ?? (done ? "Done. We won't call that number again." : '')}</p>
    </div>
  );
}
