import { useEffect, useRef, useState } from 'react';
import { today } from '../core/dates';
import { eventsCsv } from '../core/csv';
import { guessCurrency } from '../core/format';
import type { MapStyle, Theme } from '../core/types';
import { backupText, forgetSyncBase, openBackupText } from '../state/backup';
import { installLookupJob, lookupJobState, type JobState, lookupScript, lookupWorkflow, SCRIPT_PATH, WORKFLOW_PATH } from '../state/lookup';
import { useFxStore } from '../state/fx';
import { searchPlaces, type Place } from '../core/geocode';
import { selectData, useStore } from '../state/store';
import { askPassphrase, Seg, Sheet, shareOrDownload, toast } from './common';
import { EncryptionCard } from './Encryption';
import { Icon } from './icons';
import { GitHubBackupCard } from './GitHubBackup';
import { EnrichSheet, ImportSheet } from './ImportExport';

export function SettingsScreen() {
  const settings = useStore((s) => s.settings);
  const set = useStore((s) => s.setSettings);
  return (
    <>
      <div className="section-title">Backup</div>
      <GitHubBackupCard />
      <EncryptionCard />

      <div className="section-title">Setlists & box scores</div>
      <LookupCard />

      <div className="section-title">Tour alerts</div>
      <a className="card card-pad tile-link" href="#/tours">
        <div className="toggle-row" style={{ borderTop: 0, padding: 0 }}><span><b>Tour dates near you</b></span><Icon.chev /></div>
        <p className="hint" style={{ margin: '6px 2px 0' }}>Upcoming shows for artists you've seen, from Ticketmaster, through the lookup job. Needs a free Ticketmaster key saved as the <code>TICKETMASTER_API_KEY</code> secret in your backup repository.</p>
      </a>

      <div className="section-title">Appearance</div>
      <div className="card card-pad">
        <Seg<Theme> value={settings.theme ?? 'system'} onChange={(v) => set({ theme: v })}
          options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <p className="hint" style={{ margin: '10px 2px 0' }}>System follows your iPhone's Light/Dark setting. This choice is kept on this device only.</p>
      </div>

      <div className="section-title">Map</div>
      <div className="card card-pad">
        <Seg<MapStyle> value={settings.mapStyle ?? 'minimal'} onChange={(v) => set({ mapStyle: v })}
          options={[{ value: 'minimal', label: 'Minimal' }, { value: 'detailed', label: 'Detailed' }]} />
        <p className="hint" style={{ margin: '10px 2px 0' }}>
          {(settings.mapStyle ?? 'minimal') === 'minimal'
            ? 'Country outlines built into the app. Works offline.'
            : 'Streets and labels from OpenFreeMap (OpenStreetMap data). Needs a connection; falls back to minimal offline.'}
        </p>
      </div>

      <div className="section-title">Home</div>
      <HomeCard />

      <div className="section-title">Currency</div>
      <CurrencyCard />

      <div className="section-title">Import past events</div>
      <ImportCard />

      <div className="section-title">Data</div>
      <DataCard />

      <p className="hint" style={{ textAlign: 'center', marginTop: 24 }}>
        Encore keeps your data on this device. Setlists from <a className="link" href="https://www.setlist.fm" target="_blank" rel="noreferrer">setlist.fm</a>,
        scores from ESPN, places from <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, outlines from Natural Earth.
      </p>
      <p className="hint faint" style={{ textAlign: 'center', margin: '6px 0 0' }}>Version {__APP_VERSION__}</p>
    </>
  );
}

const CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'CHF', 'JPY', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'SGD', 'HKD', 'MXN', 'BRL', 'ZAR', 'INR', 'KRW', 'CNY'];

