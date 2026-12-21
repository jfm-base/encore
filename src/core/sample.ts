import type { AppData, LiveEvent, Venue } from './types';

/** Demo data for a first look. Performers are made up; venues are real places. */
const V: Venue[] = [
  { id: 's-msg', name: 'Madison Square Garden', city: 'New York', region: 'NY', country: 'United States', countryCode: 'US', lat: 40.7505, lng: -73.9934 },
  { id: 's-redrocks', name: 'Red Rocks Amphitheatre', city: 'Morrison', region: 'CO', country: 'United States', countryCode: 'US', lat: 39.6654, lng: -105.2057 },
  { id: 's-wrigley', name: 'Wrigley Field', city: 'Chicago', region: 'IL', country: 'United States', countryCode: 'US', lat: 41.9484, lng: -87.6553 },
  { id: 's-rah', name: 'Royal Albert Hall', city: 'London', country: 'United Kingdom', countryCode: 'GB', lat: 51.5009, lng: -0.1774 },
  { id: 's-wembley', name: 'Wembley Stadium', city: 'London', country: 'United Kingdom', countryCode: 'GB', lat: 51.556, lng: -0.2796 },
  { id: 's-festhalle', name: 'Festhalle', city: 'Frankfurt am Main', country: 'Germany', countryCode: 'DE', lat: 50.1123, lng: 8.6503 },
  { id: 's-dbpark', name: 'Deutsche Bank Park', city: 'Frankfurt am Main', country: 'Germany', countryCode: 'DE', lat: 50.0686, lng: 8.6455 },
  { id: 's-oper', name: 'Wiener Staatsoper', city: 'Vienna', country: 'Austria', countryCode: 'AT', lat: 48.2031, lng: 16.3691 },
  { id: 's-mcg', name: 'Melbourne Cricket Ground', city: 'Melbourne', region: 'VIC', country: 'Australia', countryCode: 'AU', lat: -37.82, lng: 144.9834 },
  { id: 's-soh', name: 'Sydney Opera House', city: 'Sydney', region: 'NSW', country: 'Australia', countryCode: 'AU', lat: -33.8568, lng: 151.2153 },
  { id: 's-cellar', name: 'Comedy Cellar', city: 'New York', region: 'NY', country: 'United States', countryCode: 'US', lat: 40.7302, lng: -73.9998 },
  { id: 's-worthy', name: 'Worthy Farm', city: 'Pilton', country: 'United Kingdom', countryCode: 'GB', lat: 51.1537, lng: -2.5848 },
];

const t = '2026-01-01T00:00:00.000Z';
const ev = (e: Partial<LiveEvent> & Pick<LiveEvent, 'id' | 'kind' | 'date'>): LiveEvent => ({
  title: '', performers: [], seat: {}, ticket: {}, companions: [], createdAt: t, updatedAt: t, ...e,
});

