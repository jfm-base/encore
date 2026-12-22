import { today } from '../core/dates';
import { circuitVenue, F1_LEAGUE, parseRace, raceOn, races, resultsUrl, seasonUrl, type RawF1, type RawRace } from '../core/f1';
import type { LiveEvent, RaceResult } from '../core/types';
import type { BulkSummary } from './enrich';
import type { Progress } from './lookup';
import { useStore } from './store';

/**
 * Formula 1 lookups, straight from the device to Jolpica (no GitHub job needed).
 * Requests are spaced to stay under its limit of 4 a second.
 */
class Unreachable extends Error {}
let last = 0;
async function get(url: string): Promise<RawF1 | null> {
  for (let attempt = 0; ; attempt++) {
    const wait = last + 350 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    let r: Response;
    try { r = await fetch(url); } catch { throw new Unreachable("The Formula 1 results service (api.jolpi.ca) can't be reached right now."); }
    if (r.status === 404) return null;
    if (r.status === 429 && attempt < 2) { await new Promise((res) => setTimeout(res, 4000 * (attempt + 1))); continue; }
    if (r.status === 429) throw new Unreachable('The Formula 1 results service is busy (too many lookups). Try again in a few minutes.');
    if (!r.ok) throw new Error(`The Formula 1 results service returned an error (${r.status}).`);
    return r.json();
  }
}

const seasons = new Map<string, RawRace[]>();
/** A season's Grand Prix calendar. */
export async function f1Season(year: string): Promise<RawRace[]> {
  if (!seasons.has(year)) seasons.set(year, races((await get(seasonUrl(year))) ?? {}));
  return seasons.get(year)!;
}

/** A weekend's race results, plus the sprint (if there was one) and qualifying. */
export async function f1Weekend(r: RawRace): Promise<RaceResult | undefined> {
  const race = await get(resultsUrl(r.season, Number(r.round), 'results'));
  if (!race || !races(race)[0]?.Results?.length) return undefined;
  const sprint = r.Sprint ? await get(resultsUrl(r.season, Number(r.round), 'sprint')) : null;
  const quali = await get(resultsUrl(r.season, Number(r.round), 'qualifying'));
  return parseRace(race, sprint ?? undefined, quali ?? undefined);
}

export function raceCandidates(retry = false): LiveEvent[] {
  const now = today();
  return useStore.getState().events.filter((e) => e.kind === 'sports' && e.league === F1_LEAGUE && e.date <= now && !e.race?.race.length && (retry || !e.checked?.race));
}

/** Fill in results for past Grand Prix events: the weekend that includes the event's date. */
export async function bulkRaces(events: LiveEvent[], progress: Progress): Promise<BulkSummary> {
  const sum: BulkSummary = { found: 0, noSongs: 0, notFound: 0, failed: 0 };
  const stamp = new Date().toISOString();
  const patches: Record<string, Partial<LiveEvent>> = {};
  try {
    for (const [i, e] of events.entries()) {
      progress(`Race results: ${i + 1} of ${events.length}`);
      try {
        const gp = raceOn(await f1Season(e.date.slice(0, 4)), e.date);
        const result = gp && await f1Weekend(gp);
        if (!gp || !result) { sum.notFound++; patches[e.id] = { checked: { ...e.checked, race: stamp } }; continue; }
        const p: Partial<LiveEvent> = { race: result, checked: { ...e.checked, race: stamp } };
        if (!e.title) p.title = result.name;
        const v = circuitVenue(gp);
        if (!e.venueId && v) p.venueId = useStore.getState().upsertVenue(v);
        patches[e.id] = p;
        sum.found++;
      } catch (err) {
        if (err instanceof Unreachable) throw err;
        sum.failed++;
      }
    }
  } catch (err) {
    sum.stopped = (err as Error).message;
  } finally {
    useStore.getState().patchEvents(patches);
  }
  return sum;
}
