import { get, set } from 'idb-keyval';
import { create } from 'zustand';
import { artistKey } from '../core/artist';
import { today } from '../core/dates';
import { attractionUrl, eventsUrl, parseTourDates, pickAttraction, watchList, type RawAttractions, type RawEvents, type TourDate } from '../core/tour';
import { BATCH_SIZE, lookupJobState, relayReady, viaGitHubBatch, type Progress } from './lookup';
import { useStore } from './store';

/** Kept on this device only: which Ticketmaster act each artist is, and the last check's dates. */
const IDS = 'encore-tm-ids';
const TOUR = 'encore-tour';
interface Ids { [artistKey: string]: { id: string | null; at: string } }
export interface TourData { checkedAt: string; dates: TourDate[]; artists: number; seen: string[] }

const DAY = 86_400_000;
/** How often the app checks by itself. */
export const AUTO_EVERY_DAYS = 3;

interface TourState {
  data?: TourData;
  loaded: boolean;
  busy: string;
  error: string;
  load(): Promise<void>;
  check(quiet?: boolean): Promise<void>;
  markSeen(): void;
}

export const useTour = create<TourState>((setS, getS) => ({
  loaded: false, busy: '', error: '',
  async load() {
    if (getS().loaded) return;
    const data = await get<TourData>(TOUR).catch(() => undefined);
    setS({ data, loaded: true });
  },
  async check(quiet = false) {
    if (getS().busy) return;
    setS({ busy: 'Starting…', error: '' });
    try {
      const data = await checkTours((m) => setS({ busy: m }), getS().data);
      await set(TOUR, data).catch(() => {});
      setS({ data });
      if (!useStore.getState().settings.tourAlerts) useStore.getState().setSettings({ tourAlerts: true });
    } catch (e) {
      const msg = (e as Error).message;
      setS({ error: msg });
      // Missing or rejected key: stop checking by itself until it's fixed.
      if (/TICKETMASTER_API_KEY|rejected/i.test(msg)) useStore.getState().setSettings({ tourAlerts: false });
      if (!quiet) throw e;
    } finally {
      setS({ busy: '' });
    }
  },
  markSeen() {
    const d = getS().data;
    if (!d) return;
    const seen = [...new Set([...d.seen, ...d.dates.map((t) => t.id)])];
    if (seen.length === d.seen.length) return;
    const data = { ...d, seen };
    setS({ data });
    set(TOUR, data).catch(() => {});
  },
}));

/** Look up who's touring: find each artist on Ticketmaster (once a month), then their dates. */
async function checkTours(progress: Progress, prev?: TourData): Promise<TourData> {
  if (!relayReady()) throw new Error('Set up GitHub backup first (Settings → Backup): tour dates are looked up through your backup repository.');
  if ((await lookupJobState().catch(() => 'current')) === 'outdated') throw new Error('Your lookup job needs updating for tour dates: Settings → Setlists & box scores → Update it.');
  const st = useStore.getState();
  const now = today();
  const artists = watchList(st.events, now, st.settings.alertMuted ?? [], BATCH_SIZE - 10);
  if (!artists.length) throw new Error('No artists yet: tour alerts follow the artists you\'ve seen.');
  const ids: Ids = (await get<Ids>(IDS).catch(() => undefined)) ?? {};
  const stale = (k: string) => !ids[k] || (ids[k].id === null && Date.now() - Date.parse(ids[k].at) > 30 * DAY);
  const find = artists.filter((a) => stale(artistKey(a)));
  if (find.length) {
    progress(`Finding ${find.length} artists on Ticketmaster…`);
    const { results, error } = await viaGitHubBatch(find.map((a) => ({ key: a, url: attractionUrl(a) })), progress);
    if (!results.some((r) => r.ok) && error) throw new Error(error);
    const at = new Date().toISOString();
    for (const r of results) if (r.ok) ids[artistKey(r.key)] = { id: pickAttraction(r.body as RawAttractions, r.key), at };
    await set(IDS, ids).catch(() => {});
  }
  const withId = artists.filter((a) => ids[artistKey(a)]?.id);
  const dates: TourDate[] = [];
  if (withId.length) {
    progress(`Checking ${withId.length} artists for tour dates…`);
    const { results, error } = await viaGitHubBatch(withId.map((a) => ({ key: a, url: eventsUrl(ids[artistKey(a)].id!) })), progress);
    if (!results.some((r) => r.ok) && error) throw new Error(error);
    for (const r of results) if (r.ok && r.body) dates.push(...parseTourDates(r.body as RawEvents, r.key, now));
  }
  const unique = [...new Map(dates.map((d) => [d.id, d])).values()].sort((a, b) => a.date.localeCompare(b.date));
  return { checkedAt: new Date().toISOString(), dates: unique, artists: artists.length, seen: prev?.seen ?? [] };
}

/** On launch: check by itself when it's been a few days (and alerts are on). */
export async function autoCheckTours() {
  const s = useStore.getState().settings;
  if (!s.tourAlerts || !relayReady()) return;
  await useTour.getState().load();
  const d = useTour.getState().data;
  if (d && Date.now() - Date.parse(d.checkedAt) < AUTO_EVERY_DAYS * DAY) return;
  useTour.getState().check(true).catch(() => {});
}
