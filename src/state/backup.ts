import { today } from '../core/dates';
import { BACKUP_DIR, GitHubError, checkRepo, downloadFile, listBackups, putFile } from '../core/github';
import { decryptText, encryptText, isEncrypted, WrongPassphrase } from '../core/crypto';
import { fromBackup, toBackup } from '../core/io';
import { mergeData, syncHash } from '../core/sync';
import { isSampleId } from '../core/sample';
import type { AppData, GitHubBackupConfig } from '../core/types';
import { selectData, useStore } from './store';

/** Whether the app holds anything of yours (not just sample events) worth backing up. */
export const hasRealData = () => useStore.getState().events.some((e) => !isSampleId(e.id));

export type BackupOutcome = 'uploaded' | 'unchanged' | 'disabled';


/** The backup file's text: encrypted when a backup passphrase is set on this device. */
export async function backupText(data: AppData, pretty = false): Promise<string> {
  const plain = JSON.stringify(toBackup(data), null, pretty ? 1 : undefined);
  const pass = data.settings.backupPassphrase;
  return pass ? JSON.stringify(await encryptText(plain, pass)) : plain;
}

/**
 * Read a backup file's text, decrypting it if needed: first with this device's
 * passphrase, then by asking (`ask` returns null if the user cancels). A
 * passphrase that worked is kept, so later backups stay encrypted.
 */
export async function openBackupText(text: string, ask: (wrong: boolean) => Promise<string | null>): Promise<unknown | null> {
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new GitHubError('That backup file is damaged.'); }
  if (!isEncrypted(parsed)) return parsed;
  const stored = useStore.getState().settings.backupPassphrase;
  if (stored) {
    try { return JSON.parse(await decryptText(parsed, stored)); } catch (e) { if (!(e instanceof WrongPassphrase)) throw e; }
  }
  let wrong = !!stored;
  for (;;) {
    const pass = await ask(wrong);
    if (pass === null) return null;
    try {
      const out = JSON.parse(await decryptText(parsed, pass));
      if (!useStore.getState().settings.backupPassphrase) useStore.getState().setSettings({ backupPassphrase: pass });
      return out;
    } catch (e) {
      if (!(e instanceof WrongPassphrase)) throw e;
      wrong = true;
    }
  }
}

let inFlight: Promise<BackupOutcome> | null = null;

const patchConfig = (p: Partial<GitHubBackupConfig>) => {
  const cur = useStore.getState().settings.githubBackup;
  if (cur) useStore.getState().setSettings({ githubBackup: { ...cur, ...p } });
};

/**
 * Sync with GitHub: pull the latest backup (whichever device wrote it), merge it
 * with what's here, and upload the result if the backup is missing anything.
 * Never uploads an empty or sample-only app, a backup it couldn't read (it would
 * lose the other device's changes), or to a public repository.
 */
export function backupToGitHub(force = false): Promise<BackupOutcome> {
  if (inFlight) return inFlight;
  inFlight = (async (): Promise<BackupOutcome> => {
    const cfg = useStore.getState().settings.githubBackup;
    if (!cfg?.enabled || !cfg.token) return 'disabled';
    try {
      const repo = await checkRepo(cfg);
      if (!repo.private) throw new GitHubError(`${repo.fullName} is public. Backups are paused so your data isn't exposed. Make the repository private to resume.`);
      if (!repo.canWrite) throw new GitHubError('The token can read but not write. Give it "Contents: Read and write".');

      const latest = (await listBackups(cfg))[0];
      let remote: AppData | null = null;
      if (latest) {
        const parsed = await openBackupText(await downloadFile(cfg, latest.path), async () => null);
        if (parsed === null) throw new GitHubError('Your backup is encrypted with a passphrase this device doesn\'t have. Enter it under Settings → Encryption to sync.');
        remote = fromBackup(parsed);
      }

      const local = selectData(useStore.getState());
      const merged = remote ? mergeData(local, remote) : local;
      const st = useStore.getState();
      if (syncHash(merged) !== syncHash(local) || merged.events.length !== local.events.length) {
        // Changes from your other device: take them in (a single update, so one re-render).
        useStore.setState({ events: merged.events, venues: merged.venues, settings: { ...merged.settings, githubBackup: st.settings.githubBackup }, deleted: merged.deleted, syncEpoch: merged.syncEpoch });
      }
      // Your own events arrived: the sample events have done their job.
      if (hasRealData() && useStore.getState().settings.sample) useStore.getState().clearSample();

      const now = new Date().toISOString();
      const hash = syncHash(selectData(useStore.getState()));
      if (!hasRealData()) { patchConfig({ lastSyncAt: now, lastError: undefined }); return 'unchanged'; }
      if (!force && remote && hash === syncHash(remote)) {
        patchConfig({ lastSyncAt: now, lastHash: hash, lastError: undefined, defaultBranch: repo.defaultBranch });
        return 'unchanged';
      }
      // Write to the newest file, even if it's dated "tomorrow" by a device in another time zone,
      // so every device reads the same one.
      const date = latest && latest.date > today() ? latest.date : today();
      await putFile(cfg, `${BACKUP_DIR}/${date}.json`, await backupText(selectData(useStore.getState()), true), `Backup ${date}`);
      patchConfig({ lastBackupAt: now, lastSyncAt: now, lastHash: hash, lastError: undefined, defaultBranch: repo.defaultBranch });
      return 'uploaded';
    } catch (e) {
      patchConfig({ lastError: (e as Error).message });
      throw e;
    }
  })().finally(() => { inFlight = null; });
  return inFlight;
}

/** Returns false if the user cancelled the passphrase prompt. */
export async function restoreFromGitHub(path: string, ask: (wrong: boolean) => Promise<string | null>): Promise<boolean> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg) throw new GitHubError('GitHub backup is not set up.');
  const parsed = await openBackupText(await downloadFile(cfg, path), ask);
  if (parsed === null) return false;
  useStore.getState().importBackup(parsed);
  // The restored version becomes the latest backup, so your other devices switch to it too.
  await backupToGitHub(true);
  return true;
}
