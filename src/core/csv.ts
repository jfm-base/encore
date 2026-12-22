import { LEAGUES, leagueLabel, outcome } from './espn';
import { raceSummary } from './f1';
import { parseManualSetlist, songCount } from './setlist';
import { byDateAsc, eventTitle } from './stats';
import { KIND_LABEL, KINDS, type AppData, type BoxScore, type ISODate, type Kind, type LiveEvent, type Performer, type Venue } from './types';

/**
 * The spreadsheet format, used both ways: export writes these columns and import
 * reads them back (and is forgiving about names, order and missing columns, so a
 * list typed by hand or extracted from ticket emails works too).
 */
export const COLUMNS = [
  'Date', 'End date', 'Time', 'Type', 'Event', 'Headliners', 'Support', 'Tour',
  'League', 'Away', 'Home', 'Cheering for', 'Score', 'Result',
  'Venue', 'City', 'Region', 'Country', 'Latitude', 'Longitude',
  'GA', 'Section', 'Row', 'Seat', 'Entrance',
  'Paid', 'Currency', 'Tickets', 'Bought from', 'Went with', 'Rating', 'Songs', 'Setlist', 'Notes',
] as const;
type Col = (typeof COLUMNS)[number];

/** Other names a column may have in a hand-made or extracted sheet. */
const ALIASES: Record<string, Col> = {
  'date': 'Date', 'event date': 'Date', 'show date': 'Date', 'start date': 'Date', 'first day': 'Date',
  'end date': 'End date', 'last day': 'End date', 'end': 'End date',
  'time': 'Time', 'start time': 'Time', 'doors': 'Time',
  'type': 'Type', 'kind': 'Type', 'category': 'Type',
  'event': 'Event', 'event name': 'Event', 'title': 'Event', 'name': 'Event', 'show': 'Event', 'production': 'Event',
  'headliners': 'Headliners', 'headliner': 'Headliners', 'artist': 'Headliners', 'artists': 'Headliners', 'performer': 'Headliners', 'performers': 'Headliners', 'band': 'Headliners',
  'support': 'Support', 'support acts': 'Support', 'opener': 'Support', 'openers': 'Support', 'opening act': 'Support',
  'tour': 'Tour',
  'league': 'League', 'competition': 'League', 'sport': 'League',
  'away': 'Away', 'away team': 'Away', 'visitor': 'Away', 'visitors': 'Away',
  'home': 'Home', 'home team': 'Home',
  'cheering for': 'Cheering for', 'my team': 'Cheering for', 'rooting for': 'Cheering for', 'supporting': 'Cheering for',
  'score': 'Score', 'final score': 'Score', 'result': 'Result',
  'venue': 'Venue', 'venue name': 'Venue', 'location': 'Venue', 'stadium': 'Venue', 'arena': 'Venue',
  'city': 'City', 'town': 'City', 'region': 'Region', 'state': 'Region', 'country': 'Country',
  'latitude': 'Latitude', 'lat': 'Latitude', 'longitude': 'Longitude', 'lng': 'Longitude', 'lon': 'Longitude', 'long': 'Longitude',
  'ga': 'GA', 'general admission': 'GA',
  'section': 'Section', 'block': 'Section', 'area': 'Section', 'row': 'Row', 'seat': 'Seat', 'seats': 'Seat',
  'entrance': 'Entrance', 'gate': 'Entrance', 'level': 'Entrance',
  'paid': 'Paid', 'price': 'Paid', 'total': 'Paid', 'cost': 'Paid', 'amount': 'Paid', 'total paid': 'Paid',
  'currency': 'Currency', 'tickets': 'Tickets', 'quantity': 'Tickets', 'qty': 'Tickets', 'number of tickets': 'Tickets',
  'bought from': 'Bought from', 'source': 'Bought from', 'seller': 'Bought from', 'vendor': 'Bought from', 'ticket seller': 'Bought from',
  'went with': 'Went with', 'with': 'Went with', 'companions': 'Went with', 'friends': 'Went with',
  'rating': 'Rating', 'stars': 'Rating', 'songs': 'Songs', 'setlist': 'Setlist', 'notes': 'Notes', 'comments': 'Notes',
};

/* ---------------- Export ---------------- */

