import { today } from '../core/dates';
import { leagueById, parseScoreboard, parseSummary, scoreboardUrl, summaryUrl, type Game } from '../core/espn';
import { km, locateVenue, plausible, searchPlaces } from '../core/geocode';
import { matchGame, nameScore, normName, pickSetlist } from '../core/match';
import { parseSearch, searchUrl, songCount, type RawSearch } from '../core/setlist';
import { actDay, eventDays, mainIndex } from '../core/stats';
import type { LiveEvent } from '../core/types';
import { BATCH_SIZE, viaGitHubBatch, type Progress } from './lookup';
import { useStore } from './store';

/**
 * Bulk "fill in the details" for imported history: setlists from setlist.fm (one
 * GitHub job run per 200 shows), box scores from ESPN, and venue locations.
 * A lookup that finds nothing is noted on the event (checked.*), so running it
 * again only asks about new events unless `retry` is set.
 */

/** One set to look up: the main act's (`act` is its performer index) or an opener's. */
export interface SetJob {
  e: LiveEvent; act: number; main: boolean; artist: string;
  /** The day to search; unset for a festival act whose day isn't known (any day of the festival). */
  date?: string;
}

/**
 * Every set still missing from past concerts and festivals: the main act's and
 * each opener's, so a support act's set is fetched too.
 */
export function setlistCandidates(retry = false): SetJob[] {
  const now = today();
  const out: SetJob[] = [];
  for (const e of useStore.getState().events) {
    if ((e.kind !== 'concert' && e.kind !== 'festival') || e.date > now) continue;
    const m = mainIndex(e);
    for (const [i, p] of e.performers.entries()) {
      if (!p.name.trim()) continue;
      const main = i === m;
      const has = main ? e.setlist : p.setlist;
      const checked = main ? e.checked?.setlist : p.checked;
      if (!has && (retry || !checked)) out.push({ e, act: i, main, artist: p.name, date: e.kind === 'festival' ? actDay(e, p) : e.date });
    }
  }
  return out;
}

export function boxScoreCandidates(retry = false): LiveEvent[] {
  const now = today();
  return useStore.getState().events.filter((e) =>
    e.kind === 'sports' && e.date <= now && !!leagueById(e.league) && !!e.homeTeam && !!e.awayTeam && e.boxScore?.source !== 'espn' && (retry || !e.checked?.boxScore));
}

export const unlocatedVenues = () => useStore.getState().venues.filter((v) => v.lat === undefined || v.approx);

export interface BulkSummary { found: number; noSongs: number; notFound: number; failed: number; openers?: number; stopped?: string }

/** Past concerts whose venue hasn't been searched for the other acts that night. */
export function lineupCandidates(retry = false): LiveEvent[] {
  const now = today();
  return useStore.getState().events.filter((e) => e.kind === 'concert' && e.date <= now && mainIndex(e) >= 0 && (retry || !e.checked?.lineup));
}

/** Everything "Find setlists" will do: missing sets, and nights to check for openers. */
export function setlistPlan(retry = false) {
  const jobs = setlistCandidates(retry);
  const lineups = lineupCandidates(retry);
  const nights = new Set([...jobs.map((j) => j.e.id), ...lineups.map((e) => e.id)]);
  return { jobs, lineups, nights: nights.size, openerSets: jobs.filter((j) => !j.main).length };
}
export type SetlistPlan = ReturnType<typeof setlistPlan>;

type Patches = Record<string, Partial<LiveEvent>>;
type Hit = ReturnType<typeof parseSearch>['hits'][number];

/** Run lookups in GitHub job batches of 200; returns the answers by key and why it stopped early, if it did. */
async function runBatches(items: { key: string; url: string }[], progress: Progress, label: string) {
  const out = new Map<string, Awaited<ReturnType<typeof viaGitHubBatch>>['results'][number]>();
  for (let start = 0; start < items.length; start += BATCH_SIZE) {
    const part = items.length > BATCH_SIZE ? ` (part ${start / BATCH_SIZE + 1} of ${Math.ceil(items.length / BATCH_SIZE)})` : '';
    const { results, error } = await viaGitHubBatch(items.slice(start, start + BATCH_SIZE), (m) => progress(`${label}: ${m}${part}`));
    for (const r of results) out.set(r.key, r);
    if (error) return { out, stopped: error };
  }
  return { out, stopped: undefined as string | undefined };
}

