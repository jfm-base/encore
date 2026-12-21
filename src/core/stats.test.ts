import { describe, expect, it } from 'vitest';
import { fromBackup, toBackup } from './io';
import { sampleData } from './sample';
import { computeStats, pins } from './stats';
import type { AppData } from './types';

const data = (): AppData => ({ ...sampleData(), settings: { currency: 'EUR', githubBackup: { enabled: true, owner: 'o', repo: 'r', token: 'secret' }, backupPassphrase: 'pw' } });

describe('stats', () => {
  it('counts past events only, by kind, place and performer', () => {
    const s = computeStats(data(), '2026-12-21');
    expect(s.total).toBe(12);
    expect(s.upcoming).toBe(1);
    expect(s.byKind).toMatchObject({ concert: 4, sports: 3, classical: 2, festival: 1, theatre: 1, comedy: 1 });
    expect(s.countries.map((c) => c.code)).toEqual(['US', 'GB', 'AU', 'DE', 'AT']);
    expect(s.cities).toBe(9);
    expect(s.topPerformers.slice(0, 2).map((p) => [p.label, p.n])).toEqual([['The Midnight Lanterns', 3], ['Velvet Static', 3]]);
    expect(s.topVenues[0].n).toBe(1);
    expect(s.songsHeard).toBe(6);
    expect(s.first?.id).toBe('s1');
    expect(s.latest?.id).toBe('s12');
    expect(s.spent.find((x) => x.ccy === 'GBP')?.amount).toBe(518);
    expect(s.byYear.map((y) => y.year)).toEqual(['2019', '2021', '2022', '2023', '2024', '2025', '2026']);
  });

  it('filters by year', () => {
    expect(computeStats(data(), '2026-12-21', (e) => e.date.startsWith('2025')).total).toBe(3);
  });

  it('makes one pin per venue, coloured by its most frequent kind', () => {
    const p = pins(data());
    expect(p).toHaveLength(12);
    const fest = p.find((x) => x.venue.id === 's-festhalle')!;
    expect(fest.events).toHaveLength(2);
    expect(fest.kind).toBe('concert');
  });
});

describe('backup format', () => {
  it('round-trips and never includes device secrets', () => {
    const b = toBackup(data());
    const text = JSON.stringify(b);
    expect(text).not.toContain('secret');
    expect(text).not.toContain('"pw"');
    const back = fromBackup(JSON.parse(text), { backupPassphrase: 'kept' });
    expect(back.events).toHaveLength(13);
    expect(back.settings).toEqual({ currency: 'EUR', backupPassphrase: 'kept' });
  });

  it('rejects other files', () => {
    expect(() => fromBackup({ app: 'networth-tracker', schemaVersion: 1, data: {} })).toThrow(/not an Encore backup/);
    expect(() => fromBackup({ app: 'encore-events', schemaVersion: 99, data: { events: [], venues: [] } })).toThrow(/newer version/);
  });
});
