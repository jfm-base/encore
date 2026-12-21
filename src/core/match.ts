import type { Game } from './espn';
import type { SetlistHit } from './setlist';
import type { LiveEvent, Venue } from './types';

export const normName = (s: string | undefined) =>
  (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();

/** Words that say little about which team or venue it is. */
const FILLER = new Set(['fc', 'cf', 'sc', 'ac', 'afc', 'sv', 'vfb', 'vfl', 'tsg', 'fsv', 'club', 'the', 'de', 'of', 'city', 'united', 'football', 'soccer', 'team', 'and']);
const words = (s: string | undefined) => normName(s).split(' ').filter((w) => w.length > 1 && !FILLER.has(w));

/** How well two names match, 0..1: shared distinctive words, or one name inside the other. */
export function nameScore(a: string | undefined, b: string | undefined, abbr?: string): number {
  const na = normName(a), nb = normName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (abbr && normName(abbr) === na) return 0.95;
  if (` ${nb} `.includes(` ${na} `) || ` ${na} `.includes(` ${nb} `)) return 0.9;
  const wa = words(a), wb = new Set(words(b));
  if (!wa.length || !wb.size) return 0;
  const like = (w: string, x: string) => w === x || (x.length > 4 && w.length > 4 && (x.startsWith(w) || w.startsWith(x)));
  const shared = wa.filter((w) => [...wb].some((x) => like(w, x))).length;
  if (!shared) return 0;
  // Both names say something the other doesn't (Chicago Cubs / Chicago White Sox, Real / Atlético Madrid): weak.
  const extraA = wa.some((w) => ![...wb].some((x) => like(w, x)));
  const extraB = [...wb].some((x) => !wa.some((w) => like(w, x)));
  return shared / Math.min(wa.length, wb.size) * 0.85 * (extraA && extraB ? 0.5 : 1);
}

/** The game on a scoreboard that is this event: both teams must match (either way round). */
export function matchGame(games: Game[], e: Pick<LiveEvent, 'homeTeam' | 'awayTeam'>): Game | undefined {
  let best: { g: Game; s: number } | undefined;
  for (const g of games) {
    const straight = Math.min(nameScore(e.homeTeam, g.home.name, g.home.abbr), nameScore(e.awayTeam, g.away.name, g.away.abbr));
    const swapped = Math.min(nameScore(e.homeTeam, g.away.name, g.away.abbr), nameScore(e.awayTeam, g.home.name, g.home.abbr)) * 0.95;
    const s = Math.max(straight, swapped);
    if (s >= 0.4 && (!best || s > best.s)) best = { g, s };
  }
  if (best) return best.g;
  // Loosely written names (LA Dodgers for Los Angeles Dodgers): fine if only one game on the day fits at all.
  const last = (s: string | undefined) => normName(s).split(' ').pop();
  const fits = (mine: string | undefined, theirs: { name: string; abbr?: string }) => {
    const sc = nameScore(mine, theirs.name, theirs.abbr);
    return sc >= 0.9 ? 2 : sc >= 0.2 && last(mine) === last(theirs.name) ? 1 : 0;
  };
  const both = (h: number, a: number) => h && a && h + a >= 3;
  const loose = games.filter((g) => both(fits(e.homeTeam, g.home), fits(e.awayTeam, g.away)) || both(fits(e.homeTeam, g.away), fits(e.awayTeam, g.home)));
  return loose.length === 1 ? loose[0] : undefined;
}

/**
 * The setlist for an event among an artist's shows that day: the same city or venue
 * if we know it, else the one with songs. A festival day can list several.
 */
export function pickSetlist(hits: SetlistHit[], e: Pick<LiveEvent, 'date'>, v?: Pick<Venue, 'name' | 'city'>): SetlistHit | undefined {
  const sameDay = hits.filter((h) => h.date === e.date);
  if (!sameDay.length) return undefined;
  const score = (h: SetlistHit) =>
    (v ? Math.max(nameScore(v.city, h.venue.city) * 2, nameScore(v.name, h.venue.name) * 2) : 0) + (h.songCount > 0 ? 1 : 0);
  return [...sameDay].sort((a, b) => score(b) - score(a))[0];
}
