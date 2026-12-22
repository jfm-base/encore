import { get, set } from 'idb-keyval';
import { artistKey } from '../core/artist';
import { nameScore } from '../core/match';
import { parseSearch, SETLIST_API, searchUrl, type RawSearch } from '../core/setlist';
import { today } from '../core/dates';
import type { ISODate, Setlist } from '../core/types';
import { viaGitHubBatch, type Progress } from './lookup';

/** An artist's recent setlists from setlist.fm, kept on this device (not backed up). */
export interface RecentCache { at: string; lists: { date: ISODate; setlist: Setlist }[] }

const KEY = (name: string) => `encore-recent:${artistKey(name)}`;
export const cachedRecent = (name: string) => get<RecentCache>(KEY(name)).catch(() => undefined);

/** Their last ~60 shows (3 pages), through the lookup job. */
export async function fetchRecent(name: string, mbid: string | undefined, progress: Progress): Promise<RecentCache> {
  const url = (p: number) => (mbid ? `${SETLIST_API}/artist/${mbid}/setlists?p=${p}` : searchUrl({ artist: name, page: p }));
  const { results, error } = await viaGitHubBatch([1, 2, 3].map((p) => ({ key: String(p), url: url(p) })), progress);
  const fatal = results.find((r) => !r.ok && r.status !== 404);
  if (!results.some((r) => r.ok) && (fatal || error)) throw new Error(fatal?.error ?? error ?? 'The lookup failed.');
  const now = today();
  const seen = new Set<string>();
  const lists = results.filter((r) => r.ok && r.body).flatMap((r) => parseSearch(r.body as RawSearch).hits)
    .filter((h) => h.date <= now && (mbid ? !h.mbid || h.mbid === mbid : nameScore(h.artist, name) >= 0.95) && !seen.has(h.id) && seen.add(h.id))
    .map((h) => ({ date: h.date, setlist: h.setlist }));
  const out = { at: new Date().toISOString(), lists };
  await set(KEY(name), out).catch(() => {});
  return out;
}
