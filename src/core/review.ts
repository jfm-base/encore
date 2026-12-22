import { artistKey } from './artist';
import type { Fx, RateTable } from './fx';
import { km } from './geocode';
import { computeStats, eventTitle, type Stats } from './stats';
import type { AppData, HomePlace, ISODate, LiveEvent, Venue } from './types';

/** Miles for the US and UK (and a couple of others), km everywhere else. */
export const usesMiles = (locale = typeof navigator !== 'undefined' ? navigator.language : 'en-US') =>
  /-(US|GB|LR|MM)\b/i.test(locale) || locale === 'en';
export const distance = (kmv: number, miles = usesMiles()) =>
  `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(miles ? kmv * 0.621371 : kmv)} ${miles ? 'mi' : 'km'}`;

/** How far a venue is from home, when both have a position (city-centre pins count). */
export const fromHome = (home: HomePlace | undefined, v: Venue | undefined) =>
  home && v?.lat !== undefined && v.lng !== undefined ? km(home, { lat: v.lat, lng: v.lng }) : undefined;

export interface Review {
  year: string;
  stats: Stats;
  /** Artists you saw for the first time this year. */
  newArtists: string[];
  topArtist?: { name: string; n: number };
  topVenue?: { name: string; n: number; city?: string };
  topSong?: { name: string; artist?: string; n: number };
  /** There and back, for every event with a placed venue; needs Home. */
  travelledKm?: number;
  furthest?: { e: LiveEvent; venue: Venue; km: number };
  best?: LiveEvent;
  /** Your most frequent companion this year. */
  buddy?: { name: string; n: number };
  /** Days with an event. */
  nights: number;
}

export function computeReview(d: AppData, year: string, today: ISODate, fx?: Fx, rates?: RateTable): Review {
  const inYear = (e: LiveEvent) => e.date.startsWith(year);
  const stats = computeStats(d, today, inYear, fx, rates);
  const venues = new Map(d.venues.map((v) => [v.id, v]));
  const past = d.events.filter((e) => e.date <= today);
  const these = past.filter(inYear);
  // First time seen: no earlier event with that act.
  const before = new Set(past.filter((e) => e.date < `${year}-01-01` && e.kind !== 'sports').flatMap((e) => e.performers.map((p) => artistKey(p.name))));
  const newArtists: string[] = [];
  for (const e of [...these].sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.kind === 'sports') continue;
    for (const p of e.performers) {
      const k = artistKey(p.name);
      if (!before.has(k)) { before.add(k); newArtists.push(p.name); }
    }
  }
  const home = d.settings.home;
  let travelled: number | undefined;
  let furthest: Review['furthest'];
  if (home) {
    travelled = 0;
    for (const e of these) {
      const v = e.venueId ? venues.get(e.venueId) : undefined;
      const k = fromHome(home, v);
      if (k === undefined || !v) continue;
      travelled += 2 * k;
      if (!furthest || k > furthest.km) furthest = { e, venue: v, km: k };
    }
  }
  const rated = these.filter((e) => e.rating).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.date.localeCompare(a.date));
  const ta = stats.topPerformers[0], tv = stats.topVenues[0], ts = stats.topSongs[0], tc = stats.topCompanions[0];
  return {
    year, stats, newArtists,
    ...(ta ? { topArtist: { name: ta.label, n: ta.n } } : {}),
    ...(tv ? { topVenue: { name: tv.label, n: tv.n, city: tv.sub } } : {}),
    ...(ts ? { topSong: { name: ts.label, artist: ts.sub, n: ts.n } } : {}),
    ...(travelled !== undefined ? { travelledKm: travelled } : {}),
    ...(furthest && furthest.km > 30 ? { furthest } : {}),
    ...(rated[0] ? { best: rated[0] } : {}),
    ...(tc ? { buddy: { name: tc.label, n: tc.n } } : {}),
    nights: new Set(these.map((e) => e.date)).size,
  };
}

/** A one-line description of an event for the review ("Paramore at Wembley"). */
export const reviewLine = (e: LiveEvent, v?: Venue) => `${eventTitle(e)}${v ? ` at ${v.name}` : ''}`;
