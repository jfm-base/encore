import { useState } from 'react';
import { dateRangeLabel, formatDate, formatTime, relativeDays, today } from '../core/dates';
import { isRacing, leagueById, leagueLabel, outcome } from '../core/espn';
import { isFavourite } from '../core/f1';
import { artistHref } from '../core/artist';
import { personHref } from '../core/people';
import { countdown, directionsUrl, googleCalendarUrl, icsFor, photoWindow, photosShortcutUrl, schedule } from '../core/upcoming';
import { PhotosShortcutSteps, photosShortcutReady } from './PhotosShortcut';
import { flag, int, money } from '../core/format';
import { parseManualSetlist, setLabel, setlistToText, songCount } from '../core/setlist';
import { actDay, acts, eventDays, eventTitle, yourShare, type Act } from '../core/stats';
import { dayChip, dayLong, LineupSheet } from './Lineup';
import { plural } from '../core/format';
import { KIND_COLOR, KIND_LABEL, type BoxScore, type LiveEvent, type Performer, type RaceLine, type RaceResult, type Setlist, type Venue } from '../core/types';
import { useStore } from '../state/store';
import { Sheet, Stars, toast, toastUndo } from './common';
import { EventForm, refineVenue } from './EventForm';
import { GameFinder, RaceFinder, SetlistFinder } from './Finders';
import { Icon } from './icons';

