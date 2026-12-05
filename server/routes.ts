import { computeMonth, type Entry, type Member, type Payment } from '../shared/split';
import { checkPassword, hashPassword, signToken, verifyToken } from './auth';
import type { Db } from './db';

export type Deps = { db: Db; jwtSecret: string; now?: () => Date };

export const CATEGORIES = ['Rent', 'Grocery', 'Daily food', 'Room things', 'Utilities', 'Other'] as const;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Today's date in India (YYYY-MM-DD). */
export function todayIST(now: Date): string {
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function prevMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
function nextMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

function str(v: unknown, field: string, max = 200): string {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, `${field} is required`);
  if (v.length > max) throw new HttpError(400, `${field} is too long`);
  return v.trim();
}
function optStr(v: unknown, field: string, max = 200): string | undefined {
  return v === undefined ? undefined : str(v, field, max);
}
function bool(v: unknown, field: string): boolean {
  if (typeof v !== 'boolean') throw new HttpError(400, `${field} must be true or false`);
  return v;
}
function paise(v: unknown, field: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1e11) throw new HttpError(400, `${field} must be an amount in paise`);
  return v;
}
function date(v: unknown, field: string): string {
  if (typeof v !== 'string' || !DATE.test(v)) throw new HttpError(400, `${field} must be YYYY-MM-DD`);
  return v;
}
function month(v: unknown, field: string): string {
  if (typeof v !== 'string' || !MONTH.test(v)) throw new HttpError(400, `${field} must be YYYY-MM`);
  return v;
}
function uuid(v: unknown, field: string): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new HttpError(400, `${field} is not valid`);
  return v;
}
function category(v: unknown): string {
  const c = str(v, 'Category', 40);
  if (!(CATEGORIES as readonly string[]).includes(c)) throw new HttpError(400, 'Unknown category');
  return c;
}

function inviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

type Ctx = Deps & { userId: string | null; body: any };

type Handler = (ctx: Ctx, params: Record<string, string>) => Promise<Response>;
const routes: { method: string; pattern: RegExp; keys: string[]; auth: boolean; fn: Handler }[] = [];
function route(method: string, path: string, fn: Handler, auth = true) {
  const keys: string[] = [];
  const pattern = new RegExp(
    '^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$',
  );
  routes.push({ method, pattern, keys, auth, fn });
}

export async function handle(req: Request, deps: Deps): Promise<Response> {
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, '') || '/';
    const match = routes.find((r) => r.method === req.method && r.pattern.test(path));
    if (!match) return json({ error: 'Not found' }, 404);
    const values = match.pattern.exec(path)!.slice(1);
    const params = Object.fromEntries(match.keys.map((k, i) => [k, decodeURIComponent(values[i])]));

    let userId: string | null = null;
    const auth = req.headers.get('authorization');
    if (auth?.startsWith('Bearer ')) userId = await verifyToken(auth.slice(7), deps.jwtSecret);
    if (match.auth && !userId) return json({ error: 'Please sign in again' }, 401);

    let body: any = {};
    if (req.method !== 'GET' && req.method !== 'DELETE') {
      const text = await req.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          return json({ error: 'Invalid JSON' }, 400);
        }
      }
    }
    return await match.fn({ ...deps, userId, body }, params);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Something went wrong' }, 500);
  }
}

// ---------- access helpers ----------

async function roomAccess(ctx: Ctx, roomId: string, admin = false) {
  uuid(roomId, 'Room');
  const rows = await ctx.db.query<{ admin_user_id: string; member_id: string | null }>(
    `SELECT r.admin_user_id, m.id AS member_id
       FROM rooms r LEFT JOIN members m ON m.room_id = r.id AND m.user_id = $2
      WHERE r.id = $1`,
    [roomId, ctx.userId],
  );
  const row = rows[0];
  if (!row || !row.member_id) throw new HttpError(404, 'Room not found');
  const isAdmin = row.admin_user_id === ctx.userId;
  if (admin && !isAdmin) throw new HttpError(403, 'Only the room admin can do this');
  return { isAdmin, memberId: row.member_id };
}

async function memberInRoom(ctx: Ctx, roomId: string, memberId: unknown, field = 'Member') {
  const id = uuid(memberId, field);
  const rows = await ctx.db.query(`SELECT 1 FROM members WHERE id = $1 AND room_id = $2`, [id, roomId]);
  if (!rows.length) throw new HttpError(400, `${field} is not in this room`);
  return id;
}

