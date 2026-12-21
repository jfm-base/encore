import { describe, expect, it } from 'vitest';
import { fromBackup, toBackup } from './io';
import { sampleData } from './sample';
import { makeFx } from './fx';
import { actDay, acts, computeStats, eventDays, mainIndex, pins, setlists } from './stats';
import { migrate } from './io';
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
    expect(s.songsHeard).toBe(9);
    // Ochre opened for Velvet Static: their set counts, and so do they.
    expect(s.topSongs.find((x) => x.label === 'Harbour Song')?.n).toBe(2);
    const past = data().events.filter((e) => e.date <= '2026-12-21' && e.kind !== 'sports');
    expect(s.artists).toBe(new Set(past.flatMap((e) => e.performers.map((p) => p.name.toLowerCase()))).size);
    expect(s.openersOnly).toBe(2);
    expect(s.first?.id).toBe('s1');
    expect(s.latest?.id).toBe('s12');
    expect(s.spent.byCurrency.find((x) => x.ccy === 'GBP')?.amount).toBe(518);
    expect(s.spent.events).toBe(12);
    expect(s.byYear.map((y) => y.year)).toEqual(['2019', '2021', '2022', '2023', '2024', '2025', '2026']);
  });

  it('gives every act its own set and rating, the main act using the event\'s', () => {
    const e = data().events.find((x) => x.id === 's7')!;
    const a = acts(e);
    expect(a.map((x) => [x.name, x.main, x.rating])).toEqual([['Velvet Static', true, 4], ['Ochre', false, 4]]);
    expect(setlists(e).map((s) => s.artist)).toEqual(['Ochre']);
    expect(mainIndex({ performers: [{ name: 'Opener', role: 'support' }, { name: 'Star', role: 'headliner' }] })).toBe(1);
    expect(mainIndex({ performers: [{ name: 'Solo', role: 'support' }] })).toBe(0);
  });

  it('festivals: days, no main act, and old festival sets move onto their act', () => {
    expect(eventDays({ date: '2023-06-30', endDate: '2023-07-02' })).toEqual(['2023-06-30', '2023-07-01', '2023-07-02']);
    expect(actDay({ date: '2023-06-30' }, {})).toBe('2023-06-30');
    expect(actDay({ date: '2023-06-30', endDate: '2023-07-01' }, {})).toBeUndefined();
    const set = { source: 'manual' as const, artist: 'Ochre', fetchedAt: '', sets: [{ songs: [{ name: 'A' }] }] };
    const old = { ...data().events.find((x) => x.id === 's5')!, setlist: set };
    const [e] = migrate(1, { events: [old], venues: [], settings: {} }).events;
    expect(e.setlist).toBeUndefined();
    expect(e.performers.find((p) => p.name === 'Ochre')?.setlist).toEqual(set);
    expect(mainIndex(e)).toBe(-1);
    expect(acts(e).every((a) => !a.main)).toBe(true);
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

describe('ticket spending', () => {
  it('counts only your share when several tickets were bought', () => {
    const d = data();
    d.events = d.events.filter((e) => e.id === 's7').map((e) => ({ ...e, ticket: { price: 1000, currency: 'GBP', quantity: 4 } }));
    const s = computeStats({ ...d, settings: { currency: 'GBP' } }, '2026-12-21');
    expect(s.spent.byCurrency.find((x) => x.ccy === 'GBP')?.amount).toBe(250);
  });

  it("converts every ticket into the base currency at the rate on the event's date", () => {
    // Units per 1 EUR: USD 1.10 before 2024, 1.20 from then on; GBP 0.85; AUD 1.60.
    const rates = {
      USD: { dates: ['2019-01-01', '2024-01-01'], values: [1.1, 1.2] },
      GBP: { dates: ['2019-01-01'], values: [0.85] },
      AUD: { dates: ['2019-01-01'], values: [1.6] },
    };
    const fx = makeFx('EUR', rates);
    const d = data();
    const s = computeStats(d, '2026-12-21', undefined, fx, rates);
    const usd = 89 + 64 + 25 + 145; // all before 2024
    const expected = usd / 1.1 + 518 / 0.85 + (110 + 65) / 1.6 + 160 + 48 + 79;
    expect(s.spent.base).toBe('EUR');
    expect(s.spent.total).toBeCloseTo(expected, 6);
    expect(s.spent.missingRates).toEqual([]);
  });

  it('says which currencies have no rates yet', () => {
    const s = computeStats(data(), '2026-12-21', undefined, makeFx('GBP', {}), {});
    expect(s.spent.missingRates.sort()).toEqual(['AUD', 'GBP', 'USD']);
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