function CurrencyCard() {
  const chosen = useStore((s) => s.settings.currency);
  const used = useStore((s) => [...new Set(s.events.map((e) => e.ticket.currency).filter(Boolean) as string[])].sort().join(','));
  const base = chosen || guessCurrency();
  const others = used.split(',').filter((c) => c && c !== base);
  const fxError = useFxStore((s) => s.error);
  return (
    <div className="card card-pad">
      <label className="field" style={{ marginBottom: 0 }}><span className="lbl">Your currency</span>
        <select className="input" value={base} onChange={(e) => useStore.getState().setSettings({ currency: e.target.value })}>
          {[...new Set([base, ...CURRENCIES])].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <p className="hint" style={{ margin: '10px 2px 0' }}>
        New tickets start in {base}, and the total spent in Passport is shown in it.
        {!chosen && ' (Picked from your iPhone\'s region until you choose one.)'}
        {others.length > 0 && <> Tickets in {others.join(', ')} are converted at the ECB exchange rate on the day of each event.</>}
        {' '}A ticket keeps the currency it was entered in; change it on the event if it's wrong.
      </p>
      {fxError && others.length > 0 && <p className="hint err" style={{ margin: '8px 2px 0' }}>{fxError}. Totals count those tickets 1:1 until rates load.</p>}
    </div>
  );
}

function LookupCard() {
  const cfg = useStore((s) => s.settings.githubBackup);
  const [state, setState] = useState<'unknown' | 'checking' | JobState>('unknown');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!cfg?.token) return;
    setState('checking');
    lookupJobState().then(setState).catch(() => setState('unknown'));
  }, [cfg?.token, cfg?.owner, cfg?.repo]);

  const install = async () => {
    setBusy(true); setError('');
    try { const was = state; await installLookupJob(); setState('current'); toast(was === 'outdated' ? 'Lookup job updated' : 'Lookup job added to your backup repository'); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const repoUrl = cfg ? `https://github.com/${cfg.owner}/${cfg.repo}` : '';
  return (
    <div className="card card-pad">
      <p className="hint" style={{ margin: '0 2px 12px' }}>
        Box scores come straight from ESPN. setlist.fm doesn't accept requests from web apps, so Encore asks a small GitHub Actions job in your
        private backup repository to fetch setlists for it (it takes 20–40 seconds). The job runs only when you search.
      </p>
      {!cfg?.token && <div className="banner">Set up GitHub backup above first.</div>}
      {cfg?.token && (
        <>
          <ol className="steps" style={{ marginBottom: 12 }}>
            <li>
              Lookup job: {state === 'current' ? <b className="pos">installed ✓</b> : state === 'checking' ? 'checking…' : state === 'missing' ? <b>not installed</b> : state === 'outdated' ? <b>update available</b> : 'unknown'}
              {state !== 'current' && state !== 'checking' && <> <button className="link" disabled={busy} onClick={install}>{busy ? 'Installing…' : state === 'outdated' ? 'Update it (adds tour dates)' : 'Install it'}</button></>}
            </li>
            <li>
              Get a free API key at <a className="link" href="https://www.setlist.fm/settings/api" target="_blank" rel="noreferrer">setlist.fm → Settings → API</a> (sign in, then apply for a non-commercial key).
            </li>
            <li>
              In the backup repository, open <a className="link" href={`${repoUrl}/settings/secrets/actions/new`} target="_blank" rel="noreferrer">Settings → Secrets and variables → Actions → New repository secret</a>.
              Name it <code>SETLISTFM_API_KEY</code> and paste the key.
            </li>
          </ol>
          {error && <p className="hint err">{error}</p>}
          <button className="link" style={{ fontSize: 14 }} onClick={() => setManual(true)}>Add the job by hand instead</button>
        </>
      )}
      {manual && (
        <Sheet title="Add the lookup job by hand" onClose={() => setManual(false)}>
          <p className="hint" style={{ margin: '0 4px 12px' }}>In your backup repository, create these two files (Add file → Create new file), with exactly these names and contents.</p>
          <CodeFile name={SCRIPT_PATH} text={lookupScript} />
          <CodeFile name={WORKFLOW_PATH} text={lookupWorkflow} />
        </Sheet>
      )}
    </div>
  );
}

function CodeFile({ name, text }: { name: string; text: string }) {
  return (
    <div className="card">
      <div className="card-head"><code style={{ fontSize: 13, wordBreak: 'break-all' }}>{name}</code>
        <button className="btn small" onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Copy failed'))}>Copy</button>
      </div>
      <pre className="code">{text}</pre>
    </div>
  );
}

function ImportCard() {
  const [sheet, setSheet] = useState<null | 'import' | 'enrich'>(null);
  const count = useStore((s) => s.events.length);
  return (
    <div className="card card-pad">
      <p className="hint" style={{ margin: '0 2px 12px' }}>
        Bring in shows from a spreadsheet: one row per event, made by hand or from your ticket emails. Then fetch their setlists, box scores and venue locations in one go.
      </p>
      <button className="btn primary block" onClick={() => setSheet('import')}>Import spreadsheet (CSV)…</button>
      <button className="btn block" style={{ marginTop: 8 }} disabled={!count} onClick={() => setSheet('enrich')}>Fill in setlists, scores &amp; venues…</button>
      {sheet === 'import' && <ImportSheet onClose={() => setSheet(null)} onDone={() => setSheet('enrich')} />}
      {sheet === 'enrich' && <EnrichSheet onClose={() => setSheet(null)} />}
    </div>
  );
}

function DataCard() {
  const sample = useStore((s) => !!s.settings.sample);
  const count = useStore((s) => s.events.length);
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirmErase, setConfirmErase] = useState(false);

  const exportJson = async () => {
    const text = await backupText(selectData(useStore.getState()), true);
    await shareOrDownload(`encore-${today()}.json`, text, 'application/json');
  };
  const exportCsv = () => shareOrDownload(`encore-events-${today()}.csv`, eventsCsv(selectData(useStore.getState())), 'text/csv');
  const importFile = async (f: File) => {
    try {
      const parsed = await openBackupText(await f.text(), askPassphrase);
      if (parsed === null) return;
      useStore.getState().importBackup(parsed);
      toast(`Restored ${useStore.getState().events.length} events`);
    } catch (e) { toast((e as Error).message); }
  };

  return (
    <div className="card card-pad">
      <div className="btn-row" style={{ marginBottom: 10 }}>
        <button className="btn" onClick={exportJson} disabled={!count}>Export backup</button>
        <button className="btn" onClick={() => fileRef.current?.click()}>Restore file…</button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
      <button className="btn block" onClick={exportCsv} disabled={!count}>Export spreadsheet (CSV)</button>
      <p className="hint" style={{ margin: '10px 2px 14px' }}>The backup file has everything, including setlists and box scores, and can be restored here. Save it to iCloud Drive from the share sheet.</p>
      {sample
        ? <button className="btn block" onClick={() => { useStore.getState().clearSample(); toast('Sample data removed'); }}>Remove sample data</button>
        : <button className="btn block" onClick={() => { useStore.getState().loadSample(); toast('Sample events added'); }}>Add sample data</button>}
      <button className="btn danger block" style={{ marginTop: 8 }} onClick={() => {
        if (!confirmErase) { setConfirmErase(true); return; }
        useStore.getState().resetAll(); forgetSyncBase(); setConfirmErase(false); toast('All events erased from this device');
      }}>{confirmErase ? 'Tap again to erase all events (GitHub backups are kept, and sync pauses)' : 'Erase all events'}</button>
    </div>
  );
}