// ---------- auth ----------

route('POST', '/auth/register', async (ctx) => {
  const name = str(ctx.body.name, 'Name', 80);
  const email = str(ctx.body.email, 'Email', 200).toLowerCase();
  const password = str(ctx.body.password, 'Password', 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  const existing = await ctx.db.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
  if (existing.length) throw new HttpError(409, 'An account with this email already exists');
  const hash = await hashPassword(password);
  const [user] = await ctx.db.query<{ id: string }>(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id`,
    [email, name, hash],
  );
  return json({ token: await signToken(user.id, ctx.jwtSecret), user: { id: user.id, name, email } }, 201);
}, false);

route('POST', '/auth/login', async (ctx) => {
  const email = str(ctx.body.email, 'Email', 200).toLowerCase();
  const password = str(ctx.body.password, 'Password', 200);
  const [user] = await ctx.db.query<{ id: string; name: string; password_hash: string }>(
    `SELECT id, name, password_hash FROM users WHERE email = $1`,
    [email],
  );
  if (!user || !(await checkPassword(password, user.password_hash))) throw new HttpError(401, 'Wrong email or password');
  return json({ token: await signToken(user.id, ctx.jwtSecret), user: { id: user.id, name: user.name, email } });
}, false);

route('GET', '/me', async (ctx) => {
  const [user] = await ctx.db.query<{ id: string; name: string; email: string }>(
    `SELECT id, name, email FROM users WHERE id = $1`,
    [ctx.userId],
  );
  if (!user) throw new HttpError(401, 'Please sign in again');
  const rooms = await ctx.db.query<{ id: string; name: string; admin_user_id: string; member_id: string }>(
    `SELECT r.id, r.name, r.admin_user_id, m.id AS member_id
       FROM members m JOIN rooms r ON r.id = m.room_id
      WHERE m.user_id = $1 ORDER BY r.created_at`,
    [ctx.userId],
  );
  return json({
    user,
    rooms: rooms.map((r) => ({ id: r.id, name: r.name, isAdmin: r.admin_user_id === ctx.userId, memberId: r.member_id })),
  });
});

// ---------- rooms ----------

route('POST', '/rooms', async (ctx) => {
  const name = str(ctx.body.name, 'Room name', 80);
  const [user] = await ctx.db.query<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [ctx.userId]);
  const today = todayIST(ctx.now?.() ?? new Date());
  const [room] = await ctx.db.query<{ id: string }>(
    `INSERT INTO rooms (name, invite_code, admin_user_id) VALUES ($1, $2, $3) RETURNING id`,
    [name, inviteCode(), ctx.userId],
  );
  // The creator counts from the start of the current month.
  const [member] = await ctx.db.query<{ id: string }>(
    `INSERT INTO members (room_id, user_id, name, joined_on) VALUES ($1, $2, $3, $4) RETURNING id`,
    [room.id, ctx.userId, user.name, today.slice(0, 8) + '01'],
  );
  await ctx.db.query(`UPDATE rooms SET fund_keeper_id = $1 WHERE id = $2`, [member.id, room.id]);
  return json({ id: room.id }, 201);
});

route('POST', '/rooms/join', async (ctx) => {
  const code = str(ctx.body.code, 'Invite code', 20).toUpperCase().replace(/\s/g, '');
  const [room] = await ctx.db.query<{ id: string }>(`SELECT id FROM rooms WHERE invite_code = $1`, [code]);
  if (!room) throw new HttpError(404, 'No room with that invite code');
  const [user] = await ctx.db.query<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [ctx.userId]);
  const already = await ctx.db.query(`SELECT 1 FROM members WHERE room_id = $1 AND user_id = $2`, [room.id, ctx.userId]);
  if (already.length) return json({ id: room.id });
  // Link to an existing member without an account if the admin chose one, else add a new member.
  if (ctx.body.memberId) {
    const memberId = uuid(ctx.body.memberId, 'Member');
    const updated = await ctx.db.query(
      `UPDATE members SET user_id = $1 WHERE id = $2 AND room_id = $3 AND user_id IS NULL RETURNING id`,
      [ctx.userId, memberId, room.id],
    );
    if (!updated.length) throw new HttpError(400, 'That person is already linked to an account');
  } else {
    const today = todayIST(ctx.now?.() ?? new Date());
    await ctx.db.query(`INSERT INTO members (room_id, user_id, name, joined_on) VALUES ($1, $2, $3, $4)`, [
      room.id,
      ctx.userId,
      user.name,
      today,
    ]);
  }
  return json({ id: room.id });
});

route('GET', '/rooms/join/:code', async (ctx, p) => {
  // Lets a person joining pick themselves from roommates the admin already added.
  const [room] = await ctx.db.query<{ id: string; name: string }>(`SELECT id, name FROM rooms WHERE invite_code = $1`, [
    p.code.toUpperCase(),
  ]);
  if (!room) throw new HttpError(404, 'No room with that invite code');
  const unlinked = await ctx.db.query<{ id: string; name: string }>(
    `SELECT id, name FROM members WHERE room_id = $1 AND user_id IS NULL AND left_on IS NULL ORDER BY name`,
    [room.id],
  );
  return json({ room, unlinked });
});

async function loadMembers(db: Db, roomId: string) {
  return db.query<{ id: string; name: string; user_id: string | null; odd_man: boolean; joined_on: string; left_on: string | null }>(
    `SELECT id, name, user_id, odd_man, to_char(joined_on, 'YYYY-MM-DD') AS joined_on,
            to_char(left_on, 'YYYY-MM-DD') AS left_on
       FROM members WHERE room_id = $1 ORDER BY created_at`,
    [roomId],
  );
}

async function loadCharges(db: Db, roomId: string) {
  const charges = await db.query<any>(
    `SELECT id, name, category, paid_by, varies, start_month, end_month FROM charges WHERE room_id = $1 ORDER BY created_at`,
    [roomId],
  );
  const amounts = await db.query<{ charge_id: string; from_month: string; amount: string | number }>(
    `SELECT a.charge_id, a.from_month, a.amount FROM charge_amounts a JOIN charges c ON c.id = a.charge_id
      WHERE c.room_id = $1 ORDER BY a.from_month`,
    [roomId],
  );
  return charges.map((c: any) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    paidBy: c.paid_by,
    varies: c.varies,
    startMonth: c.start_month.trim(),
    endMonth: c.end_month ? c.end_month.trim() : null,
    amounts: amounts
      .filter((a) => a.charge_id === c.id)
      .map((a) => ({ fromMonth: a.from_month.trim(), amount: Number(a.amount) })),
  }));
}

type Charge = Awaited<ReturnType<typeof loadCharges>>[number];
function chargeAmountFor(c: Charge, m: string): number | null {
  let amount: number | null = null;
  for (const a of c.amounts) if (a.fromMonth <= m) amount = a.amount;
  return amount;
}
const chargeActive = (c: Charge, m: string) => c.startMonth <= m && (!c.endMonth || c.endMonth >= m);

route('GET', '/rooms/:id', async (ctx, p) => {
  const access = await roomAccess(ctx, p.id);
  const [room] = await ctx.db.query<any>(`SELECT id, name, invite_code, fund_keeper_id FROM rooms WHERE id = $1`, [p.id]);
  const members = await loadMembers(ctx.db, p.id);
  return json({
    room: {
      id: room.id,
      name: room.name,
      inviteCode: access.isAdmin ? room.invite_code : undefined,
      fundKeeperId: room.fund_keeper_id,
    },
    isAdmin: access.isAdmin,
    myMemberId: access.memberId,
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      hasAccount: !!m.user_id,
      oddMan: m.odd_man,
      joinedOn: m.joined_on,
      leftOn: m.left_on,
    })),
    charges: await loadCharges(ctx.db, p.id),
    categories: CATEGORIES,
  });
});

route('PATCH', '/rooms/:id', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const name = optStr(ctx.body.name, 'Room name', 80);
  if (name) await ctx.db.query(`UPDATE rooms SET name = $1 WHERE id = $2`, [name, p.id]);
  if (ctx.body.fundKeeperId !== undefined) {
    const keeper = await memberInRoom(ctx, p.id, ctx.body.fundKeeperId, 'Fund keeper');
    await ctx.db.query(`UPDATE rooms SET fund_keeper_id = $1 WHERE id = $2`, [keeper, p.id]);
  }
  return json({ ok: true });
});

route('POST', '/rooms/:id/invite/reset', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const code = inviteCode();
  await ctx.db.query(`UPDATE rooms SET invite_code = $1 WHERE id = $2`, [code, p.id]);
  return json({ inviteCode: code });
});

// ---------- members ----------

route('POST', '/rooms/:id/members', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const name = str(ctx.body.name, 'Name', 80);
  const joinedOn = date(ctx.body.joinedOn ?? todayIST(ctx.now?.() ?? new Date()), 'Moved in');
  const oddMan = ctx.body.oddMan === undefined ? false : bool(ctx.body.oddMan, 'Odd man');
  const [m] = await ctx.db.query<{ id: string }>(
    `INSERT INTO members (room_id, name, joined_on, odd_man) VALUES ($1, $2, $3, $4) RETURNING id`,
    [p.id, name, joinedOn, oddMan],
  );
  return json({ id: m.id }, 201);
});

route('PATCH', '/rooms/:id/members/:mid', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const mid = await memberInRoom(ctx, p.id, p.mid);
  const b = ctx.body;
  if (b.name !== undefined) await ctx.db.query(`UPDATE members SET name = $1 WHERE id = $2`, [str(b.name, 'Name', 80), mid]);
  if (b.oddMan !== undefined) await ctx.db.query(`UPDATE members SET odd_man = $1 WHERE id = $2`, [bool(b.oddMan, 'Odd man'), mid]);
  if (b.joinedOn !== undefined) await ctx.db.query(`UPDATE members SET joined_on = $1 WHERE id = $2`, [date(b.joinedOn, 'Moved in'), mid]);
  if (b.leftOn !== undefined)
    await ctx.db.query(`UPDATE members SET left_on = $1 WHERE id = $2`, [b.leftOn === null ? null : date(b.leftOn, 'Moved out'), mid]);
  return json({ ok: true });
});

route('DELETE', '/rooms/:id/members/:mid', async (ctx, p) => {
  const access = await roomAccess(ctx, p.id, true);
  const mid = await memberInRoom(ctx, p.id, p.mid);
  if (mid === access.memberId) throw new HttpError(400, 'The admin cannot be removed');
  const used = await ctx.db.query(
    `SELECT 1 FROM entries WHERE paid_by = $1
     UNION ALL SELECT 1 FROM entry_people WHERE member_id = $1
     UNION ALL SELECT 1 FROM payments WHERE from_member = $1 OR to_member = $1
     UNION ALL SELECT 1 FROM charges WHERE paid_by = $1 LIMIT 1`,
    [mid],
  );
  if (used.length) throw new HttpError(409, 'This person has records. Mark them as moved out instead.');
  await ctx.db.query(`DELETE FROM members WHERE id = $1`, [mid]);
  return json({ ok: true });
});

// ---------- common monthly charges ----------

route('POST', '/rooms/:id/charges', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const b = ctx.body;
  const name = str(b.name, 'Name', 80);
  const cat = category(b.category ?? 'Rent');
  const paidBy = await memberInRoom(ctx, p.id, b.paidBy, 'Paid by');
  const varies = b.varies === undefined ? false : bool(b.varies, 'Amount varies');
  const startMonth = month(b.startMonth, 'Applies from');
  const amount = varies ? null : paise(b.amount, 'Amount');
  const [c] = await ctx.db.query<{ id: string }>(
    `INSERT INTO charges (room_id, name, category, paid_by, varies, start_month) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [p.id, name, cat, paidBy, varies, startMonth],
  );
  if (amount !== null)
    await ctx.db.query(`INSERT INTO charge_amounts (charge_id, from_month, amount) VALUES ($1,$2,$3)`, [c.id, startMonth, amount]);
  return json({ id: c.id }, 201);
});

async function chargeInRoom(ctx: Ctx, roomId: string, chargeId: string) {
  const id = uuid(chargeId, 'Charge');
  const rows = await ctx.db.query(`SELECT 1 FROM charges WHERE id = $1 AND room_id = $2`, [id, roomId]);
  if (!rows.length) throw new HttpError(404, 'Charge not found');
  return id;
}

route('PATCH', '/rooms/:id/charges/:cid', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const cid = await chargeInRoom(ctx, p.id, p.cid);
  const b = ctx.body;
  if (b.name !== undefined) await ctx.db.query(`UPDATE charges SET name = $1 WHERE id = $2`, [str(b.name, 'Name', 80), cid]);
  if (b.category !== undefined) await ctx.db.query(`UPDATE charges SET category = $1 WHERE id = $2`, [category(b.category), cid]);
  if (b.paidBy !== undefined)
    await ctx.db.query(`UPDATE charges SET paid_by = $1 WHERE id = $2`, [await memberInRoom(ctx, p.id, b.paidBy, 'Paid by'), cid]);
  if (b.varies !== undefined) await ctx.db.query(`UPDATE charges SET varies = $1 WHERE id = $2`, [bool(b.varies, 'Amount varies'), cid]);
  if (b.endMonth !== undefined)
    await ctx.db.query(`UPDATE charges SET end_month = $1 WHERE id = $2`, [b.endMonth === null ? null : month(b.endMonth, 'Last month'), cid]);
  return json({ ok: true });
});

