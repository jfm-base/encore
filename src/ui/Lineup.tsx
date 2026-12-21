import { useEffect, useMemo, useState } from 'react';
import { parseISODate } from '../core/dates';
import { plural } from '../core/format';
import { normName } from '../core/match';
import { actDay, eventDays } from '../core/stats';
import type { LiveEvent } from '../core/types';
import { festivalLineup, saveFestivalPicks, type FestivalLineup } from '../state/enrich';
import { lookupJobState, relayReady } from '../state/lookup';
import { useStore } from '../state/store';
import { Sheet, toast } from './common';
import { Icon } from './icons';

/** "Sat 22": a festival day, short. */
export const dayChip = (d: string) => parseISODate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
export const dayLong = (d: string) => parseISODate(d).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

/**
 * Tick who you saw at a festival, day by day, from everyone setlist.fm lists there.
 * Nothing is added until you save.
 */
export function LineupSheet({ e, day, onClose }: { e: LiveEvent; day: string; onClose: () => void }) {
  const days = eventDays(e);
  const [sel, setSel] = useState(day);
  const [data, setData] = useState<FestivalLineup>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  // Ticked acts per day (normalised names), starting from the acts you already have.
  const [picked, setPicked] = useState<Record<string, Set<string>>>({});
  const [drop, setDrop] = useState<Set<number>>(new Set());

  const load = async (fresh = false) => {
    setError(''); setStatus('Starting…');
    try {
      if (!relayReady()) throw new Error('Set up GitHub backup and the lookup job first (Settings).');
      const state = await lookupJobState();
      if (state !== 'current') throw new Error(state === 'outdated' ? 'Update the lookup job first (Settings → Setlists & box scores → Update it).' : 'Install the lookup job first (Settings → Setlists & box scores).');
      const l = await festivalLineup(e.id, setStatus, fresh);
      const cur = useStore.getState().events.find((x) => x.id === e.id) ?? e;
      const init: Record<string, Set<string>> = {};
      for (const d of days) {
        init[d] = new Set();
        for (const a of l.days[d] ?? []) {
          const k = normName(a.name);
          if (cur.performers.some((p) => (actDay(cur, p) === d || !p.day) && (normName(p.name) === k || (!!a.mbid && p.mbid === a.mbid)))) init[d].add(k);
        }
      }
      setPicked(init);
      setData(l);
    } catch (x) { setError((x as Error).message); }
    finally { setStatus(''); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = useStore((s) => s.events.find((x) => x.id === e.id)) ?? e;
  const acts = data?.days[sel] ?? [];
  const listed = new Set(acts.map((a) => normName(a.name)));
  // Acts you have on this day that setlist.fm doesn't list: shown so you can untick them too.
  const yours = cur.performers.map((p, i) => ({ p, i })).filter(({ p }) => actDay(cur, p) === sel && !listed.has(normName(p.name)));
  const words = q.trim().toLowerCase();
  const shown = useMemo(() => (words ? acts.filter((a) => a.name.toLowerCase().includes(words)) : acts), [acts, words]);
  const ticked = picked[sel] ?? new Set<string>();
  const allListed = new Set(Object.values(data?.days ?? {}).flat().map((a) => normName(a.name)));
  const total = Object.values(picked).reduce((n, x) => n + x.size, 0) + cur.performers.filter((p, i) => !drop.has(i) && !allListed.has(normName(p.name))).length;

  const toggle = (k: string) => setPicked((p) => {
    const s = new Set(p[sel] ?? []);
    if (s.has(k)) s.delete(k); else s.add(k);
    return { ...p, [sel]: s };
  });
  const save = () => {
    if (!data) return;
    const n = saveFestivalPicks(e.id, data, picked, drop);
    toast(`Saved: ${plural(n ?? 0, 'act')} you saw`);
    onClose();
  };

  return (
    <Sheet title="Who did you see?" onClose={onClose}>
      {days.length > 1 && (
        <div className="chips lineup-days">
          {days.map((d) => (
            <button key={d} className={`chip ${d === sel ? 'on' : ''}`} onClick={() => setSel(d)}>
              {dayChip(d)}{picked[d]?.size ? <span className="chip-n">{picked[d].size}</span> : null}
            </button>
          ))}
        </div>
      )}
      {status && <p className="hint lineup-status">{status} <span className="faint">(setlist.fm through your backup repository; about a minute)</span></p>}
      {error && <><div className="banner banner-error">{error}</div><button className="btn block" onClick={() => load(true)}>Try again</button></>}
      {data && (
        <>
          <p className="hint" style={{ margin: '10px 4px' }}>
            {acts.length ? <>{plural(acts.length, 'act')} on setlist.fm for {dayLong(sel)}. Tick the ones you saw; only those are added, each with their set.</>
              : <>setlist.fm lists no shows here on {dayLong(sel)}{data.venueFound ? '' : ' (searched by the venue name; set the venue to the festival site in Edit if it is named differently)'}.</>}
          </p>
          {acts.length > 12 && (
            <div className="search-box" style={{ margin: '0 0 10px' }}><Icon.search /><input value={q} onChange={(x) => setQ(x.target.value)} placeholder="Find an act" type="search" /></div>
          )}
          {(shown.length > 0 || yours.length > 0) && (
            <div className="card lineup-list">
              {shown.map((a) => {
                const k = normName(a.name);
                return (
                  <label key={k} className="row lineup-row">
                    <input type="checkbox" checked={ticked.has(k)} onChange={() => toggle(k)} />
                    <div className="main"><div className="title">{a.name}</div><div className="subtitle">{a.songs ? `${a.songs} songs` : 'No songs listed yet'}</div></div>
                  </label>
                );
              })}
              {yours.map(({ p, i }) => (
                <label key={`y${i}`} className="row lineup-row">
                  <input type="checkbox" checked={!drop.has(i)} onChange={() => setDrop((d) => { const s = new Set(d); if (s.has(i)) s.delete(i); else s.add(i); return s; })} />
                  <div className="main"><div className="title">{p.name}</div><div className="subtitle">Added by you · not on setlist.fm</div></div>
                </label>
              ))}
            </div>
          )}
          <div className="sheet-actions">
            <button className="btn primary block" onClick={save}>Save · {plural(total, 'act')}</button>
          </div>
        </>
      )}
    </Sheet>
  );
}
