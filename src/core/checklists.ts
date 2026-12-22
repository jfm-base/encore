import { isRacing, leagueById } from './espn';
import { km } from './geocode';
import { nameScore } from './match';
import type { ISODate, LiveEvent, Venue } from './types';

/** One ground on a checklist: who plays there, and where it is. */
export interface Ground { name: string; teams: string[]; city: string; lat: number; lng: number; aka?: string[] }
/** The sport a list is for: only seeing it played there ticks a ground. */
export type ListSport = 'baseball' | 'football' | 'basketball' | 'hockey' | 'soccer' | 'racing';
export interface Checklist { id: string; title: string; short: string; note?: string; sport: ListSport; grounds: Ground[] }

/** The sport of an event, when its league says (undefined for a sports event with no known league). */
export const sportOf = (e: LiveEvent): string | undefined => (isRacing(e.league) ? 'racing' : leagueById(e.league)?.sport);

/**
 * Counts toward a list: a sports event of that sport. A sports event with no
 * league set counts too (it was most likely the home sport); concerts and other
 * kinds never do.
 */
export const countsFor = (e: LiveEvent, sport: ListSport) => {
  if (e.kind !== 'sports') return false;
  const s = sportOf(e);
  return s === undefined || s === sport;
};

const g = (name: string, teams: string | string[], city: string, lat: number, lng: number, aka?: string[]): Ground =>
  ({ name, teams: Array.isArray(teams) ? teams : [teams], city, lat, lng, ...(aka ? { aka } : {}) });

export const MLB: Ground[] = [
  g('Chase Field', 'Arizona Diamondbacks', 'Phoenix', 33.4455, -112.0667, ['Bank One Ballpark']),
  g('Truist Park', 'Atlanta Braves', 'Atlanta', 33.8908, -84.4678, ['SunTrust Park']),
  g('Oriole Park at Camden Yards', 'Baltimore Orioles', 'Baltimore', 39.2839, -76.6217, ['Camden Yards']),
  g('Fenway Park', 'Boston Red Sox', 'Boston', 42.3467, -71.0972),
  g('Wrigley Field', 'Chicago Cubs', 'Chicago', 41.9484, -87.6553),
  g('Rate Field', 'Chicago White Sox', 'Chicago', 41.8299, -87.6338, ['Guaranteed Rate Field', 'U.S. Cellular Field']),
  g('Great American Ball Park', 'Cincinnati Reds', 'Cincinnati', 39.0974, -84.5066),
  g('Progressive Field', 'Cleveland Guardians', 'Cleveland', 41.4962, -81.6852, ['Jacobs Field']),
  g('Coors Field', 'Colorado Rockies', 'Denver', 39.7559, -104.9942),
  g('Comerica Park', 'Detroit Tigers', 'Detroit', 42.3390, -83.0485),
  g('Daikin Park', 'Houston Astros', 'Houston', 29.7573, -95.3555, ['Minute Maid Park']),
  g('Kauffman Stadium', 'Kansas City Royals', 'Kansas City', 39.0517, -94.4803),
  g('Angel Stadium', 'Los Angeles Angels', 'Anaheim', 33.8003, -117.8827),
  g('Dodger Stadium', 'Los Angeles Dodgers', 'Los Angeles', 34.0739, -118.2400),
  g('loanDepot park', 'Miami Marlins', 'Miami', 25.7781, -80.2197, ['Marlins Park']),
  g('American Family Field', 'Milwaukee Brewers', 'Milwaukee', 43.0280, -87.9712, ['Miller Park']),
  g('Target Field', 'Minnesota Twins', 'Minneapolis', 44.9817, -93.2776),
  g('Citi Field', 'New York Mets', 'New York', 40.7571, -73.8458),
  g('Yankee Stadium', 'New York Yankees', 'New York', 40.8296, -73.9262),
  g('Sutter Health Park', 'Athletics', 'West Sacramento', 38.5803, -121.5136),
  g('Citizens Bank Park', 'Philadelphia Phillies', 'Philadelphia', 39.9061, -75.1665),
  g('PNC Park', 'Pittsburgh Pirates', 'Pittsburgh', 40.4469, -80.0057),
  g('Petco Park', 'San Diego Padres', 'San Diego', 32.7073, -117.1566),
  g('Oracle Park', 'San Francisco Giants', 'San Francisco', 37.7786, -122.3893, ['AT&T Park']),
  g('T-Mobile Park', 'Seattle Mariners', 'Seattle', 47.5914, -122.3325, ['Safeco Field']),
  g('Busch Stadium', 'St. Louis Cardinals', 'St. Louis', 38.6226, -90.1928),
  g('Tropicana Field', 'Tampa Bay Rays', 'St. Petersburg', 27.7682, -82.6534),
  g('Globe Life Field', 'Texas Rangers', 'Arlington', 32.7473, -97.0847),
  g('Rogers Centre', 'Toronto Blue Jays', 'Toronto', 43.6414, -79.3894, ['SkyDome']),
  g('Nationals Park', 'Washington Nationals', 'Washington', 38.8730, -77.0074),
];