/** A patch for one event, starting from how it is now; several answers for one night add to it. */
function drafter(patches: Patches) {
  return (id: string) => {
    const st = useStore.getState();
    if (!patches[id]) {
      const cur = st.events.find((x) => x.id === id)!;
      patches[id] = { performers: cur.performers.map((p) => ({ ...p })) };
    }
    const cur = st.events.find((x) => x.id === id)!;
    return { cur, p: patches[id] };
  };
}

const sameAct = (h: Hit, p: { name: string; mbid?: string }) => (!!p.mbid && p.mbid === h.mbid) || nameScore(p.name, h.artist) >= 0.9;

/**
 * Apply everything setlist.fm has for one venue on one night: each act's set, and,
 * if the main act is among them, any other act on the bill as an opener.
 * Returns whether the main act was there (so the night is settled).
 */
function applyLineup(id: string, hits: Hit[], draft: ReturnType<typeof drafter>, sum: BulkSummary, stamp: string): boolean {
  const { cur, p } = draft(id);
  const perf = p.performers!;
  const sameDay = hits.filter((h) => h.date === cur.date);
  const m = mainIndex({ performers: perf });
  const used = new Set<Hit>();
  let mainFound = false;
  perf.forEach((x, i) => {
    const mine = sameDay.filter((h) => sameAct(h, x));
    if (!mine.length) return;
    const h = mine.find((y) => y.songCount > 0) ?? mine[0];
    mine.forEach((y) => used.add(y));
    if (i === m) mainFound = true;
    if (h.mbid && !x.mbid) x.mbid = h.mbid;
    const has = i === m ? (p.setlist ?? cur.setlist) : x.setlist;
    if (!has && h.songCount > 0) {
      if (i === m) { p.setlist = h.setlist; if (!cur.tour && h.tour) p.tour = h.tour; } else x.setlist = h.setlist;
      sum.found++;
    }
  });
  if (!mainFound) return false;
  // The other acts that night: openers (one entry per artist; their set if it has songs).
  const seen = new Set(perf.map((x) => normName(x.name)));
  for (const h of sameDay) {
    if (used.has(h) || seen.has(normName(h.artist))) continue;
    const same = sameDay.filter((y) => !used.has(y) && normName(y.artist) === normName(h.artist));
    const best = same.find((y) => y.songCount > 0) ?? same[0];
    same.forEach((y) => used.add(y));
    seen.add(normName(h.artist));
    perf.push({ name: best.artist, role: 'support', ...(best.mbid ? { mbid: best.mbid } : {}), ...(best.songCount > 0 ? { setlist: best.setlist } : {}) });
    sum.openers = (sum.openers ?? 0) + 1;
    if (best.songCount > 0) sum.found++;
  }
  // Acts setlist.fm has nothing for that night: don't ask again.
  perf.forEach((x, i) => {
    if (i === m) { if (!(p.setlist ?? cur.setlist)) p.checked = { ...cur.checked, ...p.checked, setlist: stamp }; }
    else if (!x.setlist) x.checked = stamp;
  });
  p.checked = { ...cur.checked, ...p.checked, lineup: stamp };
  if (!cur.venueId && !p.venueId) {
    const h = sameDay.find((y) => sameAct(y, perf[m]))!;
    p.venueId = useStore.getState().upsertVenue(h.venue);
  }
  return true;
}

/** setlist.fm search for everyone who played this venue that night. */
const venueDayUrl = (e: LiveEvent, v: { name: string; city?: string; setlistfmId?: string }) =>
  v.setlistfmId ? searchUrl({ venueId: v.setlistfmId, date: e.date }) : searchUrl({ venue: v.name, city: v.city, date: e.date });

/**
 * Find setlists, openers included, in up to three passes of GitHub job runs:
 *  1. Nights at a known venue: one search for the venue that day returns every act's
 *     set, and the openers you didn't list.
 *  2. Acts still without a set: searched by artist and date, as before.
 *  3. Nights whose venue pass 2 just learned: the venue search, for the openers.
 */
