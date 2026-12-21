import { useEffect, useMemo, useState } from 'react';
import { today } from '../core/dates';
import { flag, plural } from '../core/format';
import { locateVenue } from '../core/geocode';
import { byDateAsc, byDateDesc, eventTitle, setlists } from '../core/stats';
import type { Kind, LiveEvent, Venue } from '../core/types';
import { useStore } from '../state/store';
import { Empty, KindChips, toast } from './common';
import { EventRow } from './EventRow';
import { VenuePicker } from './Finders';
import { Icon } from './icons';
import { WorldMap } from './WorldMap';
import { pins } from '../core/stats';

/** Text a search can match: names, venue, city, songs, teams, companions, notes. */
const haystack = (e: LiveEvent, v?: Venue) => [
  eventTitle(e), e.title, e.tour, e.league, e.homeTeam, e.awayTeam, e.notes,
  ...e.performers.map((p) => p.name), ...e.companions,
  v?.name, v?.city, v?.country,
  ...setlists(e).flatMap((sl) => sl.sets.flatMap((s) => s.songs.map((x) => x.name))),
].filter(Boolean).join(' \n ').toLowerCase();

export function EventsScreen({ query }: { query?: string }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const [q, setQ] = useState(query ?? '');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  useEffect(() => { if (query !== undefined) setQ(query); }, [query]);
  const now = today();
  const vmap = useMemo(() => new Map(venues.map((v) => [v.id, v])), [venues]);
  const counts = useMemo(() => {
    const c: Partial<Record<Kind, number>> = {};
    for (const e of events) c[e.kind] = (c[e.kind] ?? 0) + 1;
    return c;
  }, [events]);
  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return events.filter((e) => (kind === 'all' || e.kind === kind) && (!words.length || words.every((w) => haystack(e, vmap.get(e.venueId ?? '')).includes(w))));
  }, [events, q, kind, vmap]);
  const upcoming = list.filter((e) => e.date > now).sort(byDateAsc);
  const past = list.filter((e) => e.date <= now).sort(byDateDesc);
  const years = [...new Set(past.map((e) => e.date.slice(0, 4)))];

  if (!events.length) return <Empty title="No events yet"><p>Tap + to add a show you've been to.</p></Empty>;

  return (
    <>
      <div className="search-box">
        <Icon.search />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Artist, team, venue, song, friend…" type="search" />
      </div>
      <KindChips value={kind} onChange={setKind} counts={counts} />
      {q && <p className="hint" style={{ margin: '10px 4px 0' }}>{plural(list.length, 'event')} match “{q}”</p>}
      {upcoming.length > 0 && (
        <>
          <div className="section-title">Upcoming</div>
          <div className="card">{upcoming.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
        </>
      )}
      {years.map((y) => {
        const ev = past.filter((e) => e.date.startsWith(y));
        return (
          <div key={y}>
            <div className="section-head"><span className="section-title">{y}</span><span className="faint" style={{ fontSize: 13 }}>{ev.length}</span></div>
            <div className="card">{ev.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} />)}</div>
          </div>
        );
      })}
      {!list.length && <p className="muted" style={{ textAlign: 'center', marginTop: 30 }}>Nothing matches.</p>}
    </>
  );
}

export function VenueScreen({ id }: { id: string }) {
  const venue = useStore((s) => s.venues.find((v) => v.id === id));
  const all = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const mapStyle = useStore((s) => s.settings.mapStyle ?? 'minimal');
  const events = useMemo(() => all.filter((e) => e.venueId === id).sort(byDateDesc), [all, id]);
  const [busy, setBusy] = useState(false);
  const [moving, setMoving] = useState(false);
  const data = useMemo(() => ({ events: all, venues, settings: {} }), [all, venues]);
  const mapPins = useMemo(() => pins(data, (e) => e.venueId === id), [data, id]);
  if (!venue) return <Empty title="Venue not found" />;

  const locate = async () => {
    setBusy(true);
    try {
      const p = await locateVenue(venue);
      if (!p) { toast('Not found on the map. Use "Change location" to pick it.'); return; }
      useStore.getState().updateVenue(id, { lat: p.lat, lng: p.lng, approx: false, countryCode: venue.countryCode ?? p.countryCode, country: venue.country ?? p.country });
      toast('Location found');
    } finally { setBusy(false); }
  };

  return (
    <>
      {venue.lat !== undefined && venue.lng !== undefined && (
        <div className="venue-map"><WorldMap pins={mapPins} styleChoice={mapStyle} onPick={() => {}} height="220px" focus={{ lng: venue.lng, lat: venue.lat, zoom: venue.approx ? 8 : 11 }} /></div>
      )}
      <div className="ev-hero" style={{ paddingTop: 12 }}>
        <h2>{venue.name}</h2>
        <div className="ev-sub muted">{flag(venue.countryCode)} {[venue.city, venue.region, venue.country].filter(Boolean).join(', ')}</div>
        <div className="ev-sub muted">{plural(events.length, 'visit')}{events.length ? `, first ${events[events.length - 1].date.slice(0, 4)}` : ''}</div>
      </div>
      {venue.lat === undefined && <div className="banner">This venue has no location yet, so it isn't on the map.</div>}
      {venue.approx && <div className="banner">The pin is at the city's centre (setlist.fm only gives the city). Find the building to place it exactly.</div>}
      <div className="card">{events.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
      <div className="actions">
        {(venue.lat === undefined || venue.approx) && <button className="btn" disabled={busy} onClick={locate}><Icon.locate /> {busy ? 'Looking…' : 'Find on map'}</button>}
        <button className="btn" onClick={() => setMoving(true)}>Change location</button>
      </div>
      {moving && (
        <VenuePicker initial={`${venue.name} ${venue.city}`.trim()} onClose={() => setMoving(false)} onPick={(p) => {
          if (p.id && p.id !== id) {
            useStore.getState().mergeVenue(id, p.id);
            location.hash = `#/venue/${encodeURIComponent(p.id)}`;
            toast(`Merged into ${p.name}`);
          } else {
            useStore.getState().updateVenue(id, { lat: p.lat, lng: p.lng, approx: false, ...(p.countryCode ? { countryCode: p.countryCode } : {}) });
            toast('Location updated');
          }
          setMoving(false);
        }} />
      )}
      <p className="hint" style={{ textAlign: 'center' }}>Picking one of your other venues merges the two.</p>
    </>
  );
}
