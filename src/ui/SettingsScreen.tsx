import { useEffect, useRef, useState } from 'react';
import { today } from '../core/dates';
import { eventsCsv } from '../core/csv';
import { guessCurrency } from '../core/format';
import type { MapStyle } from '../core/types';
import { backupText, openBackupText } from '../state/backup';
import { installLookupJob, lookupJobInstalled, lookupScript, lookupWorkflow, SCRIPT_PATH, WORKFLOW_PATH } from '../state/lookup';
import { selectData, useStore } from '../state/store';
import { askPassphrase, Seg, Sheet, shareOrDownload, toast } from './common';
import { EncryptionCard } from './Encryption';
import { GitHubBackupCard } from './GitHubBackup';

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

      <div className="section-title">Tickets</div>
      <div className="card card-pad">
        <label className="field" style={{ marginBottom: 0 }}><span className="lbl">Default currency</span>
          <input className="input" value={settings.currency ?? ''} placeholder={guessCurrency()} maxLength={3}
            onChange={(e) => set({ currency: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') || undefined })} />
        </label>
      </div>

      <div className="section-title">Data</div>
      <DataCard />

      <p className="hint" style={{ textAlign: 'center', marginTop: 24 }}>
        Encore keeps your data on this device. Setlists from <a className="link" href="https://www.setlist.fm" target="_blank" rel="noreferrer">setlist.fm</a>,
        scores from ESPN, places from <a className="link" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, outlines from Natural Earth.
      </p>
    </>
  );
}

function LookupCard() {
  const cfg = useStore((s) => s.settings.githubBackup);
  const [state, setState] = useState<'unknown' | 'checking' | 'installed' | 'missing'>('unknown');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);

  useEffect(() => {
    if (!cfg?.token) return;
    setState('checking');
    lookupJobInstalled().then((ok) => setState(ok ? 'installed' : 'missing')).catch(() => setState('unknown'));
  }, [cfg?.token, cfg?.owner, cfg?.repo]);

  const install = async () => {
    setBusy(true); setError('');
    try { await installLookupJob(); setState('installed'); toast('Lookup job added to your backup repository'); }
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
              Lookup job: {state === 'installed' ? <b className="pos">installed ✓</b> : state === 'checking' ? 'checking…' : state === 'missing' ? <b>not installed</b> : 'unknown'}
              {state !== 'installed' && <> <button className="link" disabled={busy} onClick={install}>{busy ? 'Installing…' : 'Install it'}</button></>}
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
        useStore.getState().resetAll(); setConfirmErase(false); toast('All events erased from this device');
      }}>{confirmErase ? 'Tap again to erase all events (GitHub backups are kept)' : 'Erase all events'}</button>
    </div>
  );
}