/** Change a charge's amount from a given month onward. Earlier months keep the old amount. */
route('POST', '/rooms/:id/charges/:cid/amounts', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const cid = await chargeInRoom(ctx, p.id, p.cid);
  const fromMonth = month(ctx.body.fromMonth, 'From month');
  const amount = paise(ctx.body.amount, 'Amount');
  await ctx.db.query(
    `INSERT INTO charge_amounts (charge_id, from_month, amount) VALUES ($1,$2,$3)
     ON CONFLICT (charge_id, from_month) DO UPDATE SET amount = EXCLUDED.amount`,
    [cid, fromMonth, amount],
  );
  // Update auto-added entries from that month on that were not edited by hand.
  await ctx.db.query(
    `UPDATE entries e SET amount = $3, updated_at = now()
      WHERE e.charge_id = $1 AND e.month >= $2 AND e.created_by IS NULL
        AND NOT EXISTS (SELECT 1 FROM charge_amounts a WHERE a.charge_id = $1 AND a.from_month > $2 AND a.from_month <= e.month)`,
    [cid, fromMonth, amount],
  );
  return json({ ok: true });
});

route('DELETE', '/rooms/:id/charges/:cid', async (ctx, p) => {
  await roomAccess(ctx, p.id, true);
  const cid = await chargeInRoom(ctx, p.id, p.cid);
  const used = await ctx.db.query(`SELECT 1 FROM entries WHERE charge_id = $1 AND skipped = false LIMIT 1`, [cid]);
  if (used.length) throw new HttpError(409, 'This charge has past months. Set a last month instead.');
  await ctx.db.query(`DELETE FROM charges WHERE id = $1`, [cid]);
  return json({ ok: true });
});

