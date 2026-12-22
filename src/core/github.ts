import type { GitHubBackupConfig } from './types';

/**
 * Minimal GitHub REST client for storing backups as files in a private repo.
 * Each day gets one file, encore/backups/YYYY-MM-DD.json, overwritten as the day goes on;
 * the repo's commit history keeps every earlier version as well.
 */
const API = 'https://api.github.com';
/** Everything this app writes lives under encore/, so it can share a repository with other apps' backups. */
export const BACKUP_DIR = 'encore/backups';

export class GitHubError extends Error {
  constructor(message: string, public status?: number) { super(message); }
}

/** No connection (a flight, a tunnel): nothing is wrong, it just has to wait. */
export class OfflineError extends GitHubError {}

/** The backup changed on GitHub after this device read it: merge again before writing. */
export class ChangedError extends GitHubError {}

type Conn = Pick<GitHubBackupConfig, 'owner' | 'repo' | 'token'>;

const headers = (token: string, raw = false): HeadersInit => ({
  Authorization: `Bearer ${token}`,
  Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
});

const explain = (status: number, what: string): string => {
  if (status === 401) return 'GitHub rejected the token. It may be mistyped, expired or revoked.';
  if (status === 403) return `The token isn't allowed to ${what}. Give it "Contents: Read and write" on this repository.`;
  if (status === 404) return 'Repository not found. Check the name, and that the token was given access to it.';
  if (status === 409) return 'GitHub was busy with other changes to the repository (such as a lookup), so this backup didn\'t save. It will try again shortly.';
  if (status === 422) return 'GitHub refused the file. Try again in a moment.';
  return `GitHub returned an error (${status}).`;
};

async function gh(conn: Conn, path: string, init: RequestInit = {}, raw = false): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`${API}${path}`, { ...init, cache: 'no-store', headers: { ...headers(conn.token, raw), ...(init.headers ?? {}) } });
  } catch {
    throw new OfflineError('Could not reach GitHub. Check your connection.');
  }
  return r;
}

const repoPath = (c: Conn) => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;

