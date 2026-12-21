import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubError, putFile } from './github';

const conn = { owner: 'o', repo: 'r', token: 't' };
afterEach(() => vi.unstubAllGlobals());

describe('putFile', () => {
  it('retries with a fresh sha when the branch moved during the write', async () => {
    const shas = ['old', 'new'];
    const puts: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        const sha = JSON.parse(String(init.body)).sha;
        puts.push(sha);
        return new Response('{}', { status: sha === 'old' ? 409 : 201 });
      }
      return new Response(JSON.stringify({ sha: shas.shift() ?? 'new' }), { status: 200 });
    }));
    vi.useFakeTimers();
    const done = putFile(conn, 'encore/backups/x.json', '{}', 'Backup');
    await vi.runAllTimersAsync();
    await done;
    vi.useRealTimers();
    expect(puts).toEqual(['old', 'new']);
  });

  it('gives up after a few tries and says why', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init?: RequestInit) => new Response(JSON.stringify({ sha: 'x' }), { status: init?.method === 'PUT' ? 409 : 200 })));
    vi.useFakeTimers();
    const done = putFile(conn, 'p', '{}', 'm', 3).catch((e) => e);
    await vi.runAllTimersAsync();
    const err = await done;
    vi.useRealTimers();
    expect(err).toBeInstanceOf(GitHubError);
    expect((err as GitHubError).status).toBe(409);
  });
});
