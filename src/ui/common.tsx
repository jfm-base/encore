import { useEffect, useState, type ReactNode } from 'react';
import { KIND_COLOR, KIND_SHORT, KINDS, type Kind } from '../core/types';
import { Icon } from './icons';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className="sheet" role="dialog" aria-label={title}>
        <div className="grabber" />
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon.close /></button>
          <h3>{title}</h3>
          <div style={{ width: 38 }} />
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </>
  );
}

export function Seg<T extends string>({ value, options, onChange, wrap }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; wrap?: boolean;
}) {
  return (
    <div className={`seg ${wrap ? 'wrap' : ''}`}>
      {options.map((o) => (
        <button type="button" key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />;
}


export function KindDot({ kind, size = 10 }: { kind: Kind; size?: number }) {
  return <span className="kind-dot" style={{ width: size, height: size, background: KIND_COLOR[kind] }} aria-hidden />;
}

/** Filter chips: all kinds, or one. */
export function KindChips({ value, onChange, counts }: { value: Kind | 'all'; onChange: (k: Kind | 'all') => void; counts?: Partial<Record<Kind, number>> }) {
  const shown = counts ? KINDS.filter((k) => counts[k]) : KINDS;
  return (
    <div className="chips">
      <button className={`chip ${value === 'all' ? 'on' : ''}`} onClick={() => onChange('all')}>All</button>
      {shown.map((k) => (
        <button key={k} className={`chip ${value === k ? 'on' : ''}`} onClick={() => onChange(value === k ? 'all' : k)}>
          <KindDot kind={k} size={8} /> {KIND_SHORT[k]}
        </button>
      ))}
    </div>
  );
}

export function Stars({ value, onChange, size = 22 }: { value?: number; onChange?: (v: number | undefined) => void; size?: number }) {
  return (
    <div className="stars" role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} disabled={!onChange} aria-label={`${n} star${n > 1 ? 's' : ''}`} className={(value ?? 0) >= n ? 'on' : ''}
          style={{ width: size, height: size }} onClick={() => onChange?.(value === n ? undefined : n)}><Icon.star /></button>
      ))}
    </div>
  );
}

/** Free-text tokens (performers, companions) as removable chips with an add field. */
export function TokenInput({ values, onChange, placeholder, render }: { values: string[]; onChange: (v: string[]) => void; placeholder: string; render?: (v: string, i: number) => ReactNode }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setDraft('');
  };
  return (
    <div className="tokens">
      {values.map((v, i) => (
        <span key={v} className="token">{render ? render(v, i) : v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}><Icon.close /></button></span>
      ))}
      <input className="token-input" value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} onBlur={add} />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children}</div>;
}

interface ToastAction { label: string; run: () => void }
let toastTimer: number | undefined;
let pushToast: ((m: string, action?: ToastAction) => void) | null = null;
export const toast = (m: string, action?: ToastAction) => pushToast?.(m, action);
/** Toast with an Undo button, shown a little longer. */
export const toastUndo = (m: string, undo: () => void, done = 'Restored') =>
  toast(m, { label: 'Undo', run: () => { undo(); toast(done); } });
export function ToastHost() {
  const [msg, setMsg] = useState<{ m: string; action?: ToastAction } | null>(null);
  useEffect(() => {
    pushToast = (m, action) => {
      setMsg({ m, action });
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setMsg(null), action ? 6000 : 2800);
    };
    return () => { pushToast = null; };
  }, []);
  if (!msg) return null;
  return (
    <div className={`toast ${msg.action ? 'has-action' : ''}`} role="status">
      {msg.m}
      {msg.action && <button className="toast-action" onClick={() => { const a = msg.action!; setMsg(null); a.run(); }}>{msg.action.label}</button>}
    </div>
  );
}

/** Share a file via the iOS share sheet (Save to Files, Mail, …), or download it elsewhere. */
export async function shareOrDownload(filename: string, text: string, type: string) {
  const file = new File([text], filename, { type });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: filename }); return true; }
    catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

/* ---------------- Passphrase prompt ---------------- */

let openPrompt: ((wrong: boolean, done: (v: string | null) => void) => void) | null = null;

/** Ask for a backup passphrase. Resolves null if cancelled. */
export const askPassphrase = (wrong: boolean): Promise<string | null> =>
  new Promise((resolve) => (openPrompt ? openPrompt(wrong, resolve) : resolve(null)));

export function PromptHost() {
  const [req, setReq] = useState<{ wrong: boolean; done: (v: string | null) => void } | null>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    openPrompt = (wrong, done) => { setValue(''); setReq({ wrong, done }); };
    return () => { openPrompt = null; };
  }, []);
  if (!req) return null;
  const finish = (v: string | null) => { setReq(null); req.done(v); };
  return (
    <Sheet title="Encrypted backup" onClose={() => finish(null)}>
      <p className="hint" style={{ margin: '0 4px 14px' }}>This backup is encrypted. Enter the backup passphrase to open it.</p>
      <form onSubmit={(e) => { e.preventDefault(); if (value) finish(value); }}>
        <label className="field"><span className="lbl">Passphrase</span>
          <input className="input" type="password" autoFocus autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} />
        </label>
        {req.wrong && <p className="hint err">That passphrase didn't work. Try again.</p>}
        <button className="btn primary block" disabled={!value}>Open backup</button>
      </form>
    </Sheet>
  );
}
