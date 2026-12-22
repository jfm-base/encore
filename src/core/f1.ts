import type { ISODate, RaceLine, RaceResult, Venue } from './types';

/**
 * Formula 1 results from Jolpica (api.jolpi.ca), the community-run successor to the
 * Ergast API: free, no key, and callable straight from the app (it allows any
 * website). Limits: 4 requests a second, 500 an hour.
 */
export const F1_API = 'https://api.jolpi.ca/ergast/f1';
export const F1_LEAGUE = 'f1';

export const seasonUrl = (year: string) => `${F1_API}/${year}/races.json?limit=40`;
export const resultsUrl = (year: string, round: number, what: 'results' | 'sprint' | 'qualifying') => `${F1_API}/${year}/${round}/${what}.json?limit=40`;

/* Raw shapes (only the parts used). */
interface RawSession { date?: string; time?: string }
interface RawDriver { givenName?: string; familyName?: string; code?: string; permanentNumber?: string }
interface RawLine {
  number?: string; position?: string; positionText?: string; points?: string; grid?: string; laps?: string; status?: string;
  Driver?: RawDriver; Constructor?: { name?: string }; Time?: { time?: string }; FastestLap?: { rank?: string };
  Q1?: string; Q2?: string; Q3?: string;
}
export interface RawRace {
  season: string; round: string; url?: string; raceName: string; date: string; time?: string;
  Circuit?: { circuitId?: string; circuitName?: string; Location?: { lat?: string; long?: string; locality?: string; country?: string } };
  FirstPractice?: RawSession; SecondPractice?: RawSession; ThirdPractice?: RawSession; Qualifying?: RawSession; Sprint?: RawSession; SprintQualifying?: RawSession;
  Results?: RawLine[]; SprintResults?: RawLine[]; QualifyingResults?: RawLine[];
}
export interface RawF1 { MRData?: { RaceTable?: { Races?: RawRace[] } } }

export const races = (raw: RawF1): RawRace[] => raw?.MRData?.RaceTable?.Races ?? [];

const addDays = (d: ISODate, n: number) => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The weekend's first day: the earliest session listed, else three days before the race. */
export const weekendStart = (r: RawRace): ISODate =>
  [r.FirstPractice, r.SecondPractice, r.ThirdPractice, r.Qualifying, r.SprintQualifying, r.Sprint]
    .map((s) => s?.date).filter((d): d is string => !!d).sort()[0] ?? addDays(r.date, -2);

/**
 * The Grand Prix whose weekend includes this date. Dates are UTC on the API, so a
 * night race can be listed a day later than it was locally: allow a day either side.
 */
export function raceOn(list: RawRace[], date: ISODate): RawRace | undefined {
  return list.find((r) => date >= addDays(weekendStart(r), -1) && date <= addDays(r.date, 1));
}

const num = (s?: string) => (s !== undefined && s !== '' && !Number.isNaN(Number(s)) ? Number(s) : undefined);

function line(l: RawLine, qualifying = false): RaceLine {
  const d = l.Driver ?? {};
  return {
    pos: num(l.position) ?? 99,
    posText: l.positionText ?? l.position ?? '',
    driver: [d.givenName, d.familyName].filter(Boolean).join(' ') || d.code || '?',
    ...(d.code ? { code: d.code } : {}),
    ...(l.number || d.permanentNumber ? { number: l.number ?? d.permanentNumber } : {}),
    team: l.Constructor?.name ?? '',
    ...(num(l.grid) !== undefined ? { grid: num(l.grid) } : {}),
    ...(num(l.laps) !== undefined ? { laps: num(l.laps) } : {}),
    ...(l.status ? { status: l.status } : {}),
    ...(qualifying ? ((l.Q3 || l.Q2 || l.Q1) ? { time: l.Q3 || l.Q2 || l.Q1 } : {}) : l.Time?.time ? { time: l.Time.time } : {}),
    ...(num(l.points) !== undefined ? { points: num(l.points) } : {}),
    ...(l.FastestLap?.rank === '1' ? { fastestLap: true } : {}),
  };
}

