import { useEffect, useMemo, useState } from 'react';
import { today } from '../core/dates';
import { flag, plural } from '../core/format';
import { locateVenue } from '../core/geocode';
import { actDay, byDateDesc, eventDays, eventTitle, seatLine, setlists } from '../core/stats';
import { venueSummary } from '../core/people';
import { KIND_SHORT, KINDS } from '../core/types';
import type { Kind, LiveEvent, Venue } from '../core/types';
import { useStore } from '../state/store';
import { Empty, KindChips, toast } from './common';
import { EventRow } from './EventRow';
import { VenuePicker } from './Finders';
import { Icon } from './icons';
import { WorldMap } from './WorldMap';
import { pins } from '../core/stats';
import { soon } from '../core/upcoming';
import { TourBanner } from './ToursScreen';

/** Text a search can match: names, venue, city, songs, teams, companions, notes. */
const haystack = (e: LiveEvent, v?: Venue) => [
  eventTitle(e), e.title, e.tour, e.league, e.homeTeam, e.awayTeam, e.notes, e.favourite,
  ...(e.race ? [e.race.circuit, 'formula 1 f1', ...e.race.race.slice(0, 3).map((l) => l.driver)] : []),
  ...e.performers.map((p) => p.name), ...e.companions,
  v?.name, v?.city, v?.country,
  ...setlists(e).flatMap((sl) => sl.sets.flatMap((s) => s.songs.map((x) => x.name))),
].filter(Boolean).join(' \n ').toLowerCase();

interface Row { e: LiveEvent; day?: string; date: string }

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
  // A festival shows once per day you were there.
  const rows = useMemo(() => list.flatMap((e): Row[] => {
    // Once you've ticked who you saw, only the days you were there.
    const all = e.kind === 'festival' ? eventDays(e) : [];
    const seen = all.filter((day) => e.performers.some((p) => actDay(e, p) === day));
    const d = seen.length ? seen : all;
    return all.length > 1 ? d.map((day) => ({ e, day, date: day })) : [{ e, date: e.date }];
  }), [list]);
  const byRow = (a: Row, b: Row) => b.date.localeCompare(a.date) || byDateDesc(a.e, b.e);
  const upcoming = rows.filter((r) => r.date > now).sort((a, b) => -byRow(a, b));
  const past = rows.filter((r) => r.date <= now).sort(byRow);
  const years = [...new Set(past.map((r) => r.date.slice(0, 4)))];

  if (!events.length) return <Empty title="No events yet"><p>Tap + to add a show you've been to.</p></Empty>;

  return (
    <>
      <div className="search-box">
        <Icon.search />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Artist, team, venue, song, friend…" type="search" />
      </div>
      <KindChips value={kind} onChange={setKind} counts={counts} />
      {!q && <TourBanner />}
      {q && <p className="hint" style={{ margin: '10px 4px 0' }}>{plural(list.length, 'event')} match “{q}”</p>}
      {upcoming.length > 0 && (
        <>
          <div className="section-title">Upcoming</div>
          <div className="card">{upcoming.map((r, i) => <EventRow key={r.e.id + (r.day ?? '')} e={r.e} day={r.day} first={i === 0} showYear note={soon(r.date, now)} />)}</div>
        </>
      )}
      {years.map((y) => {
        const ev = past.filter((r) => r.date.startsWith(y));
        return (
          <div key={y}>
            <div className="section-head"><span className="section-title">{y}</span><span className="faint" style={{ fontSize: 13 }}>{ev.length}</span></div>
            <div className="card">{ev.map((r, i) => <EventRow key={r.e.id + (r.day ?? '')} e={r.e} day={r.day} first={i === 0} />)}</div>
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
  const sum = useMemo(() => venueSummary(events.filter((e) => e.date <= today())), [events]);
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
      {events.length > 1 && (
        <div className="summary">
          <div className="card"><div className="k">Visits</div><div className="v num">{events.length}</div><div className="tile-sub">{KINDS.filter((k) => sum.kinds[k]).map((k) => `${sum.kinds[k]} ${KIND_SHORT[k].toLowerCase()}`).join(', ')}</div></div>
          {sum.rating !== undefined
            ? <div className="card"><div className="k">Your rating</div><div className="v num">{sum.rating.toFixed(1)}<span className="faint" style={{ fontSize: 15 }}> / 5</span></div><div className="tile-sub">average here</div></div>
            : sum.first && <div className="card"><div className="k">First visit</div><div className="v num" style={{ fontSize: 20 }}>{sum.first.date.slice(0, 4)}</div></div>}
        </div>
      )}
      {sum.repeat.length > 0 && <p className="hint" style={{ margin: '0 4px 10px' }}>Seen here more than once: {sum.repeat.map((a) => `${a.name} (${a.n})`).join(', ')}</p>}
      <div className="card">{events.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear note={seatLine(e.seat) || undefined} />)}</div>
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
