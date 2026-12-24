import { Fragment, useEffect, useMemo, useState } from 'react';
import { allArtists, artistHref, sortArtists, type ArtistSort, artistProfile, compareRecent, recentSongs } from '../core/artist';
import { formatDate, timeAgo, today } from '../core/dates';
import { int, plural } from '../core/format';
import { cachedRecent, fetchRecent, type RecentCache } from '../state/artist';
import { relayReady } from '../state/lookup';
import { useStore } from '../state/store';
import { Empty, Seg, Stars } from './common';
import { EventRow } from './EventRow';
import { Icon } from './icons';

export function ArtistScreen({ name }: { name: string }) {
  const events = useStore((s) => s.events);
  const now = today();
  const p = useMemo(() => artistProfile(events, name, now), [events, name, now]);
  const [recent, setRecent] = useState<RecentCache | undefined>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [allSongs, setAllSongs] = useState(false);
  useEffect(() => { cachedRecent(name).then(setRecent); }, [name]);
  if (!p) return <Empty title="Artist not found"><p>No events with {name}.</p></Empty>;

  const cmp = recent ? compareRecent(p, recentSongs(recent.lists)) : undefined;
  const rs = recent ? recentSongs(recent.lists) : undefined;
  const load = async () => {
    setBusy('Starting…'); setError('');
    try { setRecent(await fetchRecent(p.name, p.mbid, setBusy)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };
  const first = p.sightings.find((s) => s.e.date <= now);
  const last = [...p.sightings].reverse().find((s) => s.e.date <= now);
  const songs = allSongs ? p.songs : p.songs.slice(0, 10);
  const openerNights = p.sightings.filter((s) => s.role === 'opener' && s.e.date <= now).length;

  return (
    <div className="artist-screen">
      <div className="ev-hero">
        <div className="kind-label"><Icon.music /> Artist</div>
        <h2>{p.name}</h2>
        <div className="ev-sub muted">
          {p.seen ? `Seen ${plural(p.seen, 'time')}` : 'Not seen yet'}
          {first ? `, first in ${first.e.date.slice(0, 4)}` : ''}
          {openerNights ? ` · ${openerNights === p.seen ? 'always' : openerNights} as an opener` : ''}
        </div>
        {p.rating !== undefined && <div className="artist-rating"><Stars value={Math.round(p.rating)} size={18} /><span className="muted"> {p.rating.toFixed(1)} average</span></div>}
      </div>

      <div className="summary">
        <div className="card"><div className="k">Shows</div><div className="v num">{int(p.seen)}</div>{last && <div className="tile-sub">last {formatDate(last.e.date)}</div>}</div>
        <div className="card"><div className="k">Songs heard</div><div className="v num">{int(p.songsHeard)}</div><div className="tile-sub">{p.songs.length ? `${plural(p.songs.length, 'different song')}` : 'add setlists to count'}</div></div>
      </div>

      {p.upcoming.length > 0 && (
        <>
          <div className="section-title">Coming up</div>
          <div className="card">{p.upcoming.map((s, i) => <EventRow key={s.e.id} e={s.e} first={i === 0} showYear />)}</div>
        </>
      )}

      <div className="section-title">Every time you saw them</div>
      <div className="card">
        {[...p.sightings].filter((s) => s.e.date <= now).reverse().map((s, i) => <EventRow key={s.e.id} e={s.e} first={i === 0} showYear note={s.role === 'opener' ? 'Opener' : s.role === 'festival' ? 'Festival set' : undefined} />)}
      </div>

      {p.songs.length > 0 && (
        <div className="card">
          <div className="card-head"><h2 className="card-title">Songs you've heard</h2><span className="faint">{p.withSetlist} of {p.seen} shows have setlists</span></div>
          {songs.map((s, i) => (
            <div key={s.name} className="row">
              <div className="rank num">{i + 1}</div>
              <div className="main"><div className="title">{s.name}</div><div className="subtitle">{s.cover ? `${s.cover} cover · ` : ''}{s.n > 1 ? `first ${formatDate(s.first)}` : formatDate(s.first)}</div></div>
              <div className="end"><div className="v num">{s.n}</div><div className="s">{s.n === 1 ? 'time' : 'times'}</div></div>
            </div>
          ))}
          {p.songs.length > 10 && <button className="row more-row" onClick={() => setAllSongs(!allSongs)}><div className="main"><div className="title" style={{ fontSize: 15 }}>{allSongs ? 'Show fewer' : `All ${p.songs.length} songs`}</div></div></button>}
        </div>
      )}

      {p.seen > 0 && (
        <div className="card card-pad">
          <div className="card-title">Compared with their recent shows</div>
          {!recent && <p className="hint">See which songs you heard that they rarely play now, and the regulars you've never heard live. Uses their last ~60 shows on setlist.fm.</p>}
          {recent && rs && rs.shows < 5 && <p className="hint">setlist.fm only has {plural(rs.shows, 'recent show')} with songs listed, too few to compare.</p>}
          {cmp && rs && rs.shows >= 5 && (
            <>
              <p className="hint">From {plural(rs.shows, 'show')}{rs.from && rs.to ? `, ${formatDate(rs.from)} to ${formatDate(rs.to)}` : ''}.</p>
              <div className="cmp-head">Rare ones you heard</div>
              {cmp.rare.length ? <ul className="cmp-list">{cmp.rare.slice(0, 12).map((s) => <li key={s.name}><b>{s.name}</b> <span className="muted">{s.played ? `in ${s.played} of ${rs.shows} recent shows` : 'not in any recent show'}</span></li>)}</ul>
                : <p className="hint">Nothing rare: everything you heard is still in their sets.</p>}
              <div className="cmp-head">Their regulars you've never heard live</div>
              {cmp.missing.length ? <ul className="cmp-list">{cmp.missing.slice(0, 12).map((s) => <li key={s.name}><b>{s.name}</b> <span className="muted">in {s.n} of {rs.shows} shows</span></li>)}</ul>
                : <p className="hint">You've heard all their regulars.</p>}
            </>
          )}
          {error && <p className="hint err">{error}</p>}
          {relayReady()
            ? <button className="btn block" disabled={!!busy} onClick={load} style={{ marginTop: 8 }}>{busy || (recent ? `Refresh (checked ${timeAgo(recent.at)})` : 'Look up their recent shows')}</button>
            : <p className="hint">Set up GitHub backup and the lookup job (Settings) to use this.</p>}
        </div>
      )}

      {p.companions.length > 0 && (
        <div className="card card-pad">
          <div className="card-title">Went with</div>
          <p className="chips-inline">{p.companions.map((c) => <a key={c.name} className="chip" href={`#/person/${encodeURIComponent(c.name)}`}>{c.name} <span className="chip-n">{c.n}</span></a>)}</p>
        </div>
      )}
    </div>
  );
}

const SORT_KEY = 'encore-artists-sort';

export function ArtistsScreen() {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const now = today();
  const list = useMemo(() => allArtists(events, now), [events, now]);
  const [q, setQ] = useState('');
  const [by, setBy] = useState<ArtistSort>(() => (localStorage.getItem(SORT_KEY) as ArtistSort) || 'most');
  const pick = (v: ArtistSort) => { setBy(v); localStorage.setItem(SORT_KEY, v); };
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return sortArtists(list, by).filter((a) => !t || a.name.toLowerCase().includes(t));
  }, [list, by, q]);
  if (!list.length) return <Empty title="No artists yet"><p>Artists you've seen show up here.</p></Empty>;
  const ev = new Map(events.map((e) => [e.id, e]));
  const where = (id: string) => {
    const e = ev.get(id); const v = e?.venueId ? venues.find((x) => x.id === e.venueId) : undefined;
    return v?.name ?? '';
  };
  const roleOf = (a: (typeof list)[number]) =>
    ev.get(a.lastEventId)?.kind === 'festival' ? 'Festival' : a.lastRole === 'headliner' ? 'Headliner' : a.lastRole === 'guest' ? 'Guest' : 'Opener';
  let year = '';
  return (
    <>
      <div className="search-box"><Icon.search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`${plural(list.length, 'artist')}`} type="search" /></div>
      <div style={{ marginTop: 12 }}>
        <Seg<ArtistSort> value={by} onChange={pick} options={[{ value: 'most', label: 'Most seen' }, { value: 'recent', label: 'Recent' }, { value: 'az', label: 'A–Z' }]} />
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        {shown.map((a, i) => {
          const y = a.last.slice(0, 4);
          const head = by === 'recent' && y !== year ? (year = y) : '';
          const sub = by === 'recent'
            ? [formatDate(a.last), where(a.lastEventId)].filter(Boolean).join(' · ')
            : `last ${formatDate(a.last)}`;
          return (
            <Fragment key={a.name}>
              {head && <div className="list-year" style={{ borderTop: i ? undefined : 0 }}>{head}</div>}
              <a className="row tap" href={artistHref(a.name)} style={{ borderTop: i && !head ? undefined : 0 }}>
                <div className="main">
                  <div className="title">{a.name}{by === 'recent' && a.lastRole !== 'headliner' && roleOf(a) !== 'Festival' && <span className="pill-opener">{roleOf(a).toLowerCase()}</span>}</div>
                  <div className="subtitle">{sub}</div>
                </div>
                <div className="end"><div className="v num">{a.n}</div><div className="s">{a.n === 1 ? 'time' : 'times'}</div></div>
              </a>
            </Fragment>
          );
        })}
        {!shown.length && <p className="hint" style={{ padding: 16, margin: 0 }}>No artist matches “{q}”.</p>}
      </div>
    </>
  );
}
