import { describe, expect, it } from 'vitest';
import { sortArtists, allArtists, artistProfile, compareRecent, recentSongs } from './artist';
import type { LiveEvent, Setlist } from './types';

const sl = (artist: string, songs: string[]): Setlist => ({ source: 'manual', artist, sets: [{ songs: songs.map((name) => ({ name })) }], fetchedAt: '' });
const ev = (id: string, date: string, performers: LiveEvent['performers'], setlist?: Setlist, extra: Partial<LiveEvent> = {}): LiveEvent => ({
  id, kind: 'concert', title: '', date, performers, seat: {}, ticket: {}, companions: [], setlist, createdAt: '', updatedAt: '', ...extra,
});

const events = [
  ev('a', '2019-05-01', [{ name: 'Paramore', role: 'support', setlist: sl('Paramore', ['Misery Business', 'Ignorance']) }, { name: 'Headliner X', role: 'headliner' }]),
  ev('b', '2022-08-01', [{ name: 'Paramore', role: 'headliner' }], sl('Paramore', ['Misery Business', 'Hard Times', 'Decode']), { companions: ['Sam'], rating: 5 }),
  ev('c', '2024-03-01', [{ name: 'paramore', role: 'headliner' }], sl('Paramore', ['Hard Times', 'Misery Business']), { companions: ['Sam', 'Alex'], rating: 4 }),
  ev('d', '2030-01-01', [{ name: 'Paramore', role: 'headliner' }]),
];

describe('artist pages', () => {
  it('collects every night, openers included, and the songs heard', () => {
    const p = artistProfile(events, 'Paramore', '2026-12-22')!;
    expect(p.seen).toBe(3);
    expect(p.sightings.map((s) => s.role)).toEqual(['opener', 'headliner', 'headliner', 'headliner']);
    expect(p.upcoming).toHaveLength(1);
    expect(p.songs[0]).toMatchObject({ name: 'Misery Business', n: 3, first: '2019-05-01', last: '2024-03-01' });
    expect(p.songsHeard).toBe(7);
    expect(p.rating).toBe(4.5);
    expect(p.companions[0]).toEqual({ name: 'Sam', n: 2 });
  });

  it('lists all artists, most seen first', () => {
    expect(allArtists(events, '2026-12-22').slice(0, 2)).toMatchObject([{ name: 'Paramore', n: 3, last: '2024-03-01' }, { name: 'Headliner X', n: 1, last: '2019-05-01' }]);
  });

  it('compares with recent shows: rare songs heard, regulars never heard', () => {
    const p = artistProfile(events, 'Paramore', '2026-12-22')!;
    const lists = Array.from({ length: 10 }, (_, i) => ({ date: `2025-0${(i % 9) + 1}-01`, setlist: sl('Paramore', ['Hard Times', 'Still Into You', ...(i < 2 ? ['Misery Business'] : [])]) }));
    lists.push({ date: '2025-10-01', setlist: sl('Paramore', []) }); // no songs: not counted
    const r = recentSongs(lists);
    expect(r.shows).toBe(10);
    const c = compareRecent(p, r);
    expect(c.rare.map((s) => [s.name, s.played])).toEqual([['Ignorance', 0], ['Decode', 0]]);
    expect(c.missing.map((s) => s.name)).toEqual(['Still Into You']);
    expect(compareRecent(p, recentSongs(lists.slice(0, 3)))).toEqual({ rare: [], missing: [] });
  });
});

describe('artists by most recent', () => {
  it('puts the latest night first, headliner then openers in bill order', () => {
    const ev = (id: string, date: string, names: [string, 'headliner' | 'support'][]) =>
      ({ id, kind: 'concert', date, performers: names.map(([name, role]) => ({ name, role })), seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '' }) as never;
    const events = [
      ev('a', '2025-03-01', [['Big Band', 'headliner'], ['Small Fry', 'support']]),
      ev('b', '2026-11-22', [['Opener Two', 'support'], ['Star', 'headliner'], ['Opener One', 'support']]),
      ev('c', '2024-01-01', [['Big Band', 'headliner']]),
    ];
    const r = sortArtists(allArtists(events, '2026-12-22'), 'recent');
    expect(r.map((a) => [a.name, a.lastRole])).toEqual([['Star', 'headliner'], ['Opener Two', 'support'], ['Opener One', 'support'], ['Big Band', 'headliner'], ['Small Fry', 'support']]);
    expect(sortArtists(allArtists(events, '2026-12-22'), 'most')[0]).toMatchObject({ name: 'Big Band', n: 2 });
    expect(sortArtists(allArtists(events, '2026-12-22'), 'az').map((a) => a.name)).toEqual(['Big Band', 'Opener One', 'Opener Two', 'Small Fry', 'Star']);
  });
});
