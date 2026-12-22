import { outcome } from './espn';
import { convert, identityFx, missingCurrencies, type Fx, type RateTable } from './fx';
import { songCount } from './setlist';
import { KINDS, type AppData, type Kind, type LiveEvent, type Performer, type Setlist, type Venue } from './types';

/** Your share of what was paid: the total split over the tickets bought (4 for 1,000 is 250). */
export const yourShare = (t: { price?: number; quantity?: number }) =>
  t.price === undefined ? undefined : t.price / Math.max(1, Math.round(t.quantity ?? 1));

export const isUpcoming = (e: LiveEvent, today: string) => e.date > today;

/** Newest first. */
export const byDateDesc = (a: LiveEvent, b: LiveEvent) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '');
export const byDateAsc = (a: LiveEvent, b: LiveEvent) => -byDateDesc(a, b);

/** The act a night is billed under (first headliner, else first act). */
const billIndex = (e: Pick<LiveEvent, 'performers'>) => {
  const i = e.performers.findIndex((p) => p.role === 'headliner');
  return i >= 0 ? i : e.performers.length ? 0 : -1;
};
/**
 * The act whose set and rating are the event's own `setlist` and `rating`. A
 * festival has none: every act you saw keeps its own, and the rating is the festival's.
 */
export const mainIndex = (e: Pick<LiveEvent, 'performers'> & { kind?: Kind }) => (e.kind === 'festival' ? -1 : billIndex(e));
export const headliner = (e: LiveEvent) => e.performers[billIndex(e)]?.name;