export function EventScreen({ id, day }: { id: string; day?: string }) {
  const e = useStore((s) => s.events.find((x) => x.id === id));
  const venue = useStore((s) => s.venues.find((v) => v.id === e?.venueId));
  const [sheet, setSheet] = useState<null | 'edit' | 'setlist' | 'game' | 'lineup' | 'race'>(null);
  const [pickedDay, setDay] = useState(day);
  if (!e) return <div className="empty"><h2>Event not found</h2><p>It may have been deleted.</p><a className="btn" href="#/events">All events</a></div>;

  const patch = (p: Partial<LiveEvent>) => useStore.getState().patchEvent(e.id, p);
  const upcoming = e.date > today();
  const music = e.kind === 'concert' || e.kind === 'festival';
  const headliners = e.performers.filter((p) => p.role === 'headliner');
  const support = e.performers.filter((p) => p.role !== 'headliner');
  const o = outcome(e.boxScore, e.rootingFor);
  const lineup = acts(e);
  const main = lineup.find((a) => a.main);
  const others = lineup.filter((a) => !a.main);
  const fest = e.kind === 'festival';
  const racing = e.kind === 'sports' && isRacing(e.league);
  const days = eventDays(e);
  const selDay = pickedDay && days.includes(pickedDay) ? pickedDay : days[0];
  const dayOf = (a: Act) => actDay(e, e.performers[a.index]);
  const dayActs = others.filter((a) => dayOf(a) === selDay);
  const undated = others.filter((a) => !dayOf(a));

  const del = () => {
    const undo = useStore.getState().deleteEvent(e.id);
    location.hash = '#/events';
    toastUndo('Event deleted', undo);
  };

  return (
    <div className="event-screen" style={{ ['--k' as string]: KIND_COLOR[e.kind] }}>
      <div className="ev-hero">
        <div className="kind-label"><span className="kind-dot" style={{ background: KIND_COLOR[e.kind] }} />{KIND_LABEL[e.kind]}{e.league ? ` · ${leagueLabel(e.league)}` : ''}</div>
        {/* Openers follow the headliner in the title, unless the night has a name of its own (a festival). */}
        <h2>{eventTitle(e)}{support.length > 0 && !e.title && !fest && <span className="ev-with"> with {listNames(support.map((p) => p.name))}</span>}</h2>
        {fest && others.length > 0 && <div className="ev-sub">{plural(others.length, 'act')} you saw{days.length > 1 ? ` over ${days.length} days` : ''}</div>}
        {!fest && e.kind !== 'sports' && e.title && headliners.length > 0 && <div className="ev-sub">{headliners.map((p) => p.name).join(' & ')}{support.length > 0 && <span className="muted"> with {listNames(support.map((p) => p.name))}</span>}</div>}
        {e.kind !== 'sports' && !fest && e.performers.length > 0 && (
          <div className="ev-artists">{e.performers.map((p) => <a key={p.name} className="chip" href={artistHref(p.name)}>{p.name} <Icon.chev /></a>)}</div>
        )}
        {e.tour && <div className="ev-sub muted">{e.tour}</div>}
        <div className="ev-when">
          {dateRangeLabel(e.date, e.endDate)}{e.time ? ` · ${formatTime(e.time)}` : ''}
          <span className={`when-tag ${upcoming ? 'up' : ''}`}>{relativeDays(e.date)}</span>
        </div>
        {venue && (
          <a className="ev-venue" href={`#/venue/${encodeURIComponent(venue.id)}`}>
            <Icon.pin /><span><b>{venue.name}</b><br /><span className="muted">{flag(venue.countryCode)} {[venue.city, venue.region, venue.country].filter(Boolean).join(', ')}</span></span>
          </a>
        )}
      </div>

      {upcoming && <UpcomingCard e={e} />}
      {!upcoming && isIOS() && <PhotosCard e={e} />}

      {e.kind === 'sports' && e.boxScore && (
        <div className="scoreboard card">
          {(['away', 'home'] as const).map((side) => {
            const t = e.boxScore![side];
            return (
              <div key={side} className={`sb-team ${t.winner ? 'won' : ''} ${e.rootingFor === side ? 'mine' : ''}`}>
                {t.logo ? <img src={t.logo} alt="" /> : <div className="sb-abbr" style={{ background: t.color ?? 'var(--card-2)' }}>{(t.abbr ?? t.name).slice(0, 3)}</div>}
                <div className="n">{t.name}{t.record ? <span className="muted"> ({t.record})</span> : null}</div>
                <div className="sc num">{t.score ?? '–'}</div>
              </div>
            );
          })}
          <div className="sb-foot">{e.boxScore.status ?? 'Final'}{o ? <span className={`result ${o}`}>{o === 'W' ? 'Your team won' : o === 'L' ? 'Your team lost' : 'Draw'}</span> : null}</div>
        </div>
      )}

      <TicketStub e={e} />

      <div className="card card-pad rating-card">
        <span className="muted">{upcoming ? 'Looking forward to it?' : fest ? 'How was the festival?' : others.length && main && e.kind === 'concert' ? `How was ${main.name}?` : 'How was it?'}</span>
        <Stars value={e.rating} onChange={(v) => patch({ rating: v })} size={28} />
      </div>

      {e.setlist && <SetlistCard s={e.setlist} title={others.length && main ? `${main.name}'s set` : undefined} onRemove={() => { patch({ setlist: undefined }); toast('Setlist removed'); }} />}
      {!e.setlist && music && !fest && (
        <button className="finder-btn" onClick={() => setSheet('setlist')}>
          <Icon.music /><div><b>{others.length && main ? `Add ${main.name}'s setlist` : 'Add the setlist'}</b><span>{upcoming ? 'Available on setlist.fm after the show' : 'From setlist.fm, or type it in Edit'}</span></div>
        </button>
      )}

      {fest && !upcoming && (
        <>
          <div className="section-title">Who you saw</div>
          {days.length > 1 && (
            <div className="chips fest-days">
              {days.map((d) => {
                const n = others.filter((a) => dayOf(a) === d).length;
                return <button key={d} className={`chip ${d === selDay ? 'on' : ''}`} onClick={() => setDay(d)}>{dayChip(d)}{n ? <span className="chip-n">{n}</span> : null}</button>;
              })}
            </div>
          )}
          {dayActs.map((a) => <ActCard key={`${a.index}-${a.name}`} e={e} act={a} />)}
          <button className="finder-btn fest-pick" onClick={() => setSheet('lineup')}>
            <Icon.music /><div><b>{dayActs.length ? 'Change who you saw' : 'Choose from the line-up'}</b><span>Tick the acts you saw on {dayLong(selDay)}, from setlist.fm</span></div>
          </button>
          {undated.length > 0 && (
            <>
              <div className="section-title">Day not set</div>
              {undated.map((a) => <ActCard key={`${a.index}-${a.name}`} e={e} act={a} />)}
            </>
          )}
        </>
      )}
      {sheet === 'lineup' && <LineupSheet e={e} day={selDay} onClose={() => setSheet(null)} />}

      {music && !fest && !upcoming && others.length > 0 && (
        <>
          <div className="section-title">{others.length > 1 ? 'Openers' : 'Opener'}</div>
          {others.map((a) => <ActCard key={`${a.index}-${a.name}`} e={e} act={a} />)}
        </>
      )}

      {e.boxScore && e.boxScore.source === 'espn' && <BoxScoreCard b={e.boxScore} rooting={e.rootingFor} />}
      {racing && e.race && e.race.race.length > 0 && <RaceCard r={e.race} fav={e.favourite} onRemove={() => { patch({ race: undefined }); toast('Results removed'); }} />}
      {racing && !(e.race && e.race.race.length > 0) && (
        <button className="finder-btn" onClick={() => setSheet('race')}>
          <Icon.trophy /><div><b>Add the race results</b><span>{upcoming ? 'Available a few hours after the race' : 'Race, sprint and qualifying, from the F1 database'}</span></div>
        </button>
      )}
      {sheet === 'race' && <RaceFinder date={e.date} onClose={() => setSheet(null)} onPick={(p) => {
        setSheet(null);
        if (!p.result) { toast('No results for that race yet'); return; }
        const cur = useStore.getState().events.find((x) => x.id === e.id);
        patch({ race: p.result, ...(!cur?.title ? { title: p.result.name } : {}), ...(!cur?.venueId && p.venue ? { venueId: useStore.getState().upsertVenue(p.venue) } : {}) });
        toast(`${p.result.name}: results added`);
      }} />}
      {e.kind === 'sports' && !racing && e.boxScore?.source !== 'espn' && (
        <button className="finder-btn" onClick={() => setSheet('game')}>
          <Icon.trophy /><div><b>{e.boxScore ? 'Get the full box score' : 'Add the box score'}</b><span>From ESPN, by league and date</span></div>
        </button>
      )}

      {e.companions.length > 0 && (
        <div className="card card-pad"><div className="card-label"><Icon.people /> Went with</div><div className="people">{e.companions.map((c) => <a key={c} className="person" href={personHref(c)}>{c}</a>)}</div></div>
      )}
      {e.notes && <div className="card card-pad"><div className="card-label">Notes</div><p className="notes">{e.notes}</p></div>}

      <div className="actions">
        <button className="btn" onClick={() => setSheet('edit')}><Icon.edit /> Edit</button>
        <button className="btn danger" onClick={del}><Icon.trash /> Delete</button>
      </div>
      <p className="hint" style={{ textAlign: 'center' }}>Added {formatDate(e.createdAt.slice(0, 10))}</p>

      {sheet === 'edit' && <EventForm existing={e} onClose={() => setSheet(null)} />}
      {sheet === 'setlist' && (
        <SetlistFinder artist={headliners[0]?.name ?? e.performers[0]?.name} date={e.date} onClose={() => setSheet(null)} onPick={(h) => {
          patch({ setlist: h.setlist, tour: e.tour || h.tour });
          if (!e.venueId) { const vid = useStore.getState().upsertVenue(h.venue); patch({ venueId: vid }); refineVenue(vid); }
          setSheet(null);
          toast(h.setlist.sets.length ? `Setlist added: ${songCount(h.setlist)} songs` : 'setlist.fm has no songs for this show yet');
        }} />
      )}
      {sheet === 'game' && (
        <GameFinder league={e.league} date={e.date} onClose={() => setSheet(null)} onPick={(p) => {
          patch({ boxScore: p.box, league: p.leagueId, homeTeam: e.homeTeam || p.box.home.name, awayTeam: e.awayTeam || p.box.away.name });
          if (!e.venueId && p.venue) { const vid = useStore.getState().upsertVenue(p.venue); patch({ venueId: vid }); refineVenue(vid); }
          setSheet(null);
          toast('Box score added');
        }} />
      )}
    </div>
  );
}

