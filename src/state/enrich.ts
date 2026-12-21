import { today } from '../core/dates';
import { leagueById, parseScoreboard, parseSummary, scoreboardUrl, summaryUrl, type Game } from '../core/espn';
import { km, locateVenue, plausible, searchPlaces } from '../core/geocode';
import { matchGame, pickSetlist } from '../core/match';
import { parseSearch, searchUrl, songCount, type RawSearch } from '../core/setlist';
import type { LiveEvent } from '../core/types';
import { BATCH_SIZE, viaGitHubBatch, type Progress } from './lookup';
import { useStore } from './store';

/**
 * Bulk "fill in the details" for imported history: setlists from setlist.fm (one
 * GitHub job run per 200 shows), box scores from ESPN, and venue locations.
 * A lookup that finds nothing is noted on the event (checked.*), so running it
 * again only asks about new events unless `retry` is set.
 */

const headliner = (e: LiveEvent) => e.performers.find((p) => p.role === 'headliner')?.name ?? e.performers[0]?.name;

export function setlistCandidates(retry = false): LiveEvent[] {
  const now = today();
  return useStore.getState().events.filter((e) =>
    (e.kind === 'concert' || e.kind === 'festival') && e.date <= now && !e.setlist && !!headliner(e) && (retry || !e.checked?.setlist));
}

export function boxScoreCandidates(retry = false): LiveEvent[] {
  const now = today();
  return useStore.getState().events.filter((e) =>
    e.kind === 'sports' && e.date <= now && !!leagueById(e.league) && !!e.homeTeam && !!e.awayTeam && e.boxScore?.source !== 'espn' && (retry || !e.checked?.boxScore));
}

export const unlocatedVenues = () => useStore.getState().venues.filter((v) => v.lat === undefined || v.approx);

export interface BulkSummary { found: number; noSongs: number; notFound: number; failed: number; stopped?: string }

export async function bulkSetlists(events: LiveEvent[], progress: Progress): Promise<BulkSummary> {
  const sum: BulkSummary = { found: 0, noSongs: 0, notFound: 0, failed: 0 };
  const stamp = new Date().toISOString();
  for (let start = 0; start < events.length; start += BATCH_SIZE) {
    const chunk = events.slice(start, start + BATCH_SIZE);
    const part = events.length > BATCH_SIZE ? ` (part ${start / BATCH_SIZE + 1} of ${Math.ceil(events.length / BATCH_SIZE)})` : '';
    const items = chunk.map((e) => ({ key: e.id, url: searchUrl({ artist: headliner(e)!, date: e.date }) }));
    const { results, error } = await viaGitHubBatch(items, (m) => progress(m + part));
    const st = useStore.getState();
    const patches: Record<string, Partial<LiveEvent>> = {};
    const placed: string[] = [];
    for (const r of results) {
      const e = chunk.find((x) => x.id === r.key);
      if (!e) continue;
      if (r.skipped || (!r.ok && r.status !== 404)) { sum.failed++; continue; }
      const venue = st.venues.find((v) => v.id === e.venueId);
      const hit = r.ok ? pickSetlist(parseSearch(r.body as RawSearch).hits, e, venue) : undefined;
      if (!hit) { sum.notFound++; patches[e.id] = { checked: { ...e.checked, setlist: stamp } }; continue; }
      const p: Partial<LiveEvent> = { checked: { ...e.checked, setlist: stamp } };
      if (songCount(hit.setlist) > 0) { p.setlist = hit.setlist; sum.found++; } else sum.noSongs++;
      if (!e.tour && hit.tour) p.tour = hit.tour;
      if (!e.venueId) { p.venueId = st.upsertVenue(hit.venue); placed.push(p.venueId); }
      patches[e.id] = p;
    }
    st.patchEvents(patches);
    if (error) { sum.stopped = error; break; }
  }
  // setlist.fm only knows the city's position; find the buildings in the background.
  if (sum.found + sum.noSongs) locateVenues(() => {}).catch(() => {});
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
