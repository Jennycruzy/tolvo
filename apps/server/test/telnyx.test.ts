import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { TelnyxLine, dialName } from '../src/phone/telnyx.ts';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawKey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
const NUMBER = '+13034997111';
const realFetch = globalThis.fetch;
let asked: { path: string; body: Record<string, unknown> }[];
let heard: string[];
let records: Record<string, unknown>[];
let line: TelnyxLine;

beforeEach(() => {
  asked = [];
  heard = [];
  records = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace('https://api.telnyx.com/v2', '');
    asked.push({ path, body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown> });
    if (path.endsWith('/token')) return new Response('login', { headers: { 'content-type': 'text/plain' } });
    return Response.json({ data: { id: 'cred' } });
  }) as typeof fetch;
  line = new TelnyxLine({ apiKey: 'k', connectionId: 'c', publicKey: rawKey, callerNumber: '+12025550100' }, {
    answered: (id) => heard.push(`answered ${id}`),
    ended: (id, _at, why) => heard.push(`ended ${id} ${why}`),
    record: (id, record) => records.push({ id, ...record }),
  });
});
afterEach(() => { globalThis.fetch = realFetch; });

let serial = 0;
const message = (type: string, side: string, more: object = {}, at = Date.now()) =>
  JSON.stringify({ data: { id: `m${++serial}`, event_type: type, occurred_at: new Date(at).toISOString(), payload: { call_control_id: side, ...more } } });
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
  assert.equal(transfer.body.privacy, 'none');
});

