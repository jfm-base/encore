import type { BoxScore, ISODate, Leader, ScoringPlay, TeamLine, TeamStat, Venue } from './types';

/**
 * ESPN's public (undocumented, keyless) site API. It can change without notice,
 * so everything here is read defensively and only a small, stable summary is stored.
 */
export const ESPN_API = 'https://site.api.espn.com/apis/site/v2/sports';

export interface League { id: string; sport: string; league: string; label: string; group: string; extra?: string }

export const LEAGUES: League[] = [
  { id: 'nfl', sport: 'football', league: 'nfl', label: 'NFL', group: 'American football' },
  { id: 'cfb', sport: 'football', league: 'college-football', label: 'College football', group: 'American football', extra: 'groups=80&limit=300' },
  { id: 'nba', sport: 'basketball', league: 'nba', label: 'NBA', group: 'Basketball' },
  { id: 'wnba', sport: 'basketball', league: 'wnba', label: 'WNBA', group: 'Basketball' },
  { id: 'mcbb', sport: 'basketball', league: 'mens-college-basketball', label: "Men's college basketball", group: 'Basketball', extra: 'groups=50&limit=400' },
  { id: 'wcbb', sport: 'basketball', league: 'womens-college-basketball', label: "Women's college basketball", group: 'Basketball', extra: 'groups=50&limit=400' },
  { id: 'mlb', sport: 'baseball', league: 'mlb', label: 'MLB', group: 'Baseball' },
  { id: 'nhl', sport: 'hockey', league: 'nhl', label: 'NHL', group: 'Hockey' },
  { id: 'mls', sport: 'soccer', league: 'usa.1', label: 'MLS', group: 'Soccer' },
  { id: 'epl', sport: 'soccer', league: 'eng.1', label: 'Premier League', group: 'Soccer' },
  { id: 'bundesliga', sport: 'soccer', league: 'ger.1', label: 'Bundesliga', group: 'Soccer' },
  { id: 'bundesliga2', sport: 'soccer', league: 'ger.2', label: '2. Bundesliga', group: 'Soccer' },
  { id: 'dfbpokal', sport: 'soccer', league: 'ger.dfb_pokal', label: 'DFB-Pokal', group: 'Soccer' },
  { id: 'laliga', sport: 'soccer', league: 'esp.1', label: 'LaLiga', group: 'Soccer' },
  { id: 'seriea', sport: 'soccer', league: 'ita.1', label: 'Serie A', group: 'Soccer' },
  { id: 'ligue1', sport: 'soccer', league: 'fra.1', label: 'Ligue 1', group: 'Soccer' },
  { id: 'ucl', sport: 'soccer', league: 'uefa.champions', label: 'Champions League', group: 'Soccer' },
  { id: 'uel', sport: 'soccer', league: 'uefa.europa', label: 'Europa League', group: 'Soccer' },
  { id: 'facup', sport: 'soccer', league: 'eng.fa', label: 'FA Cup', group: 'Soccer' },
  { id: 'aleague', sport: 'soccer', league: 'aus.1', label: 'A-League Men', group: 'Soccer' },
  { id: 'worldcup', sport: 'soccer', league: 'fifa.world', label: 'FIFA World Cup', group: 'Soccer' },
  { id: 'euro', sport: 'soccer', league: 'uefa.euro', label: 'UEFA Euro', group: 'Soccer' },
  { id: 'friendly', sport: 'soccer', league: 'fifa.friendly', label: 'International friendly', group: 'Soccer' },
  { id: 'afl', sport: 'australian-football', league: 'afl', label: 'AFL', group: 'Other' },
];
export const leagueById = (id: string | undefined) => LEAGUES.find((l) => l.id === id);

/** Motor racing series (results by Grand Prix, not two teams and a score). Not on ESPN here. */
export const SERIES = [{ id: 'f1', label: 'Formula 1', group: 'Motorsport' }] as const;
export const isRacing = (id: string | undefined) => SERIES.some((x) => x.id === id);
/** "NFL", "Formula 1"… for any league or series id. */
export const leagueLabel = (id: string | undefined) => (id ? SERIES.find((x) => x.id === id)?.label ?? leagueById(id)?.label ?? id : '');

export const scoreboardUrl = (l: League, date: ISODate) =>
  `${ESPN_API}/${l.sport}/${l.league}/scoreboard?dates=${date.replaceAll('-', '')}${l.extra ? `&${l.extra}` : ''}`;
