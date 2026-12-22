import { useMemo } from 'react';
import { artistHref } from '../core/artist';
import { formatDate, today } from '../core/dates';
import { plural } from '../core/format';
import { personHref, personProfile } from '../core/people';
import { KIND_COLOR, KIND_SHORT, KINDS } from '../core/types';
import { useStore } from '../state/store';
import { Empty } from './common';
import { EventRow } from './EventRow';

export function PersonScreen({ name }: { name: string }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const now = today();
  const p = useMemo(() => personProfile(events, venues, name, now), [events, venues, name, now]);
  if (!p) return <Empty title={`Nothing with ${name}`}><p>Add them under "Went with" on an event.</p></Empty>;
  const kinds = KINDS.filter((k) => p.byKind[k]);
  return (
    <>
      <div className="ev-hero">
        <div className="kind-label">Went with</div>
        <h2>{p.name}</h2>
        <div className="ev-sub muted">{plural(p.past.length, 'event')} together{p.first ? `, since ${p.first.date.slice(0, 4)}` : ''}{p.upcoming.length ? ` · ${p.upcoming.length} coming up` : ''}</div>
        {kinds.length > 0 && (
          <div className="kind-legend" style={{ justifyContent: 'flex-start', marginTop: 10 }}>
            {kinds.map((k) => <span key={k}><i style={{ background: KIND_COLOR[k] }} />{KIND_SHORT[k]} <b className="num">{p.byKind[k]}</b></span>)}
          </div>
        )}
      </div>
      {p.upcoming.length > 0 && (
        <>
          <div className="section-title">Coming up</div>
          <div className="card">{p.upcoming.map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
        </>
      )}
      {p.past.length > 0 && (
        <>
          <div className="section-title">Together</div>
          <div className="card">{[...p.past].reverse().map((e, i) => <EventRow key={e.id} e={e} first={i === 0} showYear />)}</div>
        </>
      )}
      {p.artists.length > 0 && (
        <div className="card card-pad">
          <div className="card-title">Artists you saw together</div>
          <p className="chips-inline">{p.artists.map((a) => <a key={a.name} className="chip" href={artistHref(a.name)}>{a.name}{a.n > 1 && <span className="chip-n">{a.n}</span>}</a>)}</p>
        </div>
      )}
      {p.venues.length > 0 && (
        <div className="card card-pad">
          <div className="card-title">Where</div>
          <p className="chips-inline">{p.venues.map((v) => <a key={v.id} className="chip" href={`#/venue/${encodeURIComponent(v.id)}`}>{v.name}{v.n > 1 && <span className="chip-n">{v.n}</span>}</a>)}</p>
        </div>
      )}
      {p.alsoWith.length > 0 && (
        <div className="card card-pad">
          <div className="card-title">Often with them too</div>
          <p className="chips-inline">{p.alsoWith.map((o) => <a key={o.name} className="chip" href={personHref(o.name)}>{o.name}<span className="chip-n">{o.n}</span></a>)}</p>
        </div>
      )}
      {p.last && <p className="hint" style={{ textAlign: 'center' }}>Last together {formatDate(p.last.date)}.</p>}
    </>
  );
}