export const NFL: Ground[] = [
  g('State Farm Stadium', 'Arizona Cardinals', 'Glendale', 33.5276, -112.2626, ['University of Phoenix Stadium']),
  g('Mercedes-Benz Stadium', 'Atlanta Falcons', 'Atlanta', 33.7554, -84.4008),
  g('M&T Bank Stadium', 'Baltimore Ravens', 'Baltimore', 39.2780, -76.6227),
  g('Highmark Stadium', 'Buffalo Bills', 'Orchard Park', 42.7738, -78.7870, ['Ralph Wilson Stadium', 'New Era Field']),
  g('Bank of America Stadium', 'Carolina Panthers', 'Charlotte', 35.2258, -80.8528),
  g('Soldier Field', 'Chicago Bears', 'Chicago', 41.8623, -87.6167),
  g('Paycor Stadium', 'Cincinnati Bengals', 'Cincinnati', 39.0954, -84.5160, ['Paul Brown Stadium']),
  g('Huntington Bank Field', 'Cleveland Browns', 'Cleveland', 41.5061, -81.6995, ['FirstEnergy Stadium', 'Cleveland Browns Stadium']),
  g('AT&T Stadium', 'Dallas Cowboys', 'Arlington', 32.7480, -97.0928),
  g('Empower Field at Mile High', 'Denver Broncos', 'Denver', 39.7439, -105.0201, ['Sports Authority Field at Mile High', 'Mile High']),
  g('Ford Field', 'Detroit Lions', 'Detroit', 42.3400, -83.0456),
  g('Lambeau Field', 'Green Bay Packers', 'Green Bay', 44.5013, -88.0622),
  g('NRG Stadium', 'Houston Texans', 'Houston', 29.6847, -95.4107),
  g('Lucas Oil Stadium', 'Indianapolis Colts', 'Indianapolis', 39.7601, -86.1639),
  g('EverBank Stadium', 'Jacksonville Jaguars', 'Jacksonville', 30.3239, -81.6373, ['TIAA Bank Field']),
  g('GEHA Field at Arrowhead Stadium', 'Kansas City Chiefs', 'Kansas City', 39.0489, -94.4839, ['Arrowhead Stadium']),
  g('Allegiant Stadium', 'Las Vegas Raiders', 'Las Vegas', 36.0909, -115.1833),
  g('SoFi Stadium', ['Los Angeles Rams', 'Los Angeles Chargers'], 'Inglewood', 33.9535, -118.3392),
  g('Hard Rock Stadium', 'Miami Dolphins', 'Miami Gardens', 25.9580, -80.2389),
  g('U.S. Bank Stadium', 'Minnesota Vikings', 'Minneapolis', 44.9738, -93.2575),
  g('Gillette Stadium', 'New England Patriots', 'Foxborough', 42.0909, -71.2643),
  g('Caesars Superdome', 'New Orleans Saints', 'New Orleans', 29.9511, -90.0812, ['Mercedes-Benz Superdome', 'Superdome']),
  g('MetLife Stadium', ['New York Giants', 'New York Jets'], 'East Rutherford', 40.8135, -74.0745),
  g('Lincoln Financial Field', 'Philadelphia Eagles', 'Philadelphia', 39.9008, -75.1675),
  g('Acrisure Stadium', 'Pittsburgh Steelers', 'Pittsburgh', 40.4468, -80.0158, ['Heinz Field']),
  g("Levi's Stadium", 'San Francisco 49ers', 'Santa Clara', 37.4030, -121.9700),
  g('Lumen Field', 'Seattle Seahawks', 'Seattle', 47.5952, -122.3316, ['CenturyLink Field']),
  g('Raymond James Stadium', 'Tampa Bay Buccaneers', 'Tampa', 27.9759, -82.5033),
  g('Nissan Stadium', 'Tennessee Titans', 'Nashville', 36.1665, -86.7713),
  g('Northwest Stadium', 'Washington Commanders', 'Landover', 38.9077, -76.8645, ['FedExField', 'FedEx Field']),
];

