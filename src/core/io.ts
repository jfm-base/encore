import { fixCountry } from './country';
import { emptyData, type AppData, type LiveEvent, type Settings } from './types';

/** Settings that belong to this device (secrets, sync state) and never travel in a backup. */
export const DEVICE_SETTINGS = ['githubBackup', 'backupPassphrase', 'theme'] as const;
type DeviceKey = (typeof DEVICE_SETTINGS)[number];
export const deviceSettings = (s: Settings): Pick<Settings, DeviceKey> => ({ githubBackup: s.githubBackup, backupPassphrase: s.backupPassphrase, theme: s.theme });

/**
 * Backup file format, versioned so a later app (web or native Swift) can import it.
 * Bump SCHEMA_VERSION and add a step to `migrate` when the shape changes; never
 * repurpose a field.
 */
export const SCHEMA_VERSION = 2;
export const APP_ID = 'encore-events';

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: Omit<AppData, 'settings'> & { settings: Omit<Settings, DeviceKey> };
}

export const shared = (s: Settings): Omit<Settings, DeviceKey> => {
  const { githubBackup: _g, backupPassphrase: _b, theme: _t, ...rest } = s;
  return rest;
};

export const toBackup = (data: AppData): BackupFile => ({
  app: APP_ID,
  schemaVersion: SCHEMA_VERSION,
  exportedAt: new Date().toISOString(),
  data: {
    events: data.events, venues: data.venues, settings: shared(data.settings),
    ...(data.deleted && Object.keys(data.deleted).length ? { deleted: data.deleted } : {}),
    ...(data.syncEpoch ? { syncEpoch: data.syncEpoch } : {}),
  },
});

export class ImportError extends Error {}

export const fromBackup = (raw: unknown, keep: Pick<Settings, DeviceKey> = {}): AppData => {
  const f = raw as Partial<BackupFile>;
  if (!f || f.app !== APP_ID || typeof f.schemaVersion !== 'number' || !f.data) throw new ImportError('This file is not an Encore backup.');
  if (f.schemaVersion > SCHEMA_VERSION) throw new ImportError('This backup was made by a newer version of the app. Update the app and try again.');
  const d = migrate(f.schemaVersion, f.data);
  if (!Array.isArray(d.events) || !Array.isArray(d.venues)) throw new ImportError('The backup file is damaged.');
  return { ...emptyData(), ...d, settings: { ...shared(d.settings ?? {}), ...keep } };
};

/** v2: a festival's set belongs to the act that played it (festivals have no main act). */
const festivalSets = (e: LiveEvent): LiveEvent => {
  if (e.kind !== 'festival' || !e.setlist) return e;
  const norm = (s: string) => s.trim().toLowerCase();
  let i = e.performers.findIndex((p) => norm(p.name) === norm(e.setlist!.artist));
  if (i < 0) i = Math.max(0, e.performers.findIndex((p) => p.role === 'headliner'));
  const performers = e.performers.length ? e.performers.map((p, j) => (j === i && !p.setlist ? { ...p, setlist: e.setlist } : p)) : [{ name: e.setlist.artist, role: 'headliner' as const, setlist: e.setlist }];
  const { setlist: _s, ...rest } = e;
  return { ...rest, performers };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const migrate = (from: number, data: any): AppData => {
  const d = { ...data } as AppData;
  if (from < 2 && Array.isArray(d.events)) d.events = d.events.map(festivalSets);
  // Any version: countries as bare codes or without one get both (idempotent).
  if (Array.isArray(d.venues)) d.venues = d.venues.map((v) => fixCountry(v));
  return d;
};
export { festivalSets };
