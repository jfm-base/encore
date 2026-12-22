import { contentHash } from './github';
import { shared } from './io';
import { isSampleId } from './sample';
import type { AppData, LiveEvent, Settings, Venue } from './types';

/**
 * Two copies of your data (this device's and the latest backup, written by any
 * device) merged into one. Every device that merges the same two copies gets
 * the same result, so they settle on one version:
 *
 * - Events and venues are matched by id; the more recently changed one wins.
 * - An event deleted on one device stays deleted, unless it was edited after.
 * - Something only one side has is kept (it's new, not deleted).
 * - A restore or import (a newer `syncEpoch`) replaces the other side outright.
 * - Settings that travel go with whichever side changed them last.
 */
export function mergeData(local: AppData, remote: AppData): AppData {
  const mine = (xs: { id: string }[]) => xs.filter((x) => !isSampleId(x.id));
  const samples = { events: local.events.filter((e) => isSampleId(e.id)), venues: local.venues.filter((v) => isSampleId(v.id)) };
  const le = local.syncEpoch ?? '', re = remote.syncEpoch ?? '';
  const device = deviceOnly(local.settings);

  if (re > le) {
    // A backup was restored elsewhere: take it as it is.
    return tidy({
      events: [...(mine(remote.events) as LiveEvent[]), ...samples.events], venues: [...(mine(remote.venues) as Venue[]), ...samples.venues],
      deleted: remote.deleted ?? {}, syncEpoch: remote.syncEpoch, settings: { ...shared(remote.settings), ...device },
    });
  }
  if (le > re) return tidy(local);

  const deleted: Record<string, string> = { ...(remote.deleted ?? {}) };
  for (const [id, at] of Object.entries(local.deleted ?? {})) if (!deleted[id] || at > deleted[id]) deleted[id] = at;

  const events = pickNewer(local.events, mine(remote.events) as LiveEvent[], (e) => e.updatedAt)
    .filter((e) => !(deleted[e.id] && deleted[e.id] >= (e.updatedAt ?? '')));
  const venues = pickNewer(local.venues, mine(remote.venues) as Venue[], (v) => v.updatedAt ?? '');

  const ls = local.settings.sharedAt ?? '', rs = remote.settings.sharedAt ?? '';
  // Neither side knows when its settings changed (from before sync): keep both, filling gaps.
  const settings: Settings = rs > ls ? { ...shared(remote.settings), ...device }
    : rs === ls && !ls ? { ...shared(remote.settings), ...local.settings }
    : local.settings;

  return tidy({ events, venues, deleted, syncEpoch: local.syncEpoch, settings });
}

/** Settings that stay on this device (and the sample flag, which is about this device's data). */
const deviceOnly = (s: Settings): Settings => {
  const { githubBackup, backupPassphrase, theme, sample } = s;
  return { githubBackup, backupPassphrase, theme, sample };
};

function pickNewer<T extends { id: string }>(a: T[], b: T[], at: (x: T) => string): T[] {
  const out = new Map<string, T>();
  for (const x of [...a, ...b]) {
    const y = out.get(x.id);
    if (!y) { out.set(x.id, x); continue; }
    const ax = at(x), ay = at(y);
    // Same time but different content (rare): pick by content, so both devices pick the same.
    if (ax > ay || (ax === ay && JSON.stringify(x) > JSON.stringify(y))) out.set(x.id, x);
  }
  return [...out.values()];
}

/**
 * The same venue added on two devices (two ids, same name and city) becomes
 * one; venues no event uses are dropped; everything is in a fixed order.
 */
function tidy(d: AppData): AppData {
  const key = (v: Venue) => `${norm(v.name)}|${norm(v.city)}`;
  const keep = new Map<string, Venue>();
  for (const v of [...d.venues].sort((a, b) => a.id.localeCompare(b.id))) {
    const k = key(v);
    const k0 = keep.get(k);
    if (!k0) { keep.set(k, v); continue; }
    // Keep the lower id; take the newer details, and the building's position over a city's.
    const newer = (v.updatedAt ?? '') > (k0.updatedAt ?? '') ? v : k0;
    const pos = k0.lat !== undefined && !k0.approx ? k0 : v.lat !== undefined ? v : k0;
    keep.set(k, { ...k0, ...newer, id: k0.id, lat: pos.lat, lng: pos.lng, approx: pos.approx });
  }
  const idOf = new Map<string, string>();
  for (const v of d.venues) idOf.set(v.id, keep.get(key(v))!.id);
  const events = d.events
    .map((e) => (e.venueId && idOf.get(e.venueId) && idOf.get(e.venueId) !== e.venueId ? { ...e, venueId: idOf.get(e.venueId) } : e))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const used = new Set(events.map((e) => e.venueId));
  const venues = [...keep.values()].filter((v) => used.has(v.id)).sort((a, b) => a.id.localeCompare(b.id));
  return { ...d, events, venues };
}

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** A fingerprint of what a backup holds (order-independent), to tell whether uploading would change it. */
export function syncHash(d: AppData): string {
  const ev = mineSorted(d.events), vs = mineSorted(d.venues);
  const { sample: _s, ...settings } = shared(d.settings);
  const del = Object.entries(d.deleted ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return contentHash(JSON.stringify([ev, vs, sortKeys(settings), del, d.syncEpoch ?? '']));
}
const mineSorted = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !isSampleId(x.id)).sort((a, b) => a.id.localeCompare(b.id)).map(sortKeys);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sortKeys = (o: any): any => (Array.isArray(o) ? o.map(sortKeys) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortKeys(o[k])])) : o);