export const NBA: Ground[] = [
  g('State Farm Arena', 'Atlanta Hawks', 'Atlanta', 33.7573, -84.3963, ['Philips Arena']),
  g('TD Garden', 'Boston Celtics', 'Boston', 42.3662, -71.0621),
  g('Barclays Center', 'Brooklyn Nets', 'Brooklyn', 40.6826, -73.9754),
  g('Spectrum Center', 'Charlotte Hornets', 'Charlotte', 35.2251, -80.8392),
  g('United Center', 'Chicago Bulls', 'Chicago', 41.8807, -87.6742),
  g('Rocket Arena', 'Cleveland Cavaliers', 'Cleveland', 41.4965, -81.6882, ['Rocket Mortgage FieldHouse', 'Quicken Loans Arena']),
  g('American Airlines Center', 'Dallas Mavericks', 'Dallas', 32.7905, -96.8103),
  g('Ball Arena', 'Denver Nuggets', 'Denver', 39.7487, -105.0077, ['Pepsi Center']),
  g('Little Caesars Arena', 'Detroit Pistons', 'Detroit', 42.3411, -83.0553),
  g('Chase Center', 'Golden State Warriors', 'San Francisco', 37.7680, -122.3877),
  g('Toyota Center', 'Houston Rockets', 'Houston', 29.7508, -95.3621),
  g('Gainbridge Fieldhouse', 'Indiana Pacers', 'Indianapolis', 39.7640, -86.1555, ['Bankers Life Fieldhouse']),
  g('Intuit Dome', 'LA Clippers', 'Inglewood', 33.9450, -118.3410),
  g('Crypto.com Arena', 'Los Angeles Lakers', 'Los Angeles', 34.0430, -118.2673, ['Staples Center']),
  g('FedExForum', 'Memphis Grizzlies', 'Memphis', 35.1382, -90.0506),
  g('Kaseya Center', 'Miami Heat', 'Miami', 25.7814, -80.1870, ['FTX Arena', 'American Airlines Arena']),
  g('Fiserv Forum', 'Milwaukee Bucks', 'Milwaukee', 43.0451, -87.9172),
  g('Target Center', 'Minnesota Timberwolves', 'Minneapolis', 44.9795, -93.2761),
  g('Smoothie King Center', 'New Orleans Pelicans', 'New Orleans', 29.9490, -90.0821),
  g('Madison Square Garden', 'New York Knicks', 'New York', 40.7505, -73.9934, ['MSG']),
  g('Paycom Center', 'Oklahoma City Thunder', 'Oklahoma City', 35.4634, -97.5151, ['Chesapeake Energy Arena']),
  g('Kia Center', 'Orlando Magic', 'Orlando', 28.5392, -81.3839, ['Amway Center']),
  g('Xfinity Mobile Arena', 'Philadelphia 76ers', 'Philadelphia', 39.9012, -75.1720, ['Wells Fargo Center']),
  g('Mortgage Matchup Center', 'Phoenix Suns', 'Phoenix', 33.4457, -112.0712, ['Footprint Center', 'Talking Stick Resort Arena']),
  g('Moda Center', 'Portland Trail Blazers', 'Portland', 45.5316, -122.6668),
  g('Golden 1 Center', 'Sacramento Kings', 'Sacramento', 38.5802, -121.4997),
  g('Frost Bank Center', 'San Antonio Spurs', 'San Antonio', 29.4270, -98.4375, ['AT&T Center']),
  g('Scotiabank Arena', 'Toronto Raptors', 'Toronto', 43.6435, -79.3791, ['Air Canada Centre']),
  g('Delta Center', 'Utah Jazz', 'Salt Lake City', 40.7683, -111.9011, ['Vivint Arena']),
  g('Capital One Arena', 'Washington Wizards', 'Washington', 38.8981, -77.0209, ['Verizon Center']),
];

