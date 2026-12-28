import type { Server } from 'node:http';
import { serve } from '@hono/node-server';
import { WebSocketServer, type WebSocket } from 'ws';
import { buildApi } from './api.ts';
import { Arrivals } from './arrivals.ts';
import { Chain } from './chain.ts';
import { Collect } from './collect.ts';
import { Refusal } from './codes.ts';
import { config } from './config.ts';
import { Desk, type ToBrowser } from './desk.ts';
import { TestDollars, takesDollars } from './dollars.ts';
import { LINES } from './lines.ts';
import { OwnLines } from './own-lines.ts';
import { EchoLine } from './phone/echo.ts';
import { TelnyxLine } from './phone/telnyx.ts';
import { Prices } from './prices.ts';
import { Store } from './store.ts';

const chain = new Chain(config.network);
const store = new Store(config.databasePath);
const prices = new Prices(chain);
// Test dollars exist only where accounts are free. Real ones are taken once the collecting account can hold them.
const free = config.network.friendbotUrl !== null;
const testDollars = free ? new TestDollars(chain, { collect: config.collectKey, gifts: config.feeKey }) : null;
const dollars = testDollars ?? { ready: await takesDollars(chain, config.collectKey) };
const { tokens } = config.network;
const accepts = (token: string) => token === tokens.XLM || (token === tokens.USDC && dollars.ready);
const ownLines: OwnLines | undefined = config.network.collect && config.telnyx?.codeAppId ? new OwnLines(store, {
  secret: config.numberHashKey, perDay: config.codeCallsPerDay, realCallsPerHour: config.realCallsPerHour, realCallsOff: config.realCallsOff,
  mark: (number): string => desk.markOf(number), ring: (id, number, code): Promise<void> => telnyx!.readCode(id, number, code),
}) : undefined;
const collect: Collect | undefined = config.network.collect ? new Collect(chain, store, {
  collectKey: config.collectKey, sponsorKey: config.feeKey, secret: config.numberHashKey, price: (token) => prices.of(token), accepts,
  // Where money is real, the account that funds our lines holds only XLM.
  ownToken: free ? tokens.USDC : tokens.XLM,
  ownPool: free ? undefined : 200_000n,
  ownLines,
}) : undefined;
const desk: Desk = new Desk(chain, store, (token) => prices.of(token), {
  collectKey: config.collectKey,
  dailyBudgetCents: config.dailyBudgetCents,
  realCallsPerHour: config.realCallsPerHour,
  realCallsOff: config.realCallsOff,
  typedCalls: config.typedCalls,
  longestCallSeconds: config.longestCallSeconds,
  dialledCallsPerDay: config.dialledCallsPerDay,
  realLines: 2,
  numberHashKey: config.numberHashKey,
  accepts,
}, collect);
const telnyx = config.telnyx ? new TelnyxLine(config.telnyx, desk, (id) => ownLines?.refused(id)) : null;
desk.usePhones({ echo: new EchoLine(desk), real: telnyx });

for (const key of [config.feeKey, config.collectKey]) {
  const missing = await chain.rpc.getAccount(key.publicKey()).then(() => false, () => true);
  if (missing && !config.network.friendbotUrl) throw new Error(`Account ${key.publicKey()} has no money on this network`);
  if (missing) await fetch(`${config.network.friendbotUrl!}?addr=${key.publicKey()}`);
}
if (testDollars) {
  await testDollars.stock();
  setInterval(() => void testDollars.stock(), 3_600_000).unref();
}
// Not awaited: a visitor can call at once, and pay from the other chain as soon as its stock is there.
const arrivals = new Arrivals(chain, store, config.feeKey);
if (free) {
  void arrivals.stock();
  setInterval(() => void arrivals.stock(), 600_000).unref();
  setInterval(() => void arrivals.finishWaiting(), 30_000).unref();
}
// Our money behind our own lines, so anyone can ring them free. Not awaited: the rest works without it.
if (collect && (free ? dollars.ready : config.ownLines.length > 0)) {
  const ours = LINES.filter((line) => !line.hidden && (free || config.ownLines.includes(line.id)) && (line.number === null || (telnyx && !config.realCallsOff)));
  void collect.stock(ours);
  setInterval(() => void collect.stock(ours), 300_000).unref();
}
await desk.recover();
setInterval(() => void desk.settleWaiting(), 30_000).unref();

const app = buildApi({ config, chain, store, desk, prices, telnyx, dollars, arrivals, collect, ownLines });
const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (at) => {
  // Fingerprint accounts are tied to a site's name. An address made of numbers is not a name, so print localhost.
  const name = config.host === '127.0.0.1' ? 'localhost' : config.host;
  console.log(`Tolvo is on http://${name}:${at.port} (${config.network.name}, phone company: ${telnyx ? 'Telnyx' : 'none, echo line only'})`);
}) as Server;

const sockets = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
server.on('upgrade', (request, socket, head) => {
  const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
  if (pathname !== '/api/meter') return socket.destroy();
  sockets.handleUpgrade(request, socket, head, (ws) => meter(ws, searchParams.get('call') ?? ''));
});

/** One connection per call: signed seconds come in, what the phone is doing goes out. */
function meter(ws: WebSocket, callId: string): void {
  const tell = (message: ToBrowser | { type: 'refused'; code: string; message: string }) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const refuse = (error: unknown) => {
    const refusal = error instanceof Refusal ? error : new Refusal('BAD_REQUEST');
    tell({ type: 'refused', code: refusal.code, message: refusal.message });
    ws.close();
  };
  try {
    desk.begin(callId, tell);
  } catch (error) {
    return refuse(error);
  }
  ws.on('message', (raw) => {
    try {
      const message = JSON.parse(String(raw)) as { type?: string; seconds?: { second: number; signature: string }[] };
      if (message.type === 'paid' && Array.isArray(message.seconds) && message.seconds.length <= 30) {
        desk.paid(callId, message.seconds).catch(refuse);
      } else if (message.type === 'hang_up') {
        desk.hangUp(callId);
      }
    } catch (error) {
      refuse(error);
    }
  });
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void desk.stop().finally(() => process.exit(0));
    setTimeout(() => process.exit(1), 20_000).unref();
  });
}
