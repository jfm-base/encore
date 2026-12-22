import { describe, expect, it } from 'vitest';
import { circuitVenue, isFavourite, parseRace, raceOn, races, raceSummary, weekendStart, type RawF1 } from './f1';
import { readSheet } from './csv';
import fx from './f1.fixture.json';

// Trimmed real answers from the Ergast/Jolpica API (2023 Austrian GP, and part of the 2023 calendar).
const schedule = races(fx.schedule as RawF1);

describe('Formula 1', () => {
  it('finds the Grand Prix whose weekend includes your date', () => {
    expect(raceOn(schedule, '2023-07-02')?.raceName).toBe('Austrian Grand Prix');
    expect(raceOn(schedule, '2023-06-30')?.raceName).toBe('Austrian Grand Prix'); // Friday practice
    expect(raceOn(schedule, '2023-07-08')?.raceName).toBe('British Grand Prix'); // Saturday qualifying
    // Las Vegas ran on Saturday night local time, listed Sunday in UTC.
    expect(raceOn(schedule, '2023-11-18')?.raceName).toBe('Las Vegas Grand Prix');
    expect(raceOn(schedule, '2023-07-05')).toBeUndefined();
    expect(weekendStart(schedule[0])).toBe('2023-06-30');
  });

  it('reads the race classification, sprint and qualifying', () => {
    const sprint: RawF1 = { MRData: { RaceTable: { Races: [{ season: '2023', round: '9', raceName: 'Austrian Grand Prix', date: '2023-07-02', SprintResults: [
      { position: '1', positionText: '1', points: '8', Driver: { givenName: 'Max', familyName: 'Verstappen', code: 'VER' }, Constructor: { name: 'Red Bull' }, grid: '1', laps: '24', status: 'Finished', Time: { time: '32:36.678' } },
    ] }] } } };
    const quali: RawF1 = { MRData: { RaceTable: { Races: [{ season: '2023', round: '9', raceName: 'Austrian Grand Prix', date: '2023-07-02', QualifyingResults: [
      { position: '2', Driver: { givenName: 'Charles', familyName: 'Leclerc', code: 'LEC' }, Constructor: { name: 'Ferrari' }, Q1: '1:05.9', Q2: '1:05.4', Q3: '1:04.6' },
      { position: '1', Driver: { givenName: 'Max', familyName: 'Verstappen', code: 'VER' }, Constructor: { name: 'Red Bull' }, Q1: '1:05.8', Q2: '1:05.3', Q3: '1:04.4' },
    ] }] } } };
    const r = parseRace(fx.race as RawF1, sprint, quali)!;
    expect(r).toMatchObject({ name: 'Austrian Grand Prix', season: '2023', round: 9, circuit: 'Red Bull Ring', raceDate: '2023-07-02' });
    expect(r.race[0]).toMatchObject({ pos: 1, driver: 'Max Verstappen', code: 'VER', team: 'Red Bull', grid: 1, points: 26, time: '1:25:33.607', fastestLap: true });
    const last = r.race[r.race.length - 1];
    expect(last).toMatchObject({ posText: 'R', status: 'Retired', driver: 'Nico Hülkenberg' });
    expect(r.sprint?.[0].points).toBe(8);
    expect(r.qualifying?.map((l) => [l.code, l.time])).toEqual([['VER', '1:04.4'], ['LEC', '1:04.6']]);
  });

  it('places the circuit on the map, with a proper country', () => {
    const v = circuitVenue(schedule.find((x) => x.round === '10')!);
    expect(v).toMatchObject({ name: 'Silverstone Circuit', city: 'Silverstone', country: 'United Kingdom', countryCode: 'GB', lat: 52.0786, lng: -1.01694 });
  });

  it('matches who you cheered for, and sums up the result', () => {
    const r = parseRace(fx.race as RawF1)!;
    const p2 = r.race[1];
    expect(isFavourite(p2, p2.driver.split(' ').slice(-1)[0])).toBe(true);
    expect(isFavourite(p2, p2.team)).toBe(true);
    expect(isFavourite(p2, 'nobody')).toBe(false);
    expect(raceSummary({ race: r })).toBe('Won by VER');
    expect(raceSummary({ race: r, favourite: 'hulkenberg' })).toBe('Won by VER'); // no accents typed: falls back
    expect(raceSummary({ race: r, favourite: 'Hülkenberg' })).toBe('HUL Retired');
    expect(raceSummary({ race: r, favourite: p2.code })).toBe(`${p2.code} P2`);
  });

  it('imports a race from a spreadsheet row', () => {
    const res = readSheet('Date,Type,League,Event,Cheering for,Venue,City\n2023-07-09,Sports,Formula 1,British Grand Prix,Hamilton,Silverstone Circuit,Silverstone\n2024-05-26,Sports,F1,,,,\n');
    expect(res.errors).toEqual([]);
    expect(res.rows[0].event).toMatchObject({ kind: 'sports', league: 'f1', title: 'British Grand Prix', favourite: 'Hamilton' });
    expect(res.rows[0].warnings).toEqual([]);
    expect(res.rows[1].event.league).toBe('f1');
  });
});
