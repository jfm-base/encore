import { useEffect, useMemo, useState } from 'react';
import { artistHref, artistKey } from '../core/artist';
import { formatDate, formatMonth, formatTime, timeAgo, today } from '../core/dates';
import { flag, plural } from '../core/format';
import { distance, usesMiles } from '../core/review';
import { alreadyGoing, placeDates, yourPlaces, type TourDate } from '../core/tour';
import { relayReady } from '../state/lookup';
import { useStore } from '../state/store';
import { useTour } from '../state/tour';
import { toast } from './common';
import { Icon } from './icons';

/** Round numbers in the unit you read: 50/100/150/250/500 miles or km. */
const RADII = (usesMiles() ? [50, 100, 150, 250, 500].map((m) => Math.round(m / 0.621371)) : [50, 100, 150, 250, 500]);
export const DEFAULT_RADIUS = RADII[2];

/** Dates with distances, and which are near you. */
export function useTourDates() {
  const data = useTour((s) => s.data);
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const settings = useStore((s) => s.settings);
  const radius = settings.alertRadiusKm ?? DEFAULT_RADIUS;
  return useMemo(() => {
    const places = yourPlaces(settings.home, events, venues);
    const muted = new Set(settings.alertMuted ?? []);
    const all = placeDates(data?.dates ?? [], places).filter((t) => !muted.has(artistKey(t.artist)) && t.date >= today());
    const near = all.filter((t) => t.km !== undefined && t.km <= radius);
    const seen = new Set(data?.seen ?? []);
    const open = near.filter((t) => !alreadyGoing(t, events));
    return { all, near, open, places, radius, fresh: open.filter((t) => !seen.has(t.id)) };
  }, [data, events, venues, settings.home, settings.alertMuted, radius]);
}

/** On the Events list: "3 new tour dates near you". */
export function TourBanner() {
  const load = useTour((s) => s.load);
  useEffect(() => { load(); }, [load]);
  const { open, fresh } = useTourDates();
  if (!open.length) return null;
  return (
    <a className="tour-banner" href="#/tours">
      <Icon.bell />
      <span><b>{fresh.length ? `${plural(fresh.length, 'new tour date')} near you` : `${plural(open.length, 'tour date')} near you`}</b><span className="muted"> · artists you've seen</span></span>
      <Icon.chev />
    </a>
  );
}

