import { useEffect, useState } from 'react';
import { formatDate, formatTime, today } from '../core/dates';
import { LEAGUES, leagueById, type Game } from '../core/espn';
import { circuitVenue, raceOn, weekendStart, type RawRace } from '../core/f1';
import { f1Season, f1Weekend } from '../state/f1';
import { flag } from '../core/format';
import { searchPlaces, type Place } from '../core/geocode';
import type { SetlistHit } from '../core/setlist';
import type { BoxScore, ISODate, RaceResult, Venue } from '../core/types';
import { findGames, findSetlists, getBoxScore, relayReady } from '../state/lookup';
import { useStore } from '../state/store';
import { Sheet } from './common';
import { Icon } from './icons';

/* ---------------- setlist.fm ---------------- */

export function SetlistFinder({ artist: a0 = '', date: d0, onPick, onClose }: {
  artist?: string; date?: ISODate; onPick: (h: SetlistHit) => void; onClose: () => void;
}) {
  const [artist, setArtist] = useState(a0);
  const [date, setDate] = useState(d0 ?? '');
  const [byYear, setByYear] = useState(!d0);
  const [year, setYear] = useState(d0?.slice(0, 4) ?? today().slice(0, 4));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [res, setRes] = useState<{ hits: SetlistHit[]; pages: number; page: number } | null>(null);
  const ready = relayReady();

  const search = async (page = 1) => {
    if (!artist.trim()) { setError('Enter an artist.'); return; }
    setError(''); setBusy('Searching…');
    try {
      const r = await findSetlists({ artist: artist.trim(), ...(byYear ? { year } : { date }), page }, setBusy);
      setRes({ ...r, page, hits: page > 1 && res ? [...res.hits, ...r.hits] : r.hits });
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };

  return (
    <Sheet title="Find on setlist.fm" onClose={onClose}>
      {!ready && <div className="banner">Setlists are fetched through your GitHub backup repository, because setlist.fm doesn't accept requests from web apps. Set up backup and the lookup job in <a className="link" href="#/settings">Settings</a>.</div>}
      <form onSubmit={(e) => { e.preventDefault(); search(); }}>
        <label className="field"><span className="lbl">Artist</span>
          <input className="input" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="e.g. Pearl Jam" autoFocus={!a0} />
        </label>
        <div className="field">
          <span className="lbl">When</span>
          <div className="seg" style={{ marginBottom: 8 }}>
            <button type="button" className={!byYear ? 'on' : ''} onClick={() => setByYear(false)}>Exact date</button>
            <button type="button" className={byYear ? 'on' : ''} onClick={() => setByYear(true)}>Whole year</button>
          </div>
          {byYear
            ? <input className="input" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))} aria-label="Year" />
            : <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />}
        </div>
        {error && <p className="hint err">{error}</p>}
        <button className="btn primary block" disabled={!!busy || !ready || (!byYear && !date)}>{busy || 'Search'}</button>
      </form>
      {busy && <p className="hint" style={{ textAlign: 'center', marginTop: 10 }}>The lookup runs on GitHub Actions and usually takes 20–40 seconds.</p>}
      {res && (
        <div style={{ marginTop: 16 }}>
          {res.hits.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>No setlists found. Try the whole year, or check the spelling.</p>}
          {res.hits.length > 0 && (
            <div className="card">
              {res.hits.map((h, i) => (
                <button key={h.id} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => onPick(h)}>
                  <div className="main">
                    <div className="title">{h.artist} · {formatDate(h.date)}</div>
                    <div className="subtitle">{flag(h.venue.countryCode)} {h.venue.name}, {h.venue.city}{h.tour ? ` · ${h.tour}` : ''}</div>
                  </div>
                  <div className="end"><div className="s">{h.songCount ? `${h.songCount} songs` : 'No songs yet'}</div></div>
                </button>
              ))}
            </div>
          )}
          {res.page < res.pages && <button className="btn block" disabled={!!busy} onClick={() => search(res.page + 1)}>{busy || 'Load more'}</button>}
        </div>
      )}
    </Sheet>
  );
}

/* ---------------- ESPN ---------------- */

export interface GamePick { game: Game; box: BoxScore; venue?: Omit<Venue, 'id'>; startsAt?: string; leagueId: string; date: ISODate }