/** The days of a festival (or any multi-day event), first to last; at most two weeks. */
export function eventDays(e: Pick<LiveEvent, 'date' | 'endDate'>): string[] {
  const out = [e.date];
  if (!e.endDate || e.endDate <= e.date) return out;
  const d = new Date(`${e.date}T12:00:00Z`);
  while (out.length < 14) {
    d.setUTCDate(d.getUTCDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    if (iso > e.endDate) break;
    out.push(iso);
  }
  return out;
}
/** The day an act played: its own, or the event's only day. */
export const actDay = (e: Pick<LiveEvent, 'date' | 'endDate'>, p: Pick<Performer, 'day'>) => p.day ?? (eventDays(e).length === 1 ? e.date : undefined);

export interface Act { index: number; name: string; role: Performer['role']; main: boolean; setlist?: Setlist; rating?: number }
/** Everyone who played, in billing order (openers after the main act), each with their own set and rating. */
export function acts(e: LiveEvent): Act[] {
  const m = mainIndex(e);
  return e.performers.map((p, index) => index === m
    ? { index, name: p.name, role: p.role, main: true, setlist: e.setlist, rating: e.rating }
    : { index, name: p.name, role: p.role, main: false, setlist: p.setlist, rating: p.rating });
}
/** All sets heard that night: the main act's and every opener's. */
export const setlists = (e: LiveEvent): Setlist[] => [e.setlist, ...e.performers.filter((_, i) => i !== mainIndex(e)).map((p) => p.setlist)].filter((s): s is Setlist => !!s);

/** What a row shows as its main line. */
export const eventTitle = (e: LiveEvent) => {
  if (e.title) return e.title;
  if (e.kind === 'sports' && e.homeTeam && e.awayTeam) return `${e.awayTeam} at ${e.homeTeam}`;
  if (e.kind === 'sports' && e.race) return e.race.name;
  if (e.kind === 'sports' && e.league === 'f1') return 'Formula 1';
  return headliner(e) ?? 'Untitled event';
};

export interface Count { key: string; label: string; n: number; sub?: string }

/** "Section 113 · Row K · Seat 7", or "GA · Floor". */
export function seatLine(s: LiveEvent['seat']): string {
  const parts = s.ga ? ['GA', s.section] : [s.section && `Section ${s.section}`, s.row && `Row ${s.row}`, s.seat && `Seat ${s.seat}`];
  if (s.entrance) parts.push(s.entrance);
  return parts.filter(Boolean).join(' · ');
}

const top = (m: Map<string, Count>, limit: number) => [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, limit);
const bump = (m: Map<string, Count>, key: string, label: string, sub?: string) => {
  const c = m.get(key);
  if (c) c.n++; else m.set(key, { key, label, n: 1, sub });
};

export interface Stats {
  total: number;
  upcoming: number;
  byKind: Record<Kind, number>;
  byYear: { year: string; n: number; byKind: Record<Kind, number> }[];
  venues: number;
  cities: number;
  countries: { code?: string; name: string; n: number }[];
  topPerformers: Count[];
  /** Different acts seen, openers included. */
  artists: number;
  /** How many of those were only ever seen as an opener or support act. */
  openersOnly: number;
  topVenues: Count[];
  topSongs: Count[];
  topCompanions: Count[];
  songsHeard: number;
  record: { w: number; l: number; d: number };
  teams: Count[];
  /** Ticket spending in the base currency, converted at each event's date. */
  spent: { base: string; total: number; events: number; byCurrency: { ccy: string; amount: number }[]; missingRates: string[] };
  first?: LiveEvent;
  latest?: LiveEvent;
  busiestMonth?: { month: string; n: number };
}

const zero = (): Record<Kind, number> => Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;

export function computeStats(d: AppData, today: string, filter?: (e: LiveEvent) => boolean, fx: Fx = identityFx(d.settings.currency || 'USD'), rates?: RateTable): Stats {
  const venues = new Map(d.venues.map((v) => [v.id, v]));
  const all = d.events.filter((e) => !filter || filter(e));
  const past = all.filter((e) => !isUpcoming(e, today)).sort(byDateAsc);
  const byKind = zero();
  const years = new Map<string, { year: string; n: number; byKind: Record<Kind, number> }>();
  const vSeen = new Map<string, Count>();
  const cities = new Set<string>();
  const countries = new Map<string, { code?: string; name: string; n: number }>();
  const perf = new Map<string, Count>();
  const headlined = new Set<string>();
  const songs = new Map<string, Count>();
  const comps = new Map<string, Count>();
  const teams = new Map<string, Count>();
  const months = new Map<string, number>();
  const spent = new Map<string, number>();
  let spentTotal = 0, spentEvents = 0;
  const record = { w: 0, l: 0, d: 0 };
  const teamRecords = new Map<string, { w: number; l: number; d: number }>();
  let songsHeard = 0;

  for (const e of past) {
    byKind[e.kind]++;
    const y = e.date.slice(0, 4);
    const yr = years.get(y) ?? { year: y, n: 0, byKind: zero() };
    yr.n++; yr.byKind[e.kind]++;
    years.set(y, yr);
    months.set(e.date.slice(0, 7), (months.get(e.date.slice(0, 7)) ?? 0) + 1);
    const v: Venue | undefined = e.venueId ? venues.get(e.venueId) : undefined;
    if (v) {
      bump(vSeen, v.id, v.name, v.city);
      if (v.city) cities.add(`${v.city}|${v.countryCode ?? v.country ?? ''}`);
      const ck = v.countryCode ?? v.country;
      if (ck) {
        const c = countries.get(ck) ?? { code: v.countryCode, name: v.country ?? v.countryCode ?? '', n: 0 };
        c.n++; countries.set(ck, c);
      }
    }
    if (e.kind !== 'sports') for (const [i, p] of e.performers.entries()) {
      bump(perf, p.name.toLowerCase(), p.name);
      if (i === mainIndex(e) || p.role === 'headliner') headlined.add(p.name.toLowerCase());
    }
    for (const c of e.companions) bump(comps, c.trim().toLowerCase(), c.trim());
    for (const sl of setlists(e)) {
      songsHeard += songCount(sl);
      for (const s of sl.sets) for (const song of s.songs) {
        if (song.tape) continue;
        const artist = song.cover ?? sl.artist;
        bump(songs, `${song.name.toLowerCase()}|${artist.toLowerCase()}`, song.name, artist);
      }
    }
    if (e.kind === 'sports') {
      const side = e.rootingFor;
      const team = side === 'home' ? e.homeTeam : side === 'away' ? e.awayTeam : undefined;
      if (team) bump(teams, team.toLowerCase(), team);
      const o = outcome(e.boxScore, side);
      if (o === 'W') record.w++; else if (o === 'L') record.l++; else if (o === 'D') record.d++;
      if (team && o) {
        const r = teamRecords.get(team.toLowerCase()) ?? { w: 0, l: 0, d: 0 };
        if (o === 'W') r.w++; else if (o === 'L') r.l++; else r.d++;
        teamRecords.set(team.toLowerCase(), r);
      }
    }
    // Only your own ticket counts toward what you spent, not the ones bought for others.
    const mine = yourShare(e.ticket);
    if (mine) {
      const ccy = e.ticket.currency || fx.base;
      spent.set(ccy, (spent.get(ccy) ?? 0) + mine);
      spentTotal += convert(fx, mine, ccy, fx.base, e.date);
      spentEvents++;
    }
  }
  const bm = [...months.entries()].sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0];
  return {
    total: past.length,
    upcoming: all.filter((e) => isUpcoming(e, today)).length,
    byKind,
    byYear: [...years.values()].sort((a, b) => a.year.localeCompare(b.year)),
    venues: vSeen.size,
    cities: cities.size,
    countries: [...countries.values()].sort((a, b) => b.n - a.n),
    topPerformers: top(perf, 10),
    artists: perf.size,
    openersOnly: [...perf.keys()].filter((k) => !headlined.has(k)).length,
    topVenues: top(vSeen, 10),
    topSongs: top(songs, 10).filter((s) => s.n > 1),
    topCompanions: top(comps, 8),
    songsHeard,
    record,
    // Each team's line reads its record when you were there: "5–2".
    teams: top(teams, 12).map((t) => {
      const r = teamRecords.get(t.key);
      return r ? { ...t, sub: `${r.w}–${r.l}${r.d ? `–${r.d}` : ''} when you were there` } : t;
    }),
    spent: {
      base: fx.base,
      total: spentTotal,
      events: spentEvents,
      byCurrency: [...spent.entries()].map(([ccy, amount]) => ({ ccy, amount })).sort((a, b) => b.amount - a.amount),
      // Only matters when something has to be converted.
      missingRates: rates && [...spent.keys()].some((c) => c !== fx.base) ? missingCurrencies(rates, [...new Set([...spent.keys(), fx.base])]) : [],
    },
    first: past[0],
    latest: past[past.length - 1],
    busiestMonth: bm && bm[1] > 1 ? { month: bm[0], n: bm[1] } : undefined,
  };
}

/** Venues with at least one event and coordinates, with their events, for the map. */
export interface Pin { venue: Venue; events: LiveEvent[]; kind: Kind; lat: number; lng: number }
export function pins(d: AppData, filter?: (e: LiveEvent) => boolean): Pin[] {
  const by = new Map<string, LiveEvent[]>();
  for (const e of d.events) {
    if (!e.venueId || (filter && !filter(e))) continue;
    by.set(e.venueId, [...(by.get(e.venueId) ?? []), e]);
  }
  const out: Pin[] = [];
  for (const v of d.venues) {
    const evs = by.get(v.id);
    if (!evs || v.lat === undefined || v.lng === undefined) continue;
    // The colour is the venue's most frequent kind (ties: most recent).
    const n = zero();
    for (const e of evs) n[e.kind]++;
    const sorted = [...evs].sort(byDateDesc);
    const most = Math.max(...KINDS.map((k) => n[k]));
    const kind = sorted.find((e) => n[e.kind] === most)!.kind;
    out.push({ venue: v, events: sorted, kind, lat: v.lat, lng: v.lng });
  }
  return out;
}
