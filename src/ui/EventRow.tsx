import { formatMonthDay } from '../core/dates';
import { outcome } from '../core/espn';
import { raceSummary } from '../core/f1';
import { songCount } from '../core/setlist';
import { actDay, eventDays, eventTitle, setlists } from '../core/stats';
import { KIND_COLOR, KIND_LABEL, type LiveEvent, type Venue } from '../core/types';
import { useStore } from '../state/store';

/** One event, or with `day` one day of a festival (its acts that day). */
export function EventRow({ e, first, showYear, day, note }: { e: LiveEvent; first?: boolean; showYear?: boolean; day?: string; note?: string }) {
  const venue = useStore((s) => s.venues.find((v) => v.id === e.venueId));
  const md = formatMonthDay(day ?? e.date);
  const o = outcome(e.boxScore, e.rootingFor);
  const days = day ? eventDays(e) : [];
  const seen = day ? e.performers.filter((p) => actDay(e, p) === day) : [];
  const songs = day ? seen.reduce((n, p) => n + songCount(p.setlist), 0) : setlists(e).reduce((n, s) => n + songCount(s), 0);
  const sub = day
    ? [`Day ${days.indexOf(day) + 1} of ${days.length}`, seen.length ? seen.map((p) => p.name).slice(0, 3).join(', ') + (seen.length > 3 ? ` +${seen.length - 3}` : '') : venue?.name].filter(Boolean).join(' · ')
    : subtitle(e, venue);
  return (
    <a className="row tap ev-row" href={`#/event/${encodeURIComponent(e.id)}${day ? `?day=${day}` : ''}`} style={{ borderTop: first ? 0 : undefined }}>
      <div className="datebox" style={{ ['--k' as string]: KIND_COLOR[e.kind] }}>
        <div className="m">{md.month}</div>
        <div className="d">{md.day}</div>
        {showYear && <div className="y">{(day ?? e.date).slice(0, 4)}</div>}
      </div>
      <div className="main">
        <div className="title">{eventTitle(e)}</div>
        <div className="subtitle">{note ? `${note} · ` : ''}{sub}</div>
      </div>
      <div className="end">
        {e.boxScore && <div className={`score ${o ?? ''}`}>{scoreLine(e)}</div>}
        {!e.boxScore && !!e.race?.race.length && <div className="s">{raceSummary(e)}</div>}
        {!e.boxScore && !e.race?.race.length && songs > 0 && <div className="s">{songs} songs</div>}
        {!e.boxScore && !e.race?.race.length && !songs && <div className="s kind-tag" style={{ color: KIND_COLOR[e.kind] }}>{KIND_LABEL[e.kind].split(' ')[0]}</div>}
      </div>
    </a>
  );
}

export const subtitle = (e: LiveEvent, v?: Venue) => {
  const parts: string[] = [];
  if (e.title && e.kind !== 'sports' && e.performers[0] && e.performers[0].name !== e.title) parts.push(e.performers[0].name);
  if (v) parts.push(v.city ? `${v.name}, ${v.city}` : v.name);
  return parts.join(' · ') || KIND_LABEL[e.kind];
};

export const scoreLine = (e: LiveEvent) => {
  const b = e.boxScore!;
  const o = outcome(b, e.rootingFor);
  return `${o ? `${o} ` : ''}${b.away.abbr ?? ''} ${b.away.score ?? '–'}–${b.home.score ?? '–'} ${b.home.abbr ?? ''}`.trim();
};
