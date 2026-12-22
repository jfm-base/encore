import { artistKey } from './artist';
import { byDateAsc, eventTitle, headliner, seatLine } from './stats';
import type { ISODate, Kind, LiveEvent, Venue } from './types';

const norm = (s: string) => s.trim().toLowerCase();
export const personHref = (name: string) => `#/person/${encodeURIComponent(name)}`;

export interface Person {
  name: string;
  events: LiveEvent[];
  past: LiveEvent[];
  upcoming: LiveEvent[];
  first?: LiveEvent;
  last?: LiveEvent;
  byKind: Partial<Record<Kind, number>>;
  artists: { name: string; n: number }[];
  venues: { id: string; name: string; n: number }[];
  /** Others who came along too. */
  alsoWith: { name: string; n: number }[];
}

/** Everything you've been to with one person (from the "Went with" names). */
export function personProfile(events: LiveEvent[], venues: Venue[], name: string, now: ISODate): Person | undefined {
  const k = norm(name);
  const evs = events.filter((e) => e.companions.some((c) => norm(c) === k)).sort(byDateAsc);
  if (!evs.length) return undefined;
  const display = evs[evs.length - 1].companions.find((c) => norm(c) === k)!.trim();
  const past = evs.filter((e) => e.date <= now);
  const byKind: Partial<Record<Kind, number>> = {};
  const artists = new Map<string, { name: string; n: number }>();
  const vs = new Map<string, { id: string; name: string; n: number }>();
  const others = new Map<string, { name: string; n: number }>();
  const vname = new Map(venues.map((v) => [v.id, v.name]));
  for (const e of past) {
    byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    if (e.kind !== 'sports') for (const p of e.performers) {
      const a = artists.get(artistKey(p.name)) ?? { name: p.name, n: 0 };
      a.n++; artists.set(artistKey(p.name), a);
    }
    if (e.venueId) {
      const v = vs.get(e.venueId) ?? { id: e.venueId, name: vname.get(e.venueId) ?? '', n: 0 };
      v.n++; vs.set(e.venueId, v);
    }
    for (const c of e.companions) {
      if (norm(c) === k || !c.trim()) continue;
      const o = others.get(norm(c)) ?? { name: c.trim(), n: 0 };
      o.n++; others.set(norm(c), o);
    }
  }
  const desc = <T extends { n: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.n - a.n);
  return {
    name: display, events: evs, past, upcoming: evs.filter((e) => e.date > now),
    first: past[0], last: past[past.length - 1], byKind,
    artists: desc(artists).slice(0, 8), venues: desc(vs).filter((v) => v.name).slice(0, 5), alsoWith: desc(others).slice(0, 6),
  };
}

/** A venue's numbers: visits by kind, first and last, average rating, where you sat. */
export function venueSummary(events: LiveEvent[]) {
  const past = [...events].sort(byDateAsc);
  const rated = past.filter((e) => e.rating);
  const seats = past.map((e) => ({ e, seat: seatLine(e.seat) })).filter((x) => x.seat);
  const kinds: Partial<Record<Kind, number>> = {};
  for (const e of past) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
  const acts = new Map<string, { name: string; n: number }>();
  for (const e of past) {
    const h = e.kind === 'sports' ? undefined : headliner(e) ?? eventTitle(e);
    if (!h) continue;
    const a = acts.get(artistKey(h)) ?? { name: h, n: 0 };
    a.n++; acts.set(artistKey(h), a);
  }
  return {
    kinds,
    first: past[0], last: past[past.length - 1],
    rating: rated.length ? rated.reduce((n, e) => n + (e.rating ?? 0), 0) / rated.length : undefined,
    seats,
    repeat: [...acts.values()].filter((a) => a.n > 1).sort((a, b) => b.n - a.n),
  };
}
