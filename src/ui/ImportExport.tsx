import { useMemo, useRef, useState } from 'react';
import { eventKey, mergeRow, readSheet, SheetError, templateCsv, type ImportResult } from '../core/csv';
import { formatDate, today } from '../core/dates';
import { isRacing, leagueById, leagueLabel } from '../core/espn';
import { guessCurrency, plural } from '../core/format';
import { eventTitle } from '../core/stats';
import { KIND_COLOR, type LiveEvent } from '../core/types';
import { boxScoreCandidates, bulkBoxScores, bulkSetlists, locateVenues, setlistPlan, unlocatedVenues, type BulkSummary } from '../state/enrich';
import { bulkRaces, raceCandidates } from '../state/f1';
import { lookupJobState, relayReady } from '../state/lookup';
import { useStore } from '../state/store';
import { Seg, Sheet, shareOrDownload, toast } from './common';

/* ---------------- Import ---------------- */

export function ImportSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [dayFirst, setDayFirst] = useState(() => !/^en-US/.test(navigator.language));
  const events = useStore((s) => s.events);
  const currency = useStore((s) => s.settings.currency) || guessCurrency();

  const parsed = useMemo((): { res?: ImportResult; error?: string } => {
    if (text === null) return {};
    try { return { res: readSheet(text, { dayFirst, currency }) }; }
    catch (e) { return { error: e instanceof SheetError ? e.message : `That file couldn't be read: ${(e as Error).message}` }; }
  }, [text, dayFirst, currency]);

  // New rows; rows for events already in Encore that add something (openers, a seat…); and the rest.
  const split = useMemo(() => {
    const byKey = new Map(events.map((e) => [eventKey(e), e]));
    const seen = new Set<string>();
    const fresh: ImportResult['rows'] = [], dupes: ImportResult['rows'] = [];
    const updates: { row: ImportResult['rows'][number]; id: string; patch: Partial<LiveEvent>; title: string }[] = [];
    for (const r of parsed.res?.rows ?? []) {
      const k = eventKey(r.event);
      const cur = byKey.get(k);
      if (seen.has(k)) dupes.push(r);
      else if (cur) {
        seen.add(k);
        const patch = mergeRow(cur, r.event);
        if (patch || (!cur.venueId && r.venue)) updates.push({ row: r, id: cur.id, patch: patch ?? {}, title: eventTitle(cur) });
        else dupes.push(r);
      } else { seen.add(k); fresh.push(r); }
    }
    return { fresh, dupes, updates };
  }, [parsed.res, events]);

  const pick = async (f: File) => { setName(f.name); setText(await f.text()); };
  const doImport = () => {
    const st = useStore.getState();
    const ids = st.importEvents(split.fresh.map((r) => ({ event: r.event, venue: r.venue })));
    const patches: Record<string, Partial<LiveEvent>> = {};
    for (const u of split.updates) {
      const cur = st.events.find((e) => e.id === u.id);
      patches[u.id] = { ...u.patch, ...(!cur?.venueId && u.row.venue ? { venueId: st.upsertVenue(u.row.venue) } : {}) };
    }
    if (split.updates.length) st.patchEvents(patches);
    toast([ids.length ? `Imported ${plural(ids.length, 'event')}` : '', split.updates.length ? `updated ${plural(split.updates.length, 'event')}` : ''].filter(Boolean).join(', ').replace(/^u/, 'U'));
    onDone();
  };
  const res = parsed.res;
  const warnings = split.fresh.flatMap((r) => r.warnings.map((w) => ({ line: r.line, w })));

  return (
    <Sheet title="Import a spreadsheet" onClose={onClose}>
      <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain,.tsv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = ''; }} />
      {text === null && (
        <>
          <p className="hint" style={{ margin: '0 4px 14px' }}>
            Choose a CSV file (from Numbers, Excel or Google Sheets: export or save as CSV). The first row names the columns. Only <b>Date</b> is required, plus a performer
            (<b>Headliners</b>) or, for games, <b>Away</b> and <b>Home</b>. Everything else is optional; common names like Artist, Price or Stadium work too.
          </p>
          <button className="btn primary block" onClick={() => fileRef.current?.click()}>Choose file…</button>
          <button className="btn block" style={{ marginTop: 8 }} onClick={() => shareOrDownload('encore-template.csv', templateCsv(), 'text/csv')}>Get a template</button>
          <details style={{ marginTop: 16 }}>
            <summary className="muted" style={{ fontSize: 14, cursor: 'pointer' }}>All columns</summary>
            <ColumnHelp />
          </details>
        </>
      )}
      {parsed.error && <><div className="banner banner-error">{parsed.error}</div><button className="btn block" onClick={() => fileRef.current?.click()}>Choose another file</button></>}
      {res && (
        <>
          <p className="muted" style={{ margin: '0 4px 12px', fontSize: 14 }}>{name}</p>
          <div className="summary">
            <div className="card"><div className="k">New events</div><div className="v num">{split.fresh.length}</div></div>
            <div className="card"><div className="k">Already in Encore</div><div className="v num">{split.dupes.length + split.updates.length}</div>
              <div className="tile-sub">{split.updates.length ? `${split.updates.length} get new details` : 'skipped'}</div></div>
          </div>
          {res.ambiguousDates > 0 && (
            <div className="field">
              <span className="lbl">{plural(res.ambiguousDates, 'date')} like 03/04/2019 could be read either way:</span>
              <Seg value={dayFirst ? 'd' : 'm'} onChange={(v) => setDayFirst(v === 'd')} options={[{ value: 'd', label: 'Day first (3 Apr)' }, { value: 'm', label: 'Month first (Mar 4)' }]} />
            </div>
          )}
          {res.errors.length > 0 && (
            <div className="banner banner-error">
              <b>{plural(res.errors.length, 'row')} can't be imported</b>
              <ul className="import-list">{res.errors.slice(0, 8).map((e) => <li key={e.line}>Row {e.line}: {e.message}</li>)}</ul>
              {res.errors.length > 8 && <span>…and {res.errors.length - 8} more.</span>}
            </div>
          )}
          {warnings.length > 0 && (
            <div className="banner">
              <div><b>Check {plural(warnings.length, 'thing')}</b> (these rows import, minus that detail)</div>
              <ul className="import-list">{warnings.slice(0, 6).map((x, i) => <li key={i}>Row {x.line}: {x.w}</li>)}</ul>
            </div>
          )}
          {res.unknownColumns.length > 0 && <p className="hint">Ignored columns: {res.unknownColumns.join(', ')}.</p>}
          {split.updates.length > 0 && (
            <>
              <div className="section-title">Adds to events you have</div>
              <div className="card">
                {split.updates.slice(0, 40).map((u, i) => (
                  <div key={u.row.line} className="row" style={{ borderTop: i ? undefined : 0 }}>
                    <span className="kind-dot" style={{ width: 9, height: 9, background: KIND_COLOR[u.row.event.kind] }} />
                    <div className="main">
                      <div className="title" style={{ fontSize: 15 }}>{u.title}</div>
                      <div className="subtitle">{formatDate(u.row.event.date)} · adds {describePatch(u.patch, u.row, events.find((e) => e.id === u.id))}</div>
                    </div>
                  </div>
                ))}
                {split.updates.length > 40 && <div className="row"><div className="main muted">…and {split.updates.length - 40} more</div></div>}
              </div>
            </>
          )}
          {split.fresh.length > 0 && <div className="section-title">New</div>}
          {split.fresh.length > 0 && (
            <div className="card">
              {split.fresh.slice(0, 60).map((r, i) => (
                <div key={r.line} className="row" style={{ borderTop: i ? undefined : 0 }}>
                  <span className="kind-dot" style={{ width: 9, height: 9, background: KIND_COLOR[r.event.kind] }} />
                  <div className="main">
                    <div className="title" style={{ fontSize: 15 }}>{eventTitle({ ...r.event, id: '', createdAt: '', updatedAt: '' })}</div>
                    <div className="subtitle">{formatDate(r.event.date)}{r.venue ? ` · ${r.venue.name}${r.venue.city ? `, ${r.venue.city}` : ''}` : ''}{r.event.league ? ` · ${leagueLabel(r.event.league)}` : ''}</div>
                  </div>
                </div>
              ))}
              {split.fresh.length > 60 && <div className="row"><div className="main muted">…and {split.fresh.length - 60} more</div></div>}
            </div>
          )}
          <div className="sheet-actions">
            <button className="btn primary block" disabled={!split.fresh.length && !split.updates.length} onClick={doImport}>
              {split.fresh.length || split.updates.length
                ? [split.fresh.length ? `Import ${plural(split.fresh.length, 'event')}` : '', split.updates.length ? `update ${plural(split.updates.length, 'event')}` : ''].filter(Boolean).join(', ').replace(/^u/, 'U')
                : 'Nothing new to import'}
            </button>
            <button className="btn block" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()}>Choose a different file</button>
          </div>
        </>
      )}
    </Sheet>
  );
}

