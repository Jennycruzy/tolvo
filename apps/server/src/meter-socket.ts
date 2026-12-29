import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { Refusal } from './codes.ts';
import type { Desk, Quote, ToBrowser } from './desk.ts';
import { readShown } from './shown.ts';

const PATH = '/api/meter';
/** Seconds are signed a few at a time. Anything much longer is not a payment. */
const MOST_SECONDS = 30;

type Told = ToBrowser | { type: 'refused'; code: string; message: string }
  /** The price for going on with the caller's own money, or why that is not possible. The call itself is not touched. */
  | { type: 'carry_on'; quote: Quote };
type Takes = Pick<Desk, 'begin' | 'paid' | 'hangUp' | 'carryOn' | 'stayFree'>;

/** One connection per call: signed seconds come in, what the phone is doing goes out. A dropped one can be opened again. */
export function takePayments(server: Server, desk: Takes): void {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });
  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    // Without a listener, one visitor's broken connection would stop the whole service.
    socket.on('error', () => socket.destroy());
    const [path, query] = (request.url ?? '').split('?');
    if (path !== PATH) return void socket.destroy();
    const asked = new URLSearchParams(query);
    sockets.handleUpgrade(request, socket, head, (ws) => connect(ws, asked.get('call') ?? '', asked.get('again') ?? undefined, desk));
  });
}

function connect(ws: WebSocket, callId: string, again: string | undefined, desk: Takes): void {
  // Raised when a message is too long or badly formed. The connection closes, and the call ends when its paid seconds do.
  ws.on('error', () => ws.terminate());
  const tell = (message: Told) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const refuse = (error: unknown) => {
    const refusal = error instanceof Refusal ? error : new Refusal('BAD_REQUEST');
    tell({ type: 'refused', code: refusal.code, message: refusal.message });
    ws.close();
  };
  const cannotCarryOn = (error: unknown) => {
    if (!(error instanceof Refusal)) console.error('carrying on:', (error as Error).message);
    desk.stayFree(callId);
    tell({ type: 'cannot_carry_on', message: (error instanceof Refusal ? error : new Refusal('CANNOT_CARRY_ON')).message });
  };
  try {
    desk.begin(callId, tell, again);
  } catch (error) {
    return refuse(error);
  }
  ws.on('message', (raw) => {
    try {
      const message = JSON.parse(String(raw)) as { type?: string; seconds?: { second: number; signature: string }[]; bill?: string; deposit?: string; pass?: unknown };
      if (message.type === 'paid' && Array.isArray(message.seconds) && message.seconds.length <= MOST_SECONDS) {
        desk.paid(callId, message.seconds, message.bill).catch(message.bill && message.bill !== callId ? cannotCarryOn : refuse);
      } else if (message.type === 'carry_on' && typeof message.deposit === 'string') {
        desk.carryOn(callId, message.deposit, readShown(message.deposit, message.pass)).then((quote) => tell({ type: 'carry_on', quote }), cannotCarryOn);
      } else if (message.type === 'stay_free') {
        desk.stayFree(callId);
      } else if (message.type === 'hang_up') {
        desk.hangUp(callId);
      }
    } catch (error) {
      refuse(error);
    }
  });
}