/** A weekend's results from the race, sprint and qualifying answers (the last two optional). */
export function parseRace(race: RawF1, sprint?: RawF1, quali?: RawF1): RaceResult | undefined {
  const r = races(race)[0];
  if (!r) return undefined;
  const s = sprint ? races(sprint)[0] : undefined;
  const q = quali ? races(quali)[0] : undefined;
  const sort = (a: RaceLine, b: RaceLine) => a.pos - b.pos;
  return {
    source: 'jolpica',
    series: 'f1',
    season: r.season,
    round: Number(r.round),
    name: r.raceName,
    circuit: r.Circuit?.circuitName ?? '',
    ...(r.url ? { url: r.url } : {}),
    raceDate: r.date,
    weekendStart: weekendStart(r),
    race: (r.Results ?? []).map((l) => line(l)).sort(sort),
    ...(s?.SprintResults?.length ? { sprint: s.SprintResults.map((l) => line(l)).sort(sort) } : {}),
    ...(q?.QualifyingResults?.length ? { qualifying: q.QualifyingResults.map((l) => line(l, true)).sort(sort) } : {}),
    fetchedAt: new Date().toISOString(),
  };
}

/** The circuit as a venue, with its position. */
export function circuitVenue(r: RawRace): Omit<Venue, 'id'> | undefined {
  const c = r.Circuit;
  if (!c?.circuitName) return undefined;
  const lat = num(c.Location?.lat), lng = num(c.Location?.long);
  const country = c.Location?.country;
  return {
    name: c.circuitName,
    city: c.Location?.locality ?? '',
    ...(country ? { country: COUNTRY_NAMES[country] ?? country, ...(COUNTRY_CODES[country] ? { countryCode: COUNTRY_CODES[country] } : {}) } : {}),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
  };
}

/** The API's country names (it uses "UK", "USA", "UAE") to ISO codes for flags and Passport. */
const COUNTRY_CODES: Record<string, string> = {
  Australia: 'AU', Austria: 'AT', Azerbaijan: 'AZ', Bahrain: 'BH', Belgium: 'BE', Brazil: 'BR', Canada: 'CA', China: 'CN',
  France: 'FR', Germany: 'DE', Hungary: 'HU', India: 'IN', Italy: 'IT', Japan: 'JP', Korea: 'KR', Malaysia: 'MY', Mexico: 'MX',
  Monaco: 'MC', Netherlands: 'NL', Portugal: 'PT', Qatar: 'QA', Russia: 'RU', 'Saudi Arabia': 'SA', Singapore: 'SG',
  Spain: 'ES', Sweden: 'SE', Switzerland: 'CH', Turkey: 'TR', UAE: 'AE', UK: 'GB', USA: 'US', 'United States': 'US', Argentina: 'AR',
  'South Africa': 'ZA', Vietnam: 'VN', Morocco: 'MA',
};
const COUNTRY_NAMES: Record<string, string> = { UK: 'United Kingdom', USA: 'United States', UAE: 'United Arab Emirates', Korea: 'South Korea' };

/** A driver or team you cheered for, matched loosely (surname, code or team). */
export function isFavourite(l: RaceLine, fav?: string): boolean {
  const f = (fav ?? '').trim().toLowerCase();
  if (!f) return false;
  const surname = l.driver.split(' ').slice(-1)[0]?.toLowerCase();
  return l.driver.toLowerCase() === f || l.code?.toLowerCase() === f || surname === f || l.team.toLowerCase() === f
    || (f.length > 3 && (l.driver.toLowerCase().includes(f) || l.team.toLowerCase().includes(f)));
}

/** Your driver's (or team's best) finish, else the winner: "Hamilton P3", "Won by VER". */
export function raceSummary(e: { race?: RaceResult; favourite?: string }): string {
  const r = e.race?.race ?? [];
  if (!r.length) return '';
  const mine = r.find((l) => isFavourite(l, e.favourite));
  if (mine) return `${mine.code ?? mine.driver.split(' ').slice(-1)[0]} ${/^\d+$/.test(mine.posText) ? `P${mine.posText}` : mine.status ?? 'DNF'}`;
  const w = r[0];
  return `Won by ${w.code ?? w.driver}`;
}