function ColumnHelp() {
  const rows: [string, string][] = [
    ['Date', '2019-08-14, 14.08.2019, 14 Aug 2019 or Aug 14, 2019. Required.'],
    ['End date', 'Last day of a festival.'],
    ['Time', '20:00 or 8pm.'],
    ['Type', 'Concert, Festival, Sports, Theatre, Classical, Comedy or Other. Guessed if blank (teams → Sports, otherwise Concert).'],
    ['Event', 'Name of the show, production or festival.'],
    ['Headliners, Support', 'Several names separated by ; (semicolon).'],
    ['Tour', ''],
    ['League', 'e.g. NFL, MLB, Premier League, Bundesliga, AFL. Needed to fetch a box score.'],
    ['Away, Home', 'Team names. Cheering for: either team name, or home/away.'],
    ['Score', 'away–home, e.g. 2-1. Replaced if the box score is fetched.'],
    ['Venue, City, Region, Country', 'Venues without coordinates are located on the map after importing.'],
    ['Latitude, Longitude', 'Optional.'],
    ['GA, Section, Row, Seat, Entrance', 'GA: yes for general admission.'],
    ['Paid, Currency, Tickets, Bought from', 'Paid is the total. Currency is a code like EUR; a € £ or $ in Paid also works.'],
    ['Went with', 'Names separated by ;'],
    ['Rating', '1 to 5.'],
    ['Setlist', 'Songs separated by " / ". Usually easier to fetch from setlist.fm after importing.'],
    ['Notes', ''],
  ];
  return (
    <div className="card" style={{ marginTop: 10 }}>
      {rows.map(([k, v], i) => <div key={k} className="row" style={{ borderTop: i ? undefined : 0, alignItems: 'flex-start' }}><div style={{ width: 120, flexShrink: 0, fontWeight: 600, fontSize: 14 }}>{k}</div><div className="muted" style={{ fontSize: 13 }}>{v}</div></div>)}
    </div>
  );
}

