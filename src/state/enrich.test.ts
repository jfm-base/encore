import { beforeEach, describe, expect, it, vi } from 'vitest';

const batch = vi.fn();
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('./lookup', () => ({ BATCH_SIZE: 200, viaGitHubBatch: (...a: unknown[]) => batch(...a) }));
vi.mock('../core/geocode', async (orig) => ({ ...(await orig<typeof import('../core/geocode')>()), locateVenue: async () => undefined, searchPlaces: async () => [] }));

const { useStore } = await import('./store');
const { bulkSetlists, festivalLineup, saveFestivalPicks, setlistCandidates, setlistPlan } = await import('./enrich');

const show = (artist: string, songs: string[], venue = { id: 'v-pall', name: 'Palladium' }) => ({
  id: `id-${artist}`, eventDate: '06-02-2026', url: `https://setlist.fm/${artist}`, artist: { name: artist, mbid: `mb-${artist}` },
  venue: { ...venue, city: { name: 'Köln', country: { code: 'DE', name: 'Germany' }, coords: { lat: 50.9, long: 7 } } },
  sets: { set: songs.length ? [{ song: songs.map((name) => ({ name })) }] : [] },
});
const night = [show('All Time Low', ['Weightless', 'Dear Maria, Count Me In']), show('Mayday Parade', ['Jamie All Over']), show('Grayscale', [])];

/** A fake setlist.fm: the venue that night lists all three acts; an artist search lists that artist's show. */
const answer = (u: string) => {
  const q = new URL(u).searchParams;
  if (q.get('venueId') === 'v-pall' || q.get('venueName') === 'Palladium') return { setlist: night };
  const mine = night.filter((s) => s.artist.name === q.get('artistName'));
  return mine.length ? { setlist: mine } : undefined;
};
const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  batch.mockReset();
  batch.mockImplementation(async (items: { key: string; url: string }[]) => ({
    results: items.map((it) => { asked.push(it.url); const body = answer(it.url); return body ? { key: it.key, ok: true, body } : { key: it.key, ok: false, status: 404 }; }),
  }));
});

const ev = (over: object) => ({ id: 'atl', kind: 'concert' as const, title: '', date: '2026-02-06', seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '', performers: [{ name: 'All Time Low', role: 'headliner' as const }], ...over });

