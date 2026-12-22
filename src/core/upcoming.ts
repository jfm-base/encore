import { addDays, daysBetween } from './dates';
import { eventTitle } from './stats';
import type { ISODate, LiveEvent, Venue } from './types';

/** "12 days to go", "Tomorrow", "Tonight", or nothing once it's past. */
export function countdown(e: Pick<LiveEvent, 'date' | 'endDate'>, now: ISODate): { n?: number; label: string } | undefined {
  const d = daysBetween(now, e.date);
  if (d < 0) return e.endDate && e.endDate >= now ? { label: 'On now' } : undefined;
  if (d === 0) return { label: 'Today' };
  if (d === 1) return { label: 'Tomorrow' };
  if (d < 14) return { n: d, label: 'days to go' };
  if (d < 70) return { n: Math.round(d / 7), label: `weeks to go` };
  return { n: Math.round(d / 30.4), label: 'months to go' };
}

/** A short "in 12 days" for list rows. */
export const soon = (date: ISODate, now: ISODate) => {
  const d = daysBetween(now, date);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d < 0 ? '' : d < 60 ? `In ${d} days` : `In ${Math.round(d / 30.4)} months`;
};

/** The night's running order: doors, each act's set time, and the start. */
export function schedule(e: LiveEvent): { time: string; what: string }[] {
  const out: { time: string; what: string }[] = [];
  if (e.doors) out.push({ time: e.doors, what: 'Doors' });
  const timed = e.performers.filter((p) => p.time);
  for (const p of timed) out.push({ time: p.time!, what: p.name });
  if (e.time && !timed.length) out.push({ time: e.time, what: e.kind === 'sports' ? 'Start' : 'Show' });
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Apple Maps directions to the venue (opens Google Maps or the browser elsewhere). */
export function directionsUrl(v: Pick<Venue, 'name' | 'city' | 'lat' | 'lng'>): string {
  const q = encodeURIComponent([v.name, v.city].filter(Boolean).join(', '));
  return v.lat !== undefined && v.lng !== undefined && !('approx' in v && (v as Venue).approx)
    ? `https://maps.apple.com/?daddr=${v.lat},${v.lng}&q=${q}`
    : `https://maps.apple.com/?daddr=${q}`;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const ymd = (d: ISODate) => d.replace(/-/g, '');
/** Fold lines at 75 bytes as the format asks. */
const fold = (l: string) => (l.length <= 74 ? l : l.match(/.{1,73}/g)!.join('\r\n '));

/**
 * A calendar file for the event. With a time it runs from doors (or the start) for
 * three hours, in the phone's time zone; without one it's an all-day event.
 */
export function icsFor(e: LiveEvent, v?: Venue, now = new Date()): string {
  const start = e.doors ?? e.performers.map((p) => p.time).filter(Boolean).sort()[0] ?? e.time;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Encore//Live events//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${e.id}@encore`, `DTSTAMP:${stamp(now)}`];
  if (start && !e.endDate) {
    const [h, m] = start.split(':').map(Number);
    const endH = h + 3;
    const endDay = endH >= 24 ? addDays(e.date, 1) : e.date;
    const p2 = (n: number) => String(n).padStart(2, '0');
    lines.push(`DTSTART:${ymd(e.date)}T${p2(h)}${p2(m)}00`, `DTEND:${ymd(endDay)}T${p2(endH % 24)}${p2(m)}00`);
  } else {
    lines.push(`DTSTART;VALUE=DATE:${ymd(e.date)}`, `DTEND;VALUE=DATE:${ymd(addDays(e.endDate ?? e.date, 1))}`);
  }
  lines.push(`SUMMARY:${esc(eventTitle(e))}`);
  if (v) lines.push(`LOCATION:${esc([v.name, v.city, v.country].filter(Boolean).join(', '))}`);
  if (v?.lat !== undefined && v.lng !== undefined) lines.push(`GEO:${v.lat};${v.lng}`);
  const notes = [
    ...schedule(e).map((s) => `${s.time} ${s.what}`),
    [e.seat.section && `Section ${e.seat.section}`, e.seat.row && `Row ${e.seat.row}`, e.seat.seat && `Seat ${e.seat.seat}`].filter(Boolean).join(', '),
  ].filter(Boolean);
  if (notes.length) lines.push(`DESCRIPTION:${esc(notes.join('\n'))}`);
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(eventTitle(e))}`, 'TRIGGER:-PT3H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