export const NHL: Ground[] = [
  g('Honda Center', 'Anaheim Ducks', 'Anaheim', 33.8078, -117.8765),
  g('TD Garden', 'Boston Bruins', 'Boston', 42.3662, -71.0621),
  g('KeyBank Center', 'Buffalo Sabres', 'Buffalo', 42.8750, -78.8764),
  g('Scotiabank Saddledome', 'Calgary Flames', 'Calgary', 51.0374, -114.0519, ['Saddledome']),
  g('Lenovo Center', 'Carolina Hurricanes', 'Raleigh', 35.8033, -78.7219, ['PNC Arena']),
  g('United Center', 'Chicago Blackhawks', 'Chicago', 41.8807, -87.6742),
  g('Ball Arena', 'Colorado Avalanche', 'Denver', 39.7487, -105.0077, ['Pepsi Center']),
  g('Nationwide Arena', 'Columbus Blue Jackets', 'Columbus', 39.9693, -83.0061),
  g('American Airlines Center', 'Dallas Stars', 'Dallas', 32.7905, -96.8103),
  g('Little Caesars Arena', 'Detroit Red Wings', 'Detroit', 42.3411, -83.0553),
  g('Rogers Place', 'Edmonton Oilers', 'Edmonton', 53.5469, -113.4979),
  g('Amerant Bank Arena', 'Florida Panthers', 'Sunrise', 26.1584, -80.3256, ['FLA Live Arena', 'BB&T Center']),
  g('Crypto.com Arena', 'Los Angeles Kings', 'Los Angeles', 34.0430, -118.2673, ['Staples Center']),
  g('Grand Casino Arena', 'Minnesota Wild', 'St. Paul', 44.9448, -93.1010, ['Xcel Energy Center']),
  g('Bell Centre', 'Montréal Canadiens', 'Montreal', 45.4961, -73.5693, ['Centre Bell']),
  g('Bridgestone Arena', 'Nashville Predators', 'Nashville', 36.1592, -86.7785),
  g('Prudential Center', 'New Jersey Devils', 'Newark', 40.7334, -74.1711),
  g('UBS Arena', 'New York Islanders', 'Elmont', 40.7117, -73.7256),
  g('Madison Square Garden', 'New York Rangers', 'New York', 40.7505, -73.9934, ['MSG']),
  g('Canadian Tire Centre', 'Ottawa Senators', 'Ottawa', 45.2969, -75.9272),
  g('Xfinity Mobile Arena', 'Philadelphia Flyers', 'Philadelphia', 39.9012, -75.1720, ['Wells Fargo Center']),
  g('PPG Paints Arena', 'Pittsburgh Penguins', 'Pittsburgh', 40.4394, -79.9892),
  g('SAP Center', 'San Jose Sharks', 'San Jose', 37.3327, -121.9010),
  g('Climate Pledge Arena', 'Seattle Kraken', 'Seattle', 47.6221, -122.3540, ['KeyArena']),
  g('Enterprise Center', 'St. Louis Blues', 'St. Louis', 38.6268, -90.2026),
  g('Benchmark International Arena', 'Tampa Bay Lightning', 'Tampa', 27.9427, -82.4519, ['Amalie Arena']),
  g('Scotiabank Arena', 'Toronto Maple Leafs', 'Toronto', 43.6435, -79.3791, ['Air Canada Centre']),
  g('Delta Center', 'Utah Mammoth', 'Salt Lake City', 40.7683, -111.9011, ['Vivint Arena']),
  g('Rogers Arena', 'Vancouver Canucks', 'Vancouver', 49.2778, -123.1088),
  g('T-Mobile Arena', 'Vegas Golden Knights', 'Las Vegas', 36.1029, -115.1784),
  g('Capital One Arena', 'Washington Capitals', 'Washington', 38.8981, -77.0209),
  g('Canada Life Centre', 'Winnipeg Jets', 'Winnipeg', 49.8928, -97.1436, ['Bell MTS Place']),
];