export async function bulkSetlists(plan: SetlistPlan, progress: Progress): Promise<BulkSummary> {
  const sum: BulkSummary = { found: 0, noSongs: 0, notFound: 0, failed: 0, openers: 0 };
  const stamp = new Date().toISOString();
  const settled = new Set<string>();
  const venueOf = (id: string) => {
    const st = useStore.getState();
    const e = st.events.find((x) => x.id === id);
    return e && st.venues.find((v) => v.id === e.venueId);
  };
  const venuePass = async (events: LiveEvent[], label: string) => {
    const items = events.flatMap((e) => { const v = venueOf(e.id); return v ? [{ key: `v:${e.id}`, url: venueDayUrl(e, v), id: e.id, vid: v.setlistfmId }] : []; });
    if (!items.length) return { tried: new Map<string, string | undefined>() };
    const { out, stopped } = await runBatches(items, progress, label);
    const patches: Patches = {};
    const draft = drafter(patches);
    const tried = new Map<string, string | undefined>();
    for (const it of items) {
      const r = out.get(it.key);
      if (!r || r.skipped || (!r.ok && r.status !== 404)) continue;
      tried.set(it.id, it.vid);
      const v = venueOf(it.id);
      let hits = r.ok ? parseSearch(r.body as RawSearch).hits : [];
      // A search by venue name is loose: keep the shows at that venue.
      if (!it.vid && v) hits = hits.filter((h) => nameScore(v.name, h.venue.name) >= 0.6 && (!v.city || nameScore(v.city, h.venue.city) >= 0.6));
      if (applyLineup(it.id, hits, draft, sum, stamp)) settled.add(it.id);
    }
    useStore.getState().patchEvents(patches);
    if (stopped) sum.stopped = stopped;
    return { tried };
  };

  // 1. Venue searches for nights we know the venue of.
  const lineupIds = new Set(plan.lineups.map((e) => e.id));
  const pass1 = await venuePass(plan.lineups, 'Openers');
  if (sum.stopped) return finish(sum);

  // 2. Artist searches for the sets still missing.
  const st0 = useStore.getState();
  const jobs = plan.jobs.filter((j) => {
    const e = st0.events.find((x) => x.id === j.e.id);
    if (!e || settled.has(e.id)) return false;
    const p = e.performers[j.act];
    return !!p && (j.main ? !e.setlist : !p.setlist);
  });
  const key = (j: SetJob) => `${j.e.id}#${j.act}`;
  const { out, stopped } = await runBatches(jobs.map((j) => ({ key: key(j), url: j.date ? searchUrl({ artist: j.artist, date: j.date }) : searchUrl({ artist: j.artist, year: j.e.date.slice(0, 4) }) })), progress, 'Setlists');
  const patches: Patches = {};
  const draft = drafter(patches);
  for (const j of jobs) {
    const r = out.get(key(j));
    if (!r) continue;
    if (r.skipped || (!r.ok && r.status !== 404)) { sum.failed++; continue; }
    const { cur, p } = draft(j.e.id);
    const perf = p.performers![j.act];
    if (!perf) continue;
    const venue = useStore.getState().venues.find((v) => v.id === (p.venueId ?? cur.venueId));
    const found = r.ok ? parseSearch(r.body as RawSearch).hits : [];
    // A festival act: the show on one of the festival's days (preferring that venue), and note the day.
    const days = cur.kind === 'festival' ? eventDays(cur) : undefined;
    const hit = !days ? pickSetlist(found, cur, venue)
      : pickSetlist(found.filter((h) => (j.date ? h.date === j.date : days.includes(h.date))).map((h) => ({ ...h, date: cur.date })), cur, venue);
    if (hit && days) perf.day = found.find((h) => h.id === hit.id)?.date ?? perf.day;
    if (j.main) p.checked = { ...cur.checked, ...p.checked, setlist: stamp }; else perf.checked = stamp;
    if (!hit) { sum.notFound++; continue; }
    if (songCount(hit.setlist) > 0) {
      if (j.main) p.setlist = hit.setlist; else perf.setlist = hit.setlist;
      sum.found++;
    } else sum.noSongs++;
    if (hit.mbid && !perf.mbid) perf.mbid = hit.mbid;
    if (j.main && !cur.tour && hit.tour) p.tour = hit.tour;
    if (!cur.venueId && !p.venueId) p.venueId = useStore.getState().upsertVenue(hit.venue);
  }
  useStore.getState().patchEvents(patches);
  if (stopped) { sum.stopped = stopped; return finish(sum); }

  // 3. Nights whose setlist.fm venue is known only now: look for the openers.
  const st = useStore.getState();
  const again = st.events.filter((e) => {
    if (e.kind !== 'concert' || settled.has(e.id) || e.checked?.lineup) return false;
    if (!lineupIds.has(e.id) && !jobs.some((j) => j.e.id === e.id)) return false;
    const v = venueOf(e.id);
    return !!v?.setlistfmId && pass1.tried.get(e.id) !== v.setlistfmId;
  });
  await venuePass(again, 'Openers');
  // Nights searched without finding the main act there are settled for now too.
  const left: Patches = {};
  for (const e of useStore.getState().events) {
    if ((lineupIds.has(e.id) || again.some((x) => x.id === e.id)) && !e.checked?.lineup && !sum.stopped) left[e.id] = { checked: { ...e.checked, lineup: stamp } };
  }
  useStore.getState().patchEvents(left);
  return finish(sum);
}

