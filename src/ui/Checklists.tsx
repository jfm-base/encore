import { useEffect, useMemo, useState } from 'react';
import { CHECKLISTS, tick, type Checklist, type Ground, type Tick } from '../core/checklists';
import { formatDate, today } from '../core/dates';
import type { Pin } from '../core/stats';
import { f1Season } from '../state/f1';
import { useStore } from '../state/store';
import { Empty } from './common';
import { Icon } from './icons';
import { WorldMap } from './WorldMap';

/** This season's F1 circuits, from the calendar (cached for the session). */
let f1List: Promise<Checklist | null> | null = null;
export function f1Checklist(): Promise<Checklist | null> {
  const year = today().slice(0, 4);
  f1List ??= f1Season(year).then(async (races) => {
    // Late in the year the next calendar may already be out; else this one.
    const list = races.length ? races : await f1Season(String(Number(year) - 1));
    if (!list.length) return null;
    const grounds: Ground[] = list.filter((r) => r.Circuit?.Location?.lat).map((r) => ({
      name: r.Circuit!.circuitName ?? r.raceName, teams: [r.raceName], city: r.Circuit!.Location!.locality ?? '',
      lat: Number(r.Circuit!.Location!.lat), lng: Number(r.Circuit!.Location!.long),
    }));
    return { id: 'f1', title: 'F1 circuits', short: 'F1', sport: 'racing' as const, note: `The ${list[0].season} calendar.`, grounds };
  }).catch(() => { f1List = null; return null; });
  return f1List;
}

const SPORT_WORD: Record<Checklist['sport'], string> = { baseball: 'a baseball game', football: 'an American football game', basketball: 'a basketball game', hockey: 'a hockey game', soccer: 'a football match', racing: 'a race' };

const nearFor = (id: string) => (id === 'f1' ? 3 : undefined);

export function useChecklists(): Checklist[] {
  const [f1, setF1] = useState<Checklist | null>(null);
  useEffect(() => { f1Checklist().then(setF1); }, []);
  return useMemo(() => (f1 ? [...CHECKLISTS, f1] : CHECKLISTS), [f1]);
}

/** Progress on every list, for Passport. */
export function ChecklistsCard() {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const lists = useChecklists();
  const now = today();
  const rows = useMemo(() => lists.map((l) => ({ l, done: tick(l.grounds, events, venues, now, l.sport, nearFor(l.id)).filter((t) => t.visits.length).length })), [lists, events, venues, now]);
  return (
    <div className="card">
      <div className="card-head"><h2 className="card-title">Checklists</h2></div>
      {rows.map(({ l, done }) => (
        <a key={l.id} className="row tap" href={`#/checklist/${l.id}`}>
          <div className="main">
            <div className="title">{l.title}</div>
            <div className="rank-bar"><i style={{ width: `${(done / l.grounds.length) * 100}%` }} /></div>
          </div>
          <div className="end"><div className="v num">{done}<span className="faint">/{l.grounds.length}</span></div></div>
        </a>
      ))}
    </div>
  );
}

export function ChecklistScreen({ id }: { id: string }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const mapStyle = useStore((s) => s.settings.mapStyle ?? 'minimal');
  const lists = useChecklists();
  const l = lists.find((x) => x.id === id);
  const now = today();
  const ticks = useMemo(() => (l ? tick(l.grounds, events, venues, now, l.sport, nearFor(l.id)) : []), [l, events, venues, now]);
  const [show, setShow] = useState<'all' | 'done' | 'todo'>('all');
  const mapPins = useMemo((): Pin[] => ticks.map((t, i): Pin => ({
    venue: { id: t.venueId ?? `todo-${i}`, name: t.ground.name, city: t.ground.city, lat: t.ground.lat, lng: t.ground.lng },
    events: t.visits, kind: t.visits.length ? 'sports' : 'other', lat: t.ground.lat, lng: t.ground.lng,
  })).sort((a, b) => a.events.length - b.events.length), [ticks]); // visited drawn on top
  if (!l) return id === 'f1' ? <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>Loading the F1 calendar…</p> : <Empty title="Checklist not found" />;
  const done = ticks.filter((t) => t.visits.length);
  const shown = ticks.filter((t) => (show === 'all' ? true : show === 'done' ? t.visits.length : !t.visits.length))
    .sort((a, b) => (b.visits.length ? 1 : 0) - (a.visits.length ? 1 : 0) || (a.first ?? '').localeCompare(b.first ?? '') || a.ground.name.localeCompare(b.ground.name));
  const pick = (vid: string) => { if (!vid.startsWith('todo-')) location.hash = `#/venue/${encodeURIComponent(vid)}`; };

  return (
    <>
      <div className="venue-map"><WorldMap pins={mapPins} styleChoice={mapStyle} onPick={pick} height="240px" /></div>
      <div className="ev-hero" style={{ paddingTop: 12 }}>
        <h2>{l.title}</h2>
        <div className="ev-sub muted">{done.length} of {l.grounds.length} visited{l.note ? ` · ${l.note}` : ''}</div>
        <div className="rank-bar big"><i style={{ width: `${(done.length / l.grounds.length) * 100}%` }} /></div>
      </div>
      <div className="chips" style={{ marginBottom: 8 }}>
        {(['all', 'done', 'todo'] as const).map((k) => <button key={k} className={`chip ${show === k ? 'on' : ''}`} onClick={() => setShow(k)}>{k === 'all' ? 'All' : k === 'done' ? `Visited ${done.length}` : `To go ${l.grounds.length - done.length}`}</button>)}
      </div>
      <div className="card">
        {shown.map((t, i) => <GroundRow key={t.ground.name + t.ground.teams[0]} t={t} first={i === 0} />)}
      </div>
      <p className="hint" style={{ textAlign: 'center' }}>A ground counts once you've seen {SPORT_WORD[l.sport]} there (a concert doesn't count). Matched by name (old names too) or by where your venue is on the map.</p>
    </>
  );
}

function GroundRow({ t, first }: { t: Tick; first: boolean }) {
  const done = t.visits.length > 0;
  const inner = (
    <>
      <div className={`tick ${done ? 'on' : ''}`}>{done && <Icon.check />}</div>
      <div className="main">
        <div className="title">{t.ground.name}</div>
        <div className="subtitle">{t.ground.teams.join(' · ')}{t.ground.city ? ` · ${t.ground.city}` : ''}</div>
      </div>
      {done && <div className="end"><div className="s">{t.visits.length > 1 ? `${t.visits.length} visits` : formatDate(t.first!)}</div></div>}
    </>
  );
  return done
    ? <a className="row tap" href={`#/venue/${encodeURIComponent(t.venueId!)}`} style={{ borderTop: first ? 0 : undefined }}>{inner}</a>
    : <div className="row" style={{ borderTop: first ? 0 : undefined }}>{inner}</div>;
}
