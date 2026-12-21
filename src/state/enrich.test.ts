import { beforeEach, describe, expect, it, vi } from 'vitest';

const batch = vi.fn();
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('./lookup', () => ({ BATCH_SIZE: 200, viaGitHubBatch: (...a: unknown[]) => batch(...a) }));
vi.mock('../core/geocode', async (orig) => ({ ...(await orig<typeof import('../core/geocode')>()), locateVenue: async () => undefined, searchPlaces: async () => [] }));

const { useStore } = await import('./store');
const { bulkSetlists, setlistCandidates } = await import('./enrich');

const raw = (artist: string, songs: string[]) => ({
  setlist: [{
    id: `id-${artist}`, eventDate: '06-02-2026', url: `https://setlist.fm/${artist}`, artist: { name: artist, mbid: `mb-${artist}` },
    venue: { name: 'Palladium', city: { name: 'Köln', country: { code: 'DE', name: 'Germany' }, coords: { lat: 50.9, long: 7 } } },
    sets: { set: songs.length ? [{ song: songs.map((name) => ({ name })) }] : [] },
  }],
});

describe('bulk setlists with openers', () => {
  beforeEach(() => {
    batch.mockReset();
    useStore.setState({
      events: [{
        id: 'atl', kind: 'concert', title: '', date: '2026-02-06', performers: [
          { name: 'All Time Low', role: 'headliner' }, { name: 'Mayday Parade', role: 'support' }, { name: 'Nobody Knows', role: 'support' },
        ], seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '',
      }],
      venues: [],
    });
  });

  it('looks up the headliner and every opener, and files each set under its act', async () => {
    const jobs = setlistCandidates();
    expect(jobs.map((j) => [j.artist, j.main])).toEqual([['All Time Low', true], ['Mayday Parade', false], ['Nobody Knows', false]]);
    batch.mockImplementation(async (items: { key: string; url: string }[]) => ({
      results: items.map((it) => it.url.includes('All+Time+Low') ? { key: it.key, ok: true, body: raw('All Time Low', ['Weightless', 'Dear Maria, Count Me In']) }
        : it.url.includes('Mayday+Parade') ? { key: it.key, ok: true, body: raw('Mayday Parade', ['Jamie All Over']) }
        : { key: it.key, ok: false, status: 404 }),
    }));
    const sum = await bulkSetlists(jobs, () => {});
    expect(sum).toMatchObject({ found: 2, notFound: 1, failed: 0 });
    expect(batch).toHaveBeenCalledTimes(1);
    const e = useStore.getState().events[0];
    expect(e.setlist?.artist).toBe('All Time Low');
    expect(e.checked?.setlist).toBeTruthy();
    expect(e.performers[1].setlist?.sets[0].songs.map((s) => s.name)).toEqual(['Jamie All Over']);
    expect(e.performers[1].mbid).toBe('mb-Mayday Parade');
    expect(e.performers[2].setlist).toBeUndefined();
    expect(e.performers[2].checked).toBeTruthy();
    expect(e.venueId).toBeTruthy();
    // Nothing left to ask, unless trying again for the one that wasn't found.
    expect(setlistCandidates()).toHaveLength(0);
    expect(setlistCandidates(true).map((j) => j.artist)).toEqual(['Nobody Knows']);
  });
});