function finish(sum: BulkSummary) {
  // setlist.fm only knows the city's position; find the buildings in the background.
  if (sum.found + sum.noSongs + (sum.openers ?? 0)) locateVenues(() => {}).catch(() => {});
  return sum;
}

class Unreachable extends Error {}
async function espnDirect(url: string): Promise<unknown> {
  let r: Response;
  try { r = await fetch(url); } catch { throw new Unreachable("ESPN can't be reached from this device right now."); }
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`ESPN returned an error (${r.status}).`);
  return r.json();
}

export async function bulkBoxScores(events: LiveEvent[], progress: Progress): Promise<BulkSummary> {
  const sum: BulkSummary = { found: 0, noSongs: 0, notFound: 0, failed: 0 };
  const stamp = new Date().toISOString();
  const boards = new Map<string, Game[]>();
  const patches: Record<string, Partial<LiveEvent>> = {};
  try {
    for (const [i, e] of events.entries()) {
      progress(`Box scores: ${i + 1} of ${events.length}`);
      const league = leagueById(e.league)!;
      try {
        const k = `${league.id}|${e.date}`;
        if (!boards.has(k)) boards.set(k, parseScoreboard(await espnDirect(scoreboardUrl(league, e.date))));
        const game = matchGame(boards.get(k)!, e);
        if (!game) { sum.notFound++; patches[e.id] = { checked: { ...e.checked, boxScore: stamp } }; continue; }
        const raw = await espnDirect(summaryUrl(league, game.id));
        if (!raw) { sum.notFound++; patches[e.id] = { checked: { ...e.checked, boxScore: stamp } }; continue; }
        const { box, venue } = parseSummary(raw, league, game.id);
        const p: Partial<LiveEvent> = { boxScore: box, checked: { ...e.checked, boxScore: stamp } };
        if (!e.venueId && venue) p.venueId = useStore.getState().upsertVenue(venue);
        patches[e.id] = p;
        sum.found++;
      } catch (err) {
        if (err instanceof Unreachable) throw err;
        sum.failed++;
      }
      await new Promise((r) => setTimeout(r, 150));
    }
  } catch (err) {
    sum.stopped = (err as Error).message;
  } finally {
    useStore.getState().patchEvents(patches);
  }
  if (sum.found) locateVenues(() => {}).catch(() => {});
  return sum;
}

let locating: Promise<{ found: number; missed: number }> | null = null;