const cell = (v: unknown) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n;\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per event, for Numbers, Excel or Google Sheets, and for importing back. */
export function eventsCsv(d: AppData): string {
  const venues = new Map(d.venues.map((v) => [v.id, v]));
  const rows = [...d.events].sort(byDateAsc).map((e) => {
    const v = e.venueId ? venues.get(e.venueId) : undefined;
    const b = e.boxScore;
    const row: Record<Col, unknown> = {
      'Date': e.date, 'End date': e.endDate, 'Time': e.time, 'Type': KIND_LABEL[e.kind], 'Event': e.title || eventTitle(e),
      'Headliners': e.performers.filter((p) => p.role === 'headliner').map((p) => p.name).join('; '),
      'Support': e.performers.filter((p) => p.role !== 'headliner').map((p) => p.name).join('; '),
      'Tour': e.tour, 'League': leagueLabel(e.league), 'Away': e.awayTeam, 'Home': e.homeTeam,
      'Cheering for': e.favourite ?? (e.rootingFor === 'home' ? e.homeTeam : e.rootingFor === 'away' ? e.awayTeam : ''),
      'Score': b ? `${b.away.score ?? ''}-${b.home.score ?? ''}` : '', 'Result': e.race?.race.length ? raceSummary(e) : outcome(b, e.rootingFor),
      'Venue': v?.name, 'City': v?.city, 'Region': v?.region, 'Country': v?.country, 'Latitude': v?.lat, 'Longitude': v?.lng,
      'GA': e.seat.ga ? 'yes' : '', 'Section': e.seat.section, 'Row': e.seat.row, 'Seat': e.seat.seat, 'Entrance': e.seat.entrance,
      'Paid': e.ticket.price, 'Currency': e.ticket.price !== undefined ? e.ticket.currency : '', 'Tickets': e.ticket.quantity, 'Bought from': e.ticket.source,
      'Went with': e.companions.join('; '), 'Rating': e.rating, 'Songs': e.setlist ? songCount(e.setlist) : '',
      'Setlist': e.setlist ? e.setlist.sets.flatMap((s) => s.songs.filter((x) => !x.tape).map((x) => x.name)).join(' / ') : '', 'Notes': e.notes,
    };
    return COLUMNS.map((c) => cell(row[c])).join(',');
  });
  return [COLUMNS.join(','), ...rows].join('\n') + '\n';
}

/** A short example sheet to fill in. */
export function templateCsv(): string {
  const ex: Partial<Record<Col, string>>[] = [
    { 'Date': '2019-08-14', 'Type': 'Concert', 'Headliners': 'The Midnight Lanterns', 'Support': 'Paper Coast', 'Venue': 'Red Rocks Amphitheatre', 'City': 'Morrison', 'Country': 'United States', 'GA': 'yes', 'Paid': '89', 'Currency': 'USD', 'Bought from': 'Ticketmaster', 'Went with': 'Sam' },
    { 'Date': '2025-04-25', 'Type': 'Sports', 'League': 'AFL', 'Away': 'Essendon', 'Home': 'Collingwood', 'Cheering for': 'Collingwood', 'Venue': 'Melbourne Cricket Ground', 'City': 'Melbourne', 'Country': 'Australia', 'Section': 'M14', 'Row': 'R', 'Seat': '22', 'Paid': '65', 'Currency': 'AUD' },
    { 'Date': '2023-11-04', 'Time': '19:30', 'Type': 'Classical', 'Event': 'Mahler Symphony No. 2', 'Headliners': 'City Symphony Orchestra', 'Venue': 'Royal Albert Hall', 'City': 'London', 'Country': 'United Kingdom', 'Paid': '58', 'Currency': 'GBP' },
  ];
  return [COLUMNS.join(','), ...ex.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}

/* ---------------- Reading CSV ---------------- */

/** RFC 4180-style CSV with quotes; detects ; or tab separators; strips a BOM. */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const firstLine = t.slice(0, t.search(/\r?\n|$/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = count('\t') > count(',') && count('\t') >= count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"' && f === '') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number): ISODate | null => {
  if (y < 100) y += y < 70 ? 2000 : 1900;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/**
 * Dates as people and emails write them: 2019-08-14, 14.08.2019, 14 Aug 2019,
 * Aug 14, 2019, Wednesday 14 August 2019. Slashes are ambiguous: 14/08/2019 is read
 * day-first and 08/14/2019 month-first; when both work, `dayFirst` decides.
 */
export function parseDate(raw: string, dayFirst = true): { date: ISODate; ambiguous?: boolean } | null {
  const s = raw.trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) { const d = valid(+m[1], +m[2], +m[3]); return d ? { date: d } : null; }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})/);
  if (m) { const d = valid(+m[3], +m[2], +m[1]); return d ? { date: d } : null; }
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    if (a > 12) { const d = valid(y, b, a); return d ? { date: d } : null; }
    if (b > 12) { const d = valid(y, a, b); return d ? { date: d } : null; }
    const d = dayFirst ? valid(y, b, a) : valid(y, a, b);
    return d ? { date: d, ambiguous: a !== b } : null;
  }
  const month = (w: string) => MONTHS.findIndex((x) => w.startsWith(x)) + 1;
  m = s.match(/(\d{1,2}) ([a-z]{3,})\.? (\d{4})/);
  if (m && month(m[2])) { const d = valid(+m[3], month(m[2]), +m[1]); return d ? { date: d } : null; }
  m = s.match(/([a-z]{3,})\.? (\d{1,2}) (\d{4})/);
  if (m && month(m[1])) { const d = valid(+m[3], month(m[1]), +m[2]); return d ? { date: d } : null; }
  return null;
}