function TicketStub({ e }: { e: LiveEvent }) {
  const s = e.seat, t = e.ticket;
  const cells: [string, string | undefined][] = s.ga
    ? [['Admission', 'GA'], ['Area', s.section]]
    : [['Section', s.section], ['Row', s.row], ['Seat', s.seat]];
  if (s.entrance) cells.push(['Entrance', s.entrance]);
  const shown = cells.filter(([, v]) => v);
  if (!shown.length && !t.price && !t.source) return null;
  const many = (t.quantity ?? 1) > 1;
  return (
    <div className="stub">
      <div className="stub-top">
        <Icon.ticket />
        <span>{t.quantity && t.quantity > 1 ? `${t.quantity} tickets` : 'Ticket'}</span>
        {t.price !== undefined && <span className="stub-price num">{money(yourShare(t)!, t.currency)}{many ? <span className="stub-each"> each</span> : null}</span>}
      </div>
      {many && t.price !== undefined && <div className="stub-total faint">{money(t.price, t.currency)} for {t.quantity} tickets; your {money(yourShare(t)!, t.currency)} counts toward what you've spent</div>}
      {shown.length > 0 && (
        <div className="stub-cells">
          {shown.map(([k, v]) => <div key={k}><div className="k">{k}</div><div className="v">{v}</div></div>)}
        </div>
      )}
      {t.source && <div className="stub-foot">Bought from {t.source}</div>}
    </div>
  );
}

/** Before the show: countdown, running order, calendar and directions. */
function UpcomingCard({ e }: { e: LiveEvent }) {
  const venue = useStore((s) => s.venues.find((v) => v.id === e.venueId));
  const c = countdown(e, today());
  const run = schedule(e);
  const [cal, setCal] = useState(false);
  return (
    <div className="card upcoming-card">
      {c && (
        <div className="ev-count">
          {c.n !== undefined && <span className="cd-n num">{c.n}</span>}
          <span className="cd-l">{c.label}</span>
        </div>
      )}
      {run.length > 0 && (
        <div className="run">
          {run.map((r) => <div key={r.what + r.time} className="run-row"><span className="num">{formatTime(r.time)}</span><span>{r.what}</span></div>)}
        </div>
      )}
      {!run.length && <p className="hint" style={{ margin: '0 18px 12px' }}>Add doors and set times in Edit when they're announced.</p>}
      <div className="up-actions">
        <button className="btn" onClick={() => setCal(true)}><Icon.calendar /> Calendar</button>
        {venue && <a className="btn" href={directionsUrl(venue)} target="_blank" rel="noreferrer"><Icon.directions /> Directions</a>}
      </div>
      {cal && <CalendarSheet e={e} venue={venue} onClose={() => setCal(false)} />}
    </div>
  );
}

/**
 * Add to a calendar. A Home Screen app on iPhone can't download or open files,
 * and Calendar isn't in the share sheet, so Apple Calendar opens a small page
 * in Safari (which can hand the event to Calendar's own Add screen), with the
 * event in the address after "#" so it never reaches a server. Google Calendar
 * is a ready-filled web page; the file download is for computers.
 */
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function CalendarSheet({ e, venue, onClose }: { e: LiveEvent; venue?: Venue; onClose: () => void }) {
  const ics = icsFor(e, venue);
  const name = `${eventTitle(e).replace(/[^\w -]+/g, '').slice(0, 40).trim() || 'event'}.ics`;
  const page = `${new URL('calendar.html', location.origin + location.pathname).href}#${encodeURIComponent(ics)}`;
  const download = () => {
    const a = document.createElement('a');
    a.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  };
  const toSafari = () => {
    // iOS opens x-safari-https:// links in the Safari app itself, not inside this app.
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone || matchMedia('(display-mode: standalone)').matches;
    if (standalone) location.href = `x-safari-${page}`;
    else window.open(page, '_blank');
    onClose();
  };
  const canShareFile = (() => { try { return !!navigator.canShare?.({ files: [new File([ics], name, { type: 'text/calendar' })] }); } catch { return false; } })();
  const share = async () => {
    try { await navigator.share({ files: [new File([ics], name, { type: 'text/calendar' })] }); onClose(); }
    catch (err) { if ((err as Error).name !== 'AbortError') toast('Couldn\'t open the share sheet.'); }
  };
  return (
    <Sheet title="Add to calendar" onClose={onClose}>
      <div className="cal-options">
        {isIOS() && (
          <>
            <button className="btn primary block" onClick={toSafari}><Icon.calendar /> Apple Calendar</button>
            <p className="hint">Opens the event in Safari: tap <b>Add to Calendar</b> there, then <b>Add</b>. Switch back to Encore when you're done.</p>
          </>
        )}
        <a className="btn block" href={googleCalendarUrl(e, venue)} target="_blank" rel="noreferrer" onClick={onClose}>Google Calendar</a>
        {isIOS()
          ? canShareFile && <button className="btn block" onClick={share}>Share the calendar file</button>
          : <button className="btn block" onClick={() => { download(); onClose(); }}>Download calendar file (.ics)</button>}
        <p className="hint">The entry starts at doors (or the first set) and runs three hours, with a reminder three hours before. Your seats and the running order go in its notes.</p>
      </div>
    </Sheet>
  );
}

/** A Grand Prix weekend: podium, then the full classification of the race, sprint or qualifying. */
function RaceCard({ r, fav, onRemove }: { r: RaceResult; fav?: string; onRemove: () => void }) {
  const tabs = ([['race', 'Race', r.race], ['sprint', 'Sprint', r.sprint], ['qualifying', 'Qualifying', r.qualifying]] as const).filter(([, , l]) => l?.length);
  const [tab, setTab] = useState<string>('race');
  const [all, setAll] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const lines = (tabs.find(([k]) => k === tab)?.[2] ?? r.race) as RaceLine[];
  const mine = r.race.filter((l) => isFavourite(l, fav));
  const shown = all ? lines : lines.filter((l, i) => i < 10 || isFavourite(l, fav));
  const finish = (l: RaceLine) => (/^\d+$/.test(l.posText) ? `P${l.posText}` : l.status ?? l.posText);
  return (
    <div className="card race">
      <div className="card-head">
        <div><h2 className="card-title">{r.name}</h2><div className="sub muted">Round {r.round} of the {r.season} season · {r.circuit}</div></div>
        {r.url && <a className="link small-link" href={r.url} target="_blank" rel="noreferrer">Wikipedia <Icon.ext /></a>}
      </div>
      <div className="podium">
        {[1, 0, 2].map((i) => r.race[i] && (
          <div key={i} className={`step p${i + 1} ${isFavourite(r.race[i], fav) ? 'mine' : ''}`}>
            <div className="who">{r.race[i].code ?? r.race[i].driver.split(' ').slice(-1)[0]}</div>
            <div className="team">{r.race[i].team}</div>
            <div className="block"><span>{i + 1}</span></div>
          </div>
        ))}
      </div>
      {mine.length > 0 && (
        <div className="race-mine">
          {mine.map((l) => <div key={l.driver}><b>{l.driver}</b> finished <b>{finish(l)}</b>{l.grid ? ` from P${l.grid}` : ''}{l.points ? ` · ${l.points} pts` : ''}{l.fastestLap ? ' · fastest lap' : ''}</div>)}
        </div>
      )}
      {tabs.length > 1 && (
        <div className="seg race-tabs">{tabs.map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}</div>
      )}
      <table className="classif">
        <tbody>
          {shown.map((l) => (
            <tr key={`${tab}-${l.driver}`} className={isFavourite(l, fav) ? 'mine' : ''}>
              <td className="pos num">{/^\d+$/.test(l.posText) ? l.posText : l.posText || '–'}</td>
              <td className="drv"><b>{l.code ?? ''}</b> {l.driver}<div className="faint">{l.team}</div></td>
              <td className="tm num">{tab === 'qualifying' ? l.time ?? '' : l.time ?? l.status ?? ''}{l.fastestLap && tab === 'race' ? <span className="fl" title="Fastest lap"> ⏱</span> : null}</td>
              {tab !== 'qualifying' && <td className="pts num">{l.points ? `+${l.points}` : ''}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {lines.length > shown.length && <button className="row more-row" onClick={() => setAll(true)}><div className="main"><div className="title" style={{ fontSize: 15 }}>All {lines.length} drivers</div></div></button>}
      <div className="card-foot">
        <span className="faint">From the Ergast F1 database (Jolpica)</span>
        <button className="link" onClick={() => (confirm ? onRemove() : setConfirm(true))}>{confirm ? 'Tap to remove' : 'Remove'}</button>
      </div>
    </div>
  );
}

const listNames = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} & ${n[n.length - 1]}`);

function SetlistCard({ s, title, onRemove }: { s: Setlist; title?: string; onRemove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="card setlist">
      <div className="card-head">
        <div><h2 className="card-title">{title ?? 'Setlist'}</h2><div className="sub muted">{songCount(s)} songs{s.tour ? ` · ${s.tour}` : ''}</div></div>
        {s.url && <a className="link small-link" href={s.url} target="_blank" rel="noreferrer">setlist.fm <Icon.ext /></a>}
      </div>
      <SetlistSongs s={s} />
      <div className="card-foot">
        {s.source === 'setlist.fm' ? <span className="faint">From setlist.fm, {formatDate(s.fetchedAt.slice(0, 10))}</span> : <span className="faint">Entered by hand</span>}
        <button className="link" onClick={() => (confirm ? onRemove() : setConfirm(true))}>{confirm ? 'Tap to remove' : 'Remove'}</button>
      </div>
    </div>
  );
}

function SetlistSongs({ s }: { s: Setlist }) {
  let n = 0;
  return (
    <>
      {s.sets.map((set, i) => (
        <div key={i} className="set">
          {(s.sets.length > 1 || set.encore || set.name) && <div className="set-name">{setLabel(set, i, s.sets)}</div>}
          <ol>
            {set.songs.map((song, j) => (
              <li key={j} className={song.tape ? 'tape' : ''}>
                <span className="no num">{song.tape ? '' : ++n}</span>
                <span className="nm">{song.name}
                  {song.cover && <span className="meta"> ({song.cover} cover)</span>}
                  {song.with && <span className="meta"> with {song.with}</span>}
                  {song.info && <span className="meta"> · {song.info}</span>}
                  {song.tape && <span className="meta"> · tape</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </>
  );
}

const ROLE: Record<Performer['role'], string> = { headliner: 'Co-headliner', support: 'Opener', guest: 'Special guest' };

/** An opener (or other act on the bill) with its own rating and set. */
function ActCard({ e, act }: { e: LiveEvent; act: Act }) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<null | 'find' | 'type'>(null);
  const [confirm, setConfirm] = useState(false);
  const s = act.setlist;
  const update = (p: Partial<Performer>) => {
    const cur = useStore.getState().events.find((x) => x.id === e.id);
    if (!cur) return;
    useStore.getState().patchEvent(e.id, { performers: cur.performers.map((x, i) => (i === act.index ? { ...x, ...p } : x)) });
  };
  const n = songCount(s);
  return (
    <div className="card act">
      <div className="act-head">
        <div className="main">
          <div className="title"><a className="artist-link" href={artistHref(act.name)}>{act.name}</a></div>
          <div className="subtitle">{e.kind === 'festival' ? 'Festival set' : ROLE[act.role]}{s ? ` · ${n} songs` : ''}</div>
          {e.kind === 'festival' && eventDays(e).length > 1 && (
            <select className="act-day" aria-label="Day" value={e.performers[act.index]?.day ?? ''} onChange={(x) => update({ day: x.target.value || undefined })}>
              <option value="">Day not set</option>
              {eventDays(e).map((d) => <option key={d} value={d}>{dayLong(d)}</option>)}
            </select>
          )}
        </div>
        <Stars value={act.rating} onChange={(v) => update({ rating: v })} size={20} />
      </div>
      {s && (
        <>
          <button className="row more-row" onClick={() => setOpen(!open)}>
            <div className="main"><div className="title" style={{ fontSize: 15 }}>{open ? 'Hide the set' : `Show the set (${n} songs)`}</div></div>
          </button>
          {open && (
            <div className="setlist">
              <SetlistSongs s={s} />
              <div className="card-foot">
                {s.source === 'setlist.fm'
                  ? <a className="link small-link" href={s.url} target="_blank" rel="noreferrer">setlist.fm <Icon.ext /></a>
                  : <button className="link" onClick={() => setSheet('type')}>Edit</button>}
                <button className="link" onClick={() => (confirm ? (update({ setlist: undefined }), setConfirm(false), toast('Set removed')) : setConfirm(true))}>{confirm ? 'Tap to remove' : 'Remove'}</button>
              </div>
            </div>
          )}
        </>
      )}
      {!s && (
        <div className="act-actions">
          <button className="link" onClick={() => setSheet('find')}><Icon.music /> Find their set on setlist.fm</button>
          <button className="link" onClick={() => setSheet('type')}>Type it in</button>
        </div>
      )}
      {sheet === 'find' && (
        <SetlistFinder artist={act.name} date={actDay(e, e.performers[act.index] ?? {}) ?? e.date} onClose={() => setSheet(null)} onPick={(h) => {
          setSheet(null);
          if (!h.setlist.sets.length) { update({ checked: new Date().toISOString() }); toast('setlist.fm has no songs for their set yet'); return; }
          update({ setlist: h.setlist, ...(h.mbid ? { mbid: h.mbid } : {}), ...(e.kind === 'festival' && eventDays(e).includes(h.date) ? { day: h.date } : {}) });
          setOpen(true);
          toast(`${act.name}: ${songCount(h.setlist)} songs added`);
        }} />
      )}
      {sheet === 'type' && (
        <TypeSetSheet name={act.name} initial={s?.source === 'manual' ? setlistToText(s) : ''} onClose={() => setSheet(null)} onSave={(text) => {
          setSheet(null);
          if (!text.trim()) { if (s?.source === 'manual') update({ setlist: undefined }); return; }
          update({ setlist: parseManualSetlist(text, act.name) });
          setOpen(true);
        }} />
      )}
    </div>
  );
}

function TypeSetSheet({ name, initial, onSave, onClose }: { name: string; initial: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <Sheet title={`${name}'s set`} onClose={onClose}>
      <form onSubmit={(x) => { x.preventDefault(); onSave(text); }}>
        <label className="field"><span className="lbl">One song per line</span>
          <textarea className="input" style={{ height: 220 }} value={text} onChange={(x) => setText(x.target.value)} autoFocus
            placeholder={'Song one\nSong two\nEncore:\nLast song'} />
        </label>
        <p className="hint">"Encore:" starts an encore. Add "(tape)" for intro music, or "(Artist cover)" for a cover.</p>
        <button className="btn primary block">Save</button>
      </form>
    </Sheet>
  );
}

function BoxScoreCard({ b, rooting }: { b: BoxScore; rooting?: 'home' | 'away' }) {
  const [more, setMore] = useState(false);
  const baseball = leagueById(b.league)?.sport === 'baseball';
  const hasPeriods = b.periodLabels.length > 0;
  return (
    <div className="card boxscore">
      <div className="card-head">
        <div><h2 className="card-title">Box score</h2>{b.headline && <div className="sub muted">{b.headline}</div>}</div>
        {b.url && <a className="link small-link" href={b.url} target="_blank" rel="noreferrer">ESPN <Icon.ext /></a>}
      </div>
      {hasPeriods && (
        <div className="linescore-wrap">
          <table className="linescore num">
            <thead><tr><th />{b.periodLabels.map((p) => <th key={p}>{p}</th>)}<th className="t">{baseball ? 'R' : 'T'}</th>{baseball && <><th className="t">H</th><th className="t">E</th></>}</tr></thead>
            <tbody>
              {(['away', 'home'] as const).map((side) => {
                const t = b[side];
                return (
                  <tr key={side} className={rooting === side ? 'mine' : ''}>
                    <th>{t.abbr ?? t.name}</th>
                    {b.periodLabels.map((_, i) => <td key={i}>{t.periods[i] ?? ''}</td>)}
                    <td className="t">{t.score}</td>
                    {baseball && <><td className="t">{t.hits ?? ''}</td><td className="t">{t.errors ?? ''}</td></>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {b.leaders.length > 0 && (
        <>
          <div className="box-sub">Leaders</div>
          <div className="leaders">
            {(['away', 'home'] as const).map((side) => (
              <div key={side}>
                <div className="leader-team">{b[side].abbr ?? b[side].name}</div>
                {b.leaders.filter((l) => l.team === side).map((l, i) => (
                  <div key={i} className="leader"><span className="muted">{l.category}</span><span>{l.name}</span><span className="faint">{l.value}</span></div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
      {(b.stats.length > 0 || b.scoring.length > 0) && (
        <button className="row more-row" onClick={() => setMore(!more)}>
          <div className="main"><div className="title" style={{ fontSize: 15 }}>{more ? 'Hide details' : 'Team stats and scoring'}</div></div>
        </button>
      )}
      {more && b.stats.length > 0 && (
        <table className="teamstats num">
          <thead><tr><th>{b.away.abbr ?? 'Away'}</th><th /><th>{b.home.abbr ?? 'Home'}</th></tr></thead>
          <tbody>{b.stats.map((s) => <tr key={s.label}><td>{s.away}</td><th>{s.label}</th><td>{s.home}</td></tr>)}</tbody>
        </table>
      )}
      {more && b.scoring.length > 0 && (
        <>
          <div className="box-sub">Scoring</div>
          <ul className="plays">
            {b.scoring.map((p, i) => (
              <li key={i}><span className="when faint num">{[p.period, p.clock].filter(Boolean).join(' ')}</span><span className={`dot ${p.team ?? ''}`} />{p.team ? <b>{b[p.team].abbr ?? ''} </b> : null}{p.text}</li>
            ))}
          </ul>
        </>
      )}
      <div className="card-foot">
        <span className="faint">{b.attendance ? `Attendance ${int(b.attendance)} · ` : ''}ESPN, {formatDate(b.fetchedAt.slice(0, 10))}</span>
      </div>
    </div>
  );
}

/**
 * "Photos from that night": runs the Encore Photos Shortcut with this event's
 * time window; the Shortcut finds the photos and shows them. Photos never come
 * into Encore. The first time, it shows how to make the Shortcut.
 */
function PhotosCard({ e }: { e: LiveEvent }) {
  const [setup, setSetup] = useState(false);
  const w = photoWindow(e);
  const venue = useStore((st) => st.venues.find((v) => v.id === e.venueId));
  const run = () => { photosShortcutReady(true); location.href = photosShortcutUrl(e, venue); };
  const span = `${formatDate(w.start.slice(0, 10))}, ${formatTime(w.start.slice(11, 16))} to ${w.end.slice(0, 10) === w.start.slice(0, 10) ? '' : `${formatDate(w.end.slice(0, 10))}, `}${formatTime(w.end.slice(11, 16))}`;
  return (
    <div className="card photos-card">
      <button className="btn block" onClick={() => (photosShortcutReady() ? run() : setSetup(true))}><Icon.photos /> Photos from that night</button>
      <p className="hint">Photos taken {span}. <button className="link" onClick={() => setSetup(true)}>Setup</button></p>
      {setup && (
        <Sheet title="Photos from that night" onClose={() => setSetup(false)}>
          <PhotosShortcutSteps />
          <button className="btn primary block" onClick={() => { setSetup(false); run(); }}>I've made it: show the photos</button>
        </Sheet>
      )}
    </div>
  );
}