export const summaryUrl = (l: League, eventId: string) => `${ESPN_API}/${l.sport}/${l.league}/summary?event=${encodeURIComponent(eventId)}`;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface Game {
  id: string;
  name: string;
  shortName: string;
  startsAt: string;
  status: string;
  home: { name: string; abbr?: string; logo?: string; score?: string; winner?: boolean };
  away: { name: string; abbr?: string; logo?: string; score?: string; winner?: boolean };
  venue?: Omit<Venue, 'id'>;
}

const logoOf = (t: Any): string | undefined => t?.logo ?? t?.logos?.[0]?.href;

const venueOf = (v: Any): Omit<Venue, 'id'> | undefined => {
  if (!v?.fullName) return undefined;
  const a = v.address ?? {};
  return { name: v.fullName, city: a.city ?? '', region: a.state, country: a.country };
};

export function parseScoreboard(raw: Any): Game[] {
  return (raw?.events ?? []).map((e: Any): Game | null => {
    const c = e?.competitions?.[0];
    const side = (h: 'home' | 'away') => {
      const x = (c?.competitors ?? []).find((k: Any) => k.homeAway === h);
      return { name: x?.team?.displayName ?? x?.team?.name ?? '?', abbr: x?.team?.abbreviation, logo: logoOf(x?.team), score: x?.score, winner: x?.winner };
    };
    if (!c) return null;
    return {
      id: String(e.id),
      name: e.name ?? '',
      shortName: e.shortName ?? '',
      startsAt: e.date ?? '',
      status: c.status?.type?.shortDetail ?? e.status?.type?.shortDetail ?? '',
      home: side('home'),
      away: side('away'),
      venue: venueOf(c.venue),
    };
  }).filter(Boolean) as Game[];
}

export function periodLabels(sport: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    switch (sport) {
      case 'baseball': return String(i + 1);
      case 'hockey': return i < 3 ? String(i + 1) : i === 3 ? 'OT' : 'SO';
      case 'soccer': return ['1H', '2H', 'ET1', 'ET2', 'PK'][i] ?? String(i + 1);
      default: return i < 4 ? `Q${i + 1}` : i === 4 ? 'OT' : `${i - 3}OT`;
    }
  });
}

/** Flatten ESPN team statistics, which are either flat or grouped (baseball). */
const flatStats = (list: Any[]): { key: string; label: string; value: string }[] => {
  const out: { key: string; label: string; value: string }[] = [];
  for (const s of list ?? []) {
    if (Array.isArray(s?.stats)) {
      for (const x of s.stats) if (x?.displayValue !== undefined) out.push({ key: `${s.name}.${x.name}`, label: `${x.label ?? x.shortDisplayName ?? x.name}`, value: String(x.displayValue) });
    } else if (s?.displayValue !== undefined) {
      out.push({ key: s.name ?? s.label, label: s.label ?? s.name, value: String(s.displayValue) });
    }
  }
  return out;
};

const MAX_STATS = 14;
const MAX_PLAYS = 40;