const parseTime = (raw: string): string | undefined => {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm|a|p)?/);
  if (!m) return undefined;
  let h = +m[1];
  const min = m[2] ? +m[2] : 0;
  if (m[3]?.startsWith('p') && h < 12) h += 12;
  if (m[3]?.startsWith('a') && h === 12) h = 0;
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : undefined;
};

const KIND_WORDS: [RegExp, Kind][] = [
  [/festival/, 'festival'], [/sport|game|match|football|soccer|basketball|baseball|hockey|rugby|cricket|tennis|afl|nfl|nba|mlb|nhl/, 'sports'],
  [/theat|musical|play|ballet|dance|broadway|west end/, 'theatre'], [/classical|opera|symphon|orchestra|philharm|recital/, 'classical'],
  [/comed|stand-?up/, 'comedy'], [/concert|gig|music|tour|live/, 'concert'],
];
export const parseKind = (raw: string): Kind | undefined => {
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  const exact = KINDS.find((k) => k === s || KIND_LABEL[k].toLowerCase() === s);
  return exact ?? KIND_WORDS.find(([re]) => re.test(s))?.[1] ?? 'other';
};

const parseLeague = (raw: string): string | undefined => {
  const s = raw.trim().toLowerCase();
  if (!s) return undefined;
  if (/^(f1|formula ?(1|one)|grand prix)$/.test(s)) return 'f1';
  return LEAGUES.find((l) => l.id === s || l.label.toLowerCase() === s || l.league === s)?.id ?? raw.trim();
};

const list = (raw: string) => raw.split(/\s*[;|]\s*|\s*\n\s*/).map((x) => x.trim()).filter(Boolean);
const num = (raw: string): number | undefined => {
  let t = raw.replace(/[^\d.,-]/g, '');
  if (!t) return undefined;
  if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.'); else t = t.replace(/,/g, '');
  const n = Number(t);
  return isNaN(n) ? undefined : n;
};
const CCY_SIGNS: [RegExp, string][] = [[/€/, 'EUR'], [/£/, 'GBP'], [/A\$|AU\$/, 'AUD'], [/C\$|CA\$/, 'CAD'], [/NZ\$/, 'NZD'], [/¥/, 'JPY'], [/\$/, 'USD']];

/* ---------------- Import ---------------- */

export type VenueDraft = Omit<Venue, 'id'>;
export interface ImportRow {
  line: number;
  event: Omit<LiveEvent, 'id' | 'createdAt' | 'updatedAt'>;
  venue?: VenueDraft;
  warnings: string[];
}
export interface ImportResult {
  rows: ImportRow[];
  errors: { line: number; message: string }[];
  unknownColumns: string[];
  ambiguousDates: number;
}

export class SheetError extends Error {}