export const EPL: Ground[] = [
  g('Emirates Stadium', 'Arsenal', 'London', 51.5549, -0.1084),
  g('Villa Park', 'Aston Villa', 'Birmingham', 52.5092, -1.8848),
  g('Vitality Stadium', 'Bournemouth', 'Bournemouth', 50.7352, -1.8384, ['Dean Court']),
  g('Gtech Community Stadium', 'Brentford', 'London', 51.4908, -0.2886, ['Brentford Community Stadium']),
  g('American Express Stadium', 'Brighton & Hove Albion', 'Falmer', 50.8616, -0.0837, ['Amex Stadium', 'Falmer Stadium']),
  g('Turf Moor', 'Burnley', 'Burnley', 53.7890, -2.2302),
  g('Stamford Bridge', 'Chelsea', 'London', 51.4817, -0.1910),
  g('Selhurst Park', 'Crystal Palace', 'London', 51.3983, -0.0855),
  g('Hill Dickinson Stadium', 'Everton', 'Liverpool', 53.4250, -3.0044, ['Everton Stadium', 'Bramley-Moore Dock']),
  g('Craven Cottage', 'Fulham', 'London', 51.4749, -0.2217),
  g('Elland Road', 'Leeds United', 'Leeds', 53.7778, -1.5721),
  g('Anfield', 'Liverpool', 'Liverpool', 53.4308, -2.9608),
  g('Etihad Stadium', 'Manchester City', 'Manchester', 53.4831, -2.2004, ['City of Manchester Stadium']),
  g('Old Trafford', 'Manchester United', 'Manchester', 53.4631, -2.2913),
  g("St James' Park", 'Newcastle United', 'Newcastle', 54.9756, -1.6217),
  g('City Ground', 'Nottingham Forest', 'Nottingham', 52.9400, -1.1328),
  g('Stadium of Light', 'Sunderland', 'Sunderland', 54.9146, -1.3884),
  g('Tottenham Hotspur Stadium', 'Tottenham Hotspur', 'London', 51.6044, -0.0664),
  g('London Stadium', 'West Ham United', 'London', 51.5387, -0.0166, ['Olympic Stadium']),
  g('Molineux', 'Wolverhampton Wanderers', 'Wolverhampton', 52.5902, -2.1304, ['Molineux Stadium']),
];

export const CHECKLISTS: Checklist[] = [
  { id: 'mlb', title: 'MLB ballparks', short: 'MLB', sport: 'baseball', grounds: MLB },
  { id: 'nfl', title: 'NFL stadiums', short: 'NFL', sport: 'football', grounds: NFL },
  { id: 'nba', title: 'NBA arenas', short: 'NBA', sport: 'basketball', grounds: NBA },
  { id: 'nhl', title: 'NHL arenas', short: 'NHL', sport: 'hockey', grounds: NHL },
  { id: 'epl', title: 'Premier League grounds', short: 'Premier League', sport: 'soccer', note: 'The 2025–26 clubs.', grounds: EPL },
];

/** How near (km) a placed venue must be to count as the ground; circuits are big. */
const NEAR_KM = 0.6;

/** Does this venue of yours look like the ground: the name (or an old name), or right next to it. */
export function isGround(v: Venue, gr: Ground, nearKm = NEAR_KM): boolean {
  if ([gr.name, ...(gr.aka ?? [])].some((n) => nameScore(v.name, n) >= 0.9)) return true;
  return !v.approx && v.lat !== undefined && v.lng !== undefined && km({ lat: v.lat, lng: v.lng }, gr) <= nearKm;
}

export interface Tick { ground: Ground; visits: LiveEvent[]; first?: ISODate; venueId?: string }

/** Which grounds you've seen the list's sport at, first visit first. */
export function tick(list: Ground[], events: LiveEvent[], venues: Venue[], now: ISODate, sport: ListSport, nearKm = NEAR_KM): Tick[] {
  const past = events.filter((e) => e.date <= now && e.venueId && countsFor(e, sport));
  return list.map((gr) => {
    const vs = venues.filter((v) => isGround(v, gr, nearKm));
    const ids = new Set(vs.map((v) => v.id));
    const visits = past.filter((e) => ids.has(e.venueId!)).sort((a, b) => a.date.localeCompare(b.date));
    return { ground: gr, visits, ...(visits[0] ? { first: visits[0].date, venueId: visits[0].venueId } : {}) };
  });
}
