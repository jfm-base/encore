import { contentHash } from './github';
import { shared } from './io';
import { isSampleId } from './sample';
import type { AppData, LiveEvent, Settings, Venue } from './types';

/**
 * Two copies of your data (this device's and the latest backup, written by any
 * device) merged into one. Every device that merges the same two copies gets
 * the same result, so they settle on one version:
 *
 * - Events and venues are matched by id. When both devices changed the same one,
 *   each field goes to the device that changed it (compared with `base`, the
 *   version both last synced); a field both changed goes to the newer edit.
 *   Without a base, the more recently changed one wins whole.
 * - An event deleted on one device stays deleted, unless it was edited after.
 * - Something only one side has is kept (it's new, not deleted).
 * - A restore or import (a newer `syncEpoch`) replaces the other side, except for
 *   this device's changes that hadn't synced yet (new work, e.g. made offline).
 * - Settings that travel go with whichever side changed them last.
 */
export function mergeData(local: AppData, remote: AppData, base?: AppData | null): AppData {
  const mine = (xs: { id: string }[]) => xs.filter((x) => !isSampleId(x.id));
  const samples = { events: local.events.filter((e) => isSampleId(e.id)), venues: local.venues.filter((v) => isSampleId(v.id)) };
  const le = local.syncEpoch ?? '', re = remote.syncEpoch ?? '';
  const device = deviceOnly(local.settings);

  if (re > le) {
    // A backup was restored elsewhere: take it, plus whatever this device hadn't synced yet.
    const unsynced = base ? changedSince(local, base) : [];
    const keepIds = new Set(unsynced.map((e) => e.id));
    const venueIds = new Set(unsynced.map((e) => e.venueId));
    const events = [...(mine(remote.events) as LiveEvent[]).filter((e) => !keepIds.has(e.id)), ...unsynced, ...samples.events];
    const venues = [...(mine(remote.venues) as Venue[]), ...local.venues.filter((v) => venueIds.has(v.id) || isSampleId(v.id))];
    return tidy({
      events, venues: pickNewer(venues, [], () => ''),
      deleted: remote.deleted ?? {}, syncEpoch: remote.syncEpoch, settings: { ...shared(remote.settings), ...device },
    });
  }
  if (le > re) return tidy(local);

  const deleted: Record<string, string> = { ...(remote.deleted ?? {}) };
  for (const [id, at] of Object.entries(local.deleted ?? {})) if (!deleted[id] || at > deleted[id]) deleted[id] = at;

  const baseEvents = byId(base?.events), baseVenues = byId(base?.venues);
  const events = pickNewer(local.events, mine(remote.events) as LiveEvent[], (e) => e.updatedAt, baseEvents)
    .filter((e) => !(deleted[e.id] && deleted[e.id] >= (e.updatedAt ?? '')));
  const venues = pickNewer(local.venues, mine(remote.venues) as Venue[], (v) => v.updatedAt ?? '', baseVenues);

  const ls = local.settings.sharedAt ?? '', rs = remote.settings.sharedAt ?? '';
  // Neither side knows when its settings changed (from before sync): keep both, filling gaps.
  const settings: Settings = base
    ? { ...(fieldMerge(shared(base.settings), shared(local.settings), shared(remote.settings), ls > rs || (ls === rs && JSON.stringify(sortKeys(shared(local.settings))) >= JSON.stringify(sortKeys(shared(remote.settings))))) as Settings), sharedAt: ls > rs ? ls : rs || undefined, ...device }
    : rs > ls ? { ...shared(remote.settings), ...device }
    : rs === ls && !ls ? { ...shared(remote.settings), ...local.settings }
    : local.settings;
  if (!settings.sharedAt) delete settings.sharedAt;

  return tidy({ events, venues, deleted, syncEpoch: local.syncEpoch, settings });
}

/** Settings that stay on this device (and the sample flag, which is about this device's data). */
const deviceOnly = (s: Settings): Settings => {
  const { githubBackup, backupPassphrase, theme, sample } = s;
  return { githubBackup, backupPassphrase, theme, sample };
};

function pickNewer<T extends { id: string }>(a: T[], b: T[], at: (x: T) => string, base?: Map<string, T>): T[] {
  const out = new Map<string, T>();
  for (const x of [...a, ...b]) {
    const y = out.get(x.id);
    if (!y) { out.set(x.id, x); continue; }
    if (same(x, y)) continue;
    const ax = at(x), ay = at(y);
    // Same time but different content (rare): pick by content, so both devices pick the same.
    const xNewer = ax > ay || (ax === ay && JSON.stringify(sortKeys(x)) > JSON.stringify(sortKeys(y)));
    const b0 = base?.get(x.id);
    if (b0) {
      // Both changed it since they last synced: keep each side's own changes.
      const merged = fieldMerge(b0, x, y, xNewer) as T & { updatedAt?: string };
      const t = ax > ay ? ax : ay;
      if (t) merged.updatedAt = t;
      out.set(x.id, merged);
    } else if (xNewer) out.set(x.id, x);
  }
  return [...out.values()];
}

/**
 * Three-way merge of one record's fields: a field only one side changed (from
 * `base`) takes that side's value; a field both changed takes the newer side's.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fieldMerge(base: any, a: any, b: any, aNewer: boolean): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const out: any = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const av = a[k], bv = b[k], bs = base[k];
    const v = same(av, bv) ? av : same(av, bs) ? bv : same(bv, bs) ? av : aNewer ? av : bv;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const same = (x: unknown, y: unknown) => x === y || JSON.stringify(sortKeys(x)) === JSON.stringify(sortKeys(y));
const byId = <T extends { id: string }>(xs?: T[]) => new Map((xs ?? []).map((x) => [x.id, x]));

/** This device's events that are new or changed since it last synced (sample events aside). */
export function changedSince(local: AppData, base: AppData): LiveEvent[] {
  const was = byId(base.events);
  return local.events.filter((e) => !isSampleId(e.id) && (!was.has(e.id) || !same(e, was.get(e.id))));
}

/** How many changes on this device haven't reached the backup yet: added, edited or deleted events. */
export function pendingChanges(local: AppData, base: AppData | null | undefined): number {
  if (!base) return 0;
  const deletes = Object.keys(local.deleted ?? {}).filter((id) => !(base.deleted ?? {})[id]).length;
  return changedSince(local, base).length + deletes;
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
