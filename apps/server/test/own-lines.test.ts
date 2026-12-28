import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import type { Refusal } from '../src/codes.ts';
import { OwnLines, type OwnLineSettings } from '../src/own-lines.ts';
import { Store } from '../src/store.ts';

const NUMBER = '+12125550142';
const ACCOUNT = 'CDNYMUBPMPBD3B2YD5KMRRPEVELV4SR5Y4KML3VWKSVJJAXLO3S6FFH6';
const OTHER = 'CDVWJW2T4IVR6BHPD6654JDZQXL4JUKLTI2TE3KGMTD2LRHV5HZC4ZNZ';
const HOUR = 3_600_000;
const NOW = Date.now();
let store: Store;
let rung: { id: string; number: string; code: string }[];
let lines: OwnLines;
const make = (over: Partial<OwnLineSettings> = {}) => new OwnLines(store, {
  secret: 's', perDay: 3, realCallsPerHour: 0, realCallsOff: false, mark: (number) => `mark:${number}`,
  ring: async (id, number, code) => { rung.push({ id, number, code }); }, ...over,
});
const refused = (code: string) => (error: Refusal) => error.code === code;
const add = async (account = ACCOUNT) => {
  const { claim } = await lines.ask(NUMBER, account, 'v', NOW);
  return lines.confirm(claim, rung.at(-1)!.code, NOW);
};

beforeEach(() => { store = new Store(':memory:'); rung = []; lines = make(); });

test('a number becomes a line only after its code is typed back', async () => {
  const { claim, ending } = await lines.ask('+1 (212) 555-0142', ACCOUNT, 'v', NOW);
  assert.equal(ending, '0142');
  assert.deepEqual([rung[0]!.number, /^\d{6}$/.test(rung[0]!.code)], [NUMBER, true]);
  const wrong = rung[0]!.code === '000000' ? '000001' : '000000';
  assert.throws(() => lines.confirm(claim, wrong, NOW), refused('CODE_WRONG'));
  const { line } = lines.confirm(claim, rung[0]!.code, NOW);
  assert.equal(lines.find(line)!.number, NUMBER);
  assert.throws(() => lines.confirm(claim, rung[0]!.code, NOW), refused('CODE_GONE'), 'a code works once');
});

test('only the account that proved the number may put money behind it', async () => {
  const { line } = await add();
  assert.equal(lines.owns(line, ACCOUNT), true);
  assert.equal(lines.owns(line, OTHER), false);
  assert.equal(lines.owns('own-unknown', ACCOUNT), false);
});

test('a code cannot be guessed or used late', async () => {
  const { claim } = await lines.ask(NUMBER, ACCOUNT, 'v', NOW);
  const { code } = rung[0]!;
  assert.throws(() => lines.confirm(claim, code, NOW + 11 * 60_000), refused('CODE_GONE'));
  const wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) assert.throws(() => lines.confirm(claim, wrong, NOW), refused('CODE_WRONG'));
  assert.throws(() => lines.confirm(claim, code, NOW), refused('CODE_GONE'));
});

test('the number is sealed in the database, and its line does not give it away', async () => {
  const { line } = await add();
  assert.equal(JSON.stringify([store.ownLine(line), line]).includes('2125550142'), false);
  assert.equal(make({ secret: 'another' }).find(line), undefined);
});

test('pressing 9 stops every later call to that phone, even on a line already added', async () => {
  const { line } = await add();
  lines.refused(rung[0]!.id);
  assert.equal(lines.find(line), undefined);
  assert.equal(lines.owns(line, ACCOUNT), false);
  await assert.rejects(lines.ask(NUMBER, ACCOUNT, 'v2', NOW + HOUR), refused('NUMBER_BLOCKED'));
});

test('nobody can be pestered with codes', async () => {
  await lines.ask(NUMBER, ACCOUNT, 'v', NOW);
  await assert.rejects(lines.ask(NUMBER, ACCOUNT, 'w', NOW + 60_000), refused('NUMBER_RESTING'));
  await lines.ask(NUMBER, ACCOUNT, 'v', NOW + HOUR);
  await assert.rejects(lines.ask(NUMBER, ACCOUNT, 'w', NOW + 2 * HOUR), refused('NUMBER_LIMIT'));
  await assert.rejects(lines.ask('+12125550143', ACCOUNT, 'v', NOW + 2 * HOUR), refused('CODES_SPENT'), 'one visitor, two a day');
  await lines.ask('+12125550143', ACCOUNT, 'w', NOW + 2 * HOUR);
  await assert.rejects(lines.ask('+12125550144', ACCOUNT, 'x', NOW + 2 * HOUR), refused('CODES_SPENT'), 'three a day for everyone');
  assert.equal(rung.length, 3);
});

test('never rings emergency, premium, closed or listed numbers with a code', async () => {
  for (const [number, code] of [['911', 'BLOCKED_EMERGENCY'], ['+19002345678', 'BLOCKED_NUMBER_TYPE'], ['+2348031234567', 'COUNTRY_CLOSED'], ['+19258257600', 'NOT_YOUR_LINE'], ['+13034997111', 'NOT_YOUR_LINE']] as const) {
    await assert.rejects(lines.ask(number, ACCOUNT, 'v', NOW), refused(code), number);
  }
  assert.equal(rung.length, 0);
});

test('a code call uses up one of the hour\'s real calls, and one that never rang uses nothing', async () => {
  lines = make({ realCallsPerHour: 1 });
  await lines.ask(NUMBER, ACCOUNT, 'v', NOW);
  await assert.rejects(lines.ask('+12125550143', ACCOUNT, 'w', NOW), refused('HOUR_FULL'));
  store = new Store(':memory:');
  lines = make({ ring: async () => { throw new Error('down'); } });
  await assert.rejects(lines.ask(NUMBER, ACCOUNT, 'v', NOW), refused('PHONE_COMPANY_DOWN'));
  assert.equal(store.realCallsSince(0), 0);
  assert.equal(make({ perDay: 0 }).open, false);
});
