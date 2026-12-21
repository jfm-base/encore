import { describe, expect, it } from 'vitest';
import { leagueById, outcome, parseScoreboard, parseSummary, periodLabels, scoreboardUrl } from './espn';

const nba = leagueById('nba')!;
const mlb = leagueById('mlb')!;
const epl = leagueById('epl')!;

describe('ESPN', () => {
  it('builds URLs', () => {
    expect(scoreboardUrl(nba, '2025-01-05')).toBe('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=20250105');
    expect(scoreboardUrl(leagueById('mcbb')!, '2025-01-05')).toContain('&groups=50');
  });

  it('labels periods by sport', () => {
    expect(periodLabels('basketball', 5)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT']);
    expect(periodLabels('hockey', 4)).toEqual(['1', '2', '3', 'OT']);
    expect(periodLabels('soccer', 2)).toEqual(['1H', '2H']);
    expect(periodLabels('baseball', 9)[8]).toBe('9');
  });

  it('parses a scoreboard', () => {
    const games = parseScoreboard({ events: [{ id: '401', name: 'Boston Celtics at New York Knicks', shortName: 'BOS @ NY', date: '2025-01-05T00:30Z',
      competitions: [{ venue: { fullName: 'Madison Square Garden', address: { city: 'New York', state: 'NY' } }, status: { type: { shortDetail: 'Final' } },
        competitors: [
          { homeAway: 'home', score: '110', winner: true, team: { displayName: 'New York Knicks', abbreviation: 'NY', logo: 'ny.png' } },
          { homeAway: 'away', score: '104', winner: false, team: { displayName: 'Boston Celtics', abbreviation: 'BOS' } },
        ] }] }] });
    expect(games).toHaveLength(1);
    expect(games[0]).toMatchObject({ id: '401', status: 'Final', home: { name: 'New York Knicks', score: '110', winner: true }, away: { abbr: 'BOS' }, venue: { name: 'Madison Square Garden', city: 'New York', region: 'NY' } });
    expect(parseScoreboard(null)).toEqual([]);
  });

  it('parses a basketball summary', () => {
    const raw = {
      header: { links: [{ rel: ['summary', 'desktop', 'event'], href: 'https://www.espn.com/nba/game/_/gameId/401' }], competitions: [{ date: '2025-01-05T00:30Z', status: { type: { detail: 'Final/OT' } }, competitors: [
        { homeAway: 'home', score: '120', winner: true, record: [{ type: 'total', summary: '25-10' }], linescores: [{ displayValue: '30' }, { displayValue: '25' }, { displayValue: '28' }, { displayValue: '27' }, { displayValue: '10' }], team: { id: '18', displayName: 'New York Knicks', abbreviation: 'NY', color: '1d428a', logos: [{ href: 'ny.png' }] } },
        { homeAway: 'away', score: '115', winner: false, linescores: [{ displayValue: '28' }, { displayValue: '27' }, { displayValue: '30' }, { displayValue: '25' }, { displayValue: '5' }], team: { id: '2', displayName: 'Boston Celtics', abbreviation: 'BOS' } },
      ] }] },
      boxscore: { teams: [
        { team: { id: '2' }, statistics: [{ name: 'fieldGoalsMade-fieldGoalsAttempted', label: 'FG', displayValue: '40-90' }, { name: 'totalRebounds', label: 'Rebounds', displayValue: '44' }] },
        { team: { id: '18' }, statistics: [{ name: 'fieldGoalsMade-fieldGoalsAttempted', label: 'FG', displayValue: '45-88' }, { name: 'totalRebounds', label: 'Rebounds', displayValue: '50' }, { name: 'onlyHome', label: 'X', displayValue: '1' }] },
      ] },
      leaders: [{ team: { id: '18' }, leaders: [{ displayName: 'Points', leaders: [{ displayValue: '41', athlete: { displayName: 'Star Player' } }] }] }],
      gameInfo: { attendance: 19812, venue: { fullName: 'Madison Square Garden', address: { city: 'New York', state: 'NY' } } },
    };
    const { box, venue, startsAt } = parseSummary(raw, nba, '401', 'now');
    expect(box.status).toBe('Final/OT');
    expect(box.periodLabels).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'OT']);
    expect(box.home).toMatchObject({ name: 'New York Knicks', score: '120', winner: true, record: '25-10', color: '#1d428a', logo: 'ny.png', periods: ['30', '25', '28', '27', '10'] });
    expect(box.stats).toEqual([{ label: 'FG', home: '45-88', away: '40-90' }, { label: 'Rebounds', home: '50', away: '44' }]);
    expect(box.leaders).toEqual([{ team: 'home', category: 'Points', name: 'Star Player', value: '41' }]);
    expect(box.attendance).toBe(19812);
    expect(box.url).toBe('https://www.espn.com/nba/game/_/gameId/401');
    expect(venue?.name).toBe('Madison Square Garden');
    expect(startsAt).toBe('2025-01-05T00:30Z');
    expect(outcome(box, 'home')).toBe('W');
    expect(outcome(box, 'away')).toBe('L');
    expect(outcome(box, undefined)).toBeUndefined();
  });

  it('reads baseball hits and errors from the box score groups', () => {
    const raw = {
      header: { competitions: [{ competitors: [
        { homeAway: 'home', score: '3', winner: false, team: { id: '16', displayName: 'Chicago Cubs', abbreviation: 'CHC' }, linescores: Array.from({ length: 9 }, () => ({ displayValue: '0' })) },
        { homeAway: 'away', score: '5', winner: true, team: { id: '8', displayName: 'Milwaukee Brewers', abbreviation: 'MIL' }, linescores: Array.from({ length: 9 }, () => ({ displayValue: '0' })) },
      ] }] },
      boxscore: { teams: [
        { team: { id: '16' }, statistics: [{ name: 'batting', stats: [{ name: 'hits', displayValue: '7' }] }, { name: 'fielding', stats: [{ name: 'errors', displayValue: '1' }] }] },
        { team: { id: '8' }, statistics: [{ name: 'batting', stats: [{ name: 'hits', displayValue: '10' }] }, { name: 'fielding', stats: [{ name: 'errors', displayValue: '0' }] }] },
      ] },
      scoringPlays: [{ text: 'Homered to left', period: { number: 3 }, team: { id: '8' } }],
    };
    const { box } = parseSummary(raw, mlb, '1');
    expect(box.home.hits).toBe(7);
    expect(box.home.errors).toBe(1);
    expect(box.away.hits).toBe(10);
    expect(box.periodLabels).toHaveLength(9);
    expect(box.scoring).toEqual([{ period: '3', clock: undefined, text: 'Homered to left', team: 'away' }]);
  });

  it('takes soccer goals from key events, and calls a level score a draw', () => {
    const raw = {
      header: { competitions: [{ competitors: [
        { homeAway: 'home', score: '1', winner: false, team: { id: '1', displayName: 'Home FC' } },
        { homeAway: 'away', score: '1', winner: false, team: { id: '2', displayName: 'Away FC' } },
      ] }] },
      keyEvents: [
        { type: { text: 'Goal' }, scoringPlay: true, text: 'Goal! Home FC 1, Away FC 0.', clock: { displayValue: "12'" }, team: { id: '1' } },
        { type: { text: 'Yellow Card' }, text: 'Booked', clock: { displayValue: "30'" } },
        { type: { text: 'Red Card' }, clock: { displayValue: "80'" }, team: { id: '2' }, participants: [{ athlete: { displayName: 'Defender' } }] },
      ],
    };
    const { box } = parseSummary(raw, epl, '9');
    expect(box.scoring.map((s) => [s.clock, s.team])).toEqual([["12'", 'home'], ["80'", 'away']]);
    expect(box.scoring[1].text).toBe('Red Card: Defender');
    expect(outcome(box, 'home')).toBe('D');
  });

  it('survives an empty answer', () => {
    const { box } = parseSummary({}, nba, '0');
    expect(box.home.name).toBe('?');
    expect(box.stats).toEqual([]);
  });
});