// ---------- entries ----------

async function ensureChargeEntries(ctx: Ctx, roomId: string, m: string, charges: Charge[]) {
  const today = todayIST(ctx.now?.() ?? new Date());
  if (m > today.slice(0, 7)) return; // never add future months
  for (const c of charges) {
    if (c.varies || !chargeActive(c, m) || !c.paidBy) continue;
    const amount = chargeAmountFor(c, m);
    if (amount === null) continue;
    await ctx.db.query(
      `INSERT INTO entries (room_id, spent_on, month, description, category, amount, is_common, paid_by, charge_id)
       VALUES ($1, $2, $3, $4, $5, $6, true, $7, $8)
       ON CONFLICT (charge_id, month) WHERE charge_id IS NOT NULL DO NOTHING`,
      [roomId, `${m}-01`, m, c.name, c.category, amount, c.paidBy, c.id],
    );
  }
}

async function loadEntries(db: Db, roomId: string, where: string, params: unknown[]) {
  const rows = await db.query<any>(
    `SELECT e.id, to_char(e.spent_on, 'YYYY-MM-DD') AS spent_on, e.month, e.description, e.category, e.amount,
            e.is_common, e.paid_by, e.paid_by_fund, e.skipped, e.charge_id,
            COALESCE(array_agg(ep.member_id) FILTER (WHERE ep.member_id IS NOT NULL), '{}') AS people
       FROM entries e LEFT JOIN entry_people ep ON ep.entry_id = e.id
      WHERE e.room_id = $1 ${where}
      GROUP BY e.id ORDER BY e.spent_on DESC, e.created_at DESC`,
    [roomId, ...params],
  );
  return rows.map((r: any) => ({
    id: r.id as string,
    spentOn: r.spent_on as string,
    month: String(r.month).trim(),
    description: r.description as string,
    category: r.category as string,
    amount: Number(r.amount),
    isCommon: r.is_common as boolean,
    paidBy: r.paid_by as string | null,
    paidByFund: r.paid_by_fund as boolean,
    skipped: r.skipped as boolean,
    chargeId: r.charge_id as string | null,
    people: (typeof r.people === 'string' ? r.people.replace(/[{}]/g, '').split(',').filter(Boolean) : r.people) as string[],
  }));
}