export function readSheet(text: string, opts: { dayFirst?: boolean; currency?: string } = {}): ImportResult {
  const table = parseCsv(text);
  if (table.length < 2) throw new SheetError('The file has no rows to import. The first row should be column names, like Date, Headliners, Venue.');
  const head = table[0].map((h) => h.trim());
  const cols = head.map((h) => ALIASES[h.toLowerCase().replace(/[_*]/g, ' ').replace(/\s+/g, ' ').trim()] ?? (COLUMNS as readonly string[]).find((c) => c.toLowerCase() === h.toLowerCase()) as Col | undefined);
  if (!cols.includes('Date')) throw new SheetError('There is no Date column. Add one (e.g. 2019-08-14) and try again.');
  const unknownColumns = head.filter((h, i) => h && !cols[i]);
  const out: ImportResult = { rows: [], errors: [], unknownColumns, ambiguousDates: 0 };

  table.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (c: Col) => { const k = cols.indexOf(c); return k < 0 ? '' : (r[k] ?? '').trim(); };
    const warnings: string[] = [];
    const d = parseDate(get('Date'), opts.dayFirst ?? true);
    if (!d) { out.errors.push({ line, message: get('Date') ? `Can't read the date "${get('Date')}".` : 'No date.' }); return; }
    if (d.ambiguous) out.ambiguousDates++;
    const end = get('End date') ? parseDate(get('End date'), opts.dayFirst ?? true)?.date : undefined;

    const away = get('Away'), home = get('Home');
    let kind = parseKind(get('Type')) ?? (away || home || get('League') ? 'sports' : 'concert');
    if (kind !== 'sports' && away && home) kind = 'sports';
    const headliners = list(get('Headliners'));
    const support = list(get('Support'));
    const title = get('Event');
    const racing = parseLeague(get('League') ?? '') === 'f1';
    if (kind === 'sports' ? !(title || (away && home) || racing) : !(title || headliners.length)) {
      out.errors.push({ line, message: kind === 'sports' ? 'A game needs both teams, or an event name (a race needs League F1, or the Grand Prix name).' : 'Needs a performer (Headliners) or an event name.' });
      return;
    }
    const performers: Performer[] = kind === 'sports' ? [] : [
      ...headliners.map((name) => ({ name, role: 'headliner' as const })),
      ...support.map((name) => ({ name, role: 'support' as const })),
    ];

    const priceRaw = get('Paid');
    const price = num(priceRaw);
    if (priceRaw && price === undefined) warnings.push(`Couldn't read the price "${priceRaw}".`);
    const ccy = (get('Currency').toUpperCase().match(/[A-Z]{3}/)?.[0]) ?? CCY_SIGNS.find(([re]) => re.test(priceRaw))?.[1] ?? opts.currency;

    const cheer = get('Cheering for').toLowerCase();
    const rootingFor = !cheer ? undefined
      : cheer === 'home' || (home && cheer === home.toLowerCase()) ? 'home' as const
      : cheer === 'away' || (away && cheer === away.toLowerCase()) ? 'away' as const : undefined;
    if (cheer && !rootingFor && !racing) warnings.push(`"Cheering for" (${get('Cheering for')}) matches neither team.`);

    let boxScore: BoxScore | undefined;
    const sc = get('Score').match(/(\d+)\s*[-–:]\s*(\d+)/);
    if (kind === 'sports' && sc) {
      const [a, h] = [sc[1], sc[2]];
      boxScore = {
        source: 'manual', league: parseLeague(get('League')) ?? '', status: 'Final', periodLabels: [], stats: [], scoring: [], leaders: [], fetchedAt: new Date().toISOString(),
        away: { name: away || 'Away', score: a, periods: [], ...(+a !== +h ? { winner: +a > +h } : {}) },
        home: { name: home || 'Home', score: h, periods: [], ...(+a !== +h ? { winner: +h > +a } : {}) },
      };
    }

    const setlistText = get('Setlist');
    const setlist = kind !== 'sports' && setlistText
      ? parseManualSetlist(setlistText.includes('\n') ? setlistText : setlistText.split(/\s+\/\s+/).join('\n'), headliners[0] ?? title)
      : undefined;

    const lat = num(get('Latitude')), lng = num(get('Longitude'));
    const venueName = get('Venue');
    const venue: VenueDraft | undefined = venueName ? {
      name: venueName, city: get('City'),
      ...(get('Region') ? { region: get('Region') } : {}),
      ...(get('Country') ? { country: get('Country') } : {}),
      ...(lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : {}),
    } : undefined;

    const ga = /^(y|yes|true|1|ga|x)$/i.test(get('GA')) || /general admission|^ga$|standing/i.test(get('Section'));
    const rating = num(get('Rating'));
    const qty = num(get('Tickets'));
    const ev: ImportRow['event'] = {
      kind, title, date: d.date,
      ...(end && kind === 'festival' && end > d.date ? { endDate: end } : {}),
      ...(parseTime(get('Time')) ? { time: parseTime(get('Time')) } : {}),
      performers,
      ...(get('Tour') ? { tour: get('Tour') } : {}),
      ...(kind === 'sports' ? { league: parseLeague(get('League')), homeTeam: home || undefined, awayTeam: away || undefined, rootingFor } : {}),
      ...(kind === 'sports' && racing && get('Cheering for') ? { favourite: get('Cheering for') } : {}),
      seat: {
        ...(ga ? { ga: true } : {}),
        ...(get('Section') && !/^general admission$/i.test(get('Section')) ? { section: get('Section') } : {}),
        ...(get('Row') ? { row: get('Row') } : {}), ...(get('Seat') ? { seat: get('Seat') } : {}), ...(get('Entrance') ? { entrance: get('Entrance') } : {}),
      },
      ticket: { ...(price !== undefined ? { price } : {}), ...(ccy ? { currency: ccy } : {}), ...(qty ? { quantity: qty } : {}), ...(get('Bought from') ? { source: get('Bought from') } : {}) },
      companions: list(get('Went with')),
      ...(rating !== undefined && rating >= 1 && rating <= 5 ? { rating: Math.round(rating) } : {}),
      ...(get('Notes') ? { notes: get('Notes') } : {}),
      ...(setlist?.sets.length ? { setlist } : {}),
      ...(boxScore ? { boxScore } : {}),
    };
    out.rows.push({ line, event: ev, venue, warnings });
  });
  return out;
}

