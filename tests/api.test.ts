/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../server/db';
import { handle } from '../server/routes';

let db: Db;
const now = () => new Date('2026-12-05T06:00:00Z');
const call = async (method: string, path: string, body?: unknown, token?: string) => {
  const res = await handle(
    new Request('http://x/api' + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    { db, jwtSecret: 'test-secret', now },
  );
  return { status: res.status, data: (await res.json()) as any };
};

beforeAll(async () => {
  const pg = new PGlite();
  await pg.exec(readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  db = { query: async (text, params) => (await pg.query(text, params as any[])).rows as any };
});

describe('API end to end', () => {
  const t: Record<string, string> = {};
  let roomId = '';
  let code = '';
  const ids: Record<string, string> = {};

  it('registers and logs in', async () => {
    for (const n of ['Siva', 'Ravi']) {
      const r = await call('POST', '/auth/register', { name: n, email: `${n}@x.in`, password: 'password1' });
      expect(r.status).toBe(201);
      t[n] = r.data.token;
    }
    expect((await call('POST', '/auth/login', { email: 'siva@x.in', password: 'nope' })).status).toBe(401);
    expect((await call('POST', '/auth/login', { email: 'SIVA@x.in', password: 'password1' })).status).toBe(200);
    expect((await call('GET', '/me')).status).toBe(401);
  });

  it('creates a room, joins by code, adds members', async () => {
    const r = await call('POST', '/rooms', { name: 'Room 4B' }, t.Siva);
    roomId = r.data.id;
    const room = await call('GET', `/rooms/${roomId}`, undefined, t.Siva);
    code = room.data.room.inviteCode;
    ids.Siva = room.data.myMemberId;
    expect(room.data.members[0].joinedOn).toBe('2026-12-01');

    // Admin adds Ravi before he has the app, then Ravi joins and picks himself.
    const add = await call('POST', `/rooms/${roomId}/members`, { name: 'Ravi', joinedOn: '2026-11-01' }, t.Siva);
    const pick = await call('GET', `/rooms/join/${code}`, undefined, t.Ravi);
    expect(pick.data.unlinked.map((m: any) => m.name)).toEqual(['Ravi']);
    expect((await call('POST', '/rooms/join', { code, memberId: add.data.id }, t.Ravi)).status).toBe(200);
    ids.Ravi = add.data.id;

    for (const [n, odd] of [['Kumar', false], ['Vijay', false], ['Mani', false], ['Arun', true]] as const) {
      const a = await call('POST', `/rooms/${roomId}/members`, { name: n, joinedOn: '2026-11-01', oddMan: odd }, t.Siva);
      ids[n] = a.data.id;
    }
    // Non-admin cannot add members, and outsiders cannot see the room.
    expect((await call('POST', `/rooms/${roomId}/members`, { name: 'X' }, t.Ravi)).status).toBe(403);
    const other = await call('POST', '/auth/register', { name: 'Out', email: 'out@x.in', password: 'password1' });
    expect((await call('GET', `/rooms/${roomId}`, undefined, other.data.token)).status).toBe(404);
  });

  it('runs the plan doc December example through the API', async () => {
    const S = t.Siva;
    await call('POST', `/rooms/${roomId}/charges`, { name: 'Rent', category: 'Rent', paidBy: ids.Siva, amount: 1500000, startMonth: '2026-12' }, S);
    await call('POST', `/rooms/${roomId}/charges`, { name: 'Wi-Fi', category: 'Utilities', paidBy: ids.Ravi, amount: 60000, startMonth: '2026-12' }, S);
    await call('POST', `/rooms/${roomId}/charges`, { name: 'Maid', category: 'Other', paidBy: ids.Kumar, amount: 200000, startMonth: '2026-12' }, S);
    await call('POST', `/rooms/${roomId}/charges`, { name: 'Electricity', category: 'Utilities', paidBy: ids.Vijay, varies: true, startMonth: '2026-12' }, S);

    let month = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, S);
    expect(month.data.entries).toHaveLength(3);
    expect(month.data.pendingCharges.map((c: any) => c.name)).toEqual(['Electricity']);
    const elecId = month.data.pendingCharges[0].id;

    const add = (b: any) => call('POST', `/rooms/${roomId}/entries`, { spentOn: '2026-12-05', category: 'Grocery', ...b }, t.Ravi);
    expect((await add({ description: 'Electricity', category: 'Utilities', amount: 140000, paidBy: ids.Vijay, chargeId: elecId })).status).toBe(201);
    await add({ description: 'Rice and oil', amount: 300000, paidBy: ids.Mani });
    await add({ description: 'Dinner', category: 'Daily food', amount: 30000, paidBy: ids.Ravi, isCommon: false, people: [ids.Siva, ids.Ravi, ids.Arun] });
    await add({ description: 'Lunch', category: 'Daily food', amount: 48000, paidBy: ids.Arun, isCommon: false, people: Object.values(ids) });
    await add({ description: 'Snacks', amount: 25000, paidBy: ids.Kumar, isCommon: false, people: [ids.Kumar, ids.Vijay] });
    await add({ description: 'Charger', category: 'Other', amount: 50000, paidBy: ids.Siva, isCommon: false, people: [ids.Mani] });

    month = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, S);
    const s = month.data.summary;
    expect(month.data.pendingCharges).toEqual([]);
    expect(s.commonTotal).toBe(2200000);
    expect(s.commonShare).toBe(440000);
    expect(month.data.fund.after).toBe(440000);
    const bal = (n: string) => s.people.find((p: any) => p.memberId === ids[n]).balance;
    expect(bal('Siva')).toBe(1092000);
    expect(bal('Arun')).toBe(-410000);
    expect(bal('Mani')).toBe(-198000);
    expect(s.transfers.every((x: any) => x.to === ids.Siva)).toBe(true);

    // Mark Arun's payment done.
    await call('POST', `/rooms/${roomId}/payments`, { month: '2026-12', from: ids.Arun, to: ids.Siva, amount: 410000 }, t.Ravi);
    month = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, S);
    expect(month.data.summary.transfers.find((x: any) => x.from === ids.Arun)).toBeUndefined();
  });

  it('does not add future months, and a rent change applies from the chosen month', async () => {
    const future = await call('GET', `/rooms/${roomId}/months/2027-01`, undefined, t.Siva);
    expect(future.data.entries).toHaveLength(0);
    expect(future.data.fund.before).toBe(440000);

    const room = await call('GET', `/rooms/${roomId}`, undefined, t.Siva);
    const rent = room.data.charges.find((c: any) => c.name === 'Rent');
    await call('POST', `/rooms/${roomId}/charges/${rent.id}/amounts`, { fromMonth: '2027-01', amount: 1600000 }, t.Siva);
    const after = await call('GET', `/rooms/${roomId}`, undefined, t.Siva);
    expect(after.data.charges.find((c: any) => c.name === 'Rent').amounts).toEqual([
      { fromMonth: '2026-12', amount: 1500000 },
      { fromMonth: '2027-01', amount: 1600000 },
    ]);
    const dec = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, t.Siva);
    expect(dec.data.entries.find((e: any) => e.description === 'Rent').amount).toBe(1500000);
  });

  it('deleting a monthly charge entry skips it instead', async () => {
    let dec = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, t.Siva);
    const wifi = dec.data.entries.find((e: any) => e.description === 'Wi-Fi');
    await call('DELETE', `/rooms/${roomId}/entries/${wifi.id}`, undefined, t.Siva);
    dec = await call('GET', `/rooms/${roomId}/months/2026-12`, undefined, t.Siva);
    expect(dec.data.entries.find((e: any) => e.description === 'Wi-Fi').skipped).toBe(true);
    expect(dec.data.summary.commonTotal).toBe(2200000 - 60000);
  });

  it('rejects bad input', async () => {
    const bad = await call('POST', `/rooms/${roomId}/entries`, { spentOn: '2026-12-05', description: 'x', category: 'Grocery', amount: 100, paidBy: ids.Siva, isCommon: false, people: [] }, t.Siva);
    expect(bad.status).toBe(400);
    expect(bad.data.error).toBe('Tick at least one person');
    expect((await call('DELETE', `/rooms/${roomId}/members/${ids.Arun}`, undefined, t.Siva)).status).toBe(409);
  });
});