async function loadPayments(db: Db, roomId: string, where: string, params: unknown[]) {
  const rows = await db.query<any>(
    `SELECT id, month, from_member, to_member, amount FROM payments WHERE room_id = $1 ${where} ORDER BY created_at`,
    [roomId, ...params],
  );
  return rows.map((r: any) => ({
    id: r.id as string,
    month: String(r.month).trim(),
    from: r.from_member as string,
    to: r.to_member as string,
    amount: Number(r.amount),
  }));
}

route('GET', '/rooms/:id/months/:month', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const m = month(p.month, 'Month');
  const [room] = await ctx.db.query<{ fund_keeper_id: string | null }>(`SELECT fund_keeper_id FROM rooms WHERE id = $1`, [p.id]);
  const charges = await loadCharges(ctx.db, p.id);
  await ensureChargeEntries(ctx, p.id, m, charges);

  const memberRows = await loadMembers(ctx.db, p.id);
  const members: Member[] = memberRows.map((r) => ({ id: r.id, name: r.name, oddMan: r.odd_man, joinedOn: r.joined_on, leftOn: r.left_on }));
  const allEntries = await loadEntries(ctx.db, p.id, 'AND e.month <= $2', [m]);
  const allPayments = await loadPayments(ctx.db, p.id, 'AND month <= $2', [m]);

  // Room fund running balance: collected surplus minus fund spending, for every month up to this one.
  const months = [...new Set(allEntries.map((e) => e.month))].sort();
  let fundBefore = 0;
  let summary = null as ReturnType<typeof computeMonth> | null;
  for (const mm of months.includes(m) ? months : [...months, m].sort()) {
    const r = computeMonth({
      month: mm,
      members,
      entries: allEntries.filter((e) => e.month === mm) as Entry[],
      payments: allPayments.filter((x) => x.month === mm) as Payment[],
      fundKeeperId: room.fund_keeper_id,
    });
    if (mm === m) summary = r;
    else fundBefore += r.fundCollected - r.fundSpent;
  }
  const s = summary!;
  const pendingCharges = charges
    .filter((c) => c.varies && chargeActive(c, m) && !allEntries.some((e) => e.chargeId === c.id && e.month === m))
    .map((c) => ({ id: c.id, name: c.name, category: c.category, paidBy: c.paidBy }));

  return json({
    month: m,
    summary: s,
    fund: { before: fundBefore, collected: s.fundCollected, spent: s.fundSpent, after: fundBefore + s.fundCollected - s.fundSpent },
    entries: allEntries.filter((e) => e.month === m),
    payments: allPayments.filter((x) => x.month === m),
    pendingCharges,
    prevMonth: prevMonth(m),
    nextMonth: nextMonth(m),
  });
});