/** Where you live: for distance travelled and tour dates near you. */
function HomeCard() {
  const home = useStore((s) => s.settings.home);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const search = async () => {
    setBusy(true); setError('');
    try { setHits(await searchPlaces(q.trim())); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card card-pad">
      <div className="toggle-row" style={{ borderTop: 0, padding: 0 }}>
        <span>{home ? <><b>{home.label}</b></> : <span className="faint">Not set</span>}</span>
        <button className="btn small" onClick={() => { setOpen(true); setQ(home?.label ?? ''); setHits(null); }}>{home ? 'Change' : 'Set home'}</button>
      </div>
      <p className="hint" style={{ margin: '10px 2px 0' }}>Your town or neighbourhood, not your address. It's used for the distance you've travelled to shows and for tour dates near you, and it's kept in your backup.</p>
      {open && (
        <Sheet title="Home" onClose={() => setOpen(false)}>
          <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) search(); }} className="search-row">
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Town or city" autoFocus />
            <button className="btn" disabled={busy || !q.trim()}>{busy ? '…' : 'Search'}</button>
          </form>
          {error && <p className="hint err">{error}</p>}
          {hits && hits.length === 0 && <p className="muted">Nothing found.</p>}
          {hits && hits.length > 0 && (
            <div className="card" style={{ marginTop: 10 }}>
              {hits.map((h, i) => (
                <button key={i} className="row" style={{ borderTop: i ? undefined : 0 }} onClick={() => {
                  useStore.getState().setSettings({ home: { label: [h.name, h.city !== h.name ? h.city : undefined, h.country].filter(Boolean).join(', '), lat: Math.round(h.lat! * 100) / 100, lng: Math.round(h.lng! * 100) / 100, ...(h.countryCode ? { countryCode: h.countryCode } : {}) } });
                  setOpen(false); toast('Home set');
                }} disabled={h.lat === undefined}>
                  <div className="main"><div className="title">{h.name}</div><div className="subtitle">{h.label}</div></div>
                </button>
              ))}
            </div>
          )}
          {home && <button className="btn block" style={{ marginTop: 12 }} onClick={() => { useStore.getState().setSettings({ home: undefined }); setOpen(false); }}>Clear home</button>}
        </Sheet>
      )}
    </div>
  );
}