export function ToursScreen() {
  const { data, busy, error, load, check, markSeen } = useTour();
  const events = useStore((s) => s.events);
  const settings = useStore((s) => s.settings);
  const { all, near, places, radius } = useTourDates();
  const [scope, setScope] = useState<'near' | 'all'>('near');
  const [seenAtOpen] = useState(() => new Set(useTour.getState().data?.seen ?? []));
  useEffect(() => { load(); }, [load]);
  // Opening the list counts as seeing what's new (the "New" tags stay until you leave).
  useEffect(() => { if (data) markSeen(); }, [data?.checkedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = scope === 'near' ? near : all;
  const months = [...new Set(list.map((t) => t.date.slice(0, 7)))];

  const run = () => check().catch((e) => toast((e as Error).message));
  const add = (t: TourDate) => {
    const st = useStore.getState();
    const venueId = t.venue.name ? st.upsertVenue({ ...t.venue, ...(t.venue.lat === undefined ? {} : { approx: false }) }) : undefined;
    const id = st.saveEvent({ kind: 'concert', title: '', date: t.date, ...(t.time ? { time: t.time } : {}), venueId, performers: [{ name: t.artist, role: 'headliner' }], seat: {}, ticket: { source: 'Ticketmaster' }, companions: [] });
    toast('Added to your events', { label: 'Open', run: () => { location.hash = `#/event/${encodeURIComponent(id)}`; } });
  };
  const mute = (artist: string) => {
    const k = artistKey(artist);
    useStore.getState().setSettings({ alertMuted: [...new Set([...(settings.alertMuted ?? []), k])] });
    toast(`No more tour dates for ${artist}`, { label: 'Undo', run: () => useStore.getState().setSettings({ alertMuted: (useStore.getState().settings.alertMuted ?? []).filter((x) => x !== k) }) });
  };

  return (
    <>
      <div className="card card-pad tour-head">
        <p className="hint" style={{ marginTop: 0 }}>
          Upcoming shows on Ticketmaster for the artists you've seen
          {places.length ? <> within <select className="inline-select" value={RADII.includes(radius) ? radius : DEFAULT_RADIUS} onChange={(e) => useStore.getState().setSettings({ alertRadiusKm: Number(e.target.value) })}>{RADII.map((r) => <option key={r} value={r}>{distance(r)}</option>)}</select> of {placeNames(places.map((p) => p.label))}.</> : '.'}
        </p>
        {!settings.home && <p className="hint">Set your home in Settings so "near you" means near home, not just cities you've been to twice.</p>}
        {error && <p className="hint err">{error}</p>}
        {error && /TICKETMASTER_API_KEY/.test(error) && <KeyHelp />}
        {relayReady()
          ? <button className="btn block" disabled={!!busy} onClick={run}>{busy || (data ? `Check again · last ${timeAgo(data.checkedAt)}` : 'Check for tour dates')}</button>
          : <p className="hint">Set up GitHub backup and the lookup job first (Settings).</p>}
        {data && <p className="hint faint" style={{ margin: '8px 0 0' }}>Checked {plural(data.artists, 'artist')}. {settings.tourAlerts ? `Checks again by itself every few days when you open the app.` : ''}</p>}
      </div>

      {data && (
        <div className="chips" style={{ margin: '4px 0 8px' }}>
          <button className={`chip ${scope === 'near' ? 'on' : ''}`} onClick={() => setScope('near')}>Near you <span className="chip-n">{near.length}</span></button>
          <button className={`chip ${scope === 'all' ? 'on' : ''}`} onClick={() => setScope('all')}>Everywhere <span className="chip-n">{all.length}</span></button>
        </div>
      )}
      {data && !list.length && <p className="muted" style={{ textAlign: 'center', marginTop: 24 }}>{scope === 'near' ? 'No dates near you right now.' : 'No upcoming dates found.'}</p>}

      {months.map((m) => (
        <div key={m}>
          <div className="section-title">{formatMonth(m)}</div>
          <div className="card">
            {list.filter((t) => t.date.startsWith(m)).map((t, i) => {
              const going = alreadyGoing(t, events);
              return (
                <div key={t.id} className="tour-row" style={{ borderTop: i ? undefined : 0 }}>
                  <div className="main">
                    <div className="title"><a className="artist-link" href={artistHref(t.artist)}>{t.artist}</a>{!seenAtOpen.has(t.id) && !going && <span className="tag-new">New</span>}{going && <span className="tag-going">You're going</span>}</div>
                    <div className="subtitle">{formatDate(t.date)}{t.time ? ` · ${formatTime(t.time)}` : ''}</div>
                    <div className="subtitle">{flag(t.venue.countryCode)} {[t.venue.name, t.venue.city].filter(Boolean).join(', ')}{t.km === undefined ? '' : t.km < 8 ? (t.near === 'home' ? ' · near home' : '') : ` · ${distance(t.km)}${t.near && t.near !== 'home' ? ` from ${t.near}` : ''}`}</div>
                    {t.status && <div className="subtitle faint">{t.status === 'offsale' ? 'Off sale' : t.status === 'rescheduled' ? 'Rescheduled' : t.status === 'postponed' ? 'Postponed' : t.status}</div>}
                  </div>
                  <div className="tour-actions">
                    {t.url && <a className="btn small" href={t.url} target="_blank" rel="noreferrer">Tickets</a>}
                    {!going && <button className="btn small" onClick={() => add(t)}>Add</button>}
                    <button className="link small-link" onClick={() => mute(t.artist)}>Mute</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {(settings.alertMuted?.length ?? 0) > 0 && (
        <p className="hint" style={{ textAlign: 'center' }}>
          {plural(settings.alertMuted!.length, 'artist')} muted. <button className="link" onClick={() => useStore.getState().setSettings({ alertMuted: [] })}>Unmute all</button>
        </p>
      )}
      <p className="hint" style={{ textAlign: 'center' }}>Tour dates from Ticketmaster. Other sellers' shows may be missing.</p>
    </>
  );
}

const placeNames = (n: string[]) => {
  const named = n.map((x) => (x === 'home' ? 'home' : x));
  return named.length <= 3 ? named.join(', ').replace(/, ([^,]*)$/, ' and $1') : `${named.slice(0, 3).join(', ')} and ${named.length - 3} more places you go`;
};

export function KeyHelp() {
  return (
    <ol className="hint steps">
      <li>Sign up for a free account at <a className="link" href="https://developer.ticketmaster.com" target="_blank" rel="noreferrer">developer.ticketmaster.com</a> and open <b>My Apps</b>. Copy the <b>Consumer Key</b>.</li>
      <li>In your backup repository on GitHub, open <b>Settings → Secrets and variables → Actions</b> and add a secret named <code>TICKETMASTER_API_KEY</code> with that key.</li>
      <li>Come back here and tap <b>Check for tour dates</b>.</li>
    </ol>
  );
}
