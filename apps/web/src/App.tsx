import { useEffect } from 'react';
import { Link, usePath } from './lib/router.tsx';
import { SessionProvider } from './lib/session.tsx';
import { Company } from './pages/Company.tsx';
import { Directory } from './pages/Directory.tsx';
import { FreeCall } from './pages/FreeCall.tsx';
import { Landing } from './pages/Landing.tsx';
import { Money } from './pages/Money.tsx';
import { NeverCall } from './pages/NeverCall.tsx';
import { Phone } from './pages/Phone.tsx';
import { ReceiptPage } from './pages/Receipt.tsx';
import { Status } from './pages/Status.tsx';

function Page({ path }: { path: string }) {
  if (path === '/app') return <Phone />;
  if (path === '/app/free') return <FreeCall />;
  if (path === '/app/company') return <Company />;
  if (path === '/app/money') return <Money />;
  if (path === '/app/never-call') return <NeverCall />;
  if (path === '/app/status') return <Status />;
  if (path === '/app/directory') return <Directory />;
  const call = /^\/app\/calls\/([0-9a-f]{24})$/.exec(path);
  if (call) return <ReceiptPage id={call[1]!} />;
  return <div className="sheet"><h1>There's nothing at this address</h1><Link className="button" href="/app">Go to the phone</Link></div>;
}

export function App() {
  const path = usePath();
  useEffect(() => {
    document.title = path === '/' ? 'Tolvo: call real phones and pay by the second' : path === '/app/company' ? 'Pay for your callers, Tolvo' : path === '/app/free' ? 'Call free, Tolvo' : path === '/app/money' ? 'Your deposit, Tolvo' : path === '/app/never-call' ? 'Never call my number, Tolvo' : path === '/app/status' ? 'Status, Tolvo' : path === '/app/directory' ? 'Directory, Tolvo' : path.startsWith('/app/calls') ? 'Phone bill, Tolvo' : 'Phone, Tolvo';
  }, [path]);
  if (path === '/') return <Landing />;
  return (
    <SessionProvider>
      <header className="bar">
        <Link href="/" className="logo">Tolvo</Link>
        <nav aria-label="Main"><Link href="/app">Phone</Link><Link href="/app/company">Companies</Link><Link href="/app/directory">Directory</Link><Link href="/app/money">Money</Link><Link href="/app/status">Status</Link></nav>
      </header>
      <main><Page path={path} /></main>
    </SessionProvider>
  );
}
