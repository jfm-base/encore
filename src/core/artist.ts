import { normName } from './match';
import { songCount } from './setlist';
import { acts, byDateAsc } from './stats';
import type { PerformerRole, ISODate, LiveEvent, Setlist } from './types';

/** One night you saw an artist: as the main act, an opener, or at a festival. */
export interface Sighting { e: LiveEvent; role: 'headliner' | 'opener' | 'festival'; setlist?: Setlist; rating?: number }

export interface HeardSong {
  name: string;
  /** Original artist when it's a cover. */
  cover?: string;
  n: number;
  first: ISODate;
  last: ISODate;
}

export interface ArtistProfile {
  name: string;
  key: string;
  mbid?: string;
  sightings: Sighting[];
  /** Past nights only. */
  seen: number;
  upcoming: Sighting[];
  songs: HeardSong[];
  songsHeard: number;
  withSetlist: number;
  /** Average of your ratings for their sets. */
  rating?: number;
  companions: { name: string; n: number }[];
}

export const artistKey = normName;
export const artistHref = (name: string) => `#/artist/${encodeURIComponent(name)}`;

/** Everything about one artist across your events. */
export function artistProfile(events: LiveEvent[], name: string, now: ISODate): ArtistProfile | undefined {
  const key = artistKey(name);
  const sightings: Sighting[] = [];
  let mbid: string | undefined, display = name;
  for (const e of [...events].sort(byDateAsc)) {
    if (e.kind === 'sports') continue;
    for (const a of acts(e)) {
      if (artistKey(a.name) !== key) continue;
      const p = e.performers[a.index];
      mbid ??= p.mbid;
      display = p.name;
      sightings.push({ e, role: e.kind === 'festival' ? 'festival' : a.main || a.role === 'headliner' ? 'headliner' : 'opener', setlist: a.setlist, rating: a.rating });
      break;
    }
  }
  if (!sightings.length) return undefined;
  const past = sightings.filter((s) => s.e.date <= now);
  const songs = new Map<string, HeardSong>();
  let heard = 0;
  for (const s of past) {
    if (!s.setlist) continue;
    heard += songCount(s.setlist);
    for (const set of s.setlist.sets) for (const song of set.songs) {
      if (song.tape) continue;
      const k = normName(song.name);
      const h = songs.get(k);
      if (h) { h.n++; h.last = s.e.date; } else songs.set(k, { name: song.name, ...(song.cover ? { cover: song.cover } : {}), n: 1, first: s.e.date, last: s.e.date });
    }
  }
  const ratings = past.map((s) => s.rating).filter((r): r is number => !!r);
  const comps = new Map<string, { name: string; n: number }>();
  for (const s of past) for (const c of s.e.companions) {
    const k = c.trim().toLowerCase();
    if (!k) continue;
    const x = comps.get(k) ?? { name: c.trim(), n: 0 };
    x.n++; comps.set(k, x);
  }
  return {
    name: display, key, ...(mbid ? { mbid } : {}),
    sightings,
    seen: past.length,
    upcoming: sightings.filter((s) => s.e.date > now),
    songs: [...songs.values()].sort((a, b) => b.n - a.n || a.first.localeCompare(b.first) || a.name.localeCompare(b.name)),
    songsHeard: heard,
    withSetlist: past.filter((s) => s.setlist && songCount(s.setlist)).length,
    ...(ratings.length ? { rating: ratings.reduce((x, y) => x + y, 0) / ratings.length } : {}),
    companions: [...comps.values()].sort((a, b) => b.n - a.n).slice(0, 5),
  };
}

/** Every artist you've seen, most seen first. */
export interface SeenArtist {
  name: string;
  /** Nights seen (once a night, whatever the role). */
  n: number;
  last: ISODate;
  /** The last night: which event, the role played, and the place in the bill (headliner 0). */
  lastEventId: string;
  lastRole: PerformerRole;
  lastSlot: number;
}

const roleRank = (r: PerformerRole) => (r === 'headliner' ? 0 : r === 'guest' ? 1 : 2);

export function allArtists(events: LiveEvent[], now: ISODate): SeenArtist[] {
  const m = new Map<string, SeenArtist>();
  const byTime = [...events].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  for (const e of byTime) {
    if (e.kind === 'sports' || e.date > now) continue;
    const seenTonight = new Set<string>();
    e.performers.forEach((p, i) => {
      const k = artistKey(p.name);
      if (!k || seenTonight.has(k)) return;
      seenTonight.add(k);
      const x = m.get(k) ?? { name: p.name, n: 0, last: e.date, lastEventId: e.id, lastRole: p.role, lastSlot: 0 };
      x.n++;
      if (e.date >= x.last) Object.assign(x, { last: e.date, lastEventId: e.id, lastRole: p.role, lastSlot: roleRank(p.role) * 100 + i });
      m.set(k, x);
    });
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
}

export type ArtistSort = 'most' | 'recent' | 'az';
/** Recent: last seen first; on the same night the headliner, then the openers in bill order. */
export function sortArtists(list: SeenArtist[], by: ArtistSort): SeenArtist[] {
  const l = [...list];
  if (by === 'recent') return l.sort((a, b) => b.last.localeCompare(a.last) || a.lastEventId.localeCompare(b.lastEventId) || a.lastSlot - b.lastSlot);
  if (by === 'az') return l.sort((a, b) => a.name.replace(/^the /i, '').localeCompare(b.name.replace(/^the /i, ''), undefined, { sensitivity: 'base' }));
  return l;
}

/** What the artist has been playing lately (their recent setlists from setlist.fm). */
export interface RecentSongs {
  /** Shows with songs listed. */
  shows: number;
  from?: ISODate;
  to?: ISODate;
  counts: Map<string, { name: string; n: number }>;
}
export function recentSongs(lists: { date: ISODate; setlist: Setlist }[]): RecentSongs {
  const counts = new Map<string, { name: string; n: number }>();
  let shows = 0;
  const dates = lists.map((l) => l.date).sort();
  for (const l of lists) {
    const names = new Set<string>();
    for (const set of l.setlist.sets) for (const s of set.songs) if (!s.tape) names.add(normName(s.name));
    if (!names.size) continue;
    shows++;
    for (const set of l.setlist.sets) for (const s of set.songs) {
      const k = normName(s.name);
      if (s.tape || !names.has(k)) continue;
      names.delete(k);
      const x = counts.get(k) ?? { name: s.name, n: 0 };
      x.n++; counts.set(k, x);
    }
  }
  return { shows, from: dates[0], to: dates[dates.length - 1], counts };
}

/**
 * Compared with what they play lately: songs you've heard that they rarely play
 * now (in at most 1 in 8 recent shows), and their regulars you've never heard live
 * (in at least 1 in 3).
 */
export function compareRecent(p: ArtistProfile, r: RecentSongs) {
  if (r.shows < 5) return { rare: [], missing: [] };
  const heard = new Set(p.songs.map((s) => normName(s.name)));
  const rare = p.songs
    .map((s) => ({ ...s, played: r.counts.get(normName(s.name))?.n ?? 0 }))
    .filter((s) => s.played / r.shows <= 1 / 8)
    .sort((a, b) => a.played - b.played || b.n - a.n);
  const missing = [...r.counts.entries()]
    .filter(([k, v]) => !heard.has(k) && v.n / r.shows >= 1 / 3)
    .map(([, v]) => v)
    .sort((a, b) => b.n - a.n);
  return { rare, missing };
}
