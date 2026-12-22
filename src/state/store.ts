import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import { fixCountry } from '../core/country';
import { DEVICE_SETTINGS, deviceSettings, festivalSets, fromBackup, migrate, SCHEMA_VERSION } from '../core/io';
import { isSampleId, sampleData } from '../core/sample';
import { emptyData, type AppData, type LiveEvent, type Settings, type Venue } from '../core/types';

const idbStorage: StateStorage = {
  getItem: async (k) => (await get<string>(k)) ?? null,
  setItem: (k, v) => set(k, v),
  removeItem: (k) => del(k),
};

export const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export type Undo = () => void;
export type EventInput = Omit<LiveEvent, 'id' | 'createdAt' | 'updatedAt'> & { id?: string };

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** An existing venue that is the same place: same setlist.fm id, or same name and city. */
export const findVenue = (venues: Venue[], v: Omit<Venue, 'id'>): Venue | undefined =>
  (v.setlistfmId ? venues.find((x) => x.setlistfmId === v.setlistfmId) : undefined) ??
  venues.find((x) => norm(x.name) === norm(v.name) && norm(x.city) === norm(v.city));

interface Actions {
  saveEvent(e: EventInput): string;
  patchEvent(id: string, patch: Partial<LiveEvent>): void;
  deleteEvent(id: string): Undo;
  /** Add many events at once (spreadsheet import); venues are matched or created. Returns the new ids. */
  importEvents(rows: { event: EventInput; venue?: Omit<Venue, 'id'> }[]): string[];
  /** Apply many patches at once (bulk setlists / box scores). */
  patchEvents(patches: Record<string, Partial<LiveEvent>>): void;
  /** Adds the venue, or returns (and fills gaps in) the matching one. */
  upsertVenue(v: Omit<Venue, 'id'> & { id?: string }): string;
  updateVenue(id: string, patch: Partial<Venue>): void;
  /** Move every event from one venue to another and delete the first. */
  mergeVenue(from: string, into: string): void;
  setSettings(p: Partial<Settings>): void;
  importBackup(raw: unknown): void;
  loadSample(): void;
  clearSample(): void;
  resetAll(): void;
}

export type Store = AppData & Actions & { hydrated: boolean };

export const selectData = (s: Store): AppData => ({ events: s.events, venues: s.venues, settings: s.settings, deleted: s.deleted, syncEpoch: s.syncEpoch });

/** Settings that changing doesn't count as a change to sync (they stay on this device). */
const LOCAL_KEYS = new Set<string>([...DEVICE_SETTINGS, 'sample', 'sharedAt']);

/** Venues no event points at are dropped, so the map and counts stay clean. */
const prune = (events: LiveEvent[], venues: Venue[]) => {
  const used = new Set(events.map((e) => e.venueId));
  return venues.filter((v) => used.has(v.id));
};

