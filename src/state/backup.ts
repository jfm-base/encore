import { today } from '../core/dates';
import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { BACKUP_DIR, ChangedError, GitHubError, OfflineError, checkRepo, downloadFile, fileSha, listBackups, putFile } from '../core/github';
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
 * The version of your data this device last synced (what the backup held then),
 * kept per repository. It lets a merge tell which device changed what, so two
 * devices' edits to the same event both survive, and offline work survives a
 * restore made elsewhere.
 */
interface SyncBase { repo: string; data: AppData }
const BASE_KEY = 'encore-sync-base';
export const useSyncBase = create<{ base: AppData | null; repo: string }>(() => ({ base: null, repo: '' }));
const repoKey = (c: GitHubBackupConfig) => `${c.owner}/${c.repo}`.toLowerCase();
async function loadBase(cfg: GitHubBackupConfig): Promise<AppData | null> {
  const st = useSyncBase.getState();
  if (st.repo !== repoKey(cfg)) {
    const b = await idbGet<SyncBase>(BASE_KEY).catch(() => undefined);
    useSyncBase.setState({ repo: repoKey(cfg), base: b && b.repo === repoKey(cfg) ? b.data : null });
  }
  return useSyncBase.getState().base;
}
async function saveBase(cfg: GitHubBackupConfig, data: AppData) {
  const { githubBackup: _g, backupPassphrase: _p, ...settings } = data.settings;
  const clean = { ...data, settings };
  useSyncBase.setState({ repo: repoKey(cfg), base: clean });
  await idbSet(BASE_KEY, { repo: repoKey(cfg), data: clean } satisfies SyncBase).catch(() => {});
}
/** Forget what was last synced (after erasing everything, so nothing counts as a change). */
export const forgetSyncBase = () => { useSyncBase.setState({ base: null, repo: '' }); idbDel(BASE_KEY).catch(() => {}); };
/** Load the base for the Settings card's "changes waiting" count. */
export const primeSyncBase = () => { const c = useStore.getState().settings.githubBackup; if (c) loadBase(c).catch(() => {}); };

/**
 * Sync with GitHub: pull the latest backup (whichever device wrote it), merge it
 * with what's here, and upload the result if the backup is missing anything.
 * The upload only replaces the backup if no other device wrote to it in the
 * meantime; if one did, it merges again. Never uploads an empty or sample-only
 * app, a backup it couldn't read (it would lose the other device's changes),
 * or to a public repository. With no connection it just waits: your changes stay
 * on the device and go up on the next sync.
 */
export function backupToGitHub(force = false): Promise<BackupOutcome> {
  if (inFlight) return inFlight;
  inFlight = (async (): Promise<BackupOutcome> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await syncOnce(force);
      } catch (e) {
        if (e instanceof ChangedError && attempt < 4) { await new Promise((r) => setTimeout(r, 400 * attempt)); continue; }
        if (e instanceof OfflineError) patchConfig({ offline: true });
        else patchConfig({ lastError: (e as Error).message, offline: false });
        throw e;
      }
    }
  })().finally(() => { inFlight = null; });
  return inFlight;
}

async function syncOnce(force: boolean): Promise<BackupOutcome> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg?.enabled || !cfg.token) return 'disabled';
  const repo = await checkRepo(cfg);
  if (!repo.private) throw new GitHubError(`${repo.fullName} is public. Backups are paused so your data isn't exposed. Make the repository private to resume.`);
  if (!repo.canWrite) throw new GitHubError('The token can read but not write. Give it "Contents: Read and write".');

  const latest = (await listBackups(cfg))[0];
  // Write to the newest file, even if it's dated "tomorrow" by a device in another time zone,
  // so every device reads the same one.
  const date = latest && latest.date > today() ? latest.date : today();
  const target = `${BACKUP_DIR}/${date}.json`;
  // The version of the file we'll replace, read before its content so a change in between is caught.
  const targetSha = await fileSha(cfg, target);
  let remote: AppData | null = null;
  if (latest) {
    const parsed = await openBackupText(await downloadFile(cfg, latest.path), async () => null);
    if (parsed === null) throw new GitHubError('Your backup is encrypted with a passphrase this device doesn\'t have. Enter it under Settings → Encryption to sync.');
    remote = fromBackup(parsed);
  }
  const base = await loadBase(cfg);

  // Read, merge and apply in one go (no waiting in between), so an edit you make during a sync isn't lost.
  const local = selectData(useStore.getState());
  const merged = remote ? mergeData(local, remote, base) : local;
  if (syncHash(merged) !== syncHash(local) || merged.events.length !== local.events.length) {
    useStore.setState({ events: merged.events, venues: merged.venues, settings: { ...merged.settings, githubBackup: useStore.getState().settings.githubBackup }, deleted: merged.deleted, syncEpoch: merged.syncEpoch });
  }
  // Your own events arrived: the sample events have done their job.
  if (hasRealData() && useStore.getState().settings.sample) useStore.getState().clearSample();

  const now = new Date().toISOString();
  const synced = selectData(useStore.getState());
  const hash = syncHash(synced);
  if (!hasRealData()) { patchConfig({ lastSyncAt: now, lastError: undefined, offline: false }); return 'unchanged'; }
  if (!force && remote && hash === syncHash(remote)) {
    await saveBase(cfg, remote);
    patchConfig({ lastSyncAt: now, lastHash: hash, lastError: undefined, offline: false, defaultBranch: repo.defaultBranch });
    return 'unchanged';
  }
  await putFile(cfg, target, await backupText(synced, true), `Backup ${date}`, 5, { sha: targetSha });
  await saveBase(cfg, synced);
  patchConfig({ lastBackupAt: now, lastSyncAt: now, lastHash: hash, lastError: undefined, offline: false, defaultBranch: repo.defaultBranch });
  return 'uploaded';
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
