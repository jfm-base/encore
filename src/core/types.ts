/** Dates are local calendar dates, YYYY-MM-DD. */
export type ISODate = string;

export const KINDS = ['concert', 'festival', 'sports', 'theatre', 'classical', 'comedy', 'other'] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_LABEL: Record<Kind, string> = {
  concert: 'Concert',
  festival: 'Festival',
  sports: 'Sports',
  theatre: 'Theatre & musicals',
  classical: 'Classical & opera',
  comedy: 'Comedy',
  other: 'Other',
};
export const KIND_SHORT: Record<Kind, string> = {
  concert: 'Concerts', festival: 'Festivals', sports: 'Sports', theatre: 'Theatre', classical: 'Classical', comedy: 'Comedy', other: 'Other',
};
/** Pin and accent colours, chosen to read on the dark map and on light cards. */
export const KIND_COLOR: Record<Kind, string> = {
  concert: '#ff4f8b',
  festival: '#b46cff',
  sports: '#2fd27a',
  theatre: '#ffb224',
  classical: '#4aa3ff',
  comedy: '#ff7a2f',
  other: '#9aa3ad',
};

export interface Venue {
  id: string;
  name: string;
  city: string;
  region?: string;
  country?: string;
  /** ISO 3166-1 alpha-2, for flags and country counts. */
  countryCode?: string;
  lat?: number;
  lng?: number;
  /** True when the coordinates are only the city's (e.g. from setlist.fm), not the building's. */
  approx?: boolean;
  setlistfmId?: string;
  /** Last change on any device, for sync (absent on venues from before sync). */
  updatedAt?: string;
}

export type PerformerRole = 'headliner' | 'support' | 'guest';
export interface Performer {
  name: string;
  role: PerformerRole;
  mbid?: string;
  /**
   * An opener's (or co-headliner's) own set. The main act's set, rating and
   * lookup stamp are the event's `setlist`, `rating` and `checked.setlist`.
   */
  setlist?: Setlist;
  rating?: number;
  /** When a bulk lookup last found no setlist for this act. */
  checked?: string;
  /** At a festival: the day you saw them. */
  day?: ISODate;
  /** Set time, HH:MM. */
  time?: string;
}

export interface Seat {
  ga?: boolean;
  section?: string;
  row?: string;
  seat?: string;
  /** Gate, entrance, level, box… */
  entrance?: string;
}

export interface Ticket {
  /** What you paid in total, fees included. */
  price?: number;
  currency?: string;
  source?: string;
  quantity?: number;
}

export interface SetlistSong {
  name: string;
  info?: string;
  /** Original artist when the song is a cover. */
  cover?: string;
  /** Guest performer. */
  with?: string;
  /** Played from tape (intro/outro music). */
  tape?: boolean;
}
export interface SetlistSet { name?: string; encore?: number; songs: SetlistSong[] }
export interface Setlist {
  source: 'setlist.fm' | 'manual';
  id?: string;
  url?: string;
  artist: string;
  tour?: string;
  sets: SetlistSet[];
  fetchedAt: string;
}

export interface TeamLine {
  id?: string;
  name: string;
  abbr?: string;
  logo?: string;
  color?: string;
  score?: string;
  /** Points per period (innings, quarters, halves…), as shown. */
  periods: string[];
  winner?: boolean;
  record?: string;
  /** Baseball. */
  hits?: number;
  errors?: number;
}
export interface TeamStat { label: string; home: string; away: string }
export interface ScoringPlay { period?: string; clock?: string; text: string; team?: 'home' | 'away' }
export interface Leader { team: 'home' | 'away'; category: string; name: string; value: string }
export interface BoxScore {
  source: 'espn' | 'manual';
  league: string;
  eventId?: string;
  url?: string;
  status?: string;
  home: TeamLine;
  away: TeamLine;
  periodLabels: string[];
  stats: TeamStat[];
  scoring: ScoringPlay[];
  leaders: Leader[];
  attendance?: number;
  headline?: string;
  fetchedAt: string;
}

