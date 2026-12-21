import { useMemo, useRef, useState } from 'react';
import { eventKey, readSheet, SheetError, templateCsv, type ImportResult } from '../core/csv';
import { formatDate, today } from '../core/dates';
import { leagueById } from '../core/espn';
import { guessCurrency, plural } from '../core/format';
import { eventTitle } from '../core/stats';
import { KIND_COLOR } from '../core/types';
import { boxScoreCandidates, bulkBoxScores, bulkSetlists, locateVenues, setlistCandidates, unlocatedVenues, type BulkSummary } from '../state/enrich';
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

  // New rows vs. duplicates (already in Encore, or repeated in the file).
  const split = useMemo(() => {
    const seen = new Set(events.map(eventKey));
    const fresh: ImportResult['rows'] = [], dupes: ImportResult['rows'] = [];
    for (const r of parsed.res?.rows ?? []) {
      const k = eventKey(r.event);
      if (seen.has(k)) dupes.push(r); else { seen.add(k); fresh.push(r); }
    }
    return { fresh, dupes };
  }, [parsed.res, events]);

  const pick = async (f: File) => { setName(f.name); setText(await f.text()); };
  const doImport = () => {
    const ids = useStore.getState().importEvents(split.fresh.map((r) => ({ event: r.event, venue: r.venue })));
    toast(`Imported ${plural(ids.length, 'event')}`);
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
            <div className="card"><div className="k">Already in Encore</div><div className="v num">{split.dupes.length}</div><div className="tile-sub">skipped</div></div>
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
          {split.fresh.length > 0 && (
            <div className="card">
              {split.fresh.slice(0, 60).map((r, i) => (
                <div key={r.line} className="row" style={{ borderTop: i ? undefined : 0 }}>
                  <span className="kind-dot" style={{ width: 9, height: 9, background: KIND_COLOR[r.event.kind] }} />
                  <div className="main">
                    <div className="title" style={{ fontSize: 15 }}>{eventTitle({ ...r.event, id: '', createdAt: '', updatedAt: '' })}</div>
                    <div className="subtitle">{formatDate(r.event.date)}{r.venue ? ` · ${r.venue.name}${r.venue.city ? `, ${r.venue.city}` : ''}` : ''}{r.event.league ? ` · ${leagueById(r.event.league)?.label ?? r.event.league}` : ''}</div>
                  </div>
                </div>
              ))}
              {split.fresh.length > 60 && <div className="row"><div className="main muted">…and {split.fresh.length - 60} more</div></div>}
            </div>
          )}
          <div className="sheet-actions">
            <button className="btn primary block" disabled={!split.fresh.length} onClick={doImport}>
              {split.fresh.length ? `Import ${plural(split.fresh.length, 'event')}` : 'Nothing new to import'}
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

export function EnrichSheet({ onClose }: { onClose: () => void }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const [retry, setRetry] = useState(false);
  const [busy, setBusy] = useState<null | 'setlists' | 'scores' | 'venues'>(null);
  const [status, setStatus] = useState('');
  const [result, setResult] = useState<Record<string, string>>({});
  // Recomputed when events/venues change (deps are there on purpose).
  const sets = useMemo(() => setlistCandidates(retry), [events, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const openerSets = sets.filter((j) => !j.main).length;
  const games = useMemo(() => boxScoreCandidates(retry), [events, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const places = useMemo(() => unlocatedVenues(), [venues]); // eslint-disable-line react-hooks/exhaustive-deps
  const noLeague = events.filter((e) => e.kind === 'sports' && e.date <= today() && !e.boxScore && !leagueById(e.league)).length;
  const skippedBefore = useMemo(() => events.filter((e) => e.checked?.setlist || e.checked?.boxScore || e.performers.some((p) => p.checked)).length, [events]);

  const say = (k: string, s: BulkSummary, what: string) => setResult((r) => ({
    ...r,
    [k]: [
      `Found ${plural(s.found, what)}.`,
      s.noSongs ? `${plural(s.noSongs, 'show')} listed on setlist.fm without songs yet.` : '',
      s.notFound ? `${s.notFound} not found.` : '',
      s.failed ? `${s.failed} couldn't be checked; run it again later.` : '',
      s.stopped ? `Stopped: ${s.stopped}` : '',
    ].filter(Boolean).join(' '),
  }));

  const run = async (k: 'setlists' | 'scores' | 'venues') => {
    setBusy(k); setStatus('');
    try {
      if (k === 'setlists') {
        const state = await lookupJobState();
        if (state !== 'current') { setResult((r) => ({ ...r, setlists: state === 'outdated' ? 'Update the lookup job first (Settings → Setlists & box scores → Update it).' : 'Install the lookup job first (Settings → Setlists & box scores).' })); return; }
        say(k, await bulkSetlists(sets, setStatus), 'setlist');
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

  const minutes = Math.max(1, Math.ceil((sets.length * 0.7 + 40 * Math.ceil(sets.length / 200)) / 60));
  return (
    <Sheet title="Fill in details" onClose={onClose}>
      <p className="hint" style={{ margin: '0 4px 14px' }}>Look up what's missing for past events in one go. You can keep using the app meanwhile, but leave it open until each lookup finishes.</p>

      <div className="card card-pad enrich">
        <div className="enrich-head"><b>Setlists</b><span className="num">{sets.length}</span></div>
        <p className="hint">{sets.length
          ? <>Sets missing from past concerts and festivals{openerSets ? <>, including {plural(openerSets, 'opener')}</> : null}. Fetched from setlist.fm through your backup repository: about {minutes} min{sets.length > 200 ? ` in ${Math.ceil(sets.length / 200)} runs` : ''}. setlist.fm allows about 1,400 lookups a day.</>
          : 'Every past concert has a setlist, or was looked up already.'}</p>
        {!relayReady() && <p className="hint err">Set up GitHub backup and the lookup job first.</p>}
        <button className="btn block" disabled={!!busy || !sets.length || !relayReady()} onClick={() => run('setlists')}>{busy === 'setlists' ? 'Looking up…' : `Find ${plural(sets.length, 'setlist')}`}</button>
        {result.setlists && <p className="hint enrich-result">{result.setlists}</p>}
      </div>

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
