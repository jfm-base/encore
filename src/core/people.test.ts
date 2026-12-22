import { describe, expect, it } from 'vitest';
import { personProfile, venueSummary } from './people';
import { computeStats, seatLine } from './stats';
import type { BoxScore, LiveEvent } from './types';

const box = (home: string, away: string): BoxScore => ({ source: 'manual', league: '', status: 'Final', periodLabels: [], stats: [], scoring: [], leaders: [], fetchedAt: '',
  home: { name: 'H', score: home, periods: [], winner: +home > +away }, away: { name: 'A', score: away, periods: [], winner: +away > +home } });
const ev = (id: string, date: string, x: Partial<LiveEvent>): LiveEvent => ({ id, kind: 'concert', title: '', date, performers: [], seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '', ...x });

describe('people, venues and teams', () => {
  const events = [
    ev('1', '2020-01-01', { performers: [{ name: 'Band', role: 'headliner' }], companions: ['Sam', 'Alex'], venueId: 'v', seat: { section: '113', row: 'K', seat: '7' }, rating: 4 }),
    ev('2', '2021-01-01', { performers: [{ name: 'band', role: 'headliner' }], companions: ['sam '], venueId: 'v', seat: { ga: true, section: 'Floor' }, rating: 5 }),
    ev('3', '2022-01-01', { kind: 'sports', homeTeam: 'Cubs', awayTeam: 'Sox', rootingFor: 'home', boxScore: box('5', '2'), companions: ['Sam'] }),
    ev('4', '2023-01-01', { kind: 'sports', homeTeam: 'Cubs', awayTeam: 'Mets', rootingFor: 'home', boxScore: box('1', '3') }),
    ev('5', '2024-01-01', { kind: 'sports', homeTeam: 'Reds', awayTeam: 'Cubs', rootingFor: 'away', boxScore: box('0', '4') }),
  ];
  it('builds a person page', () => {
    const p = personProfile(events, [{ id: 'v', name: 'The Hall', city: 'X' }], 'Sam', '2026-01-01')!;
    expect(p.past.map((e) => e.id)).toEqual(['1', '2', '3']);
    expect(p.artists).toEqual([{ name: 'Band', n: 2 }]);
    expect(p.venues).toEqual([{ id: 'v', name: 'The Hall', n: 2 }]);
    expect(p.alsoWith).toEqual([{ name: 'Alex', n: 1 }]);
    expect(p.byKind).toEqual({ concert: 2, sports: 1 });
  });
  it('sums up a venue, with where you sat', () => {
    const v = venueSummary(events.filter((e) => e.venueId === 'v'));
    expect(v.seats.map((s) => s.seat)).toEqual(['Section 113 · Row K · Seat 7', 'GA · Floor']);
    expect(v.rating).toBe(4.5);
    expect(v.repeat).toEqual([{ name: 'Band', n: 2 }]);
    expect(seatLine({})).toBe('');
  });
  it("gives each team your record when you were there", () => {
    const s = computeStats({ events, venues: [], settings: {} }, '2026-01-01');
    expect(s.teams[0]).toMatchObject({ label: 'Cubs', n: 3, sub: '2–1 when you were there' });
  });
});