/* ---------------- Duplicates ---------------- */

const norm = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/^the /, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Same day and same headliner, teams or name: the same event. */
export function eventKey(e: Pick<LiveEvent, 'date' | 'kind' | 'title' | 'performers' | 'homeTeam' | 'awayTeam'>): string {
  const who = e.kind === 'sports' && e.homeTeam && e.awayTeam
    ? [norm(e.homeTeam), norm(e.awayTeam)].sort().join('|')
    : norm(e.performers.find((p) => p.role === 'headliner')?.name ?? e.performers[0]?.name ?? e.title);
  return `${e.date}|${who}`;
}

/**
 * What a sheet row adds to the event already in Encore: acts it doesn't list yet
 * (openers, say) and details left blank. Nothing already filled in is changed.
 * Undefined when the row adds nothing.
 */
export function mergeRow(cur: LiveEvent, row: Omit<LiveEvent, 'id' | 'createdAt' | 'updatedAt'>): Partial<LiveEvent> | undefined {
  const patch: Partial<LiveEvent> = {};
  const have = new Set(cur.performers.map((p) => norm(p.name)));
  const extra = row.performers.filter((p) => !have.has(norm(p.name)));
  if (extra.length) patch.performers = [...cur.performers, ...extra.map((p): Performer => ({ name: p.name, role: p.role === 'headliner' && cur.performers.some((x) => x.role === 'headliner') ? 'support' : p.role }))];
  const blank = (v: unknown) => v === undefined || v === null || v === '';
  for (const k of ['title', 'endDate', 'time', 'tour', 'league', 'homeTeam', 'awayTeam', 'rootingFor', 'favourite', 'notes', 'rating', 'setlist'] as const) {
    if (blank(cur[k]) && !blank(row[k])) (patch as Record<string, unknown>)[k] = row[k];
  }
  const fill = <T extends object>(a: T, b: T): T | undefined => {
    const add = Object.fromEntries(Object.entries(b).filter(([k, v]) => !blank(v) && blank((a as Record<string, unknown>)[k])));
    return Object.keys(add).length ? { ...a, ...add } : undefined;
  };
  const seat = fill(cur.seat, row.seat); if (seat) patch.seat = seat;
  // A price only counts with its currency, so take the ticket's money as a pair.
  const t = row.ticket, ct = cur.ticket;
  const ticket = fill(ct, blank(ct.price) ? t : { ...t, price: undefined, currency: undefined }); if (ticket) patch.ticket = ticket;
  const friends = row.companions.filter((c) => !cur.companions.some((x) => norm(x) === norm(c)));
  if (friends.length) patch.companions = [...cur.companions, ...friends];
  return Object.keys(patch).length ? patch : undefined;
}