async function readEntry(ctx: Ctx, roomId: string) {
  const b = ctx.body;
  const spentOn = date(b.spentOn, 'Date');
  const description = str(b.description, 'What', 200);
  const cat = category(b.category);
  const amount = paise(b.amount, 'Amount');
  if (amount === 0) throw new HttpError(400, 'Amount must be more than zero');
  const isCommon = b.isCommon === undefined ? true : bool(b.isCommon, 'Common');
  const paidByFund = b.paidByFund === undefined ? false : bool(b.paidByFund, 'Paid by room fund');
  const paidBy = paidByFund ? null : await memberInRoom(ctx, roomId, b.paidBy, 'Paid by');
  let people: string[] = [];
  if (!isCommon) {
    if (!Array.isArray(b.people) || b.people.length === 0) throw new HttpError(400, 'Tick at least one person');
    people = [];
    for (const id of new Set<unknown>(b.people)) people.push(await memberInRoom(ctx, roomId, id, 'Person'));
  }
  const chargeId = b.chargeId ? await chargeInRoom(ctx, roomId, b.chargeId) : null;
  return { spentOn, month: spentOn.slice(0, 7), description, category: cat, amount, isCommon, paidBy, paidByFund, people, chargeId };
}

async function writePeople(db: Db, entryId: string, people: string[]) {
  await db.query(`DELETE FROM entry_people WHERE entry_id = $1`, [entryId]);
  for (const id of people) await db.query(`INSERT INTO entry_people (entry_id, member_id) VALUES ($1, $2)`, [entryId, id]);
}