/** Accepts "owner/repo", "github.com/owner/repo" or a full URL. */
export function parseRepo(input: string): { owner: string; repo: string } | null {
  const m = input.trim().replace(/\.git$/, '').match(/(?:github\.com[/:])?([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/?$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export interface RepoCheck { private: boolean; canWrite: boolean; fullName: string; defaultBranch: string }

export async function checkRepo(conn: Conn): Promise<RepoCheck> {
  const r = await gh(conn, repoPath(conn));
  if (!r.ok) throw new GitHubError(explain(r.status, 'read this repository'), r.status);
  const j = await r.json();
  return { private: !!j.private, canWrite: !!j.permissions?.push, fullName: j.full_name, defaultBranch: j.default_branch ?? 'main' };
}

/** UTF-8 safe base64. */
export function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Create or update a file. GitHub refuses a write (409, or 422 for a stale sha) when
 * the branch moved underneath it, which happens while the lookup job is committing
 * too; so read the file's current sha again and retry, a few times, with a pause.
 */
export async function putFile(conn: Conn, path: string, content: string, message: string, tries = 5, expect?: { sha: string | null }): Promise<void> {
  const url = `${repoPath(conn)}/contents/${path}`;
  const body = toBase64(content);
  if (expect) {
    // Only if the file is still the one this device read (null: still doesn't exist).
    const r = await gh(conn, url, { method: 'PUT', body: JSON.stringify({ message, content: body, ...(expect.sha ? { sha: expect.sha } : {}) }) });
    if (r.ok) return;
    if (r.status === 409 || r.status === 422) throw new ChangedError(explain(r.status, 'write files'), r.status);
    throw new GitHubError(explain(r.status, 'write files'), r.status);
  }
  for (let attempt = 1; ; attempt++) {
    // An existing file must be updated with its current sha.
    const existing = await gh(conn, url);
    let sha: string | undefined;
    if (existing.ok) sha = (await existing.json()).sha;
    else if (existing.status !== 404) throw new GitHubError(explain(existing.status, 'read files'), existing.status);
    const r = await gh(conn, url, { method: 'PUT', body: JSON.stringify({ message, content: body, sha }) });
    if (r.ok) return;
    const conflict = r.status === 409 || (r.status === 422 && attempt < tries);
    if (!conflict || attempt >= tries) throw new GitHubError(explain(r.status, 'write files'), r.status);
    await new Promise((res) => setTimeout(res, 700 * attempt + Math.random() * 500));
  }
}

export interface RemoteBackup { name: string; path: string; size: number; date: string }

export async function listBackups(conn: Conn): Promise<RemoteBackup[]> {
  const r = await gh(conn, `${repoPath(conn)}/contents/${BACKUP_DIR}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new GitHubError(explain(r.status, 'read files'), r.status);
  const items: { name: string; path: string; size: number; type: string }[] = await r.json();
  return items
    .filter((i) => i.type === 'file' && /^\d{4}-\d{2}-\d{2}\.json$/.test(i.name))
    .map((i) => ({ name: i.name, path: i.path, size: i.size, date: i.name.slice(0, 10) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function downloadFile(conn: Conn, path: string): Promise<string> {
  const r = await gh(conn, `${repoPath(conn)}/contents/${path}`, {}, true);
  if (!r.ok) throw new GitHubError(explain(r.status, 'read files'), r.status);
  return r.text();
}

/** Fast, stable content hash (FNV-1a, 53-bit) used only to detect changes. */
export function contentHash(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return ((h2 >>> 0) & 0x1fffff).toString(16).padStart(6, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** A file's current sha (its version), or null if it doesn't exist. */
export async function fileSha(conn: Conn, path: string): Promise<string | null> {
  const r = await gh(conn, `${repoPath(conn)}/contents/${path}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new GitHubError(explain(r.status, 'read files'), r.status);
  return (await r.json()).sha ?? null;
}

/** null if the file doesn't exist. */
export async function readFileIfExists(conn: Conn, path: string): Promise<string | null> {
  const r = await gh(conn, `${repoPath(conn)}/contents/${path}`, {}, true);
  if (r.status === 404) return null;
  if (!r.ok) throw new GitHubError(explain(r.status, 'read files'), r.status);
  return r.text();
}

export type TokenExpiry = { state: 'unknown' } | { state: 'ok' | 'soon' | 'expired'; days: number; date: string };
export const TOKEN_WARN_DAYS = 14;

/** Days until the token expires (it stops working at the start of that day, UTC). */
export function tokenExpiry(expiresAt: string | undefined, now = Date.now()): TokenExpiry {
  if (!expiresAt || !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return { state: 'unknown' };
  const days = Math.ceil((Date.parse(`${expiresAt}T00:00:00Z`) - now) / 86400000);
  return { state: days <= 0 ? 'expired' : days <= TOKEN_WARN_DAYS ? 'soon' : 'ok', days, date: expiresAt };
}

/** Delete a file if it exists (used to tidy up finished lookups). */
export async function deleteFile(conn: Conn, path: string, message: string): Promise<void> {
  const url = `${repoPath(conn)}/contents/${path}`;
  const existing = await gh(conn, url);
  if (existing.status === 404) return;
  if (!existing.ok) throw new GitHubError(explain(existing.status, 'read files'), existing.status);
  const { sha } = await existing.json();
  await gh(conn, url, { method: 'DELETE', body: JSON.stringify({ message, sha }) });
}

/** Start a workflow_dispatch run. Needs "Actions: Read and write" on the token. */
export async function dispatchWorkflow(conn: Conn, workflow: string, ref: string, inputs: Record<string, string>): Promise<void> {
  const r = await gh(conn, `${repoPath(conn)}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, { method: 'POST', body: JSON.stringify({ ref, inputs }) });
  if (r.status === 404) throw new GitHubError(`The lookup job isn't in your backup repository yet. Add .github/workflows/${workflow} (see Settings → Setlists & box scores).`, 404);
  if (r.status === 403) throw new GitHubError('The token can\'t start the lookup job. Give it "Actions: Read and write" on the backup repository.', 403);
  if (!r.ok) throw new GitHubError(explain(r.status, 'start the lookup job'), r.status);
}
