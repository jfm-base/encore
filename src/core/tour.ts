import { artistKey } from './artist';
import { km } from './geocode';
import type { HomePlace, ISODate, LiveEvent, Venue } from './types';

/** Ticketmaster's Discovery API (key added by the lookup job). */
export const TM_API = 'https://app.ticketmaster.com/discovery/v2';
export const attractionUrl = (name: string) => `${TM_API}/attractions.json?keyword=${encodeURIComponent(name)}&size=10`;
export const eventsUrl = (attractionId: string) => `${TM_API}/events.json?attractionId=${encodeURIComponent(attractionId)}&size=100&sort=date,asc`;

/* Raw shapes (only the parts used). */
interface RawAttraction { id: string; name: string; upcomingEvents?: { _total?: number }; classifications?: { segment?: { name?: string } }[] }
export interface RawAttractions { _embedded?: { attractions?: RawAttraction[] } }
interface RawVenue { name?: string; city?: { name?: string }; state?: { stateCode?: string }; country?: { name?: string; countryCode?: string }; location?: { latitude?: string; longitude?: string } }
interface RawEvent {
  id: string; name: string; url?: string;
  dates?: { start?: { localDate?: string; localTime?: string; dateTBA?: boolean }; status?: { code?: string } };
  _embedded?: { venues?: RawVenue[]; attractions?: { id: string; name: string }[] };
}
export interface RawEvents { _embedded?: { events?: RawEvent[] } }

/**
 * The Ticketmaster act that is this artist: the same name (ignoring case and
 * punctuation), preferring music and the one with the most shows coming up.
 * Nothing when no name matches exactly, rather than risk a stranger.
 */
export function pickAttraction(raw: RawAttractions, name: string): string | null {
  const k = artistKey(name);
  const same = (raw._embedded?.attractions ?? []).filter((a) => artistKey(a.name) === k);
  if (!same.length) return null;
  const music = (a: RawAttraction) => (a.classifications ?? []).some((c) => c.segment?.name === 'Music') ? 1 : 0;
  return same.sort((a, b) => music(b) - music(a) || (b.upcomingEvents?._total ?? 0) - (a.upcomingEvents?._total ?? 0))[0].id;
}

export interface TourDate {
  id: string;
  artist: string;
  name: string;
  date: ISODate;
  time?: string;
  url?: string;
  status?: string;
  venue: Omit<Venue, 'id'>;
  /** km from the nearest of your places, when known. */
  km?: number;
  near?: string;
}

export function parseTourDates(raw: RawEvents, artist: string, now: ISODate): TourDate[] {
  return (raw._embedded?.events ?? []).flatMap((e): TourDate[] => {
    const d = e.dates?.start?.localDate;
    const status = e.dates?.status?.code;
    if (!d || d < now || status === 'cancelled' || status === 'canceled') return [];
    const v = e._embedded?.venues?.[0] ?? {};
    const lat = Number(v.location?.latitude), lng = Number(v.location?.longitude);
    return [{
      id: e.id, artist, name: e.name, date: d,
      ...(e.dates?.start?.localTime ? { time: e.dates.start.localTime.slice(0, 5) } : {}),
      ...(e.url ? { url: e.url } : {}),
      ...(status && status !== 'onsale' ? { status } : {}),
      venue: {
        name: v.name ?? '', city: v.city?.name ?? '',
        ...(v.state?.stateCode ? { region: v.state.stateCode } : {}),
        ...(v.country?.name ? { country: v.country.name } : {}),
        ...(v.country?.countryCode ? { countryCode: v.country.countryCode } : {}),
        ...(Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat, lng } : {}),
      },
    }];
  });
}

export interface Place { label: string; lat: number; lng: number }

/** Where you'd go to a show: home, and venues you've been to at least twice. */
export function yourPlaces(home: HomePlace | undefined, events: LiveEvent[], venues: Venue[]): Place[] {
  const n = new Map<string, number>();
  for (const e of events) if (e.venueId) n.set(e.venueId, (n.get(e.venueId) ?? 0) + 1);
  const out: Place[] = home ? [{ label: 'home', lat: home.lat, lng: home.lng }] : [];
  for (const v of venues) {
    if ((n.get(v.id) ?? 0) < 2 || v.lat === undefined || v.lng === undefined) continue;
    if (out.some((p) => km(p, { lat: v.lat!, lng: v.lng! }) < 25)) continue;
    out.push({ label: v.city || v.name, lat: v.lat, lng: v.lng });
  }
  return out;
}

/** Each date with its distance from the nearest of your places. */
export function placeDates(dates: TourDate[], places: Place[]): TourDate[] {
  return dates.map((t) => {
    if (t.venue.lat === undefined || t.venue.lng === undefined || !places.length) return t;
    let best: { km: number; label: string } | undefined;
    for (const p of places) {
      const d = km(p, { lat: t.venue.lat, lng: t.venue.lng! });
      if (!best || d < best.km) best = { km: d, label: p.label };
    }
    return { ...t, km: best!.km, near: best!.label };
  });
}

/** Artists to watch: everyone you've seen, most seen and most recent first. */
export function watchList(events: LiveEvent[], now: ISODate, muted: string[] = [], max = 150): string[] {
  const m = new Map<string, { name: string; n: number; last: string }>();
  for (const e of events) {
    if (e.kind === 'sports' || e.date > now) continue;
    for (const p of e.performers) {
      const k = artistKey(p.name);
      if (!k || muted.includes(k)) continue;
      const x = m.get(k) ?? { name: p.name, n: 0, last: '' };
      x.n++; if (e.date > x.last) x.last = e.date;
      m.set(k, x);
    }
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, max).map((x) => x.name);
}

/** Is this one of your own events already (same artist, same day)? */
export const alreadyGoing = (t: TourDate, events: LiveEvent[]) =>
  events.some((e) => e.date === t.date && e.performers.some((p) => artistKey(p.name) === artistKey(t.artist)));
