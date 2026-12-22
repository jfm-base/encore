import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { pendingChanges } from '../core/sync';
import { plural } from '../core/format';
import { formatDate, timeAgo } from '../core/dates';
import { OfflineError, checkRepo, listBackups, parseRepo, tokenExpiry, type RemoteBackup } from '../core/github';
import { backupToGitHub, hasRealData, primeSyncBase, restoreFromGitHub, useSyncBase } from '../state/backup';
import { useStore } from '../state/store';
import { isSampleId } from '../core/sample';
import { Sheet, Toggle, askPassphrase, toast } from './common';

export function GitHubBackupCard() {
  const cfg = useStore((s) => s.settings.githubBackup);
  const setSettings = useStore((s) => s.setSettings);
  const [repoInput, setRepoInput] = useState(cfg ? `${cfg.owner}/${cfg.repo}` : '');
  const [token, setToken] = useState('');
  const [expires, setExpires] = useState(cfg?.tokenExpiresAt ?? '');
  const [busy, setBusy] = useState<null | 'connect' | 'backup' | 'list'>(null);
  const [error, setError] = useState('');
  const [showHelp, setShowHelp] = useState(!cfg);
  const [list, setList] = useState<RemoteBackup[] | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const base = useSyncBase((s) => s.base);
  const data = useStore(useShallow((s) => ({ events: s.events, venues: s.venues, settings: s.settings, deleted: s.deleted })));
  useEffect(() => { primeSyncBase(); }, [cfg?.owner, cfg?.repo]);
  const pending = useMemo(() => pendingChanges(data, base), [data, base]);

  const connect = async () => {
    setError('');
    const parsed = parseRepo(repoInput);
    if (!parsed) { setError('Enter the repository as owner/name, e.g. jsmith/encore-backups.'); return; }
    const tok = token.trim() || cfg?.token || '';
    if (!tok) { setError('Paste your access token.'); return; }
    setBusy('connect');
    try {
      const r = await checkRepo({ ...parsed, token: tok });
      if (!r.private) { setError(`${r.fullName} is public. Use a private repository so your data stays private.`); return; }
      if (!r.canWrite) { setError('This token can\'t write to the repository. Give it "Contents: Read and write".'); return; }
      // A new token gets the date typed with it; otherwise keep (or update) the stored one.
      setSettings({ githubBackup: { ...cfg, ...parsed, token: tok, enabled: true, defaultBranch: r.defaultBranch, tokenExpiresAt: expires || (token.trim() ? undefined : cfg?.tokenExpiresAt), lastError: undefined } });
      setToken('');
      setShowHelp(false);
      // A new device: sync brings in your events from the latest backup (it never uploads an empty app).
      const had = hasRealData();
      await backupToGitHub(!had ? false : true);
      const n = useStore.getState().events.filter((e) => !isSampleId(e.id)).length;
      toast(had ? 'Connected. Synced with GitHub' : n ? `Connected. ${n} events synced from GitHub` : 'Connected. Backups start once you add an event');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const backupNow = async () => {
    setBusy('backup');
    try { const r = await backupToGitHub(); toast(r === 'disabled' ? 'Sync is paused. Turn it on first.' : 'Synced with GitHub'); }
    catch (e) { toast(e instanceof OfflineError ? 'You\'re offline. Your changes are saved here and will sync later.' : (e as Error).message); }
    finally { setBusy(null); }
  };

  const openRestore = async () => {
    if (!cfg) return;
    setBusy('list');
    try { setList(await listBackups(cfg)); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(null); }
  };

  if (cfg) {
    return (
      <div className="card">
        <div className="toggle-row" style={{ borderTop: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div>GitHub backup and sync</div>
            <div className="muted" style={{ fontSize: 13, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>{cfg.owner}/{cfg.repo}</div>
          </div>
          <Toggle label="Automatic GitHub backup" on={cfg.enabled} onChange={(v) => setSettings({ githubBackup: { ...cfg, enabled: v } })} />
        </div>
        <div className="card-pad" style={{ paddingTop: 0 }}>
          {cfg.enabled && cfg.offline
            ? <p className="hint" style={{ margin: '0 2px 12px' }}>
                <b>Offline.</b> {pending ? `${plural(pending, 'change')} saved on this device` : 'Everything is saved on this device'} and will sync when you're back online. Last synced: <b>{timeAgo(cfg.lastSyncAt ?? cfg.lastBackupAt)}</b>.
              </p>
            : cfg.lastError
            ? <div className="banner err" style={{ marginBottom: 12 }}>{cfg.lastError}{pending ? ` ${plural(pending, 'change')} on this device waiting to sync.` : ''}</div>
            : <p className="hint" style={{ margin: '0 2px 12px' }}>
                {cfg.enabled ? 'Keeps this device and your others (phone, computer) in step: it syncs when you open the app, every few minutes while it\'s open, and shortly after each change. ' : 'Paused. '}
                Last synced: <b>{timeAgo(cfg.lastSyncAt ?? cfg.lastBackupAt)}</b>.
              </p>}
          <TokenExpiryLine expiresAt={cfg.tokenExpiresAt} onSet={(d) => { setExpires(d); setSettings({ githubBackup: { ...cfg, tokenExpiresAt: d || undefined } }); }} />
          <div className="btn-row">
            <button className="btn primary" onClick={backupNow} disabled={!!busy}>{busy === 'backup' ? 'Syncing…' : 'Sync now'}</button>
            <button className="btn" onClick={openRestore} disabled={!!busy}>{busy === 'list' ? 'Loading…' : 'Restore…'}</button>
          </div>
          <details style={{ marginTop: 12 }}>
            <summary className="muted" style={{ fontSize: 14, cursor: 'pointer' }}>Change repository or token</summary>
            <div style={{ marginTop: 12 }}>
              <ConnectFields repoInput={repoInput} setRepoInput={setRepoInput} token={token} setToken={setToken} expires={expires} setExpires={setExpires} hasToken />
              {error && <p className="hint err">{error}</p>}
              <button className="btn block" onClick={connect} disabled={!!busy}>{busy === 'connect' ? 'Checking…' : 'Save changes'}</button>
              <button className="btn danger block" style={{ marginTop: 8 }}
                onClick={() => { if (confirmDisconnect) { setSettings({ githubBackup: undefined }); setRepoInput(''); toast('GitHub backup disconnected'); } else setConfirmDisconnect(true); }}>
                {confirmDisconnect ? 'Tap again to disconnect (backups in GitHub are kept)' : 'Disconnect'}
              </button>
            </div>
          </details>
        </div>
        {list && <RestoreSheet list={list} onClose={() => setList(null)} />}
      </div>
    );
  }

  return (
    <div className="card card-pad">
      <div style={{ fontWeight: 600, marginBottom: 6 }}>Automatic GitHub backup</div>
      <p className="hint" style={{ margin: '0 2px 12px' }}>
        Saves a dated backup to a <b>private</b> GitHub repository whenever your data changes, so you never have to remember.
      </p>
      <button className="link" style={{ fontSize: 14, marginBottom: 12 }} onClick={() => setShowHelp(!showHelp)}>{showHelp ? 'Hide setup steps' : 'Show setup steps'}</button>
      {showHelp && <SetupSteps />}
      <ConnectFields repoInput={repoInput} setRepoInput={setRepoInput} token={token} setToken={setToken} expires={expires} setExpires={setExpires} />
      {error && <p className="hint err">{error}</p>}
      <button className="btn primary block" onClick={connect} disabled={!!busy}>{busy === 'connect' ? 'Connecting…' : 'Connect and back up'}</button>
    </div>
  );
}

function ConnectFields({ repoInput, setRepoInput, token, setToken, expires, setExpires, hasToken }: {
  repoInput: string; setRepoInput: (s: string) => void; token: string; setToken: (s: string) => void;
  expires: string; setExpires: (s: string) => void; hasToken?: boolean;
}) {
  return (
    <>
      <label className="field"><span className="lbl">Private repository</span>
        <input className="input" value={repoInput} onChange={(e) => setRepoInput(e.target.value)} placeholder="your-username/encore-backups" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </label>
      <label className="field"><span className="lbl">Access token</span>
        <input className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={hasToken ? 'Leave blank to keep the current token' : 'github_pat_…'} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </label>
      <label className="field"><span className="lbl">Token expires on</span>
        <input className="input" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      <p className="hint">GitHub shows the date when you create the token. The app reminds you two weeks before it stops working.</p>
    </>
  );
}

function SetupSteps() {
  return (
    <ol className="steps" style={{ marginBottom: 14 }}>
      <li>On github.com, tap <b>+</b> → <b>New repository</b>. Name it e.g. <code>encore-backups</code>, choose <b>Private</b>, and create it. (An existing private backup repository works too: Encore keeps everything in an <code>encore/</code> folder.)</li>
      <li>Go to <a className="link" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Settings → Developer settings → Fine-grained tokens → Generate new token</a>.</li>
      <li>Name it "Encore". Set an expiration (up to a year; the app tells you when it stops working).</li>
      <li>Under <b>Repository access</b>, choose <b>Only select repositories</b> and pick your backup repository.</li>
      <li>Under <b>Repository permissions</b>, set <b>Contents</b>, <b>Actions</b> and <b>Workflows</b> to <b>Read and write</b>. (Contents is for backups; the other two let the app install and run the setlist lookup job.)</li>
      <li>Generate the token, copy it, and paste it below with the repository name.</li>
    </ol>
  );
}

function RestoreSheet({ list, onClose }: { list: RemoteBackup[]; onClose: () => void }) {
  const [picked, setPicked] = useState<RemoteBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const restore = async () => {
    if (!picked) return;
    setBusy(true);
    try { if (await restoreFromGitHub(picked.path, askPassphrase)) { toast(`Restored backup from ${formatDate(picked.date)}`); onClose(); } }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Sheet title="Restore from GitHub" onClose={onClose}>
      {list.length === 0 && <p className="muted" style={{ textAlign: 'center' }}>No backups found in this repository yet.</p>}
      {list.length > 0 && (
        <>
          <p className="hint" style={{ margin: '0 4px 12px' }}>Restoring replaces everything in the app with the chosen backup, on this device and (once they sync) your other devices.</p>
          <div className="card">
            {list.map((b, i) => (
              <button key={b.path} className="row" style={{ borderTop: i ? undefined : 0, background: picked?.path === b.path ? 'var(--card-2)' : undefined }} onClick={() => setPicked(b)}>
                <div className="main"><div className="title" style={{ fontSize: 15 }}>{formatDate(b.date)}</div></div>
                <div className="end"><div className="s">{(b.size / 1024).toFixed(0)} KB{picked?.path === b.path ? ' ✓' : ''}</div></div>
              </button>
            ))}
          </div>
          <button className="btn primary block" disabled={!picked || busy} onClick={restore}>
            {busy ? 'Restoring…' : picked ? `Restore ${formatDate(picked.date)}` : 'Choose a backup'}
          </button>
        </>
      )}
    </Sheet>
  );
}

/** Shows when the token expires, or asks for the date if it isn't known. */
function TokenExpiryLine({ expiresAt, onSet }: { expiresAt?: string; onSet: (d: string) => void }) {
  const [d, setD] = useState('');
  const e = tokenExpiry(expiresAt);
  if (e.state === 'unknown') {
    return (
      <div className="banner" style={{ flexDirection: 'column', gap: 8 }}>
        <div>When does your access token expire? Add the date and the app will remind you before backups stop. It's on github.com › Settings › Developer settings › Fine-grained tokens.</div>
        <div className="btn-row">
          <input className="input" type="date" value={d} onChange={(ev) => setD(ev.target.value)} aria-label="Token expiry date" />
          <button className="btn" disabled={!d} onClick={() => { onSet(d); toast('Expiry date saved'); }}>Save</button>
        </div>
      </div>
    );
  }
  return (
    <p className={`hint ${e.state !== 'ok' ? 'err' : ''}`} style={{ margin: '0 2px 12px' }}>
      Token {e.state === 'expired' ? 'expired' : 'expires'} {formatDate(e.date)}
      {e.state === 'expired' ? '. Make a new token and paste it under "Change repository or token".' : e.state === 'soon' ? ` (in ${e.days} day${e.days === 1 ? '' : 's'}). Make a new one and paste it under "Change repository or token".` : ` (in ${e.days} days).`}
      {' '}<button className="link" onClick={() => onSet('')}>Change date</button>
    </p>
  );
}

/** Home-screen warning when the GitHub token is about to expire or has expired. */
export function TokenExpiryBanner() {
  const cfg = useStore((s) => s.settings.githubBackup);
  if (!cfg?.enabled) return null;
  const e = tokenExpiry(cfg.tokenExpiresAt);
  if (e.state !== 'soon' && e.state !== 'expired') return null;
  return (
    <div className="banner due-banner">
      <div style={{ flex: 1 }}>
        <b>{e.state === 'expired' ? 'GitHub backups have stopped.' : `GitHub token expires in ${e.days} day${e.days === 1 ? '' : 's'}.`}</b>
        <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>Make a new fine-grained token on GitHub and paste it in Settings › Backup.</div>
      </div>
      <a className="btn small" href="#/settings">Settings</a>
    </div>
  );
}
