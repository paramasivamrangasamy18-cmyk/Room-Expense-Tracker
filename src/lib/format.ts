/** ₹ with Indian digit grouping (1,23,456), built by hand so it works the same on Android, iPhone and web. */
export function inr(paise: number, opts: { sign?: boolean; decimals?: boolean } = {}): string {
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  const s = String(rupees);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  let out = '₹' + (rest ? rest + ',' + last3 : last3);
  if (opts.decimals || (p !== 0 && opts.decimals !== false)) out += '.' + String(p).padStart(2, '0');
  if (neg) return '−' + out;
  if (opts.sign && paise > 0) return '+' + out;
  return out;
}

/** Parse what the person typed ("1,200.50") into paise, or null if it is not a valid amount. */
export function parseRupees(text: string): number | null {
  const clean = text.replace(/[,₹\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export function rupeesText(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** Today in India, YYYY-MM-DD. */
export function todayIST(): string {
  return new Date(Date.now() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function shortDate(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}
