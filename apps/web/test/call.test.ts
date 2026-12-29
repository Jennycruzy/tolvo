import { Socket } from './browser.ts';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { Keypair } from '@stellar/stellar-sdk';
import type { Quote, SiteConfig } from '../src/lib/api.ts';
import { Call, type CallView } from '../src/lib/call.ts';

const quote = {
  id: 'abc', deposit: 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6', settledBefore: '0', deposited: '100000000', ratePerSecond: '3334', maxSeconds: 180,
} as unknown as Quote;
let view: CallView;
let call: Call;

beforeEach(() => {
  let now = 0;
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  mock.method(performance, 'now', () => now);
  tick = (ms) => { for (let left = ms; left > 0; left -= 100) { now += 100; mock.timers.tick(100); } };
  Socket.all = [];
  call = new Call({ passphrase: 'x' } as SiteConfig, Keypair.random(), quote, {} as HTMLAudioElement, (next) => { view = next; });
});
let tick: (ms: number) => void;
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

const secondsIn = (socket: Socket) => socket.sent.filter(({ type }) => type === 'paid').flatMap(({ seconds }) => (seconds as { second: number }[]).map(({ second }) => second));

test('a connection that drops in a call is opened again, and every second reaches the meter', () => {
  const [first] = Socket.all;
  first!.open();
  assert.deepEqual(secondsIn(first!), [1, 2, 3, 4, 5]);
  first!.say({ type: 'answered', talkedMs: 0, again: 'secret' });
  tick(3_000);
  first!.close();
  assert.equal(view.phase, 'talking');
  tick(1_000);
  const second = Socket.all[1]!;
  assert.match(second.url, /call=abc&again=secret$/);
  second.open();
  second.say({ type: 'answered', talkedMs: 4_000, again: 'secret' });
  tick(1_000);
  assert.deepEqual([...new Set(secondsIn(second))], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'also those signed while it was away');
  second.say({ type: 'ended', sentence: 'You hung up.', seconds: 5, charge: '16670' });
  assert.equal(view.phase, 'ended');
  assert.equal(view.seconds, 5);
});

test('if it cannot come back, the caller is told, and nothing more is signed', () => {
  Socket.all[0]!.open();
  Socket.all[0]!.say({ type: 'answered', talkedMs: 0, again: 'secret' });
  Socket.all[0]!.close();
  for (let i = 1; i < 20 && view.phase === 'talking'; i++) { tick(4_100); Socket.all[i]?.close(); }
  assert.equal(view.phase, 'ended');
  assert.match(view.sentence!, /lost the connection/);
  const { paidThrough } = view;
  tick(5_000);
  assert.equal(view.paidThrough, paidThrough);
});

test('hanging up while the connection is away is told as soon as it is back', () => {
  Socket.all[0]!.open();
  Socket.all[0]!.say({ type: 'answered', talkedMs: 0, again: 'secret' });
  Socket.all[0]!.close();
  call.hangUp();
  tick(100);
  Socket.all[1]!.open();
  assert.deepEqual(Socket.all[1]!.sent, [{ type: 'hang_up' }]);
});

const later = { ...quote, id: 'own-part', ratePerSecond: '3334', maxSeconds: 60 } as Quote;
const short = (agreed: boolean) => {
  Socket.all = [];
  call = new Call({ passphrase: 'x' } as SiteConfig, () => new Uint8Array(64), { ...quote, maxSeconds: 10 }, {} as HTMLAudioElement, (next) => { view = next; }, { deposit: quote.deposit, key: Keypair.random(), agreed });
  const socket = Socket.all[0]!;
  socket.open();
  socket.say({ type: 'answered', talkedMs: 0, again: 'secret' });
  return socket;
};
const paidOn = (socket: Socket, bill: string) => socket.sent.filter((one) => one.type === 'paid' && one.bill === bill).flatMap(({ seconds }) => (seconds as { second: number }[]).map(({ second }) => second));

test('after the free part the caller\'s own seconds follow without a gap, but only once they said so', () => {
  const socket = short(false);
  tick(4_000);
  assert.equal(socket.sent.some(({ type }) => type === 'carry_on'), false);
  call.carryOn();
  assert.deepEqual(socket.sent.at(-1), { type: 'carry_on', deposit: quote.deposit });
  socket.say({ type: 'carry_on', quote: later });
  assert.deepEqual(paidOn(socket, 'own-part'), [1, 2, 3, 4, 5]);
  tick(6_000);
  assert.deepEqual([view.own, call.billId], ['ready', 'abc']);
  socket.say({ type: 'carried_on', call: 'own-part' });
  tick(3_000);
  assert.deepEqual([view.own, call.billId], ['paying', 'own-part']);
  assert.deepEqual(paidOn(socket, 'own-part'), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(paidOn(socket, 'abc').length, 10, 'nothing past the free part is asked of the company');
  assert.equal(view.paidThrough, 18);
  call.stopPaying();
  tick(3_000);
  assert.equal(paidOn(socket, 'own-part').length, 8);
});

test('agreed to before the call, it is asked for by itself, and a no leaves the free call alone', () => {
  const socket = short(true);
  assert.equal(socket.sent.at(-1)!.type, 'carry_on');
  socket.say({ type: 'cannot_carry_on', message: 'Your deposit is too small for a call. Add more first.' });
  assert.deepEqual([view.phase, view.own, view.note], ['talking', 'no', 'Your deposit is too small for a call. Add more first.']);
  tick(2_000);
  assert.deepEqual(paidOn(socket, 'own-part'), []);
});

test('changing your mind stops your own money from being offered', () => {
  const socket = short(true);
  socket.say({ type: 'carry_on', quote: later });
  call.stayFree();
  assert.equal(socket.sent.at(-1)!.type, 'stay_free');
  const signed = paidOn(socket, 'own-part').length;
  tick(3_000);
  assert.deepEqual([paidOn(socket, 'own-part').length, view.own], [signed, 'no']);
});