export const useStore = create<Store>()(
  persist(
    (setState, getState) => ({
      ...emptyData(),
      hydrated: false,

      saveEvent(input) {
        const now = new Date().toISOString();
        const id = input.id ?? uid();
        setState((s) => {
          const prev = s.events.find((e) => e.id === id);
          const e: LiveEvent = festivalSets({ ...input, id, createdAt: prev?.createdAt ?? now, updatedAt: now } as LiveEvent);
          const events = prev ? s.events.map((x) => (x.id === id ? e : x)) : [...s.events, e];
          return { events, venues: prune(events, s.venues) };
        });
        return id;
      },

      patchEvent(id, patch) {
        setState((s) => {
          const events = s.events.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: new Date().toISOString() } : e));
          return { events, venues: 'venueId' in patch ? prune(events, s.venues) : s.venues };
        });
      },

      deleteEvent(id) {
        const before = getState();
        const index = before.events.findIndex((e) => e.id === id);
        const ev = before.events[index];
        const venue = before.venues.find((v) => v.id === ev?.venueId);
        setState((s) => {
          const events = s.events.filter((e) => e.id !== id);
          // Remembered so your other devices delete it too (sample events never travel).
          const deleted = isSampleId(id) ? s.deleted : { ...s.deleted, [id]: new Date().toISOString() };
          return { events, venues: prune(events, s.venues), deleted };
        });
        return () => setState((s) => {
          if (!ev || s.events.some((e) => e.id === id)) return {};
          // Brought back: newer than the delete, on every device.
          const { [id]: _gone, ...deleted } = s.deleted ?? {};
          const back = isSampleId(id) ? ev : { ...ev, updatedAt: new Date().toISOString() };
          const events = [...s.events.slice(0, index), back, ...s.events.slice(index)];
          const venues = venue && !s.venues.some((v) => v.id === venue.id) ? [...s.venues, venue] : s.venues;
          return { events, venues, deleted };
        });
      },

      importEvents(rows) {
        const now = new Date().toISOString();
        const venues = [...getState().venues];
        const ids: string[] = [];
        const added: LiveEvent[] = rows.map(({ event, venue }) => {
          let venueId: string | undefined;
          if (venue) {
            const found = findVenue(venues, venue);
            if (found) {
              venueId = found.id;
              // The sheet may know where a known venue is when we don't yet.
              if (found.lat === undefined && venue.lat !== undefined) {
                venues[venues.indexOf(found)] = { ...found, lat: venue.lat, lng: venue.lng, approx: venue.approx, updatedAt: now };
              }
            } else {
              venueId = uid();
              venues.push(fixCountry({ ...venue, id: venueId, updatedAt: now }));
            }
          }
          const id = event.id ?? uid();
          ids.push(id);
          return festivalSets({ ...event, id, venueId, createdAt: now, updatedAt: now } as LiveEvent);
        });
        setState((s) => {
          const events = [...s.events, ...added];
          return { events, venues: prune(events, venues) };
        });
        return ids;
      },

      patchEvents(patches) {
        const now = new Date().toISOString();
        setState((s) => {
          const events = s.events.map((e) => (patches[e.id] ? { ...e, ...patches[e.id], updatedAt: now } : e));
          return { events, venues: prune(events, s.venues) };
        });
      },

      upsertVenue(v) {
        const s = getState();
        const existing = v.id ? s.venues.find((x) => x.id === v.id) : findVenue(s.venues, v);
        if (existing) {
          // Fill in what the stored venue is missing; better coordinates replace approximate ones.
          const patch: Partial<Venue> = {};
          for (const k of ['region', 'country', 'countryCode', 'setlistfmId'] as const) if (!existing[k] && v[k]) patch[k] = v[k];
          if (v.lat !== undefined && v.lng !== undefined && (existing.lat === undefined || (existing.approx && !v.approx))) {
            patch.lat = v.lat; patch.lng = v.lng; patch.approx = v.approx;
          }
          if (Object.keys(patch).length) setState({ venues: s.venues.map((x) => (x.id === existing.id ? fixCountry({ ...x, ...patch, updatedAt: new Date().toISOString() }) : x)) });
          return existing.id;
        }
        const id = uid();
        setState({ venues: [...s.venues, fixCountry({ ...v, id, updatedAt: new Date().toISOString() })] });
        return id;
      },

      updateVenue(id, patch) {
        setState((s) => ({ venues: s.venues.map((v) => (v.id === id ? fixCountry({ ...v, ...patch, updatedAt: new Date().toISOString() }) : v)) }));
      },

      mergeVenue(from, into) {
        setState((s) => {
          const now = new Date().toISOString();
          const events = s.events.map((e) => (e.venueId === from ? { ...e, venueId: into, updatedAt: now } : e));
          return { events, venues: prune(events, s.venues.filter((v) => v.id !== from)) };
        });
      },

      setSettings(p) {
        setState((s) => {
          const travels = Object.keys(p).some((k) => !LOCAL_KEYS.has(k) && JSON.stringify(p[k as keyof Settings]) !== JSON.stringify(s.settings[k as keyof Settings]));
          return { settings: { ...s.settings, ...p, ...(travels ? { sharedAt: new Date().toISOString() } : {}) } };
        });
      },

      importBackup(raw) {
        const d = fromBackup(raw, deviceSettings(getState().settings));
        // Restoring or importing on purpose: this version replaces what's on your other devices too.
        const now = new Date().toISOString();
        setState({ events: d.events, venues: d.venues, settings: { ...d.settings, sharedAt: now }, deleted: d.deleted ?? {}, syncEpoch: now });
      },

      loadSample() {
        const s = sampleData();
        setState((st) => ({ events: [...st.events, ...s.events], venues: [...st.venues, ...s.venues], settings: { ...st.settings, sample: true } }));
      },

      clearSample() {
        setState((st) => {
          const events = st.events.filter((e) => !isSampleId(e.id));
          return { events, venues: prune(events, st.venues.filter((v) => !isSampleId(v.id) || events.some((e) => e.venueId === v.id))), settings: { ...st.settings, sample: false } };
        });
      },

      resetAll() {
        // Sync would bring everything straight back from GitHub, so it pauses until you turn it on again.
        setState((s) => {
          const d = deviceSettings(s.settings);
          return { ...emptyData(), deleted: {}, syncEpoch: undefined, settings: { ...d, ...(d.githubBackup ? { githubBackup: { ...d.githubBackup, enabled: false } } : {}) } };
        });
      },
    }),
    {
      name: 'encore',
      version: SCHEMA_VERSION,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ events: s.events, venues: s.venues, settings: s.settings, deleted: s.deleted, syncEpoch: s.syncEpoch }),
      migrate: (persisted, version) => migrate(version, persisted),
      onRehydrateStorage: () => () => {
        // Tidy countries saved as bare codes ("DE") or without a code, so flags and counts work.
        const vs = useStore.getState().venues;
        const fixed = vs.map((v) => fixCountry(v));
        useStore.setState(fixed.some((v, i) => v !== vs[i]) ? { venues: fixed, hydrated: true } : { hydrated: true });
      },
    },
  ),
);
