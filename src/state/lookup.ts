import { GitHubError, checkRepo, deleteFile, dispatchWorkflow, putFile, readFileIfExists } from '../core/github';
import { leagueById, parseScoreboard, parseSummary, scoreboardUrl, summaryUrl, type Game } from '../core/espn';
import { parseSearch, searchUrl, type SetlistHit } from '../core/setlist';
import type { ISODate } from '../core/types';
import lookupScript from '../../scripts/lookup.mjs?raw';
import lookupWorkflow from '../../scripts/encore-lookup.yml?raw';
import { uid, useStore } from './store';

export const WORKFLOW = 'encore-lookup.yml';
export const WORKFLOW_PATH = `.github/workflows/${WORKFLOW}`;
export const SCRIPT_PATH = '.github/encore/lookup.mjs';
export { lookupScript, lookupWorkflow };

const LOOKUP_DIR = 'encore/lookups';
const TIMEOUT_MS = 150_000;

export type Progress = (msg: string) => void;

export const relayReady = () => {
  const c = useStore.getState().settings.githubBackup;
  return !!(c?.token && c.owner && c.repo);
};

/**
 * Fetch a URL through the lookup job in the backup repository: start the
 * workflow, then wait for its answer file. Takes ~20–60 seconds.
 */
export async function viaGitHub(url: string, progress?: Progress): Promise<unknown> {
  const res = await runJob(url, TIMEOUT_MS, progress) as { ok: boolean; body?: unknown; error?: string; status?: number };
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.error ?? 'The lookup failed.');
  return res.body;
}

export interface BatchResult { key: string; ok: boolean; status?: number; body?: unknown; error?: string; skipped?: boolean }

/** Most addresses one batch run fetches (the job stops at 400; setlist.fm allows ~1,440 a day). */
export const BATCH_SIZE = 200;

/**
 * Fetch many addresses in one run of the lookup job. setlist.fm is asked at under
 * 2 requests a second, so 200 take a little over 2 minutes.
 */
export async function viaGitHubBatch(items: { key: string; url: string }[], progress?: Progress): Promise<{ results: BatchResult[]; error?: string }> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg?.token) throw new GitHubError('Set up GitHub backup first (Settings → Backup).');
  const id = uid();
  progress?.('Sending the list to GitHub…');
  await putFile(cfg, `${LOOKUP_DIR}/${id}.request.json`, JSON.stringify({ items }), `Lookup request (${items.length})`);
  const res = await runJob('batch', 120_000 + items.length * 2_000, progress, id, items.length) as { ok: boolean; results?: BatchResult[]; error?: string };
  if (!res.ok) throw new Error(res.error ?? 'The lookup failed.');
  return { results: res.results ?? [], error: res.error };
}

/** Start the workflow and wait for its answer file. */
async function runJob(url: string, timeoutMs: number, progress?: Progress, id = uid(), count = 1): Promise<unknown> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg?.token) throw new GitHubError('Set up GitHub backup first (Settings → Backup). Setlists are fetched through your backup repository.');
  const branch = cfg.defaultBranch ?? (await checkRepo(cfg)).defaultBranch;
  progress?.('Starting the lookup on GitHub…');
  await dispatchWorkflow(cfg, WORKFLOW, branch, { id, url });
  const path = `${LOOKUP_DIR}/${id}.json`;
  const start = Date.now();
  await sleep(8000);
  while (Date.now() - start < timeoutMs) {
    const secs = Math.round((Date.now() - start) / 1000);
    progress?.(count > 1 ? `GitHub is looking up ${count} shows… ${secs}s (about ${Math.ceil((count * 0.7 + 30) / 60)} min)` : `Waiting for GitHub… ${secs}s`);
    const text = await readFileIfExists(cfg, path).catch(() => null);
    if (text) {
      deleteFile(cfg, path, 'Lookup collected').catch(() => {});
      return JSON.parse(text);
    }
    await sleep(count > 1 ? 6000 : 3000);
  }
  throw new Error('GitHub didn\'t answer in time. Check the Actions tab of your backup repository for the "Encore lookup" run.');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** ESPN directly from the phone; through GitHub if that's blocked. */
async function espn(url: string, progress?: Progress): Promise<unknown> {
  try {
    const r = await fetch(url);
    if (r.ok) return await r.json();
    if (r.status === 404) return null;
    throw new Error(`ESPN returned an error (${r.status}).`);
  } catch (e) {
    if (!relayReady()) throw new Error(`Couldn't reach ESPN: ${(e as Error).message}`);
    return viaGitHub(url, progress);
  }
}

export async function findGames(leagueId: string, date: ISODate, progress?: Progress): Promise<Game[]> {
  const l = leagueById(leagueId);
  if (!l) throw new Error('Choose a league.');
  return parseScoreboard(await espn(scoreboardUrl(l, date), progress));
}

export async function getBoxScore(leagueId: string, eventId: string, progress?: Progress) {
  const l = leagueById(leagueId);
  if (!l) throw new Error('Choose a league.');
  const raw = await espn(summaryUrl(l, eventId), progress);
  if (!raw) throw new Error('ESPN has no box score for this game.');
  return parseSummary(raw, l, eventId);
}

export async function findSetlists(q: { artist: string; date?: ISODate; year?: string; page?: number }, progress?: Progress) {
  const raw = await viaGitHub(searchUrl(q), progress);
  if (!raw) return { hits: [] as SetlistHit[], total: 0, pages: 1 };
  return parseSearch(raw as Parameters<typeof parseSearch>[0]);
}

/**
 * Write the lookup job into the backup repository. Writing a workflow needs the
 * token's "Workflows: Read and write" permission.
 */
export async function installLookupJob(): Promise<void> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg?.token) throw new GitHubError('Set up GitHub backup first.');
  await putFile(cfg, SCRIPT_PATH, lookupScript, 'Add Encore lookup script');
  try {
    await putFile(cfg, WORKFLOW_PATH, lookupWorkflow, 'Add Encore lookup job');
  } catch (e) {
    if (e instanceof GitHubError && (e.status === 403 || e.status === 404)) {
      throw new GitHubError('GitHub refused to add the workflow. Give the token "Workflows: Read and write", or add the file yourself (see below).', e.status);
    }
    throw e;
  }
}

export type JobState = 'missing' | 'outdated' | 'current';
const version = (text: string | null) => text?.match(/encore-lookup v(\d+)/)?.[1] ?? (text ? '1' : null);

/** Is the job installed, and is it the version this app expects? */
export async function lookupJobState(): Promise<JobState> {
  const cfg = useStore.getState().settings.githubBackup;
  if (!cfg?.token) return 'missing';
  const [wf, sc] = await Promise.all([readFileIfExists(cfg, WORKFLOW_PATH), readFileIfExists(cfg, SCRIPT_PATH)]);
  if (!wf || !sc) return 'missing';
  const want = version(lookupScript);
  return version(sc) === want && version(wf) === want ? 'current' : 'outdated';
}