describe('bulk setlists with openers', () => {
  it('finds the openers you did not list from the venue that night', async () => {
    useStore.setState({ events: [ev({ venueId: 'pall' })], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln' }] });
    const sum = await bulkSetlists(setlistPlan(), () => {});
    const e = useStore.getState().events[0];
    expect(e.performers.map((p) => [p.name, p.role])).toEqual([['All Time Low', 'headliner'], ['Mayday Parade', 'support'], ['Grayscale', 'support']]);
    expect(e.setlist?.artist).toBe('All Time Low');
    expect(e.performers[1].setlist?.sets[0].songs.map((s) => s.name)).toEqual(['Jamie All Over']);
    expect(e.performers[2].setlist).toBeUndefined();
    expect(e.performers[2].checked).toBeTruthy();
    expect(sum).toMatchObject({ found: 2, openers: 2 });
    // One search answered the whole night.
    expect(asked).toHaveLength(1);
    expect(setlistPlan().nights).toBe(0);
  });

  it('learns the venue from the headliner first when it is not known', async () => {
    useStore.setState({ events: [ev({ performers: [{ name: 'All Time Low', role: 'headliner' }, { name: 'Mayday Parade', role: 'support' }] })], venues: [] });
    expect(setlistCandidates().map((j) => j.artist)).toEqual(['All Time Low', 'Mayday Parade']);
    const sum = await bulkSetlists(setlistPlan(), () => {});
    const e = useStore.getState().events[0];
    expect(e.performers.map((p) => p.name)).toEqual(['All Time Low', 'Mayday Parade', 'Grayscale']);
    expect(e.performers[1].setlist).toBeTruthy();
    expect(e.venueId).toBeTruthy();
    expect(sum.openers).toBe(1);
    expect(asked.filter((u) => u.includes('venueId=v-pall'))).toHaveLength(1);
    expect(e.checked?.lineup).toBeTruthy();
  });

  it('adds no strangers when the main act is not among that night\'s shows', async () => {
    useStore.setState({ events: [ev({ venueId: 'pall', performers: [{ name: 'Someone Else', role: 'headliner' }] })], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln', setlistfmId: 'v-pall' }] });
    await bulkSetlists(setlistPlan(), () => {});
    const e = useStore.getState().events[0];
    expect(e.performers.map((p) => p.name)).toEqual(['Someone Else']);
    expect(e.checked?.lineup).toBeTruthy();
    expect(e.checked?.setlist).toBeTruthy();
  });

  it('festivals get their sets but no extra acts', async () => {
    useStore.setState({ events: [ev({ kind: 'festival', venueId: 'pall' })], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln', setlistfmId: 'v-pall' }] });
    await bulkSetlists(setlistPlan(), () => {});
    const e = useStore.getState().events[0];
    expect(e.performers).toHaveLength(1);
    expect(e.setlist).toBeUndefined();
    expect(e.performers[0].setlist?.artist).toBe('All Time Low');
    expect(e.performers[0].day).toBe('2026-02-06');
  });

  it('a multi-day festival act is searched across the festival and gets its day', async () => {
    useStore.setState({ events: [ev({ kind: 'festival', date: '2026-02-05', endDate: '2026-02-07', venueId: 'pall' })], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln', setlistfmId: 'v-pall' }] });
    await bulkSetlists(setlistPlan(), () => {});
    expect(asked[0]).toContain('year=2026');
    const p = useStore.getState().events[0].performers[0];
    expect(p.day).toBe('2026-02-06');
    expect(p.setlist?.artist).toBe('All Time Low');
  });
});

describe('festival line-up', () => {
  const fest = () => ev({ kind: 'festival', title: 'Winter Fest', date: '2026-02-05', endDate: '2026-02-06', venueId: 'pall',
    performers: [{ name: 'All Time Low', role: 'headliner' }, { name: 'Local Heroes', role: 'support', day: '2026-02-06' }, { name: 'Gone Act', role: 'support', day: '2026-02-06' }] });

  it('lists each day\'s acts, learning the festival venue from an act you listed', async () => {
    useStore.setState({ events: [fest()], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln' }] });
    const l = await festivalLineup('atl', () => {});
    expect(l.venueFound).toBe(true);
    expect(useStore.getState().venues[0].setlistfmId).toBe('v-pall');
    expect(l.days['2026-02-05']).toEqual([]);
    expect(l.days['2026-02-06'].map((a) => a.name)).toEqual(['All Time Low', 'Mayday Parade', 'Grayscale']);
  });

  it('saves only the acts you ticked, keeping yours and dropping the ones you untick', async () => {
    useStore.setState({ events: [fest()], venues: [{ id: 'pall', name: 'Palladium', city: 'Köln', setlistfmId: 'v-pall' }] });
    const l = await festivalLineup('atl', () => {}, true);
    // Grayscale was yours without a day; you untick it, so it goes.
    useStore.getState().patchEvent('atl', { performers: [...useStore.getState().events[0].performers, { name: 'Grayscale', role: 'support' }] });
    saveFestivalPicks('atl', l, { '2026-02-06': new Set(['all time low', 'mayday parade']) }, new Set([2]));
    const e = useStore.getState().events[0];
    expect(e.performers.map((p) => [p.name, p.day, !!p.setlist])).toEqual([
      ['All Time Low', '2026-02-06', true], ['Local Heroes', '2026-02-06', false], ['Mayday Parade', '2026-02-06', true],
    ]);
  });
});