export function GameFinder({ league: l0, date: d0, onPick, onClose }: {
  league?: string; date?: ISODate; onPick: (p: GamePick) => void; onClose: () => void;
}) {
  const [league, setLeague] = useState(l0 && leagueById(l0) ? l0 : 'nfl');
  const [date, setDate] = useState(d0 ?? today());
  const [games, setGames] = useState<Game[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const search = async () => {
    setError(''); setBusy('Searching…'); setGames(null);
    try { setGames(await findGames(league, date, setBusy)); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };
  const pick = async (g: Game) => {
    setBusy('Getting the box score…');
    try { onPick({ game: g, leagueId: league, date, ...(await getBoxScore(league, g.id, setBusy)) }); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };
  const groups = [...new Set(LEAGUES.map((x) => x.group))];

  return (
    <Sheet title="Find the game" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); search(); }}>
        <label className="field"><span className="lbl">League</span>
          <select className="input" value={league} onChange={(e) => setLeague(e.target.value)}>
            {groups.map((g) => <optgroup key={g} label={g}>{LEAGUES.filter((x) => x.group === g).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>)}
          </select>
        </label>
        <label className="field"><span className="lbl">Date</span>
          <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {error && <p className="hint err">{error}</p>}
        <button className="btn primary block" disabled={!!busy || !date}>{busy || 'Find games'}</button>
      </form>
      <p className="hint" style={{ marginTop: 10 }}>Scores and box scores come from ESPN. Dates follow US Eastern time, so a late game abroad may be listed the day before.</p>
      {games && games.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>No games that day.</p>}
      {games && games.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          {games.map((g, i) => (
            <button key={g.id} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => pick(g)} disabled={!!busy}>
              <div className="main">
                <div className="title">{g.away.name} at {g.home.name}</div>
                <div className="subtitle">{g.venue ? `${g.venue.name}, ${g.venue.city}` : g.shortName}</div>
              </div>
              <div className="end">
                <div className="v num" style={{ fontSize: 15 }}>{g.away.score ?? ''}{g.away.score !== undefined ? '–' : ''}{g.home.score ?? ''}</div>
                <div className="s">{g.status || (g.startsAt ? formatTime(new Date(g.startsAt).toTimeString().slice(0, 5)) : '')}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/* ---------------- Formula 1 ---------------- */

export interface RacePick { raw: RawRace; result?: RaceResult; venue?: Omit<Venue, 'id'> }

/** Pick a Grand Prix from a season (the one on your date is listed first), and get its results. */
export function RaceFinder({ date: d0, onPick, onClose }: { date?: ISODate; onPick: (p: RacePick) => void; onClose: () => void }) {
  const [year, setYear] = useState((d0 ?? today()).slice(0, 4));
  const [list, setList] = useState<RawRace[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError(''); setList(null); setBusy('Loading the calendar…');
    f1Season(year).then((l) => { if (live) setList(l); }, (e) => { if (live) setError((e as Error).message); }).finally(() => { if (live) setBusy(''); });
    return () => { live = false; };
  }, [year]);
  const mine = list && d0 && d0.startsWith(year) ? raceOn(list, d0) : undefined;
  const ordered = list ? [...(mine ? [mine] : []), ...list.filter((r) => r !== mine)] : [];
  const pick = async (r: RawRace) => {
    setBusy(`Getting the ${r.raceName} results…`); setError('');
    try { onPick({ raw: r, result: await f1Weekend(r), venue: circuitVenue(r) }); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(''); }
  };
  const years = Array.from({ length: new Date().getFullYear() - 1949 }, (_, i) => String(new Date().getFullYear() - i));
  return (
    <Sheet title="Find the Grand Prix" onClose={onClose}>
      <label className="field"><span className="lbl">Season</span>
        <select className="input" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
      </label>
      {busy && <p className="hint">{busy}</p>}
      {error && <p className="hint err">{error}</p>}
      {list && list.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>No calendar for {year} yet.</p>}
      {ordered.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}>
          {ordered.map((r, i) => (
            <button key={r.round} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => pick(r)} disabled={!!busy}>
              <div className="main">
                <div className="title">{r.raceName}{r === mine ? <span className="tag-mine"> Your date</span> : null}</div>
                <div className="subtitle">Round {r.round} · {r.Circuit?.circuitName}{r.Circuit?.Location?.locality ? `, ${r.Circuit.Location.locality}` : ''}</div>
              </div>
              <div className="end"><div className="s">{formatDate(weekendStart(r), false)} – {formatDate(r.date, false)}</div></div>
            </button>
          ))}
        </div>
      )}
      <p className="hint" style={{ marginTop: 10 }}>Results from Jolpica (the Ergast F1 database): race, sprint and qualifying. A race shows its results a few hours after it ends.</p>
    </Sheet>
  );
}

/* ---------------- Venues ---------------- */

export function VenuePicker({ initial = '', onPick, onClose }: { initial?: string; onPick: (v: Omit<Venue, 'id'> & { id?: string }) => void; onClose: () => void }) {
  const venues = useStore((s) => s.venues);
  const [q, setQ] = useState(initial);
  const [hits, setHits] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);
  const [m, setM] = useState({ name: initial, city: '', country: '', lat: '', lng: '' });

  const known = q.trim()
    ? venues.filter((v) => `${v.name} ${v.city}`.toLowerCase().includes(q.trim().toLowerCase()))
    : [...venues].sort((a, b) => a.name.localeCompare(b.name));

  const search = async () => {
    if (!q.trim()) return;
    setBusy(true); setError('');
    try { setHits(await searchPlaces(q.trim())); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Sheet title="Venue" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); search(); }} className="search-row">
        <input className="input" value={q} onChange={(e) => { setQ(e.target.value); setHits(null); }} placeholder="Venue name and city" autoFocus />
        <button className="btn" disabled={busy || !q.trim()} aria-label="Search the map"><Icon.search /></button>
      </form>
      {error && <p className="hint err">{error}</p>}
      {known.length > 0 && (
        <>
          <div className="section-title">Your venues</div>
          <div className="card">
            {known.slice(0, 30).map((v, i) => (
              <button key={v.id} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => onPick(v)}>
                <div className="main"><div className="title">{v.name}</div><div className="subtitle">{flag(v.countryCode)} {[v.city, v.country].filter(Boolean).join(', ')}</div></div>
              </button>
            ))}
          </div>
        </>
      )}
      {busy && <p className="muted" style={{ textAlign: 'center' }}>Searching the map…</p>}
      {hits && (
        <>
          <div className="section-title">On the map</div>
          {hits.length === 0 && <p className="muted" style={{ margin: '0 4px 14px' }}>Nothing found. Add the city, or enter the venue by hand.</p>}
          {hits.length > 0 && (
            <div className="card">
              {hits.map((h, i) => (
                <button key={`${h.lat},${h.lng},${i}`} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => onPick(h)}>
                  <div className="main"><div className="title">{h.name}</div><div className="subtitle">{flag(h.countryCode)} {h.label}</div></div>
                </button>
              ))}
            </div>
          )}
          <p className="hint" style={{ marginTop: 6 }}>Map search by OpenStreetMap Nominatim.</p>
        </>
      )}
      {!hits && !busy && q.trim() && <button className="btn block" onClick={search}>Search the map for “{q.trim()}”</button>}
      <button className="link" style={{ margin: '16px 4px', fontSize: 14 }} onClick={() => setManual(!manual)}>{manual ? 'Hide' : 'Enter a venue by hand'}</button>
      {manual && (
        <form onSubmit={(e) => {
          e.preventDefault();
          const lat = Number(m.lat), lng = Number(m.lng);
          onPick({ name: m.name.trim(), city: m.city.trim(), country: m.country.trim() || undefined, ...(m.lat && m.lng && !isNaN(lat) && !isNaN(lng) ? { lat, lng } : {}) });
        }}>
          <label className="field"><span className="lbl">Name</span><input className="input" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} required /></label>
          <div className="grid2">
            <label className="field"><span className="lbl">City</span><input className="input" value={m.city} onChange={(e) => setM({ ...m, city: e.target.value })} /></label>
            <label className="field"><span className="lbl">Country</span><input className="input" value={m.country} onChange={(e) => setM({ ...m, country: e.target.value })} /></label>
            <label className="field"><span className="lbl">Latitude</span><input className="input" inputMode="decimal" value={m.lat} onChange={(e) => setM({ ...m, lat: e.target.value })} placeholder="optional" /></label>
            <label className="field"><span className="lbl">Longitude</span><input className="input" inputMode="decimal" value={m.lng} onChange={(e) => setM({ ...m, lng: e.target.value })} placeholder="optional" /></label>
          </div>
          <p className="hint">Without coordinates the venue won't appear on the map. You can look it up later from the venue's page.</p>
          <button className="btn primary block" disabled={!m.name.trim()}>Use this venue</button>
        </form>
      )}
    </Sheet>
  );
}
