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

/**
 * Runs the Photos Shortcut with the event's window (and its name, for the Shortcut to show).
 * Find Photos compares Date Taken by day only, ignoring the time, so the edges
 * sent are the last second of the day before the show and the start of the day
 * after (in the phone's time zone): "is after start" and "is before end" then
 * match the show's day(s), whether Shortcuts compares days or exact times.
 * Sent in UTC ISO 8601, which Shortcuts reads whatever the phone's settings.
 */
export function photosShortcutUrl(e: LiveEvent, v?: Pick<Venue, 'lat' | 'lng' | 'countryCode'>): string {
  const w = photoWindow(e);
  const { start, end } = photoDays(Date.parse(instant(w.start, v)), Date.parse(instant(w.end, v)));
  const text = JSON.stringify({ start, end, title: eventTitle(e) });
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

/** Standard (winter) UTC offsets, in hours, for countries where longitude would guess wrong. */
const ZONE: Record<string, number> = {
  GB: 0, IE: 0, PT: 0, IS: 0,
  DE: 1, FR: 1, ES: 1, IT: 1, NL: 1, BE: 1, LU: 1, AT: 1, CH: 1, PL: 1, CZ: 1, SK: 1, HU: 1, DK: 1, NO: 1, SE: 1, SI: 1, HR: 1, RS: 1, MC: 1,
  FI: 2, EE: 2, LV: 2, LT: 2, GR: 2, RO: 2, BG: 2, UA: 2, CY: 2, IL: 2,
  TR: 3, AE: 4, IN: 5.5, SG: 8, HK: 8, CN: 8, TW: 8, JP: 9, KR: 9,
};
/** Countries with summer time in the northern summer (an hour ahead, roughly April to October). */
const NORTH_DST = new Set(['GB', 'IE', 'PT', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'LU', 'AT', 'CH', 'PL', 'CZ', 'SK', 'HU', 'DK', 'NO', 'SE', 'SI', 'HR', 'RS', 'MC',
  'FI', 'EE', 'LV', 'LT', 'GR', 'RO', 'BG', 'UA', 'CY', 'IL', 'US', 'CA', 'MX']);

/**
 * The venue's offset from UTC on a date, in hours: from the country where it's
 * known, else from the longitude (an hour per 15°; right for the US and Canada).
 * An estimate, good to an hour or so, which the window's three-hour margin covers.
 */
export function venueOffset(v: Pick<Venue, 'lat' | 'lng' | 'countryCode'> | undefined, date: ISODate): number | undefined {
  const cc = v?.countryCode?.toUpperCase();
  let off = cc && cc in ZONE ? ZONE[cc] : v?.lng !== undefined ? Math.round(v.lng / 15) : undefined;
  if (off === undefined) return undefined;
  const month = Number(date.slice(5, 7));
  const north = cc ? NORTH_DST.has(cc) : (v?.lat ?? 0) > 25 && (v?.lng ?? 0) < -50; // North America without a country
  if (north && month >= 4 && month <= 10 && !(cc === 'US' && v?.lng !== undefined && v.lng < -109 && v.lng > -115 && (v.lat ?? 0) < 37)) off += 1; // Arizona stays put
  return off;
}

/** A venue-local time ("2026-11-22T17:00:00") as the same moment in the phone's time zone. */
export function toPhoneTime(local: string, v?: Pick<Venue, 'lat' | 'lng' | 'countryCode'>, phoneOffsetMin?: (utc: Date) => number): string {
  const off = venueOffset(v, local.slice(0, 10));
  if (off === undefined) return local;
  const [d, t] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const utc = new Date(Date.UTC(y, mo - 1, da, h, mi) - off * 3600_000);
  // The phone's own offset at that moment (getTimezoneOffset is minutes behind UTC).
  const phone = phoneOffsetMin ? phoneOffsetMin(utc) : -utc.getTimezoneOffset();
  const p = new Date(utc.getTime() + phone * 60_000);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p.getUTCFullYear()}-${p2(p.getUTCMonth() + 1)}-${p2(p.getUTCDate())}T${p2(p.getUTCHours())}:${p2(p.getUTCMinutes())}:00`;
}

/**
 * A venue-local time as an exact moment, ISO 8601 in UTC. Where the venue's zone
 * can't be estimated, the phone's own zone is assumed (the show was likely near home).
 */
export function instant(local: string, v?: Pick<Venue, 'lat' | 'lng' | 'countryCode'>): string {
  const off = venueOffset(v, local.slice(0, 10));
  const [d, t] = local.split('T');
  const [y, mo, da] = d.split('-').map(Number);
  const [h, mi] = t.split(':').map(Number);
  const ms = off === undefined ? new Date(y, mo - 1, da, h, mi).getTime() : Date.UTC(y, mo - 1, da, h, mi) - off * 3600_000;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** The phone-time days a window covers, as edges just outside them (see photosShortcutUrl). */
export function photoDays(startMs: number, endMs: number): { start: string; end: string } {
  const a = new Date(startMs);
  const b = new Date(endMs - 4 * 3600_000); // a window ending at 3 AM belongs to the evening before
  const last = b.getTime() < a.getTime() ? a : b;
  const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  return {
    start: iso(new Date(new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime() - 1000)),
    end: iso(new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)),
  };
}
