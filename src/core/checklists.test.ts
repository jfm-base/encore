import { describe, expect, it } from 'vitest';
import { CHECKLISTS, MLB, NBA, NFL, tick } from './checklists';
import type { LiveEvent, Venue } from './types';

const ev = (id: string, date: string, venueId: string): LiveEvent => ({ id, kind: 'sports', title: '', date, venueId, performers: [], seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '' });

describe('checklists', () => {
  it('has full lists', () => {
    expect(CHECKLISTS.map((c) => [c.id, c.grounds.length])).toEqual([['mlb', 30], ['nfl', 30], ['nba', 30], ['nhl', 32], ['epl', 20]]);
  });
  it('ticks grounds by name, old name, or position, and not by a neighbour', () => {
    const venues: Venue[] = [
      { id: 'a', name: 'Minute Maid Park', city: 'Houston' }, // old name, no position
      { id: 'b', name: 'Ballpark in Arlington', city: 'Arlington', lat: 32.7474, lng: -97.0846 }, // Globe Life Field by position
      { id: 'c', name: 'Somewhere', city: 'Arlington', lat: 32.7473, lng: -97.0847, approx: true }, // a city pin doesn't count
      { id: 'd', name: 'Staples Center', city: 'Los Angeles' },
    ];
    const events = [ev('1', '2020-05-01', 'a'), ev('2', '2021-05-01', 'b'), ev('3', '2022-05-01', 'c'), ev('4', '2023-01-01', 'd'), ev('5', '2030-01-01', 'a')];
    const mlb = tick(MLB, events, venues, '2026-12-22').filter((t) => t.visits.length);
    expect(mlb.map((t) => [t.ground.name, t.visits.length, t.first])).toEqual([['Daikin Park', 1, '2020-05-01'], ['Globe Life Field', 1, '2021-05-01']]);
    // AT&T Stadium is 750 m from Globe Life Field: not ticked.
    expect(tick(NFL, events, venues, '2026-12-22').filter((t) => t.visits.length)).toEqual([]);
    expect(tick(NBA, events, venues, '2026-12-22').filter((t) => t.visits.length).map((t) => t.ground.name)).toEqual(['Crypto.com Arena']);
  });
});
