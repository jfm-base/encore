import { describe, expect, it } from 'vitest';
import type { Game } from './espn';
import { matchGame, nameScore, pickSetlist } from './match';
import type { SetlistHit } from './setlist';

const game = (id: string, away: string, home: string, abbrs: [string, string] = ['', '']): Game => ({
  id, name: `${away} at ${home}`, shortName: '', startsAt: '', status: 'Final',
  away: { name: away, abbr: abbrs[0] || undefined }, home: { name: home, abbr: abbrs[1] || undefined },
});

describe('nameScore', () => {
  it('scores exact, contained, abbreviated and unrelated names', () => {
    expect(nameScore('Chicago Cubs', 'Chicago Cubs')).toBe(1);
    expect(nameScore('Cubs', 'Chicago Cubs')).toBe(0.9);
    expect(nameScore('CHC', 'Chicago Cubs', 'CHC')).toBe(0.95);
    expect(nameScore('Bayern', 'FC Bayern München')).toBeGreaterThan(0.8);
    expect(nameScore('Köln', 'FC Koln')).toBeGreaterThan(0.8);
    expect(nameScore('Chicago Cubs', 'Chicago White Sox')).toBeLessThan(0.4);
    expect(nameScore('Real Madrid', 'Atletico Madrid')).toBeLessThan(0.4);
  });
});

describe('matchGame', () => {
  const board = [game('1', 'St. Louis Cardinals', 'Chicago Cubs', ['STL', 'CHC']), game('2', 'New York Mets', 'Chicago White Sox')];
  it('finds the game from short team names', () => {
    expect(matchGame(board, { awayTeam: 'Cardinals', homeTeam: 'Cubs' })?.id).toBe('1');
    expect(matchGame(board, { awayTeam: 'Mets', homeTeam: 'White Sox' })?.id).toBe('2');
  });
  it('tolerates home and away entered the wrong way round', () => {
    expect(matchGame(board, { awayTeam: 'Cubs', homeTeam: 'Cardinals' })?.id).toBe('1');
  });
  it('does not mix up teams from the same city', () => {
    const b = [game('3', 'Chicago White Sox', 'Milwaukee Brewers'), game('4', 'Chicago Cubs', 'St. Louis Cardinals')];
    expect(matchGame(b, { awayTeam: 'Chicago Cubs', homeTeam: 'Milwaukee Brewers' })).toBeUndefined();
  });
  it('accepts a loose name when only one game fits', () => {
    expect(matchGame([game('5', 'San Diego Padres', 'Los Angeles Dodgers'), ...board], { awayTeam: 'Padres', homeTeam: 'LA Dodgers' })?.id).toBe('5');
  });
  it('needs both teams to match', () => {
    expect(matchGame(board, { awayTeam: 'Cardinals', homeTeam: 'Dodgers' })).toBeUndefined();
  });
});

describe('pickSetlist', () => {
  const hit = (id: string, date: string, city: string, songs: number): SetlistHit => ({
    id, date, artist: 'A', venue: { name: `${city} Arena`, city }, songCount: songs,
    setlist: { source: 'setlistfm', sets: [], fetchedAt: '' },
  } as unknown as SetlistHit);
  it('prefers the same city, then a show with songs', () => {
    const hits = [hit('a', '2019-08-14', 'Paris', 20), hit('b', '2019-08-14', 'London', 0), hit('c', '2019-08-15', 'London', 18)];
    expect(pickSetlist(hits, { date: '2019-08-14' }, { name: 'O2', city: 'London' })?.id).toBe('b');
    expect(pickSetlist(hits, { date: '2019-08-14' })?.id).toBe('a');
    expect(pickSetlist(hits, { date: '2019-08-16' })).toBeUndefined();
  });
});
