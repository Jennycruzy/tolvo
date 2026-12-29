import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { Refusal } from '../src/codes.ts';
import { takePayments } from '../src/meter-socket.ts';

const UPGRADE = 'Host: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n';

async function site() {
  const paid: unknown[] = [];
  const server = createServer((_request, response) => response.end('up'));
  takePayments(server, {
    begin: (id) => { if (id !== 'known') throw new Refusal('QUOTE_GONE'); },
    paid: async (_id, seconds) => { paid.push(seconds); },
    hangUp: () => undefined,
    carryOn: async () => { throw new Refusal('DEPOSIT_LOW'); },
    stayFree: () => undefined,
  });
  await new Promise<void>((ready) => { server.listen(0, '127.0.0.1', ready); });
  const { port } = server.address() as AddressInfo;
  return {
    paid, port,
    open: (call: string) => new WebSocket(`ws://127.0.0.1:${port}/api/meter?call=${call}`),
    up: async () => (await fetch(`http://127.0.0.1:${port}/`)).text(),
    stop: () => { server.closeAllConnections(); server.close(); },
  };
}

test('no address, however malformed, can stop the service', async () => {
  const { port, up, stop } = await site();
  for (const path of ['//', '/', 'http://', '/api/meter%', '*']) {
    await new Promise<void>((closed) => {
      const socket = connect(port, '127.0.0.1', () => socket.write(`GET ${path} HTTP/1.1\r\n${UPGRADE}`));
      socket.on('error', () => undefined).on('close', () => closed()).resume();
    });
    assert.equal(await up(), 'up', path);
  }
  stop();
});

test('a message that is too long closes its own connection and nothing else', async () => {
  const { open, up, paid, stop } = await site();
  const bad = open('known');
  const good = open('known');
  await Promise.all([bad, good].map((ws) => new Promise((ready) => { ws.on('open', ready); })));
  const closed = new Promise((done) => { bad.on('error', () => undefined).on('close', done); });
  bad.send('x'.repeat(40_000));
  await closed;
  assert.equal(await up(), 'up');
  good.send(JSON.stringify({ type: 'paid', seconds: [{ second: 1, signature: 'ab' }] }));
  while (paid.length === 0) await new Promise((next) => setTimeout(next, 5));
  assert.deepEqual(paid, [[{ second: 1, signature: 'ab' }]]);
  good.terminate();
  stop();
});

test('a call that cannot begin says why', async () => {
  const { open, stop } = await site();
  const said = await new Promise((done) => { open('unknown').on('message', (raw) => done(JSON.parse(String(raw)))); });
  assert.equal((said as { code: string }).code, 'QUOTE_GONE');
  stop();
});
