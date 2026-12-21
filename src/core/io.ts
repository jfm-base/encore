import { emptyData, type AppData, type Settings } from './types';

/** Settings that belong to this device (secrets, sync state) and never travel in a backup. */
export const DEVICE_SETTINGS = ['githubBackup', 'backupPassphrase', 'theme'] as const;
type DeviceKey = (typeof DEVICE_SETTINGS)[number];
export const deviceSettings = (s: Settings): Pick<Settings, DeviceKey> => ({ githubBackup: s.githubBackup, backupPassphrase: s.backupPassphrase, theme: s.theme });

/**
 * Backup file format, versioned so a later app (web or native Swift) can import it.
 * Bump SCHEMA_VERSION and add a step to `migrate` when the shape changes; never
 * repurpose a field.
 */
export const SCHEMA_VERSION = 1;
export const APP_ID = 'encore-events';

export interface BackupFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: Omit<AppData, 'settings'> & { settings: Omit<Settings, DeviceKey> };
}

const shared = (s: Settings): Omit<Settings, DeviceKey> => {
  const { githubBackup: _g, backupPassphrase: _b, theme: _t, ...rest } = s;
  return rest;
};

export const toBackup = (data: AppData): BackupFile => ({
  app: APP_ID,
  schemaVersion: SCHEMA_VERSION,
  exportedAt: new Date().toISOString(),
  data: { events: data.events, venues: data.venues, settings: shared(data.settings) },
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const migrate = (_from: number, data: any): AppData => ({ ...data }) as AppData;
