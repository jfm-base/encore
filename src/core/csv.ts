import { outcome } from './espn';
import { songCount } from './setlist';
import { byDateAsc, eventTitle } from './stats';
import { KIND_LABEL, type AppData } from './types';

const cell = (v: unknown) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per event, for Numbers, Excel or Google Sheets. */
export function eventsCsv(d: AppData): string {
  const venues = new Map(d.venues.map((v) => [v.id, v]));
  const head = ['Date', 'End date', 'Time', 'Type', 'Event', 'Headliners', 'Support', 'Tour', 'League', 'Away', 'Home', 'Score', 'Result',
    'Venue', 'City', 'Country', 'Latitude', 'Longitude', 'GA', 'Section', 'Row', 'Seat', 'Entrance', 'Paid', 'Currency', 'Bought from',
    'Went with', 'Rating', 'Songs', 'Setlist', 'Notes'];
  const rows = [...d.events].sort(byDateAsc).map((e) => {
    const v = e.venueId ? venues.get(e.venueId) : undefined;
    const b = e.boxScore;
    return [
      e.date, e.endDate, e.time, KIND_LABEL[e.kind], eventTitle(e),
      e.performers.filter((p) => p.role === 'headliner').map((p) => p.name).join('; '),
      e.performers.filter((p) => p.role !== 'headliner').map((p) => p.name).join('; '),
      e.tour, e.league, e.awayTeam, e.homeTeam, b ? `${b.away.score ?? ''}-${b.home.score ?? ''}` : '', outcome(b, e.rootingFor),
      v?.name, v?.city, v?.country, v?.lat, v?.lng, e.seat.ga ? 'yes' : '', e.seat.section, e.seat.row, e.seat.seat, e.seat.entrance,
      e.ticket.price, e.ticket.price !== undefined ? e.ticket.currency : '', e.ticket.source,
      e.companions.join('; '), e.rating, e.setlist ? songCount(e.setlist) : '',
      e.setlist ? e.setlist.sets.flatMap((s) => s.songs.filter((x) => !x.tape).map((x) => x.name)).join(' / ') : '', e.notes,
    ].map(cell).join(',');
  });
  return [head.join(','), ...rows].join('\n') + '\n';
}