const E: LiveEvent[] = [
  ev({ id: 's1', kind: 'concert', date: '2019-08-14', venueId: 's-redrocks', performers: [{ name: 'The Midnight Lanterns', role: 'headliner' }, { name: 'Paper Coast', role: 'support' }], tour: 'Long Way Home Tour', seat: { ga: true }, ticket: { price: 89, currency: 'USD' }, companions: ['Sam'], rating: 5,
    setlist: { source: 'manual', artist: 'The Midnight Lanterns', fetchedAt: t, sets: [{ songs: [{ name: 'Intro', tape: true }, { name: 'Northern Lights' }, { name: 'Glasshouse' }, { name: 'Harbour Song' }, { name: 'Dancing in the Dark', cover: 'Bruce Springsteen' }, { name: 'Long Way Home' }] }, { encore: 1, songs: [{ name: 'Lanterns' }] }] } }),
  ev({ id: 's2', kind: 'sports', date: '2021-07-02', time: '13:20', venueId: 's-wrigley', league: 'mlb', homeTeam: 'Chicago Cubs', awayTeam: 'Milwaukee Brewers', rootingFor: 'home', seat: { section: '208', row: '4', seat: '11' }, ticket: { price: 64, currency: 'USD' }, companions: ['Sam', 'Alex'], rating: 4 }),
  ev({ id: 's3', kind: 'comedy', date: '2022-03-11', time: '21:30', venueId: 's-cellar', title: 'Late show', performers: [{ name: 'Dana Ruiz', role: 'headliner' }], ticket: { price: 25, currency: 'USD' }, rating: 4 }),
  ev({ id: 's4', kind: 'concert', date: '2022-09-23', venueId: 's-msg', performers: [{ name: 'Velvet Static', role: 'headliner' }], tour: 'Afterglow World Tour', seat: { section: '113', row: 'K', seat: '7', entrance: '7th Ave' }, ticket: { price: 145, currency: 'USD', source: 'Ticketmaster' }, companions: ['Alex'], rating: 5 }),
  ev({ id: 's5', kind: 'festival', date: '2023-06-21', endDate: '2023-06-25', venueId: 's-worthy', title: 'Summer festival', performers: [{ name: 'Velvet Static', role: 'headliner' }, { name: 'The Midnight Lanterns', role: 'headliner' }, { name: 'Ochre', role: 'support' }], seat: { ga: true }, ticket: { price: 340, currency: 'GBP' }, companions: ['Sam', 'Priya'], rating: 5 }),
  ev({ id: 's6', kind: 'classical', date: '2023-11-04', time: '19:30', venueId: 's-rah', title: 'Mahler Symphony No. 2', performers: [{ name: 'City Symphony Orchestra', role: 'headliner' }], seat: { section: 'Stalls K', row: '9', seat: '102' }, ticket: { price: 58, currency: 'GBP' }, rating: 5 }),
  ev({ id: 's7', kind: 'concert', date: '2024-07-06', venueId: 's-wembley', performers: [{ name: 'Velvet Static', role: 'headliner' }, { name: 'Ochre', role: 'support', rating: 4, setlist: { source: 'manual', artist: 'Ochre', fetchedAt: t, sets: [{ songs: [{ name: 'Paper Moons' }, { name: 'Lowland' }, { name: 'Harbour Song', cover: 'The Midnight Lanterns' }] }] } }], tour: 'Afterglow World Tour', seat: { section: '524', row: '22', seat: '310' }, ticket: { price: 120, currency: 'GBP' }, companions: ['Priya'], rating: 4 }),
  ev({ id: 's8', kind: 'theatre', date: '2025-01-18', time: '19:30', venueId: 's-soh', title: 'The Tempest', seat: { section: 'Stalls', row: 'F', seat: '14' }, ticket: { price: 110, currency: 'AUD' }, rating: 4 }),
  ev({ id: 's9', kind: 'sports', date: '2025-04-25', venueId: 's-mcg', league: 'afl', homeTeam: 'Collingwood', awayTeam: 'Essendon', title: 'Anzac Day', seat: { section: 'M14', row: 'R', seat: '22' }, ticket: { price: 65, currency: 'AUD' }, companions: ['Dad'], rating: 5 }),
  ev({ id: 's10', kind: 'classical', date: '2025-12-31', time: '19:00', venueId: 's-oper', title: 'Die Fledermaus', seat: { section: 'Parkett', row: '12', seat: '8' }, ticket: { price: 160, currency: 'EUR' }, rating: 5 }),
  ev({ id: 's11', kind: 'sports', date: '2026-03-14', time: '15:30', venueId: 's-dbpark', league: 'bundesliga', homeTeam: 'Eintracht Frankfurt', awayTeam: 'FC Bayern München', rootingFor: 'home', seat: { section: '40', row: '18', seat: '5' }, ticket: { price: 48, currency: 'EUR' }, rating: 4 }),
  ev({ id: 's12', kind: 'concert', date: '2026-10-09', venueId: 's-festhalle', performers: [{ name: 'The Midnight Lanterns', role: 'headliner' }], tour: 'Ten Years Tour', seat: { section: 'Innenraum', ga: true }, ticket: { price: 79, currency: 'EUR' }, rating: 5 }),
  ev({ id: 's13', kind: 'concert', date: '2027-05-22', venueId: 's-festhalle', performers: [{ name: 'Velvet Static', role: 'headliner' }], tour: 'Afterglow World Tour', seat: { section: 'Rang 1', row: '3', seat: '19' }, ticket: { price: 95, currency: 'EUR' } }),
];

export const sampleData = (): Omit<AppData, 'settings'> => ({ events: E, venues: V });
export const isSampleId = (id: string) => id.startsWith('s');