/** Find coordinates for venues that have none, or only their city's. One a second (map search limit). */
export function locateVenues(progress: Progress): Promise<{ found: number; missed: number }> {
  if (locating) return locating;
  locating = (async () => {
    let found = 0, missed = 0;
    const tried = new Set<string>();
    // Venues added while this runs (by another lookup) are picked up too.
    for (let todo = unlocatedVenues(); todo.length; todo = unlocatedVenues().filter((v) => !tried.has(v.id))) {
      for (const [i, v] of todo.entries()) {
        tried.add(v.id);
        progress(`Locating venues: ${i + 1} of ${todo.length}`);
        const p = await locateVenue(v).catch(() => undefined);
        const tooFar = p && v.approx && v.lat !== undefined && v.lng !== undefined && km({ lat: v.lat, lng: v.lng }, { lat: p.lat!, lng: p.lng! }) > 60;
        if (!p || tooFar) {
          // At least put it on the map at its city.
          if (v.lat === undefined && v.city) {
            const c = (await searchPlaces([v.city, v.region, v.country].filter(Boolean).join(', ')).catch(() => [])).find((h) => plausible({ city: '', country: v.country, countryCode: v.countryCode }, h));
            if (c) useStore.getState().updateVenue(v.id, { lat: c.lat, lng: c.lng, approx: true, countryCode: v.countryCode ?? c.countryCode, country: v.country ?? c.country });
          }
          missed++; continue;
        }
        useStore.getState().updateVenue(v.id, { lat: p.lat, lng: p.lng, approx: false, countryCode: v.countryCode ?? p.countryCode, country: v.country ?? p.country, region: v.region ?? p.region });
        found++;
      }
    }
    return { found, missed };
  })().finally(() => { locating = null; });
  return locating;
}

/* ---------------- Festival line-ups ---------------- */

export interface LineupAct { name: string; mbid?: string; songs: number; hit: Hit }
export interface FestivalLineup { days: Record<string, LineupAct[]>; venueFound: boolean }

const lineupCache = new Map<string, FestivalLineup>();

/**
 * Everyone setlist.fm lists at a festival, day by day, for you to tick who you saw.
 * The festival's setlist.fm venue is learned from an act you listed if it isn't
 * known yet. Usually one or two GitHub job runs; big days take extra pages.
 */
