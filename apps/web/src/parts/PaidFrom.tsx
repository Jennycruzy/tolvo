import { amount } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';

/** Where this deposit's dollars came from, with both transactions. Shown only if they came from another chain. */
export function PaidFrom() {
  const { config, deposit, payment } = useSession();
  const other = config?.otherChain;
  if (!other || !payment?.hash || payment.deposit !== deposit?.address) return null;
  return (
    <p className="paid-from">
      You paid {amount(BigInt(payment.amount), 'USDC')} on {other.name} and it was on Stellar {payment.seconds} seconds later.{' '}
      <a href={`${other.explorer}/tx/${payment.paid}`} target="_blank" rel="noreferrer">Paid on {other.name}</a>,{' '}
      <a href={`${config.explorer}/tx/${payment.hash}`} target="_blank" rel="noreferrer">arrived on Stellar</a>.
    </p>
  );
}
