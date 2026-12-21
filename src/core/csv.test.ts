import { describe, expect, it } from 'vitest';
import { eventKey, mergeRow, eventsCsv, parseCsv, parseDate, readSheet, SheetError, templateCsv } from './csv';
import { sampleData } from './sample';
import type { AppData } from './types';

describe('parseCsv', () => {
  it('handles quotes, embedded commas, newlines and a BOM', () => {
    expect(parseCsv('\uFEFFa,b\n"x, y","say ""hi""\nthere"\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"\nthere']]);
  });
  it('detects semicolon and tab separators', () => {
    expect(parseCsv('Date;Artist\n14.08.2019;A, B')).toEqual([['Date', 'Artist'], ['14.08.2019', 'A, B']]);
    expect(parseCsv('Date\tArtist\n2019-08-14\tX')).toEqual([['Date', 'Artist'], ['2019-08-14', 'X']]);
  });
});

describe('parseDate', () => {
  it('reads common formats', () => {
    expect(parseDate('2019-08-14')?.date).toBe('2019-08-14');
    expect(parseDate('14.08.2019')?.date).toBe('2019-08-14');
    expect(parseDate('14 Aug 2019')?.date).toBe('2019-08-14');
    expect(parseDate('August 14, 2019')?.date).toBe('2019-08-14');
    expect(parseDate('Wed, 14 August 2019')?.date).toBe('2019-08-14');
    expect(parseDate('14/08/2019')).toEqual({ date: '2019-08-14' });
  });
  it('flags dates that read both ways and follows the choice', () => {
    expect(parseDate('03/04/2019', true)).toEqual({ date: '2019-04-03', ambiguous: true });
    expect(parseDate('03/04/2019', false)).toEqual({ date: '2019-03-04', ambiguous: true });
  });
  it('rejects nonsense', () => {
    expect(parseDate('soon')).toBeNull();
    expect(parseDate('2019-02-30')).toBeNull();
    expect(parseDate('')).toBeNull();
  });
});

describe('readSheet', () => {
  it('maps common column names and reads a concert row', () => {
    const r = readSheet('Date,Artist,Opener,Venue,City,Country,Price,Section,Row,Seat\n14 Aug 2019,Simon & Garfunkel,Opener A; Opener B,The Hall,London,United Kingdom,£120.50,Stalls,K,12', { currency: 'EUR' });
    expect(r.errors).toEqual([]);
    const { event, venue } = r.rows[0];
    expect(event.kind).toBe('concert');
    expect(event.performers).toEqual([
      { name: 'Simon & Garfunkel', role: 'headliner' },
      { name: 'Opener A', role: 'support' }, { name: 'Opener B', role: 'support' },
    ]);
    expect(event.ticket).toMatchObject({ price: 120.5, currency: 'GBP' });
    expect(event.seat).toEqual({ section: 'Stalls', row: 'K', seat: '12' });
    expect(venue).toMatchObject({ name: 'The Hall', city: 'London', country: 'United Kingdom' });
  });
  it('treats rows with teams as games and reads a typed score', () => {
    const r = readSheet('Date,League,Away,Home,Score,Cheering for\n2023-10-01,Bundesliga,FC Bayern,Union Berlin,1-3,home');
    const e = r.rows[0].event;
    expect(e).toMatchObject({ kind: 'sports', league: 'bundesliga', awayTeam: 'FC Bayern', homeTeam: 'Union Berlin', rootingFor: 'home' });
    expect(e.boxScore?.home).toMatchObject({ score: '3', winner: true });
  });
  it('reports bad rows and unknown columns without failing the rest', () => {
    const r = readSheet('Date,Headliners,Mood\nnope,A,happy\n2020-01-01,,meh\n2020-01-02,B,ok');
    expect(r.rows.map((x) => x.line)).toEqual([4]);
    expect(r.errors.map((x) => x.line)).toEqual([2, 3]);
    expect(r.unknownColumns).toEqual(['Mood']);
  });
  it('needs a Date column', () => {
    expect(() => readSheet('Artist\nA')).toThrow(SheetError);
  });
  it('accepts the template', () => {
    const r = readSheet(templateCsv());
    expect(r.errors).toEqual([]);
    expect(r.rows.length).toBeGreaterThan(0);
  });
  it('round-trips an export', () => {
    const d: AppData = { ...sampleData(), settings: {} };
    const back = readSheet(eventsCsv(d));
    expect(back.errors).toEqual([]);
    expect(back.rows).toHaveLength(d.events.length);
    const keys = new Set(d.events.map(eventKey));
    for (const row of back.rows) expect(keys.has(eventKey(row.event))).toBe(true);
    const orig = d.events.find((e) => e.ticket.price && e.seat.row)!;
    const same = back.rows.find((r) => eventKey(r.event) === eventKey(orig))!.event;
    expect(same.ticket.price).toBe(orig.ticket.price);
    expect(same.ticket.currency).toBe(orig.ticket.currency);
    expect(same.seat.row).toBe(orig.seat.row);
    expect(same.kind).toBe(orig.kind);
  });
});

describe('eventKey', () => {
  const base = { kind: 'concert' as const, title: '', homeTeam: undefined, awayTeam: undefined };
  it('ignores case, accents and a leading "The"', () => {
    expect(eventKey({ ...base, date: '2019-01-01', performers: [{ name: 'The Beatles', role: 'headliner' }] }))
      .toBe(eventKey({ ...base, date: '2019-01-01', performers: [{ name: 'beatles', role: 'headliner' }] }));
  });
  it('matches games either way round', () => {
    const g = { ...base, kind: 'sports' as const, date: '2019-01-01', performers: [] };
    expect(eventKey({ ...g, homeTeam: 'A', awayTeam: 'B' })).toBe(eventKey({ ...g, homeTeam: 'B', awayTeam: 'A' }));
  });
});

describe('mergeRow', () => {
  const cur = { id: 'a', kind: 'concert' as const, title: '', date: '2026-02-06', createdAt: '', updatedAt: '', companions: ['Sam'],
    performers: [{ name: 'All Time Low', role: 'headliner' as const, rating: 5 }], seat: { section: 'A' }, ticket: { price: 62.85, currency: 'EUR', quantity: 1 } };
  it('adds openers and blank details, and changes nothing you filled in', () => {
    const row = readSheet('Date,Headliners,Support,Section,Row,Paid,Currency,Went with\n2026-02-06,All Time Low,Mayday Parade; Grayscale,B,12,99,USD,Sam; Priya\n').rows[0].event;
    expect(eventKey(row)).toBe(eventKey(cur));
    const p = mergeRow(cur, row)!;
    expect(p.performers?.map((x) => [x.name, x.role])).toEqual([['All Time Low', 'headliner'], ['Mayday Parade', 'support'], ['Grayscale', 'support']]);
    expect(p.performers?.[0].rating).toBe(5);
    expect(p.seat).toEqual({ section: 'A', row: '12' });
    expect(p.ticket).toBeUndefined();
    expect(p.companions).toEqual(['Sam', 'Priya']);
  });
  it('is nothing when the row adds nothing', () => {
    const row = readSheet('Date,Headliners\n2026-02-06,all time low\n').rows[0].event;
    expect(mergeRow(cur, row)).toBeUndefined();
  });
});
