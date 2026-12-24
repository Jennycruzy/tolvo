import type { ReactNode } from 'react';
import { clock } from '../lib/format.ts';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

/** Rolling number wheels, like the counter in an old payphone. */
export function Drums({ seconds, dark = false }: { seconds: number; dark?: boolean }) {
  const text = clock(seconds);
  return (
    <div className={`drums${dark ? ' drums-dark' : ''}`} role="img" aria-label={`${text} on the clock`}>
      {[...text].map((character, index) => {
        const place = text.length - index;
        if (character === ':') return <span key="colon" className="colon" aria-hidden="true">:</span>;
        return (
          <span key={place} className="drum" aria-hidden="true">
            <span className="wheel" style={{ transform: `translateY(${-Number(character) * 10}%)` }}>
              {Array.from({ length: 10 }, (_, digit) => <i key={digit}>{digit}</i>)}
            </span>
          </span>
        );
      })}
    </div>
  );
}

export function Payphone({ children, label }: { children: ReactNode; label?: string }) {
  return <section className="payphone" aria-label={label}>{children}</section>;
}

export function Window({ top, main, bottom, dark = false }: { top: ReactNode; main: ReactNode; bottom: ReactNode; dark?: boolean }) {
  return (
    <div className={`window${dark ? ' window-dark' : ''}`}>
      <div className="window-row">{top}</div>
      {main}
      <div className="window-row window-money">{bottom}</div>
    </div>
  );
}

/** The payment line: a pulse for every second paid, flat once payments stop. */
export function PayLine({ alive }: { alive: boolean }) {
  return (
    <svg className={`payline${alive ? ' alive' : ''}`} viewBox="0 0 400 24" preserveAspectRatio="none" aria-hidden="true">
      <path className="beat" d="M0 12h30l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h34l5-9 6 18 5-9h20" />
      <path className="flat" d="M0 12h400" />
    </svg>
  );
}

export function Keypad({ onKey, disabled = false }: { onKey?: (key: string) => void; disabled?: boolean }) {
  return (
    <div className="keypad">
      {KEYS.map((key) => (
        <button key={key} type="button" className="key" disabled={disabled || !onKey} onClick={() => onKey?.(key)}>{key}</button>
      ))}
    </div>
  );
}
