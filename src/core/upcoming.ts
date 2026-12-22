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
/**
 * When the calendar entry runs, in the venue's local time: from doors (or the
 * first set, or the start) for three hours; a whole day (or the festival's days)
 * when no time is known.
 */
function when(e: LiveEvent): { allDay: boolean; start: string; end: string } {
  const start = e.doors ?? e.performers.map((p) => p.time).filter(Boolean).sort()[0] ?? e.time;
  if (start && !e.endDate) {
    const [h, m] = start.split(':').map(Number);
    const endH = h + 3;
    const endDay = endH >= 24 ? addDays(e.date, 1) : e.date;
    const p2 = (n: number) => String(n).padStart(2, '0');
    return { allDay: false, start: `${ymd(e.date)}T${p2(h)}${p2(m)}00`, end: `${ymd(endDay)}T${p2(endH % 24)}${p2(m)}00` };
  }
  return { allDay: true, start: ymd(e.date), end: ymd(addDays(e.endDate ?? e.date, 1)) };
}

const notesFor = (e: LiveEvent) => [
  ...schedule(e).map((s) => `${s.time} ${s.what}`),
  [e.seat.section && `Section ${e.seat.section}`, e.seat.row && `Row ${e.seat.row}`, e.seat.seat && `Seat ${e.seat.seat}`].filter(Boolean).join(', '),
].filter(Boolean);

/** The same entry as a ready-filled Google Calendar event (works from any browser or app). */
export function googleCalendarUrl(e: LiveEvent, v?: Venue): string {
  const t = when(e);
  const q = new URLSearchParams({ action: 'TEMPLATE', text: eventTitle(e), dates: `${t.start}/${t.end}` });
  if (v) q.set('location', [v.name, v.city, v.country].filter(Boolean).join(', '));
  const notes = notesFor(e);
  if (notes.length) q.set('details', notes.join('\n'));
  return `https://calendar.google.com/calendar/render?${q}`;
}

export function icsFor(e: LiveEvent, v?: Venue, now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Encore//Live events//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${e.id}@encore`, `DTSTAMP:${stamp(now)}`];
  const t = when(e);
  if (t.allDay) lines.push(`DTSTART;VALUE=DATE:${t.start}`, `DTEND;VALUE=DATE:${t.end}`);
  else lines.push(`DTSTART:${t.start}`, `DTEND:${t.end}`);
  lines.push(`SUMMARY:${esc(eventTitle(e))}`);
  if (v) lines.push(`LOCATION:${esc([v.name, v.city, v.country].filter(Boolean).join(', '))}`);
  if (v?.lat !== undefined && v.lng !== undefined) lines.push(`GEO:${v.lat};${v.lng}`);
  const notes = notesFor(e);
  if (notes.length) lines.push(`DESCRIPTION:${esc(notes.join('\n'))}`);
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(eventTitle(e))}`, 'TRIGGER:-PT3H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** The name the Photos Shortcut must have (Encore runs it by name). */
export const PHOTOS_SHORTCUT = 'Encore Photos';

/**
 * The time window to look for an event's photos in, as local times
 * ("2027-06-06T16:00:00"): from three hours before doors or the start (to catch
 * the pre-show) until 3 AM the next morning; from 8 AM when there's no time;
 * a festival's days all together.
 */
export function photoWindow(e: Pick<LiveEvent, 'date' | 'endDate' | 'time' | 'doors' | 'performers'>): { start: string; end: string } {
  const first = e.doors ?? e.performers.map((p) => p.time).filter(Boolean).sort()[0] ?? e.time;
  const p2 = (n: number) => String(n).padStart(2, '0');
  let start = `${e.date}T08:00:00`;
  if (first && !e.endDate) {
    const [h, m] = first.split(':').map(Number);
    start = `${e.date}T${p2(Math.max(0, h - 3))}:${p2(h >= 3 ? m : 0)}:00`;
  }
  return { start, end: `${addDays(e.endDate ?? e.date, 1)}T03:00:00` };
}

/** Runs the Photos Shortcut with the event's window (and its name, for the Shortcut to show). */
export function photosShortcutUrl(e: LiveEvent): string {
  const w = photoWindow(e);
  const text = JSON.stringify({ start: spoken(w.start), end: spoken(w.end), title: eventTitle(e) });
  return `shortcuts://run-shortcut?name=${encodeURIComponent(PHOTOS_SHORTCUT)}&input=text&text=${encodeURIComponent(text)}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2024-06-06T16:00:00" → "June 6, 2024 at 4:00 PM": the form Shortcuts reliably reads as a date. */
export function spoken(local: string): string {
  const [d, t] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  return `${MONTHS[mo - 1]} ${da}, ${y} at ${h % 12 || 12}:${String(mi).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
