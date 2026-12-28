import { useEffect, useMemo, useState } from 'react';
import { api, type Directory as DirectoryData, type ListedLine } from '../lib/api.ts';
import { Link, go } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { friendly } from '../lib/friendly.ts';

const GROUPS: [ListedLine['group'], string][] = [
  ['banks', 'Banks and cards'],
  ['payments', 'Money transfers and payments'],
  ['government', 'Tax, benefits and immigration'],
  ['airlines', 'Airlines'],
  ['study', 'Exams and study'],
  ['other', 'Post, phones and credit files'],
];
const HOLD_MINUTES = 40;

/** "+17132623300" as "+1 713 262 3300". Every listed number is in the US and Canada plan. */
const spaced = (number: string) => number.replace(/^(\+1)(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3 $4');
const dollars = (microDollars: number) => `$${(microDollars / 1e6).toFixed(2)}`;
const day = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
const site = (page: string) => new URL(page).hostname.replace(/^www\./, '');

function Entry({ line, open }: { line: ListedLine; open: boolean }) {
  const notes = [line.abroad ? 'For callers abroad' : null, line.tollFree ? 'Toll-free inside the US and Canada' : null, line.hours].filter(Boolean);
  return (
    <li className="entry">
      <p className="entry-line">
        <strong>{line.name}</strong>
        <span className="dots" aria-hidden="true" />
        <span className="entry-number">{spaced(line.number)}</span>
      </p>
      <p>{line.lineFor}</p>
      <p className="entry-notes">
        {notes.length > 0 && <>{notes.map((note) => note!.replace(/\.$/, '')).join('. ')}. </>}
        <a href={line.source} target="_blank" rel="noreferrer">Number on {site(line.source)}</a>
      </p>
      {line.line && !open && <button type="button" className="plain" aria-label={`Call ${line.name}, ${line.lineFor}`} onClick={() => go(`/app?line=${line.line}`)}>
        Call
      </button>}
      {open && <button type="button" className="plain" aria-label={`Dial ${line.name}, ${line.lineFor}`} onClick={() => go(`/app?dial=${encodeURIComponent(line.number)}`)}>
        Dial
      </button>}
    </li>
  );
}

export function Directory() {
  const { config } = useSession();
  const [book, setBook] = useState<DirectoryData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [wanted, setWanted] = useState('');

  useEffect(() => {
    api<DirectoryData>('/directory').then(setBook, (error: unknown) => setProblem(friendly(error)));
  }, []);

  const found = useMemo(() => {
    const words = wanted.toLowerCase().split(/\s+/).filter(Boolean);
    return (book?.lines ?? []).filter((line) => {
      const text = `${line.name} ${line.lineFor} ${line.number} ${spaced(line.number)}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [book, wanted]);

  if (problem) return <div className="sheet"><h1>We can't show the directory</h1><p>{problem}</p></div>;
  if (!book) return <div className="sheet"><p>Fetching the directory.</p></div>;
  const rate = Number(book.lines[0]?.dollarsPerMinute ?? 0);

  return (
    <div className="book">
      <header className="book-head">
        <h1>Lines you may have to phone from abroad</h1>
        <p>
          {book.lines.length} company and office lines in the US and Canada. Each number was read on the organisation's own page on {day(book.checkedOn)}, and each entry links to that page. We have no connection with any of them.
        </p>
        <p className="lead">{HOLD_MINUTES} minutes on hold costs {dollars(rate * HOLD_MINUTES)}.</p>
        {config?.typedCalls === 'off' && <p className="note">{book.lines.some((line) => line.line) ? 'You can ring the lines with a Call button from here.' : 'These lines are here to read.'}{config.otherSite && <> <a href="/real">With your own money</a> you can dial every one of them.</>}</p>}
        <label className="field">
          <span>Find a line</span>
          <input type="search" value={wanted} placeholder="Bank, airline, tax, passport" onChange={(event) => setWanted(event.target.value)} />
        </label>
      </header>
      <p className="status" role="status">{wanted && `${found.length} of ${book.lines.length} lines`}</p>
      {found.length === 0 ? (
        <p>No line matches that.{config?.typedCalls === 'on' && ' You can still type any US or Canadian number on the phone.'}</p>
      ) : (
        <div className="book-pages">
          {GROUPS.map(([group, title]) => {
            const lines = found.filter((line) => line.group === group);
            return lines.length > 0 && (
              <section key={group} className="book-group" aria-label={title}>
                <h2>{title}</h2>
                <ul>{lines.map((line) => <Entry key={line.number} line={line} open={config !== null && config.typedCalls !== 'off'} />)}</ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