export function parseSummary(raw: Any, league: League, eventId: string, now = new Date().toISOString()): { box: BoxScore; venue?: Omit<Venue, 'id'>; startsAt?: string } {
  const comp = raw?.header?.competitions?.[0] ?? {};
  const competitors: Any[] = comp.competitors ?? [];
  const idSide = new Map<string, 'home' | 'away'>();
  const team = (h: 'home' | 'away'): TeamLine => {
    const x = competitors.find((k) => k.homeAway === h) ?? {};
    if (x.team?.id) idSide.set(String(x.team.id), h);
    const rec = Array.isArray(x.record) ? x.record.find((r: Any) => r.type === 'total')?.summary ?? x.record[0]?.summary : undefined;
    return {
      id: x.team?.id ? String(x.team.id) : undefined,
      name: x.team?.displayName ?? x.team?.name ?? '?',
      abbr: x.team?.abbreviation,
      logo: logoOf(x.team),
      color: x.team?.color ? `#${String(x.team.color).replace('#', '')}` : undefined,
      score: x.score !== undefined ? String(x.score) : undefined,
      periods: (x.linescores ?? []).map((l: Any) => String(l.displayValue ?? l.value ?? '')),
      winner: x.winner,
      record: rec,
      ...(typeof x.hits === 'number' ? { hits: x.hits } : {}),
      ...(typeof x.errors === 'number' ? { errors: x.errors } : {}),
    };
  };
  const home = team('home');
  const away = team('away');
  const sideOf = (id: Any): 'home' | 'away' | undefined => (id === undefined ? undefined : idSide.get(String(id)));

  // Team stats, matched by key, in the order ESPN gives them.
  const byTeam = new Map<'home' | 'away', Map<string, { label: string; value: string }>>();
  for (const t of raw?.boxscore?.teams ?? []) {
    const s = sideOf(t?.team?.id) ?? t?.homeAway;
    if (s !== 'home' && s !== 'away') continue;
    byTeam.set(s, new Map(flatStats(t.statistics).map((x) => [x.key, x])));
  }
  const stats: TeamStat[] = [];
  const hs = byTeam.get('home'), as = byTeam.get('away');
  if (hs && as) {
    for (const [k, v] of hs) {
      const a = as.get(k);
      if (a && stats.length < MAX_STATS) stats.push({ label: v.label, home: v.value, away: a.value });
    }
  }

  // Baseball hits/errors also come in the box score's batting/fielding groups.
  if (league.sport === 'baseball') {
    for (const [side, line] of [['home', home], ['away', away]] as const) {
      const m = byTeam.get(side);
      if (line.hits === undefined && m?.get('batting.hits')) line.hits = Number(m.get('batting.hits')!.value);
      if (line.errors === undefined && m?.get('fielding.errors')) line.errors = Number(m.get('fielding.errors')!.value);
    }
  }

  const scoring: ScoringPlay[] = [];
  const plays: Any[] = raw?.scoringPlays ?? [];
  if (plays.length) {
    for (const p of plays.slice(0, MAX_PLAYS)) {
      scoring.push({
        period: p.period?.number !== undefined ? periodLabels(league.sport, p.period.number)[p.period.number - 1] : undefined,
        clock: p.clock?.displayValue,
        text: String(p.text ?? p.type?.text ?? ''),
        team: sideOf(p.team?.id),
      });
    }
  } else {
    // Soccer: goals and red cards from the key events.
    for (const k of (raw?.keyEvents ?? []) as Any[]) {
      const type = String(k?.type?.text ?? '');
      if (!(k?.scoringPlay || /red card/i.test(type))) continue;
      if (scoring.length >= MAX_PLAYS) break;
      const who = (k.participants ?? []).map((p: Any) => p?.athlete?.displayName).filter(Boolean).join(', ');
      scoring.push({ clock: k.clock?.displayValue, text: k.text ?? (who ? `${type}: ${who}` : type), team: sideOf(k.team?.id) });
    }
  }

  const leaders: Leader[] = [];
  for (const t of (raw?.leaders ?? []) as Any[]) {
    const side = sideOf(t?.team?.id);
    if (!side) continue;
    for (const cat of (t.leaders ?? []).slice(0, 4)) {
      const top = cat?.leaders?.[0];
      if (top?.athlete?.displayName) leaders.push({ team: side, category: cat.displayName ?? cat.name ?? '', name: top.athlete.displayName, value: String(top.displayValue ?? '') });
    }
  }

  const n = Math.max(home.periods.length, away.periods.length);
  const link = (raw?.header?.links ?? []).find((l: Any) => (l.rel ?? []).includes('desktop'))?.href;
  const gi = raw?.gameInfo ?? {};
  const box: BoxScore = {
    source: 'espn',
    league: league.id,
    eventId,
    url: link,
    status: comp.status?.type?.detail ?? comp.status?.type?.shortDetail,
    home, away,
    periodLabels: periodLabels(league.sport, n),
    stats,
    scoring,
    leaders,
    ...(gi.attendance ? { attendance: Number(gi.attendance) } : {}),
    ...(raw?.article?.headline ? { headline: String(raw.article.headline) } : {}),
    fetchedAt: now,
  };
  return { box, venue: venueOf(gi.venue), startsAt: comp.date };
}

/** Result of the game for the side you were rooting for. */
export function outcome(box: BoxScore | undefined, side: 'home' | 'away' | undefined): 'W' | 'L' | 'D' | undefined {
  if (!box || !side) return undefined;
  const me = box[side], them = box[side === 'home' ? 'away' : 'home'];
  if (me.winner) return 'W';
  if (them.winner) return 'L';
  const a = Number(me.score), b = Number(them.score);
  if (me.score === undefined || them.score === undefined || isNaN(a) || isNaN(b)) return undefined;
  return a > b ? 'W' : a < b ? 'L' : 'D';
}
