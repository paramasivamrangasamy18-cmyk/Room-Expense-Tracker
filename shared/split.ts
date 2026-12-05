/**
 * Monthly split engine. All money is in integer paise to avoid rounding drift.
 *
 * Rules (see the plan doc, "How the monthly split works"):
 * 1. Only members staying the full month take part in common entries.
 * 2. Common share = common total ÷ number of full-month members with Odd man off.
 *    Every full-month member (regular and odd man) is charged that share.
 * 3. The surplus (share × members − common total) goes to the room fund.
 * 4. Specified entries (Common off) are split equally among the people ticked.
 * 5. Entries paid by the room fund are not split; they only reduce the fund.
 * 6. Balance = paid − share. The fund keeper collects the fund surplus.
 * 7. Recorded settle-up payments move balances; the rest is suggested as transfers.
 */

export type Member = {
  id: string;
  name: string;
  oddMan: boolean;
  joinedOn: string; // YYYY-MM-DD
  leftOn?: string | null; // YYYY-MM-DD
};

export type Entry = {
  id: string;
  amount: number; // paise
  isCommon: boolean;
  people: string[]; // member ids, used when isCommon is false
  paidBy: string | null; // member id, null when paid by the fund
  paidByFund?: boolean;
  skipped?: boolean;
};

export type Payment = { from: string; to: string; amount: number }; // paise

export type PersonResult = {
  memberId: string;
  name: string;
  oddMan: boolean;
  inCommon: boolean;
  commonShare: number;
  specifiedShare: number;
  totalShare: number;
  paid: number;
  settledOut: number; // settle-up payments made
  settledIn: number; // settle-up payments received
  balance: number; // after recorded settle-up payments; + gets back, − owes
};

export type Transfer = { from: string; to: string; amount: number };

export type MonthResult = {
  month: string;
  commonTotal: number;
  specifiedTotal: number;
  fundSpent: number;
  regularCount: number;
  oddManCount: number;
  commonShare: number;
  fundCollected: number; // surplus collected from odd men this month
  people: PersonResult[];
  fundKeeperId: string | null;
  transfers: Transfer[];
  warnings: string[];
};

