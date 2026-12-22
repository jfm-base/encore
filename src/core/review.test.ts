import { describe, expect, it } from 'vitest';
import { computeReview, distance } from './review';
import type { AppData, LiveEvent } from './types';

const ev = (id: string, date: string, names: string[], venueId: string, extra: Partial<LiveEvent> = {}): LiveEvent => ({
  id, kind: 'concert', title: '', date, venueId, performers: names.map((name, i) => ({ name, role: i ? 'support' : 'headliner' })),
  seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '', ...extra,
});
const d: AppData = {
  events: [
    ev('1', '2025-04-01', ['Old Friend'], 'leeds'),
    ev('2', '2026-02-01', ['Old Friend', 'Newcomer'], 'leeds', { rating: 4, companions: ['Sam'] }),
    ev('3', '2026-06-01', ['Big Star'], 'london', { rating: 5, companions: ['Sam'] }),
    ev('4', '2027-01-01', ['Future'], 'leeds'),
  ],
  venues: [
    { id: 'leeds', name: 'Leeds Arena', city: 'Leeds', lat: 53.80, lng: -1.55 },
    { id: 'london', name: 'Wembley', city: 'London', lat: 51.556, lng: -0.28 },
  ],
  settings: { home: { label: 'Leeds', lat: 53.80, lng: -1.55 } },
};

describe('year in review', () => {
  it('sums up a year', () => {
    const r = computeReview(d, '2026', '2026-12-22');
    expect(r.stats.total).toBe(2);
    expect(r.newArtists).toEqual(['Newcomer', 'Big Star']);
    expect(r.best?.id).toBe('3');
    expect(r.buddy).toEqual({ name: 'Sam', n: 2 });
    expect(r.furthest?.venue.city).toBe('London');
    expect(Math.round(r.travelledKm! / 10) * 10).toBe(530); // Leeds–Wembley and back, as the crow flies
    expect(r.nights).toBe(2);
  });
  it('shows distance in miles or km', () => {
    expect(distance(100, true)).toBe('62 mi');
    expect(distance(100, false)).toBe('100 km');
  });
});