route('POST', '/rooms/:id/entries', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const e = await readEntry(ctx, p.id);
  const [row] = await ctx.db.query<{ id: string }>(
    `INSERT INTO entries (room_id, spent_on, month, description, category, amount, is_common, paid_by, paid_by_fund, charge_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
    [p.id, e.spentOn, e.month, e.description, e.category, e.amount, e.isCommon, e.paidBy, e.paidByFund, e.chargeId, ctx.userId],
  );
  await writePeople(ctx.db, row.id, e.people);
  return json({ id: row.id }, 201);
});

async function entryInRoom(ctx: Ctx, roomId: string, entryId: string) {
  const id = uuid(entryId, 'Entry');
  const rows = await ctx.db.query<{ charge_id: string | null }>(`SELECT charge_id FROM entries WHERE id = $1 AND room_id = $2`, [id, roomId]);
  if (!rows.length) throw new HttpError(404, 'Entry not found');
  return { id, chargeId: rows[0].charge_id };
}

route('PUT', '/rooms/:id/entries/:eid', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const { id } = await entryInRoom(ctx, p.id, p.eid);
  const e = await readEntry(ctx, p.id);
  const skipped = ctx.body.skipped === undefined ? false : bool(ctx.body.skipped, 'Skipped');
  await ctx.db.query(
    `UPDATE entries SET spent_on=$2, month=$3, description=$4, category=$5, amount=$6, is_common=$7, paid_by=$8,
            paid_by_fund=$9, skipped=$10, created_by=COALESCE(created_by, $11), updated_at=now() WHERE id=$1`,
    [id, e.spentOn, e.month, e.description, e.category, e.amount, e.isCommon, e.paidBy, e.paidByFund, skipped, ctx.userId],
  );
  await writePeople(ctx.db, id, e.people);
  return json({ ok: true });
});

route('POST', '/rooms/:id/entries/:eid/skip', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const { id } = await entryInRoom(ctx, p.id, p.eid);
  const skipped = ctx.body.skipped === undefined ? true : bool(ctx.body.skipped, 'Skipped');
  await ctx.db.query(`UPDATE entries SET skipped = $2, updated_at = now() WHERE id = $1`, [id, skipped]);
  return json({ ok: true });
});

route('DELETE', '/rooms/:id/entries/:eid', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const { id, chargeId } = await entryInRoom(ctx, p.id, p.eid);
  // A monthly charge would be added again, so it is skipped instead of deleted.
  if (chargeId) await ctx.db.query(`UPDATE entries SET skipped = true, updated_at = now() WHERE id = $1`, [id]);
  else await ctx.db.query(`DELETE FROM entries WHERE id = $1`, [id]);
  return json({ ok: true });
});

// ---------- settle-up payments ----------

route('POST', '/rooms/:id/payments', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const m = month(ctx.body.month, 'Month');
  const from = await memberInRoom(ctx, p.id, ctx.body.from, 'From');
  const to = await memberInRoom(ctx, p.id, ctx.body.to, 'To');
  if (from === to) throw new HttpError(400, 'From and to must be different people');
  const amount = paise(ctx.body.amount, 'Amount');
  if (amount === 0) throw new HttpError(400, 'Amount must be more than zero');
  const [row] = await ctx.db.query<{ id: string }>(
    `INSERT INTO payments (room_id, month, from_member, to_member, amount, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [p.id, m, from, to, amount, ctx.userId],
  );
  return json({ id: row.id }, 201);
});

route('DELETE', '/rooms/:id/payments/:pid', async (ctx, p) => {
  await roomAccess(ctx, p.id);
  const pid = uuid(p.pid, 'Payment');
  await ctx.db.query(`DELETE FROM payments WHERE id = $1 AND room_id = $2`, [pid, p.id]);
  return json({ ok: true });
});

route('GET', '/health', async () => json({ ok: true }), false);
