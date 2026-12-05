import { describe, expect, it } from 'vitest';
import { computeMonth, splitEvenly, staysFullMonth, type Entry, type Member } from '../shared/split';

const R = (n: number) => n * 100; // rupees -> paise
const m = (id: string, oddMan = false, joinedOn = '2026-01-01', leftOn: string | null = null): Member => ({
  id, name: id, oddMan, joinedOn, leftOn,
});
const common = (id: string, amount: number, paidBy: string): Entry => ({ id, amount: R(amount), isCommon: true, people: [], paidBy });
const spec = (id: string, amount: number, paidBy: string, people: string[]): Entry => ({ id, amount: R(amount), isCommon: false, people, paidBy });

describe('plan doc worked example (December, Arun odd man)', () => {
  const members = ['Siva', 'Ravi', 'Kumar', 'Vijay', 'Mani'].map((n) => m(n)).concat(m('Arun', true));
  const entries = [
    common('rent', 15000, 'Siva'),
    common('wifi', 600, 'Ravi'),
    common('maid', 2000, 'Kumar'),
    common('elec', 1400, 'Vijay'),
    common('stock', 3000, 'Mani'),
    spec('dinner', 300, 'Ravi', ['Siva', 'Ravi', 'Arun']),
    spec('lunch', 480, 'Arun', ['Siva', 'Ravi', 'Kumar', 'Vijay', 'Mani', 'Arun']),
    spec('snacks', 250, 'Kumar', ['Kumar', 'Vijay']),
    spec('charger', 500, 'Siva', ['Mani']),
  ];
  const r = computeMonth({ month: '2026-12', members, entries, fundKeeperId: 'Siva' });
  const get = (id: string) => r.people.find((p) => p.memberId === id)!;

  it('computes the common share and fund', () => {
    expect(r.commonTotal).toBe(R(22000));
    expect(r.regularCount).toBe(5);
    expect(r.commonShare).toBe(R(4400));
    expect(r.fundCollected).toBe(R(4400));
    for (const p of r.people) expect(p.commonShare).toBe(R(4400));
  });

  it('computes shares, paid and balances', () => {
    const expected: Record<string, [number, number, number]> = {
      Siva: [4580, 15500, 10920],
      Ravi: [4580, 900, -3680],
      Arun: [4580, 480, -4100],
      Kumar: [4605, 2250, -2355],
      Vijay: [4605, 1400, -3205],
      Mani: [4980, 3000, -1980],
    };
    for (const [id, [share, paid, bal]] of Object.entries(expected)) {
      expect(get(id).totalShare).toBe(R(share));
      expect(get(id).paid).toBe(R(paid));
      expect(get(id).balance).toBe(R(bal));
    }
  });

  it('settles up with everyone paying the fund keeper', () => {
    expect(r.transfers.every((t) => t.to === 'Siva')).toBe(true);
    expect(r.transfers.reduce((s, t) => s + t.amount, 0)).toBe(R(15320));
    expect(r.transfers.find((t) => t.from === 'Arun')!.amount).toBe(R(4100));
  });

  it('balances to zero including the fund', () => {
    const sum = r.people.reduce((s, p) => s + p.balance, 0) + r.fundCollected;
    expect(sum).toBe(0);
  });

  it('settle-up payments already made reduce the remaining transfers', () => {
    const r2 = computeMonth({ month: '2026-12', members, entries, fundKeeperId: 'Siva', payments: [{ from: 'Arun', to: 'Siva', amount: R(4100) }] });
    expect(r2.transfers.find((t) => t.from === 'Arun')).toBeUndefined();
    expect(r2.people.find((p) => p.memberId === 'Arun')!.balance).toBe(0);
  });
});

describe('rules', () => {
  it('no odd man: common total split among everyone, no fund', () => {
    const r = computeMonth({ month: '2026-12', members: [m('a'), m('b'), m('c')], entries: [common('x', 300, 'a')] });
    expect(r.commonShare).toBe(R(100));
    expect(r.fundCollected).toBe(0);
    expect(r.transfers).toEqual([
      { from: 'b', to: 'a', amount: R(100) },
      { from: 'c', to: 'a', amount: R(100) },
    ]);
  });

  it('two odd men pay total ÷ regulars each', () => {
    const members = [m('a'), m('b'), m('c'), m('d'), m('e', true), m('f', true)];
    const r = computeMonth({ month: '2026-12', members, entries: [common('x', 18000, 'a')], fundKeeperId: 'a' });
    expect(r.commonShare).toBe(R(4500));
    expect(r.fundCollected).toBe(R(9000));
  });

  it('mid-month joiner is left out of common entries but can be in specified ones', () => {
    const members = [m('a'), m('b'), m('new', false, '2026-12-10')];
    const r = computeMonth({
      month: '2026-12', members,
      entries: [common('rent', 1000, 'a'), spec('food', 300, 'b', ['a', 'b', 'new'])],
    });
    const nw = r.people.find((p) => p.memberId === 'new')!;
    expect(nw.inCommon).toBe(false);
    expect(nw.commonShare).toBe(0);
    expect(nw.specifiedShare).toBe(R(100));
    expect(r.commonShare).toBe(R(500));
  });

  it('member who joined on the 1st counts for that month', () => {
    expect(staysFullMonth(m('x', false, '2026-12-01'), '2026-12')).toBe(true);
    expect(staysFullMonth(m('x', false, '2026-12-02'), '2026-12')).toBe(false);
    expect(staysFullMonth(m('x', false, '2026-01-01', '2026-12-15'), '2026-12')).toBe(false);
    expect(staysFullMonth(m('x', false, '2026-01-01', '2026-12-31'), '2026-12')).toBe(true);
  });

  it('fund-paid entries are not split and are reported as fund spending', () => {
    const r = computeMonth({
      month: '2026-12', members: [m('a'), m('b')],
      entries: [{ id: 'p', amount: R(1000), isCommon: true, people: [], paidBy: null, paidByFund: true }],
    });
    expect(r.fundSpent).toBe(R(1000));
    expect(r.commonTotal).toBe(0);
    expect(r.transfers).toEqual([]);
  });

  it('skipped entries are ignored', () => {
    const r = computeMonth({ month: '2026-12', members: [m('a'), m('b')], entries: [{ ...common('x', 500, 'a'), skipped: true }] });
    expect(r.commonTotal).toBe(0);
  });

  it('rounding never loses a paisa', () => {
    expect(splitEvenly(100, 3)).toEqual([34, 33, 33]);
    const r = computeMonth({ month: '2026-12', members: [m('a'), m('b'), m('c')], entries: [common('x', 100, 'a')] });
    expect(r.people.reduce((s, p) => s + p.totalShare, 0)).toBe(R(100));
    expect(r.people.reduce((s, p) => s + p.balance, 0)).toBe(0);
  });
});