export function monthBounds(month: string): { first: string; last: string } {
  const [y, m] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { first: `${y}-${mm}-01`, last: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

/** A member takes part in a month's common entries only if they stay the whole month. */
export function staysFullMonth(member: Member, month: string): boolean {
  const { first, last } = monthBounds(month);
  if (member.joinedOn > first) return false;
  if (member.leftOn && member.leftOn < last) return false;
  return true;
}

/** Split `amount` paise into `n` near-equal integer parts; earlier parts get the extra paise. */
export function splitEvenly(amount: number, n: number): number[] {
  if (n <= 0) return [];
  const base = Math.floor(amount / n);
  let rest = amount - base * n;
  return Array.from({ length: n }, () => {
    if (rest > 0) {
      rest -= 1;
      return base + 1;
    }
    return base;
  });
}

export function computeMonth(input: {
  month: string;
  members: Member[];
  entries: Entry[];
  payments?: Payment[];
  fundKeeperId?: string | null;
}): MonthResult {
  const { month, members, entries } = input;
  const payments = input.payments ?? [];
  const warnings: string[] = [];
  const byId = new Map(members.map((m) => [m.id, m]));

  const people = new Map<string, PersonResult>();
  for (const m of members) {
    people.set(m.id, {
      memberId: m.id,
      name: m.name,
      oddMan: m.oddMan,
      inCommon: staysFullMonth(m, month),
      commonShare: 0,
      specifiedShare: 0,
      totalShare: 0,
      paid: 0,
      settledOut: 0,
      settledIn: 0,
      balance: 0,
    });
  }

  const live = entries.filter((e) => !e.skipped && e.amount > 0);
  const fundSpent = live.filter((e) => e.paidByFund).reduce((s, e) => s + e.amount, 0);
  const split = live.filter((e) => !e.paidByFund);

  // Common entries
  const commonTotal = split.filter((e) => e.isCommon).reduce((s, e) => s + e.amount, 0);
  const commonMembers = [...people.values()].filter((p) => p.inCommon);
  const regulars = commonMembers.filter((p) => !p.oddMan);
  const oddMen = commonMembers.filter((p) => p.oddMan);
  let commonShare = 0;
  let fundCollected = 0;
  if (commonTotal > 0) {
    if (regulars.length === 0) {
      warnings.push('No regular members this month, so common entries could not be split.');
    } else {
      commonShare = Math.ceil(commonTotal / regulars.length);
      // Regulars together cover the common total exactly; odd men pay the same share into the fund.
      const regularParts = splitEvenly(commonTotal, regulars.length);
      regulars.forEach((p, i) => (p.commonShare = regularParts[i]));
      oddMen.forEach((p) => (p.commonShare = commonShare));
      fundCollected = commonShare * oddMen.length;
    }
  }

  // Specified entries
  let specifiedTotal = 0;
  for (const e of split.filter((x) => !x.isCommon)) {
    const ids = [...new Set(e.people)].filter((id) => people.has(id));
    if (ids.length === 0) {
      warnings.push(`Entry ${e.id} has no people ticked and was left out.`);
      continue;
    }
    specifiedTotal += e.amount;
    // Give leftover paise to the payer first if they are in the list, then by order.
    const ordered = e.paidBy && ids.includes(e.paidBy) ? [e.paidBy, ...ids.filter((i) => i !== e.paidBy)] : ids;
    const parts = splitEvenly(e.amount, ordered.length);
    ordered.forEach((id, i) => (people.get(id)!.specifiedShare += parts[i]));
  }

  // Paid
  for (const e of split) {
    if (e.paidBy && people.has(e.paidBy)) people.get(e.paidBy)!.paid += e.amount;
    else warnings.push(`Entry ${e.id} has no valid payer.`);
  }

  // Settle-up payments already made
  for (const pay of payments) {
    if (people.has(pay.from)) people.get(pay.from)!.settledOut += pay.amount;
    if (people.has(pay.to)) people.get(pay.to)!.settledIn += pay.amount;
  }

  for (const p of people.values()) {
    p.totalShare = p.commonShare + p.specifiedShare;
    p.balance = p.paid - p.totalShare + p.settledOut - p.settledIn;
  }

  // Fund keeper collects the fund surplus.
  let fundKeeperId = input.fundKeeperId ?? null;
  if (fundKeeperId && !byId.has(fundKeeperId)) fundKeeperId = null;
  if (!fundKeeperId && fundCollected > 0) {
    fundKeeperId = regulars[0]?.memberId ?? null;
  }

  const net = new Map<string, number>();
  for (const p of people.values()) net.set(p.memberId, p.balance);
  if (fundKeeperId && fundCollected > 0) net.set(fundKeeperId, (net.get(fundKeeperId) ?? 0) + fundCollected);

  return {
    month,
    commonTotal,
    specifiedTotal,
    fundSpent,
    regularCount: regulars.length,
    oddManCount: oddMen.length,
    commonShare,
    fundCollected,
    people: [...people.values()],
    fundKeeperId,
    transfers: settleUp(net),
    warnings,
  };
}

/** Greedy settle-up: largest debtor pays largest creditor until all balances are zero. */
export function settleUp(net: Map<string, number>): Transfer[] {
  const debtors = [...net].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
  const creditors = [...net].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
  debtors.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  creditors.sort((a, b) => b.v - a.v || a.id.localeCompare(b.id));
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v);
    if (amt > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount: amt });
    debtors[i].v -= amt;
    creditors[j].v -= amt;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return out;
}

export const rupees = (paise: number) => Math.round(paise) / 100;
export const toPaise = (rupeesValue: number) => Math.round(rupeesValue * 100);