test('can keep the number we call from hidden', async () => {
  const shy = new TelnyxLine({ apiKey: 'k', connectionId: 'c', publicKey: rawKey, callerNumber: '+12025550100', hideCaller: true }, {
    answered: () => undefined, ended: () => undefined,
  });
  await shy.prepare({ id: 'abc', number: NUMBER, maxSeconds: 60 });
  await shy.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  assert.equal(asked.at(-1)!.body.privacy, 'id');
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

/** A paid call that reached a real phone and was answered at `answeredAt`. */
async function answeredCall(answeredAt: number): Promise<void> {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.handle(message('call.initiated', 'phone', phoneState));
  await line.handle(message('call.answered', 'phone', phoneState, answeredAt));
}

test("the phone company's own clock gives the seconds on the bill, rounded up", async () => {
  const answeredAt = Date.now() - 20_000;
  await answeredCall(answeredAt);
  await line.handle(message('call.hangup', 'phone', phoneState, answeredAt + 13_200));
  assert.deepEqual(records, [{ id: 'abc', seconds: 14 }]);
  assert.deepEqual(heard, ['answered abc', 'ended abc hung_up']);
});

test('a call nobody answered leaves no record of seconds', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.handle(message('call.initiated', 'phone', phoneState));
  await line.handle(message('call.hangup', 'phone', { ...phoneState, hangup_cause: 'timeout' }));
  assert.deepEqual(records, []);
});

test('what the call cost arrives after it ends, for both sides, and only the phone side sets billed seconds', async () => {
  const answeredAt = Date.now() - 20_000;
  await answeredCall(answeredAt);
  await line.handle(message('call.hangup', 'phone', phoneState, answeredAt + 13_200));
  await line.hangUp('abc');
  await line.handle(message('call.cost', 'phone', { billed_duration_secs: 60, total_cost: '0.0070' }));
  await line.handle(message('call.cost', 'browser', { billed_duration_secs: 60, total_cost: 0.002 }));
  assert.deepEqual(records.slice(1), [
    { id: 'abc', billedSeconds: 60, costMicroDollars: 7000 },
    { id: 'abc', billedSeconds: undefined, costMicroDollars: 2000 },
  ]);
});

test('the signed charge is kept as it arrived, but never one with a phone number in it', async () => {
  await answeredCall(Date.now() - 5_000);
  const signed = { timestamp: '1', signature: 's' };
  const cost = { ...phoneState, billed_duration_secs: 60, total_cost: '0.0070' };
  const body = message('call.cost', 'phone', cost);
  await line.handle(body, Date.now(), signed);
  assert.deepEqual(records.at(-1)!.notice, { body, ...signed });
  for (const leak of [{ from: '+2348012345678' }, { to: NUMBER.slice(1) }, { note: 'from 12025550100' }]) {
    await line.handle(message('call.cost', 'phone', { ...cost, ...leak }), Date.now(), signed);
    assert.equal(records.at(-1)!.notice, undefined, JSON.stringify(leak));
  }
  await line.handle(message('call.cost', 'browser', { ...cost, client_state: null }), Date.now(), signed);
  assert.equal(records.at(-1)!.notice, undefined, 'only the phone side is the call');
});

test('a cost message with nonsense in it records nothing false', async () => {
  await answeredCall(Date.now() - 5_000);
  await line.handle(message('call.cost', 'phone', { billed_duration_secs: 'sixty', total_cost: 'free' }));
  assert.deepEqual(records, [{ id: 'abc', billedSeconds: undefined, costMicroDollars: undefined }]);
});

test('a cost message for a call we never placed is ignored', async () => {
  await line.handle(message('call.cost', 'stranger', { billed_duration_secs: 60, total_cost: '9.99' }));
  assert.deepEqual(records, []);
  assert.deepEqual(commands(), []);
});

test('health is asked of the phone company at most once a minute', async () => {
  const now = Date.now();
  globalThis.fetch = (async (url: string | URL) => {
    asked.push({ path: String(url).replace('https://api.telnyx.com/v2', ''), body: {} });
    return Response.json({ data: { available_credit: '4.87', balance: '4.87' } });
  }) as typeof fetch;
  assert.deepEqual(await line.health(now), { up: true, credit: '4.87' });
  assert.deepEqual(await line.health(now + 30_000), { up: true, credit: '4.87' });
  assert.equal(asked.length, 1);
  await line.health(now + 61_000);
  assert.equal(asked.length, 2);
});

test('a phone company that refuses or times out is reported as down, not as an error', async () => {
  globalThis.fetch = (async () => Response.json({ errors: [{ code: '10009', detail: 'Authentication failed' }] }, { status: 401 })) as typeof fetch;
  assert.deepEqual(await line.health(), { up: false, credit: null });
});

test('reads a code to whoever answers, and pressing 9 asks to be left alone', async () => {
  const alone: string[] = [];
  const codes = new TelnyxLine({ apiKey: 'k', connectionId: 'c', publicKey: rawKey, callerNumber: '+12025550100', hideCaller: true, codeAppId: 'app' }, {
    answered: () => heard.push('answered'), ended: () => heard.push('ended'),
  }, (id) => alone.push(id));
  const state = { client_state: Buffer.from('code:xyz').toString('base64') };
  await codes.readCode('xyz', NUMBER, '012345');
  const call = asked.at(-1)!;
  assert.deepEqual([call.path, call.body.connection_id, call.body.to, call.body.privacy], ['/calls', 'app', NUMBER, 'id']);
  await codes.handle(message('call.initiated', 'out', state));
  assert.deepEqual(commands(), [], 'our own call is not taken for a stranger\'s');
  await codes.handle(message('call.answered', 'out', state));
  assert.match(String(asked.at(-1)!.body.payload), /0, 1, 2, 3, 4, 5\./);
  await codes.handle(message('call.gather.ended', 'out', { ...state, digits: '9' }));
  assert.deepEqual([alone, commands()], [['xyz'], ['out/actions/gather_using_speak', 'out/actions/hangup']]);
  assert.deepEqual(heard, [], 'no paid call was touched');
});

test('a hang-up that fails is tried again until it works', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.handle(message('call.initiated', 'phone', phoneState));
  const errors = mock.method(console, 'error', () => undefined);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const answer = globalThis.fetch;
    let failing = 2;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const done = await answer(url, init);
      return String(url).endsWith('/phone/actions/hangup') && failing-- > 0
        ? Response.json({ errors: [{ code: '10007', detail: 'try later' }] }, { status: 500 }) : done;
    }) as typeof fetch;
    let over = false;
    void line.hangUp('abc').then(() => { over = true; });
    for (let i = 0; i < 500 && !over; i++) {
      await new Promise((next) => setImmediate(next));
      mock.timers.tick(100);
    }
    assert.equal(over, true);
    assert.equal(commands().filter((command) => command.endsWith('actions/hangup')).length, 4, 'three times for the phone, once for the browser');
    const logged = errors.mock.calls.map(({ arguments: said }) => String(said[0]));
    assert.deepEqual(logged.filter((line) => !/ExperimentalWarning/.test(line)), ['telnyx hang-up failed:', 'telnyx hang-up failed:'], 'each failure is in the log');
  } finally {
    mock.timers.reset();
    errors.mock.restore();
  }
});

test('a phone that starts ringing after the caller hung up is hung up too', async () => {
  await line.prepare({ id: 'abc', number: NUMBER, maxSeconds: 180 });
  await line.handle(message('call.initiated', 'browser', { to: dialName('abc') }));
  await line.hangUp('abc');
  await line.handle(message('call.initiated', 'phone', phoneState));
  assert.equal(asked.at(-1)!.path, '/calls/phone/actions/hangup');
});
