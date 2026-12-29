import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { Refusal } from './codes.ts';
import type { Desk, ToBrowser } from './desk.ts';

const PATH = '/api/meter';
/** Seconds are signed a few at a time. Anything much longer is not a payment. */
const MOST_SECONDS = 30;

type Told = ToBrowser | { type: 'refused'; code: string; message: string };

/** One connection per call: signed seconds come in, what the phone is doing goes out. A dropped one can be opened again. */
export function takePayments(server: Server, desk: Pick<Desk, 'begin' | 'paid' | 'hangUp'>): void {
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

function connect(ws: WebSocket, callId: string, again: string | undefined, desk: Pick<Desk, 'begin' | 'paid' | 'hangUp'>): void {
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
  try {
    desk.begin(callId, tell, again);
  } catch (error) {
    return refuse(error);
  }
  ws.on('message', (raw) => {
    try {
      const message = JSON.parse(String(raw)) as { type?: string; seconds?: { second: number; signature: string }[] };
      if (message.type === 'paid' && Array.isArray(message.seconds) && message.seconds.length <= MOST_SECONDS) {
        desk.paid(callId, message.seconds).catch(refuse);
      } else if (message.type === 'hang_up') {
        desk.hangUp(callId);
      }
    } catch (error) {
      refuse(error);
    }
  });
}