/* ---------------- Fill in details ---------------- */

/** "Mayday Parade, the seat and the price": what an update adds, in words. */
function describePatch(p: Partial<LiveEvent>, row: ImportResult['rows'][number], cur?: LiveEvent): string {
  const parts: string[] = [];
  const added = p.performers?.slice(cur?.performers.length ?? 0).map((x) => x.name) ?? [];
  if (added.length) parts.push(added.join(', '));
  if (p.seat) parts.push('the seat');
  if (p.ticket) parts.push(p.ticket.price !== undefined && cur?.ticket.price === undefined ? 'the price' : 'ticket details');
  if (p.time) parts.push('the time');
  if (p.tour) parts.push('the tour');
  if (p.companions) parts.push('who you went with');
  if (p.notes) parts.push('notes');
  if (p.setlist) parts.push('the setlist');
  if (!cur?.venueId && row.venue) parts.push('the venue');
  const rest = Object.keys(p).filter((k) => !['performers', 'seat', 'ticket', 'time', 'tour', 'companions', 'notes', 'setlist'].includes(k)).length;
  if (rest) parts.push('other details');
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

export function EnrichSheet({ onClose }: { onClose: () => void }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const [retry, setRetry] = useState(false);
  const [busy, setBusy] = useState<null | 'setlists' | 'scores' | 'venues' | 'races'>(null);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<Record<string, string>>({});
  // Recomputed when events/venues change (deps are there on purpose).
  const plan = useMemo(() => setlistPlan(retry), [events, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const { openerSets } = plan;
  const nights = plan.nights;
  const games = useMemo(() => boxScoreCandidates(retry), [events, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const gps = useMemo(() => raceCandidates(retry), [events, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasF1 = events.some((e) => e.league === 'f1');
  const places = useMemo(() => unlocatedVenues(), [venues]); // eslint-disable-line react-hooks/exhaustive-deps
  const noLeague = events.filter((e) => e.kind === 'sports' && e.date <= today() && !e.boxScore && !leagueById(e.league) && !isRacing(e.league)).length;
  const skippedBefore = useMemo(() => events.filter((e) => e.checked?.setlist || e.checked?.boxScore || e.checked?.lineup || e.checked?.race || e.performers.some((p) => p.checked)).length, [events]);

  const say = (k: string, s: BulkSummary, what: string) => setResult((r) => ({
    ...r,
    [k]: [
      `Found ${plural(s.found, what)}.`,
      s.openers ? `Added ${plural(s.openers, 'opener')} from setlist.fm.` : '',
      s.noSongs ? `${plural(s.noSongs, 'show')} listed on setlist.fm without songs yet.` : '',
      s.notFound ? `${s.notFound} not found.` : '',
      s.failed ? `${s.failed} couldn't be checked; run it again later.` : '',
      s.stopped ? `Stopped: ${s.stopped}` : '',
    ].filter(Boolean).join(' '),
  }));

  const run = async (k: 'setlists' | 'scores' | 'venues' | 'races') => {
    setBusy(k); setStatus('');
    try {
      if (k === 'setlists') {
        const state = await lookupJobState();
        if (state !== 'current') { setResult((r) => ({ ...r, setlists: state === 'outdated' ? 'Update the lookup job first (Settings → Setlists & box scores → Update it).' : 'Install the lookup job first (Settings → Setlists & box scores).' })); return; }
        say(k, await bulkSetlists(plan, setStatus), 'setlist');
      } else if (k === 'races') {
        say(k, await bulkRaces(gps, setStatus), 'race result');
      } else if (k === 'scores') {
        say(k, await bulkBoxScores(games, setStatus), 'box score');
      } else {
        const r = await locateVenues(setStatus);
        setResult((x) => ({ ...x, venues: `Placed ${plural(r.found, 'venue')} on the map.${r.missed ? ` ${plural(r.missed, 'venue')} not found exactly; those are pinned at their city where possible. Open one from an event to place it by hand.` : ''}` }));
      }
    } catch (e) {
      setResult((r) => ({ ...r, [k]: (e as Error).message }));
    } finally { setBusy(null); setStatus(''); }
  };

  // Roughly one search per night plus one per set still missing, and a GitHub job start per pass.
  const searches = plan.lineups.length + plan.jobs.length;
  const minutes = Math.max(1, Math.ceil((searches * 0.7 + 40 * Math.min(3, 1 + Math.floor(searches / 200))) / 60));
  return (
    <Sheet title="Fill in details" onClose={onClose}>
      <p className="hint" style={{ margin: '0 4px 14px' }}>Look up what's missing for past events in one go. You can keep using the app meanwhile, but leave it open until each lookup finishes.</p>

      <div className="card card-pad enrich">
        <div className="enrich-head"><b>Setlists &amp; openers</b><span className="num">{nights}</span></div>
        <p className="hint">{nights
          ? <>{plural(nights, 'past show')} to look up on setlist.fm: {plan.jobs.length ? <>{plural(plan.jobs.length, 'missing set')}{openerSets ? <> ({plural(openerSets, 'opener')})</> : null}</> : 'no sets missing'}{plan.lineups.length ? <>, and {plural(plan.lineups.length, 'concert')} to check for openers you didn't list (everyone setlist.fm has at that venue that night)</> : null}.
            Through your backup repository: about {minutes} min. setlist.fm allows about 1,400 lookups a day.</>
          : 'Every past concert has its setlists and openers, or was looked up already.'}</p>
        {!relayReady() && <p className="hint err">Set up GitHub backup and the lookup job first.</p>}
        <button className="btn block" disabled={!!busy || !nights || !relayReady()} onClick={() => run('setlists')}>{busy === 'setlists' ? 'Looking up…' : `Look up ${plural(nights, 'show')}`}</button>
        {result.setlists && <p className="hint enrich-result">{result.setlists}</p>}
      </div>

      {hasF1 && (
        <div className="card card-pad enrich">
          <div className="enrich-head"><b>Formula 1 results</b><span className="num">{gps.length}</span></div>
          <p className="hint">{gps.length ? 'Grand Prix events without results: matched to that weekend by date, with the race, sprint and qualifying, and the circuit on the map.' : 'Every past Grand Prix has its results.'}</p>
          <button className="btn block" disabled={!!busy || !gps.length} onClick={() => run('races')}>{busy === 'races' ? 'Looking up…' : `Find ${plural(gps.length, 'race result')}`}</button>
          {result.races && <p className="hint enrich-result">{result.races}</p>}
        </div>
      )}

      <div className="card card-pad enrich">
        <div className="enrich-head"><b>Box scores</b><span className="num">{games.length}</span></div>
        <p className="hint">{games.length ? 'Games with a league and both teams, matched on ESPN by date and team names.' : 'No games waiting for a box score.'}
          {noLeague > 0 && <> {plural(noLeague, 'game')} without a known league can't be matched; set the league on the event.</>}</p>
        <button className="btn block" disabled={!!busy || !games.length} onClick={() => run('scores')}>{busy === 'scores' ? 'Looking up…' : `Find ${plural(games.length, 'box score')}`}</button>
        {result.scores && <p className="hint enrich-result">{result.scores}</p>}
      </div>

      <div className="card card-pad enrich">
        <div className="enrich-head"><b>Venues on the map</b><span className="num">{places.length}</span></div>
        <p className="hint">{places.length ? 'Venues with no location, or only their city\'s. Looked up on OpenStreetMap, one a second.' : 'Every venue is on the map.'}</p>
        {places.length > 0 && (
          <ul className="unlocated">
            {places.map((v) => (
              <li key={v.id}><a className="link" href={`#/venue/${encodeURIComponent(v.id)}`}>{v.name}</a><span className="muted">{[v.city, v.country].filter(Boolean).join(', ') ? ` · ${[v.city, v.country].filter(Boolean).join(', ')}` : ''}{v.lat !== undefined ? ' · city only' : ''}</span></li>
            ))}
          </ul>
        )}
        <button className="btn block" disabled={!!busy || !places.length} onClick={() => run('venues')}>{busy === 'venues' ? 'Locating…' : `Locate ${plural(places.length, 'venue')}`}</button>
        {result.venues && <p className="hint enrich-result">{result.venues}</p>}
      </div>

      {busy && <div className="banner enrich-status">{status || 'Working…'}</div>}
      {skippedBefore > 0 && (
        <label className="check-row">
          <input type="checkbox" checked={retry} onChange={(e) => setRetry(e.target.checked)} />
          <span>Also try again for events that weren't found last time</span>
        </label>
      )}
    </Sheet>
  );
}
