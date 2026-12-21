import type { ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const toISODate = (d: Date): ISODate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = (): ISODate => toISODate(new Date());
export const parseISODate = (s: ISODate): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const daysBetween = (a: ISODate, b: ISODate): number =>
  Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86400000);
export const isISODate = (s: unknown): s is ISODate => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

const dtf = new Map<string, Intl.DateTimeFormat>();
const fmt = (key: string, opts: Intl.DateTimeFormatOptions) => {
  let f = dtf.get(key);
  if (!f) { f = new Intl.DateTimeFormat(undefined, opts); dtf.set(key, f); }
  return f;
};
/** "Dec 21, 2026" */
export const formatDate = (s: ISODate, withYear = true): string =>
  fmt(withYear ? 'dmy' : 'dm', withYear ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' }).format(parseISODate(s));
/** "Sat, Dec 21, 2026" */
export const formatLongDate = (s: ISODate): string =>
  fmt('wdmy', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(parseISODate(s));
export const formatMonthDay = (s: ISODate) => ({
  month: fmt('m', { month: 'short' }).format(parseISODate(s)).toUpperCase().replace('.', ''),
  day: String(parseISODate(s).getDate()),
  weekday: fmt('w', { weekday: 'short' }).format(parseISODate(s)),
});
/** "20:00" -> "8:00 PM" in a 12-hour locale. */
export const formatTime = (t: string): string => {
  const [h, m] = t.split(':').map(Number);
  if (isNaN(h)) return t;
  const d = new Date(2000, 0, 1, h, m || 0);
  return fmt('t', { hour: 'numeric', minute: '2-digit' }).format(d);
};

export const dateRangeLabel = (start: ISODate, end?: ISODate) => {
  if (!end || end === start) return formatLongDate(start);
  return `${formatDate(start, start.slice(0, 4) !== end.slice(0, 4))} – ${formatDate(end)}`;
};

export const relativeDays = (d: ISODate, now = today()): string => {
  const n = daysBetween(now, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 0) return n < 60 ? `In ${n} days` : `In ${Math.round(n / 30)} months`;
  const a = -n;
  if (a < 60) return `${a} days ago`;
  if (a < 730) return `${Math.round(a / 30)} months ago`;
  return `${Math.floor(a / 365)} years ago`;
};

export const timeAgo = (iso?: string): string => {
  if (!iso) return 'never';
  const secs = (Date.now() - new Date(iso).getTime()) / 1000;
  if (secs < 60) return 'just now';
  const units: [number, string][] = [[31536000, 'year'], [2592000, 'month'], [86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [s, name] of units) {
    const n = Math.floor(secs / s);
    if (n >= 1) return `${n} ${name}${n > 1 ? 's' : ''} ago`;
  }
  return 'just now';
};
/** "March 2026" */
export const formatMonth = (ym: string): string => fmt('my', { month: 'long', year: 'numeric' }).format(parseISODate(`${ym.slice(0, 7)}-01`));
export const addDays = (s: ISODate, n: number): ISODate => {
  const d = parseISODate(s);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};
