import { useMemo, useState } from 'react';
import { daysBetween, formatLongDate, today } from '../core/dates';
import { flag, plural } from '../core/format';
import { byDateAsc, byDateDesc, computeStats, eventTitle, pins } from '../core/stats';
import { KIND_COLOR, KIND_LABEL, type Kind } from '../core/types';
import { useStore } from '../state/store';
import { KindChips, Sheet } from './common';
import { EventRow, subtitle } from './EventRow';
import { Icon } from './icons';
import { WorldMap } from './WorldMap';

export function MapScreen({ onAdd }: { onAdd: () => void }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const settings = useStore((s) => s.settings);
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const now = today();
  const filter = useMemo(() => (kind === 'all' ? undefined : (e: { kind: Kind }) => e.kind === kind), [kind]);
  const data = useMemo(() => ({ events, venues, settings }), [events, venues, settings]);
  const mapPins = useMemo(() => pins(data, filter), [data, filter]);
  const stats = useMemo(() => computeStats(data, now, filter), [data, now, filter]);
  const allCounts = useMemo(() => computeStats(data, now).byKind, [data, now]);
  const upcoming = events.filter((e) => e.date >= now).sort(byDateAsc);
  const recent = events.filter((e) => e.date < now && (!filter || filter(e))).sort(byDateDesc).slice(0, 6);
  const next = upcoming[0];
  const unmapped = venues.filter((v) => v.lat === undefined).length;

  return (
    <div className="home">
      <div className="map-wrap">
        <WorldMap pins={mapPins} styleChoice={settings.mapStyle ?? 'minimal'} onPick={setPicked} height="min(62dvh, 560px)" padTop={70} />
        <div className="map-top">
          <div className="brand">Encore</div>
          <div className="map-stats">
            <div><b className="num">{stats.total}</b><span>events</span></div>
            <div><b className="num">{stats.venues}</b><span>venues</span></div>
            <div><b className="num">{stats.cities}</b><span>cities</span></div>
            <div><b className="num">{stats.countries.length}</b><span>countries</span></div>
          </div>
        </div>
        <div className="map-bottom"><KindChips value={kind} onChange={setKind} counts={allCounts} /></div>
      </div>

      {events.length === 0 && (
        <div className="card card-pad welcome">
          <h2>Every show, on one map</h2>
          <p>Log the concerts, games, plays and comedy nights you've been to. Encore pins each venue on the globe, keeps your seat and ticket, and can pull in the setlist from setlist.fm or the box score from ESPN.</p>
          <button className="btn primary block" onClick={onAdd}><Icon.plus /> Add your first event</button>
          <button className="btn block" style={{ marginTop: 8 }} onClick={() => useStore.getState().loadSample()}>Explore with sample data</button>
        </div>
      )}

      {settings.sample && (
        <div className="banner" style={{ alignItems: 'center' }}>
          <div style={{ flex: 1 }}>You're looking at sample data.</div>
          <button className="btn small" onClick={() => useStore.getState().clearSample()}>Remove it</button>
        </div>
      )}

      {next && (
        <a className="next-card" href={`#/event/${encodeURIComponent(next.id)}`} style={{ ['--k' as string]: KIND_COLOR[next.kind] }}>
          <div className="next-label">{next.date === now ? 'Tonight' : 'Next up'}</div>
          <div className="next-row">
            <div className="next-main">
              <div className="next-title">{eventTitle(next)}</div>
              <div className="next-sub">{subtitle(next, venues.find((v) => v.id === next.venueId))}</div>
              <div className="next-sub">{formatLongDate(next.date)}</div>
            </div>
            <div className="countdown"><b className="num">{daysBetween(now, next.date)}</b><span>{daysBetween(now, next.date) === 1 ? 'day' : 'days'}</span></div>
          </div>
          {upcoming.length > 1 && <div className="next-more">+{plural(upcoming.length - 1, 'more upcoming event')}</div>}
        </a>
      )}

      {recent.length > 0 && (
        <>
          <div className="section-head"><span className="section-title">Recent{kind !== 'all' ? ` ${KIND_LABEL[kind].toLowerCase()}` : ''}</span><a className="link" href="#/events">See all</a></div>
          <div className="card">{recent.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
        </>
      )}
      {unmapped > 0 && <p className="hint" style={{ textAlign: 'center' }}>{plural(unmapped, 'venue')} without a location {unmapped === 1 ? "isn't" : "aren't"} on the map. Open {unmapped === 1 ? 'it' : 'them'} from Events to look up the location.</p>}

      {picked && <VenueSheet id={picked} onClose={() => setPicked(null)} />}
    </div>
  );
}

function VenueSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const venue = useStore((s) => s.venues.find((v) => v.id === id));
  const all = useStore((s) => s.events);
  const events = useMemo(() => all.filter((e) => e.venueId === id).sort(byDateDesc), [all, id]);
  if (!venue) return null;
  return (
    <Sheet title={venue.name} onClose={onClose}>
      <p className="muted" style={{ margin: '0 4px 12px', textAlign: 'center' }}>{flag(venue.countryCode)} {[venue.city, venue.country].filter(Boolean).join(', ')} · {plural(events.length, 'visit')}</p>
      <div className="card">{events.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
      <a className="btn block" href={`#/venue/${encodeURIComponent(id)}`} onClick={onClose}>Venue details</a>
    </Sheet>
  );
}
