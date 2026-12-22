import { useMemo, useState } from 'react';
import { formatDate, formatMonth, today } from '../core/dates';
import { flag, int, money, plural } from '../core/format';
import { computeStats, eventTitle, type Count } from '../core/stats';
import { KIND_COLOR, KIND_SHORT, KINDS, type Kind } from '../core/types';
import { useFx, useFxStore } from '../state/fx';
import { useStore } from '../state/store';
import { Empty } from './common';
import { Icon } from './icons';
import { ChecklistsCard } from './Checklists';
import { personHref } from '../core/people';
import { artistHref } from '../core/artist';

export function PassportScreen() {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const settings = useStore((s) => s.settings);
  const now = today();
  const allYears = useMemo(() => [...new Set(events.filter((e) => e.date <= now).map((e) => e.date.slice(0, 4)))].sort().reverse(), [events, now]);
  const [year, setYear] = useState<string>('all');
  const fx = useFx();
  const rates = useFxStore((x) => x.table);
  const fxLoading = useFxStore((x) => x.loading);
  const s = useMemo(() => computeStats({ events, venues, settings }, now, year === 'all' ? undefined : (e) => e.date.startsWith(year), fx, rates), [events, venues, settings, now, year, fx, rates]);
  if (!events.length) return <Empty title="Your passport is empty"><p>Add events and your stats show up here.</p></Empty>;

  const maxYear = Math.max(1, ...s.byYear.map((y) => y.n));
  const kinds = KINDS.filter((k) => s.byKind[k]);
  const games = s.record.w + s.record.l + s.record.d;

  return (
    <>
      {allYears.length > 1 && (
        <div className="chips" style={{ marginBottom: 6 }}>
          {['all', ...allYears].map((y) => <button key={y} className={`chip ${year === y ? 'on' : ''}`} onClick={() => setYear(y)}>{y === 'all' ? 'All time' : y}</button>)}
        </div>
      )}

      {(year !== 'all' || allYears.length > 0) && (
        <a className="review-link" href={`#/review/${year === 'all' ? allYears[0] : year}`}>
          <span><b>Your {year === 'all' ? allYears[0] : year} in review</b><span className="muted"> · shows, artists, travel, a card to share</span></span><Icon.chev />
        </a>
      )}
      <div className="passport-hero">
        <div className="big num">{int(s.total)}</div>
        <div className="muted">{year === 'all' ? 'events attended' : `events in ${year}`}{s.upcoming && year === 'all' ? ` · ${s.upcoming} upcoming` : ''}</div>
        {s.total > 0 && (
          <div className="kind-bar">
            {kinds.map((k) => <i key={k} style={{ flex: s.byKind[k], background: KIND_COLOR[k] }} title={`${KIND_SHORT[k]}: ${s.byKind[k]}`} />)}
          </div>
        )}
        <div className="kind-legend">
          {kinds.map((k) => <span key={k}><i style={{ background: KIND_COLOR[k] }} />{KIND_SHORT[k]} <b className="num">{s.byKind[k]}</b></span>)}
        </div>
      </div>

      <div className="summary">
        <Tile k="Venues" v={int(s.venues)} />
        <Tile k="Cities" v={int(s.cities)} />
        <Tile k="Countries" v={int(s.countries.length)} sub={s.countries.slice(0, 8).map((c) => flag(c.code)).join(' ')} />
        {s.artists > 0 && <Tile k="Artists seen" v={int(s.artists)} sub={s.openersOnly ? `${int(s.openersOnly)} only as an opener` : 'headliners and openers'} href="#/artists" />}
        <Tile k="Songs heard" v={int(s.songsHeard)} sub={s.songsHeard ? 'from setlists, openers too' : 'add setlists to count'} />
        {games > 0 && <Tile k="Your teams" v={`${s.record.w}–${s.record.l}${s.record.d ? `–${s.record.d}` : ''}`} sub={`W–L${s.record.d ? '–D' : ''} · ${Math.round((s.record.w / games) * 100)}% wins`} />}
        {s.spent.events > 0 && (
          <Tile k="Spent on tickets" v={money(s.spent.total, s.spent.base, 0)}
            sub={s.spent.missingRates.length
              ? (fxLoading ? 'Loading exchange rates…' : `No rates yet for ${s.spent.missingRates.join(', ')}`)
              : s.spent.byCurrency.length > 1
                ? `${s.spent.byCurrency.length} currencies, at each show's rate`
                : `${money(s.spent.total / s.spent.events, s.spent.base, 0)} per event`} />
        )}
      </div>

      {year === 'all' && s.byYear.length > 1 && (
        <div className="card card-pad">
          <div className="card-title" style={{ marginBottom: 12 }}>By year</div>
          <div className="year-bars">
            {s.byYear.map((y) => (
              <button key={y.year} className="yb" onClick={() => setYear(y.year)} title={`${y.year}: ${y.n}`}>
                <span className="n num">{y.n}</span>
                <span className="bar" style={{ height: `${(y.n / maxYear) * 100}%` }}>
                  {KINDS.filter((k) => y.byKind[k]).map((k) => <i key={k} style={{ flex: y.byKind[k], background: KIND_COLOR[k as Kind] }} />)}
                </span>
                <span className="y">{`'${y.year.slice(2)}`}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <Ranked title="Most seen" items={s.topPerformers} href={(c) => artistHref(c.label)} more={{ label: 'All artists', href: '#/artists' }} />
      <Ranked title="Favourite venues" items={s.topVenues} />
      {s.teams.length > 0 && <Ranked title="Teams you cheered for" items={s.teams} href={(c) => `#/events?q=${encodeURIComponent(c.label)}`} />}
      <Ranked title="Songs heard most" items={s.topSongs} unit="time" href={(c) => `#/events?q=${encodeURIComponent(c.label)}`} />
      {s.countries.length > 0 && (
        <div className="card">
          <div className="card-head"><h2 className="card-title">Countries</h2></div>
          {s.countries.map((c) => (
            <div key={c.name} className="row"><div className="main"><div className="title">{flag(c.code)} {c.name}</div></div><div className="end"><div className="s">{plural(c.n, 'event')}</div></div></div>
          ))}
        </div>
      )}
      {year === 'all' && <ChecklistsCard />}
      <Ranked title="Went with" items={s.topCompanions} href={(c) => personHref(c.label)} />

      {s.first && (
        <div className="card card-pad milestones">
          <div><span className="muted">First</span><a href={`#/event/${encodeURIComponent(s.first.id)}`}>{eventTitle(s.first)}</a><span className="faint">{formatDate(s.first.date)}</span></div>
          {s.latest && s.latest !== s.first && <div><span className="muted">Latest</span><a href={`#/event/${encodeURIComponent(s.latest.id)}`}>{eventTitle(s.latest)}</a><span className="faint">{formatDate(s.latest.date)}</span></div>}
          {s.busiestMonth && <div><span className="muted">Busiest month</span><span>{formatMonth(s.busiestMonth.month)}</span><span className="faint">{plural(s.busiestMonth.n, 'event')}</span></div>}
        </div>
      )}
    </>
  );
}

function Tile({ k, v, sub, href }: { k: string; v: string; sub?: string; href?: string }) {
  const inner = <><div className="k">{k}{href && <Icon.chev />}</div><div className="v num">{v}</div>{sub && <div className="tile-sub">{sub}</div>}</>;
  return href ? <a className="card tile-link" href={href}>{inner}</a> : <div className="card">{inner}</div>;
}

function Ranked({ title, items, href, unit = 'time', more }: { title: string; items: Count[]; href?: (c: Count) => string; unit?: string; more?: { label: string; href: string } }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 5);
  const max = items[0].n;
  return (
    <div className="card">
      <div className="card-head"><h2 className="card-title">{title}</h2>{more && <a className="link small-link" href={more.href}>{more.label}</a>}</div>
      {shown.map((c, i) => {
        const inner = (
          <>
            <div className="rank num">{i + 1}</div>
            <div className="main"><div className="title">{c.label}</div>{c.sub && <div className="subtitle">{c.sub}</div>}<div className="rank-bar"><i style={{ width: `${(c.n / max) * 100}%` }} /></div></div>
            <div className="end"><div className="v num">{c.n}</div><div className="s">{c.n === 1 ? unit : `${unit}s`}</div></div>
          </>
        );
        return href ? <a key={c.key} className="row tap" href={href(c)}>{inner}</a> : <div key={c.key} className="row">{inner}</div>;
      })}
      {items.length > 5 && <button className="row more-row" onClick={() => setAll(!all)}><div className="main"><div className="title" style={{ fontSize: 15 }}>{all ? 'Show less' : `Show all ${items.length}`}</div></div></button>}
    </div>
  );
}