export async function festivalLineup(id: string, progress: Progress, fresh = false): Promise<FestivalLineup> {
  const st = () => useStore.getState();
  let e = st().events.find((x) => x.id === id);
  if (!e) throw new Error('Event not found.');
  const days = eventDays(e);
  const cacheKey = `${id}|${days.join(',')}`;
  if (!fresh && lineupCache.has(cacheKey)) return lineupCache.get(cacheKey)!;
  let venue = st().venues.find((v) => v.id === e!.venueId);

  // 1. No setlist.fm venue yet: find one of your acts' shows during the festival, and take its venue.
  if (!venue?.setlistfmId && e.performers.length) {
    const asks = e.performers.slice(0, 3).map((p, i) => ({ key: `a${i}`, url: searchUrl({ artist: p.name, ...(p.day ? { date: p.day } : { year: e!.date.slice(0, 4) }) }) }));
    const { out, stopped } = await runBatches(asks, progress, 'Finding the festival');
    if (stopped) throw new Error(stopped);
    const hits = [...out.values()].flatMap((r) => (r.ok ? parseSearch(r.body as RawSearch).hits : [])).filter((h) => days.includes(h.date) && h.venue.setlistfmId);
    const best = hits.find((h) => !venue || nameScore(venue.city, h.venue.city) >= 0.6 || nameScore(venue.name, h.venue.name) >= 0.6) ?? (venue ? undefined : hits[0]);
    if (best) {
      if (!venue) useStore.getState().patchEvent(id, { venueId: st().upsertVenue(best.venue) });
      else st().updateVenue(venue.id, { setlistfmId: best.venue.setlistfmId });
      e = st().events.find((x) => x.id === id)!;
      venue = st().venues.find((v) => v.id === e!.venueId);
    }
  }
  if (!venue) throw new Error('Set the venue first (Edit), or add an act you saw, so the festival can be found on setlist.fm.');
  const byVenue = !!venue.setlistfmId;
  const url = (day: string, page: number) => byVenue ? searchUrl({ venueId: venue!.setlistfmId, date: day, page }) : searchUrl({ venue: venue!.name, city: venue!.city, date: day, page });

  // 2. Each day's first page, then any further pages (20 shows a page; at most 15 pages a day).
  const res: Record<string, Hit[]> = Object.fromEntries(days.map((d) => [d, []]));
  const take = (day: string, r: { ok: boolean; body?: unknown } | undefined) => {
    if (!r?.ok) return 1;
    const p = parseSearch(r.body as RawSearch);
    res[day].push(...p.hits);
    return p.pages;
  };
  const first = await runBatches(days.map((d) => ({ key: `${d}#1`, url: url(d, 1) })), progress, 'Line-up');
  if (first.stopped) throw new Error(first.stopped);
  const more: { key: string; url: string }[] = [];
  for (const d of days) {
    const pages = Math.min(15, take(d, first.out.get(`${d}#1`)));
    for (let pg = 2; pg <= pages; pg++) more.push({ key: `${d}#${pg}`, url: url(d, pg) });
  }
  if (more.length) {
    const rest = await runBatches(more, progress, 'Line-up, more pages');
    if (rest.stopped) throw new Error(rest.stopped);
    for (const it of more) take(it.key.split('#')[0], rest.out.get(it.key));
  }

  const out: FestivalLineup = { days: {}, venueFound: byVenue };
  for (const d of days) {
    let hits = res[d].filter((h) => h.date === d);
    if (!byVenue) hits = hits.filter((h) => nameScore(venue!.name, h.venue.name) >= 0.6);
    const acts = new Map<string, LineupAct>();
    for (const h of hits) {
      const k = normName(h.artist);
      const cur = acts.get(k);
      if (!cur || (cur.songs === 0 && h.songCount > 0)) acts.set(k, { name: h.artist, mbid: h.mbid, songs: h.songCount, hit: h });
    }
    out.days[d] = [...acts.values()].sort((a, b) => b.songs - a.songs || a.name.localeCompare(b.name));
  }
  lineupCache.set(cacheKey, out);
  return out;
}

/**
 * Save who you saw at a festival: `picked` maps each day to the acts ticked from its
 * line-up. Acts you untick on a day are removed; acts not on setlist.fm's list stay
 * unless `drop` names them. Ratings and sets you already have are kept.
 */
export function saveFestivalPicks(id: string, lineup: FestivalLineup, picked: Record<string, Set<string>>, drop: Set<number>) {
  const st = useStore.getState();
  const e = st.events.find((x) => x.id === id);
  if (!e) return;
  let perf = e.performers.map((p) => ({ ...p }));
  const removed = new Set<number>(drop);
  const find = (day: string, a: LineupAct) => {
    const k = normName(a.name);
    return perf.findIndex((p, j) => !removed.has(j) && (actDay(e, p) === day || !p.day) && (normName(p.name) === k || (!!a.mbid && p.mbid === a.mbid)));
  };
  // Ticks first (so an act you had without a day gets the day you ticked it on), then unticks.
  for (const [day, acts] of Object.entries(lineup.days)) {
    const ticked = picked[day] ?? new Set();
    for (const a of acts) {
      if (!ticked.has(normName(a.name))) continue;
      const i = find(day, a);
      if (i >= 0) {
        const p = perf[i];
        p.day = day;
        if (!p.mbid && a.mbid) p.mbid = a.mbid;
        if (!p.setlist && a.songs > 0) p.setlist = a.hit.setlist;
      } else {
        perf.push({ name: a.name, role: 'support', day, ...(a.mbid ? { mbid: a.mbid } : {}), ...(a.songs > 0 ? { setlist: a.hit.setlist } : {}) });
      }
    }
  }
  for (const [day, acts] of Object.entries(lineup.days)) {
    const ticked = picked[day] ?? new Set();
    for (const a of acts) {
      if (ticked.has(normName(a.name))) continue;
      const i = find(day, a);
      if (i >= 0) removed.add(i);
    }
  }
  perf = perf.filter((_, j) => !removed.has(j));
  st.patchEvent(id, { performers: perf });
  return perf.length;
}