/** One driver's line in a race, sprint or qualifying classification. */
export interface RaceLine {
  pos: number;
  /** "1", or "R" retired, "D" disqualified, "W" withdrawn, "N" not classified. */
  posText: string;
  driver: string;
  code?: string;
  number?: string;
  team: string;
  grid?: number;
  laps?: number;
  /** "Finished", "+1 Lap", "Retired", "Collision"… */
  status?: string;
  /** Race time for the winner, the gap for the rest; or the best qualifying lap. */
  time?: string;
  points?: number;
  fastestLap?: boolean;
}

/** A Formula 1 Grand Prix weekend's results (from Jolpica, the Ergast F1 API). */
export interface RaceResult {
  source: 'jolpica' | 'manual';
  series: 'f1';
  season: string;
  round: number;
  name: string;
  circuit: string;
  url?: string;
  /** Race day; the weekend starts up to three days earlier. */
  raceDate: ISODate;
  /** First day of the weekend (practice). */
  weekendStart?: ISODate;
  race: RaceLine[];
  sprint?: RaceLine[];
  qualifying?: RaceLine[];
  fetchedAt: string;
}

export interface LiveEvent {
  id: string;
  kind: Kind;
  /** For sports: "Away at Home" is filled in automatically if left blank. */
  title: string;
  date: ISODate;
  /** Last day, for multi-day festivals. */
  endDate?: ISODate;
  time?: string;
  /** Doors open, HH:MM. */
  doors?: string;
  venueId?: string;
  performers: Performer[];
  tour?: string;
  /** Sports */
  league?: string;
  homeTeam?: string;
  awayTeam?: string;
  rootingFor?: 'home' | 'away';
  seat: Seat;
  ticket: Ticket;
  companions: string[];
  /** 1–5 */
  rating?: number;
  notes?: string;
  setlist?: Setlist;
  boxScore?: BoxScore;
  /** When a bulk lookup last found nothing, so it isn't asked again every time. */
  /** When a lookup last found nothing; `lineup` is when the night's venue was searched for other acts. */
  checked?: { setlist?: string; boxScore?: string; lineup?: string; race?: string };
  /** Motor racing: the weekend's results, and the driver or team you were cheering for. */
  race?: RaceResult;
  favourite?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubBackupConfig {
  enabled: boolean;
  owner: string;
  repo: string;
  token: string;
  tokenExpiresAt?: string;
  defaultBranch?: string;
  lastBackupAt?: string;
  lastHash?: string;
  lastError?: string;
  /** Last time this device pulled and merged the backup. */
  lastSyncAt?: string;
  /** The last sync couldn't reach GitHub (no connection); changes wait on the device. */
  offline?: boolean;
}

export type MapStyle = 'minimal' | 'detailed';
export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  /** When a setting that travels between devices last changed, so sync keeps the newer ones. */
  sharedAt?: string;
  /** Device-only */
  githubBackup?: GitHubBackupConfig;
  backupPassphrase?: string;
  /** Appearance on this device; system follows the iPhone's setting. */
  theme?: Theme;
  /** Shared */
  /** Currency for new tickets and for totals. */
  currency?: string;
  mapStyle?: MapStyle;
  homeName?: string;
  /** Where you live: for distance travelled and for tour dates near you. */
  home?: HomePlace;
  /** Tour alerts: how far from home (and the cities you go to) a show can be, in km. */
  alertRadiusKm?: number;
  /** Check for tour dates by itself every few days (turned on after the first check works). */
  tourAlerts?: boolean;
  /** Artists you don't want tour alerts for (normalized names). */
  alertMuted?: string[];
  sample?: boolean;
}

export interface HomePlace { label: string; lat: number; lng: number; countryCode?: string }

export interface AppData {
  events: LiveEvent[];
  venues: Venue[];
  settings: Settings;
  /** Deleted event ids and when, so a delete reaches your other devices instead of being undone by them. */
  deleted?: Record<string, string>;
  /** Set when you restore or import a backup: that version replaces what's on every device. */
  syncEpoch?: string;
}

export const emptyData = (): AppData => ({ events: [], venues: [], settings: {} });

export const emptySeat = (): Seat => ({});
