import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';
import { TelnyxLine, dialName } from '../src/phone/telnyx.ts';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
const NUMBER = '+13034997111';
const realFetch = globalThis.fetch;
let asked: { path: string; body: Record<string, unknown> }[];
let heard: string[];
let line: TelnyxLine;

beforeEach(() => {
  asked = [];
  heard = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace('https://api.telnyx.com/v2', '');
    asked.push({ path, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
    if (path.endsWith('/token')) return new Response('login', { headers: { 'content-type': 'text/plain' } });
    return Response.json({ data: { id: 'cred' } });
  }) as typeof fetch;
  line = new TelnyxLine({ apiKey: 'k', connectionId: 'c', publicKey: rawKey, callerNumber: '+12025550100' }, {
    answered: (id) => heard.push(`answered ${id}`),
    ended: (id, _at, why) => heard.push(`ended ${id} ${why}`),
  });
});
afterEach(() => { globalThis.fetch = realFetch; });

let serial = 0;
const message = (type: string, side: string, more: object = {}) =>
  JSON.stringify({ data: { id: `m${++serial}`, event_type: type, occurred_at: new Date().toISOString(), payload: { call_control_id: side, ...more } } });
const phoneState = { client_state: Buffer.from('phone:abc').toString('base64') };
const commands = () => asked.filter(({ path }) => path.startsWith('/calls/')).map(({ path }) => path.split('/').slice(2).join('/'));

test('accepts only fresh messages signed by the phone company', () => {
  const body = message('call.hangup', 'x');
  const now = Date.now();
  const at = String(Math.floor(now / 1000));
  const signed = (stamp: string, text = body) => sign(null, Buffer.from(`${stamp}|${text}`), privateKey).toString('base64');
  assert.equal(line.accepts(body, signed(at), at, now), true);
  assert.equal(line.accepts(`${body} `, signed(at), at, now), false, 'changed text');
  assert.equal(line.accepts(body, signed(at), String(Number(at) + 1), now), false, 'changed time');
  assert.equal(line.accepts(body, signed(at), at, now + 6 * 60_000), false, 'old message');
  assert.equal(line.accepts(body, '', at, now), false, 'no signature');
});

test('hangs up a browser call that nobody paid for', async () => {
  await line.handle(message('call.initiated', 'stranger', { to: NUMBER }));
  assert.deepEqual(commands(), ['stranger/actions/hangup']);
});

test('joins a paid call to the number only our server knows, with a hard time limit', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: `sip:${dialName('abc')}@sip.telnyx.com` }));
  const transfer = asked.at(-1)!;
  assert.equal(transfer.path, '/calls/browser/actions/transfer');
  assert.equal(transfer.body.to, NUMBER);
  assert.equal(transfer.body.time_limit_secs, 190);
});

test('the clock starts when the far phone answers, not the browser side', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.handle(message('call.answered', 'browser'));
  assert.deepEqual(heard, []);
  await line.handle(message('call.initiated', 'phone', phoneState));
  const answered = message('call.answered', 'phone', phoneState);
  await line.handle(answered);
  await line.handle(answered);
  assert.deepEqual(heard, ['answered abc'], 'a repeated message changes nothing');
});

test('hanging up ends both sides, and an unanswered phone is reported as such', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.handle(message('call.initiated', 'phone', phoneState));
  await line.handle(message('call.hangup', 'phone', { ...phoneState, hangup_cause: 'timeout' }));
  assert.deepEqual(heard, ['ended abc no_answer']);
  await line.hangUp('abc');
  assert.deepEqual(commands().filter((c) => c.endsWith('hangup')).sort(), ['browser/actions/hangup', 'phone/actions/hangup']);
});
