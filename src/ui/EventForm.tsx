import { useState } from 'react';
import { addDays, today } from '../core/dates';
import { isRacing, LEAGUES, leagueById, SERIES } from '../core/espn';
import { F1_LEAGUE, weekendStart } from '../core/f1';
import { guessCurrency, money, parseAmount } from '../core/format';
import { km, locateVenue } from '../core/geocode';
import { parseManualSetlist, setlistToText, songCount } from '../core/setlist';
import { KIND_COLOR, KIND_LABEL, KINDS, type BoxScore, type Kind, type LiveEvent, type Performer, type Venue } from '../core/types';
import { useStore, type EventInput } from '../state/store';
import { Sheet, Stars, Toggle, TokenInput, toast } from './common';
import { GameFinder, RaceFinder, SetlistFinder, VenuePicker, type GamePick, type RacePick } from './Finders';
import { Icon } from './icons';

type VenueDraft = (Omit<Venue, 'id'> & { id?: string }) | undefined;

const blank = (kind: Kind = 'concert'): EventInput => ({
  kind, title: '', date: today(), performers: [], seat: {}, ticket: {}, companions: [],
});

const COMMON_CCY = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'CHF', 'JPY', 'SEK', 'NOK', 'DKK', 'SGD', 'MXN'];

/** Find better coordinates for a venue in the background, after it's saved. */
export function refineVenue(id: string) {
  const v = useStore.getState().venues.find((x) => x.id === id);
  if (!v || (v.lat !== undefined && !v.approx)) return;
  locateVenue(v).then((p) => {
    if (!p) return;
    // A setlist.fm venue already has its city's position: ignore a "match" in another city.
    if (v.approx && v.lat !== undefined && v.lng !== undefined && km({ lat: v.lat, lng: v.lng }, { lat: p.lat!, lng: p.lng! }) > 60) return;
    useStore.getState().updateVenue(id, { lat: p.lat, lng: p.lng, approx: false, countryCode: v.countryCode ?? p.countryCode, country: v.country ?? p.country, region: v.region ?? p.region });
  }).catch(() => {});
}

export function EventForm({ existing, defaultKind, onClose, onSaved }: { existing?: LiveEvent; defaultKind?: Kind; onClose: () => void; onSaved?: (id: string) => void }) {
  const venues = useStore((s) => s.venues);
  const settingsCcy = useStore((s) => s.settings.currency);
  const [e, setE] = useState<EventInput>(() => existing ? structuredClone(existing) : blank(defaultKind));
  const [venue, setVenue] = useState<VenueDraft>(() => venues.find((v) => v.id === existing?.venueId));
  const [sheet, setSheet] = useState<null | 'venue' | 'setlist' | 'game' | 'race'>(null);
  const [setlistText, setSetlistText] = useState(() => (existing?.setlist?.source === 'manual' ? setlistToText(existing.setlist) : ''));
  const [price, setPrice] = useState(existing?.ticket.price !== undefined ? String(existing.ticket.price) : '');
  const [manualScore, setManualScore] = useState({ away: existing?.boxScore?.source === 'manual' ? existing.boxScore.away.score ?? '' : '', home: existing?.boxScore?.source === 'manual' ? existing.boxScore.home.score ?? '' : '' });
  const [error, setError] = useState('');

  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setE((x) => ({ ...x, [k]: v }));
  const sports = e.kind === 'sports';
  const racing = sports && isRacing(e.league);
  const music = e.kind === 'concert' || e.kind === 'festival';
  const headliners = e.performers.filter((p) => p.role === 'headliner').map((p) => p.name);
  const support = e.performers.filter((p) => p.role !== 'headliner').map((p) => p.name);
  const setPerformers = (role: 'headliner' | 'support', names: string[]) => {
    const keep = e.performers.filter((p) => (role === 'headliner' ? p.role !== 'headliner' : p.role === 'headliner'));
    const old = new Map(e.performers.map((p) => [p.name, p]));
    const next: Performer[] = names.map((n) => ({ ...(old.get(n) ?? {}), name: n, role }));
    set('performers', role === 'headliner' ? [...next, ...keep] : [...keep, ...next]);
  };

  const fromSetlist = (h: Parameters<Parameters<typeof SetlistFinder>[0]['onPick']>[0]) => {
    setE((x) => {
      const names = x.performers.some((p) => p.name.toLowerCase() === h.artist.toLowerCase()) ? x.performers : [{ name: h.artist, role: 'headliner' as const, mbid: h.mbid }, ...x.performers];
      return { ...x, date: h.date, performers: names, tour: x.tour || h.tour, setlist: h.setlist.sets.length ? h.setlist : x.setlist };
    });
    if (!venue || venue.name.toLowerCase() !== h.venue.name.toLowerCase()) setVenue(h.venue);
    setSetlistText('');
    setSheet(null);
    toast(h.setlist.sets.length ? `Setlist added: ${songCount(h.setlist)} songs` : 'Show found; setlist.fm has no songs for it yet');
  };

  const fromGame = (p: GamePick) => {
    setE((x) => ({
      ...x, league: p.leagueId, homeTeam: p.box.home.name, awayTeam: p.box.away.name, boxScore: p.box,
      date: p.date,
      time: x.time || (p.startsAt ? new Date(p.startsAt).toTimeString().slice(0, 5) : undefined),
    }));
    setManualScore({ away: '', home: '' });
    if (p.venue && (!venue || venue.name.toLowerCase() !== p.venue.name.toLowerCase())) setVenue(p.venue);
    setSheet(null);
    toast(`${p.box.away.abbr ?? p.box.away.name} ${p.box.away.score ?? ''}–${p.box.home.score ?? ''} ${p.box.home.abbr ?? p.box.home.name}: box score added`);
  };

  const fromRace = (p: RacePick) => {
    setE((x) => ({
      ...x, league: F1_LEAGUE, title: p.raw.raceName, race: p.result ?? x.race,
      // Keep the day you went if it's that weekend; otherwise race day.
      date: x.date >= addDays(weekendStart(p.raw), -1) && x.date <= addDays(p.raw.date, 1) ? x.date : p.raw.date,
    }));
    if (p.venue && (!venue || venue.name.toLowerCase() !== p.venue.name.toLowerCase())) setVenue(p.venue);
    setSheet(null);
    toast(p.result ? `${p.raw.raceName}: results added` : `${p.raw.raceName} added; results come after the race`);
  };

  const save = () => {
    setError('');
    if (!e.date) { setError('Add a date.'); return; }
    if (sports ? !(e.title || (e.homeTeam && e.awayTeam) || racing) : !(e.title || e.performers.length)) {
      setError(sports ? 'Add the two teams, or a name for the event.' : 'Add a performer or a name for the event.'); return;
    }
    const st = useStore.getState();
    const out: EventInput = { ...e, title: e.title.trim(), companions: e.companions.map((c) => c.trim()).filter(Boolean) };
    out.ticket = { ...e.ticket, price: parseAmount(price), currency: e.ticket.currency || settingsCcy || guessCurrency() };
    if (!out.ticket.price) delete out.ticket.price;
    if (music || e.kind === 'other' || e.kind === 'comedy' || e.kind === 'theatre' || e.kind === 'classical') {
      if (setlistText.trim()) out.setlist = parseManualSetlist(setlistText, out.performers[0]?.name ?? out.title);
      else if (out.setlist?.source === 'manual') delete out.setlist;
    }
    if (!sports) { delete out.boxScore; delete out.league; delete out.homeTeam; delete out.awayTeam; delete out.rootingFor; }
    if (!racing) { delete out.race; delete out.favourite; }
    if (racing) { delete out.homeTeam; delete out.awayTeam; delete out.rootingFor; if (!out.title) out.title = out.race?.name ?? 'Formula 1'; if (!out.favourite?.trim()) delete out.favourite; }
    if (sports && out.boxScore?.source !== 'espn') {
      if (manualScore.home !== '' || manualScore.away !== '') {
        const box: BoxScore = {
          source: 'manual', league: out.league ?? '', status: 'Final', periodLabels: [], stats: [], scoring: [], leaders: [], fetchedAt: new Date().toISOString(),
          home: { name: out.homeTeam ?? 'Home', score: manualScore.home, periods: [] },
          away: { name: out.awayTeam ?? 'Away', score: manualScore.away, periods: [] },
        };
        const a = Number(manualScore.away), h = Number(manualScore.home);
        if (!isNaN(a) && !isNaN(h) && a !== h) { box.home.winner = h > a; box.away.winner = a > h; }
        out.boxScore = box;
      } else delete out.boxScore;
    }
    if (e.kind !== 'festival') delete out.endDate;
    if (e.kind === 'festival') delete out.doors;
    out.venueId = venue ? st.upsertVenue(venue) : undefined;
    const id = st.saveEvent(out);
    if (out.venueId) refineVenue(out.venueId);
    toast(existing ? 'Saved' : 'Event added');
    onSaved?.(id);
    onClose();
  };

  const espnBox = e.boxScore?.source === 'espn' ? e.boxScore : undefined;
  const fetchedSetlist = e.setlist?.source === 'setlist.fm' ? e.setlist : undefined;

  return (
    <Sheet title={existing ? 'Edit event' : 'New event'} onClose={onClose}>
      <form onSubmit={(ev) => { ev.preventDefault(); save(); }}>
        <div className="kind-picker">
          {KINDS.map((k) => (
            <button type="button" key={k} className={e.kind === k ? 'on' : ''} style={{ ['--k' as string]: KIND_COLOR[k] }} onClick={() => set('kind', k)}>
              <span className="kind-dot" style={{ background: KIND_COLOR[k] }} />{KIND_LABEL[k]}
            </button>
          ))}
        </div>

        {music && (
          <button type="button" className="finder-btn" onClick={() => setSheet('setlist')}>
            <Icon.music /><div><b>{fetchedSetlist ? 'Change setlist.fm show' : 'Find the show on setlist.fm'}</b><span>Fills in the artist, date, venue, tour and setlist</span></div>
          </button>
        )}
        {racing && (
          <button type="button" className="finder-btn" onClick={() => setSheet('race')}>
            <Icon.trophy /><div><b>{e.race ? 'Change Grand Prix' : 'Find the Grand Prix'}</b><span>Fills in the race, circuit and results</span></div>
          </button>
        )}
        {sports && !racing && (
          <button type="button" className="finder-btn" onClick={() => setSheet('game')}>
            <Icon.trophy /><div><b>{espnBox ? 'Change game' : 'Find the game on ESPN'}</b><span>Fills in the teams, venue and box score</span></div>
          </button>
        )}

        {sports ? (
          <>
            <label className="field"><span className="lbl">League</span>
              <select className="input" value={e.league ?? ''} onChange={(x) => set('league', x.target.value || undefined)}>
                <option value="">Other / not listed</option>
                {LEAGUES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                {SERIES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                {e.league && !leagueById(e.league) && !isRacing(e.league) && <option value={e.league}>{e.league}</option>}
              </select>
            </label>
            {racing && (
              <>
                <label className="field"><span className="lbl">Grand Prix</span><input className="input" value={e.title} onChange={(x) => set('title', x.target.value)} placeholder="e.g. British Grand Prix" /></label>
                <label className="field"><span className="lbl">Cheering for (driver or team)</span><input className="input" value={e.favourite ?? ''} onChange={(x) => set('favourite', x.target.value || undefined)} placeholder="e.g. Hamilton, Ferrari" /></label>
                {e.race && (
                  <div className="attached">
                    <span>{e.race.name} {e.race.season}: {e.race.race.length ? `won by ${e.race.race[0].driver}` : 'results after the race'}</span>
                    <button type="button" className="link" onClick={() => set('race', undefined)}>Remove</button>
                  </div>
                )}
              </>
            )}
            {!racing && <>
            <div className="grid2">
              <label className="field"><span className="lbl">Away team</span><input className="input" value={e.awayTeam ?? ''} onChange={(x) => set('awayTeam', x.target.value)} /></label>
              <label className="field"><span className="lbl">Home team</span><input className="input" value={e.homeTeam ?? ''} onChange={(x) => set('homeTeam', x.target.value)} /></label>
            </div>
            <div className="field"><span className="lbl">Cheering for</span>
              <div className="seg">
                {([['away', e.awayTeam || 'Away'], [undefined, 'Neutral'], ['home', e.homeTeam || 'Home']] as const).map(([v, l]) => (
                  <button type="button" key={l} className={e.rootingFor === v ? 'on' : ''} onClick={() => set('rootingFor', v)}>{l}</button>
                ))}
              </div>
            </div>
            {!espnBox && (
              <div className="grid2">
                <label className="field"><span className="lbl">Final score (away)</span><input className="input" inputMode="numeric" value={manualScore.away} onChange={(x) => setManualScore({ ...manualScore, away: x.target.value })} /></label>
                <label className="field"><span className="lbl">Final score (home)</span><input className="input" inputMode="numeric" value={manualScore.home} onChange={(x) => setManualScore({ ...manualScore, home: x.target.value })} /></label>
              </div>
            )}
            {espnBox && (
              <div className="attached">
                <span>Box score: {espnBox.away.abbr ?? espnBox.away.name} {espnBox.away.score}–{espnBox.home.score} {espnBox.home.abbr ?? espnBox.home.name}</span>
                <button type="button" className="link" onClick={() => set('boxScore', undefined)}>Remove</button>
              </div>
            )}
            <label className="field"><span className="lbl">Event name (optional)</span><input className="input" value={e.title} onChange={(x) => set('title', x.target.value)} placeholder="e.g. Game 7, Grand Final, Opening Day" /></label>
            </>}
          </>
        ) : (
          <>
            <div className="field"><span className="lbl">{music ? 'Headliner' : 'Performers'}</span>
              <TokenInput values={headliners} onChange={(v) => setPerformers('headliner', v)} placeholder={headliners.length ? 'Add another' : music ? 'Artist or band' : 'Performer, company or orchestra'} />
            </div>
            {music && (
              <div className="field"><span className="lbl">Support acts</span>
                <TokenInput values={support} onChange={(v) => setPerformers('support', v)} placeholder="Opening act" />
              </div>
            )}
            <label className="field"><span className="lbl">{e.kind === 'theatre' || e.kind === 'classical' ? 'Production or programme' : 'Event name (optional)'}</span>
              <input className="input" value={e.title} onChange={(x) => set('title', x.target.value)} placeholder={e.kind === 'festival' ? 'e.g. Glastonbury 2025' : e.kind === 'theatre' ? 'e.g. Hamilton' : e.kind === 'classical' ? 'e.g. Beethoven 9' : ''} />
            </label>
            {music && <label className="field"><span className="lbl">Tour</span><input className="input" value={e.tour ?? ''} onChange={(x) => set('tour', x.target.value || undefined)} /></label>}
          </>
        )}

        <div className="grid2">
          <label className="field"><span className="lbl">{e.kind === 'festival' ? 'First day' : 'Date'}</span><input className="input" type="date" value={e.date} onChange={(x) => set('date', x.target.value)} required /></label>
          {e.kind === 'festival'
            ? <label className="field"><span className="lbl">Last day</span><input className="input" type="date" value={e.endDate ?? ''} min={e.date} onChange={(x) => set('endDate', x.target.value || undefined)} /></label>
            : <label className="field"><span className="lbl">Start time</span><input className="input" type="time" value={e.time ?? ''} onChange={(x) => set('time', x.target.value || undefined)} /></label>}
        </div>
        {e.kind !== 'festival' && (
          <div className="grid2">
            <label className="field"><span className="lbl">Doors</span><input className="input" type="time" value={e.doors ?? ''} onChange={(x) => set('doors', x.target.value || undefined)} /></label>
            <div />
          </div>
        )}
        {e.kind !== 'sports' && e.kind !== 'festival' && e.performers.length > 0 && (
          <div className="field"><span className="lbl">Set times</span>
            <div className="card set-times">
              {e.performers.map((p, i) => (
                <label key={p.name} className="set-time-row">
                  <span>{p.name}<span className="faint">{p.role === 'headliner' ? '' : ' · opener'}</span></span>
                  <input className="input" type="time" value={p.time ?? ''} onChange={(x) => set('performers', e.performers.map((q, j) => (j === i ? { ...q, time: x.target.value || undefined } : q)))} />
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="field"><span className="lbl">Venue</span>
          <button type="button" className="input venue-btn" onClick={() => setSheet('venue')}>
            <Icon.pin />
            {venue ? <span><b>{venue.name}</b>{venue.city ? `, ${venue.city}` : ''}</span> : <span className="faint">Choose a venue</span>}
          </button>
        </div>

        <div className="section-title">Seat</div>
        <div className="card card-pad">
          <div className="toggle-row" style={{ borderTop: 0, padding: '0 2px 12px' }}>
            <span>General admission</span>
            <Toggle label="General admission" on={!!e.seat.ga} onChange={(v) => set('seat', { ...e.seat, ga: v || undefined })} />
          </div>
          <div className="grid3">
            <label className="field"><span className="lbl">{e.seat.ga ? 'Area' : 'Section'}</span><input className="input" value={e.seat.section ?? ''} onChange={(x) => set('seat', { ...e.seat, section: x.target.value || undefined })} /></label>
            {!e.seat.ga && <label className="field"><span className="lbl">Row</span><input className="input" value={e.seat.row ?? ''} onChange={(x) => set('seat', { ...e.seat, row: x.target.value || undefined })} /></label>}
            {!e.seat.ga && <label className="field"><span className="lbl">Seat</span><input className="input" value={e.seat.seat ?? ''} onChange={(x) => set('seat', { ...e.seat, seat: x.target.value || undefined })} /></label>}
          </div>
          <label className="field" style={{ marginBottom: 0 }}><span className="lbl">Gate, entrance or level</span><input className="input" value={e.seat.entrance ?? ''} onChange={(x) => set('seat', { ...e.seat, entrance: x.target.value || undefined })} /></label>
        </div>

        <div className="section-title">Ticket</div>
        <div className="grid2">
          <label className="field"><span className="lbl">Paid (total)</span><input className="input" inputMode="decimal" value={price} onChange={(x) => setPrice(x.target.value)} placeholder="0.00" /></label>
          <label className="field"><span className="lbl">Currency</span>
            <select className="input" value={e.ticket.currency || settingsCcy || guessCurrency()} onChange={(x) => set('ticket', { ...e.ticket, currency: x.target.value })}>
              {[...new Set([e.ticket.currency, settingsCcy, guessCurrency(), ...COMMON_CCY].filter(Boolean) as string[])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <div className="grid2">
          <label className="field"><span className="lbl">Bought from</span><input className="input" value={e.ticket.source ?? ''} onChange={(x) => set('ticket', { ...e.ticket, source: x.target.value || undefined })} placeholder="Ticketmaster, box office…" /></label>
          <label className="field"><span className="lbl">Tickets</span><input className="input" inputMode="numeric" value={e.ticket.quantity ?? ''} onChange={(x) => set('ticket', { ...e.ticket, quantity: Number(x.target.value) || undefined })} placeholder="1" /></label>
        </div>
        {(e.ticket.quantity ?? 1) > 1 && Number(price) > 0 && (
          <p className="hint" style={{ margin: '-4px 4px 12px' }}>Your share: {money(Number(price) / Math.round(e.ticket.quantity!), e.ticket.currency)} per ticket. Only that counts toward what you've spent.</p>
        )}

        <div className="section-title">The night</div>
        <div className="field"><span className="lbl">Went with</span>
          <TokenInput values={e.companions} onChange={(v) => set('companions', v)} placeholder="Add a name" />
        </div>
        <div className="field"><span className="lbl">Rating</span><Stars value={e.rating} onChange={(v) => set('rating', v)} size={30} /></div>
        <label className="field"><span className="lbl">Notes</span><textarea className="input" value={e.notes ?? ''} onChange={(x) => set('notes', x.target.value || undefined)} placeholder="Highlights, weather, who you met…" /></label>

        {e.kind === 'festival' && <p className="hint" style={{ margin: '18px 4px 0' }}>Each act's set and rating go on the festival's page: after saving, use <b>Choose from the line-up</b> there to tick who you saw each day.</p>}
        {!sports && e.kind !== 'festival' && (
          <>
            <div className="section-title">{e.kind === 'theatre' || e.kind === 'classical' ? 'Programme' : 'Setlist'}</div>
            {fetchedSetlist ? (
              <div className="attached">
                <span>{songCount(fetchedSetlist)} songs from setlist.fm</span>
                <button type="button" className="link" onClick={() => set('setlist', undefined)}>Remove</button>
              </div>
            ) : (
              <label className="field">
                <textarea className="input" style={{ height: 140 }} value={setlistText} onChange={(x) => setSetlistText(x.target.value)}
                  placeholder={'One song per line. Start a new set with a line like\nEncore:\nMark covers as  Song (Artist cover)'} />
              </label>
            )}
          </>
        )}

        {error && <p className="hint err">{error}</p>}
        <div className="sheet-actions">
          <button className="btn primary block">{existing ? 'Save' : 'Add event'}</button>
        </div>
      </form>

      {sheet === 'venue' && <VenuePicker initial={venue?.name} onClose={() => setSheet(null)} onPick={(v) => { setVenue(v); setSheet(null); }} />}
      {sheet === 'setlist' && <SetlistFinder artist={headliners[0]} date={e.date !== today() || existing ? e.date : undefined} onClose={() => setSheet(null)} onPick={fromSetlist} />}
      {sheet === 'race' && <RaceFinder date={e.date} onClose={() => setSheet(null)} onPick={fromRace} />}
      {sheet === 'game' && <GameFinder league={e.league} date={e.date} onClose={() => setSheet(null)} onPick={(p) => fromGame(p)} />}
    </Sheet>
  );
}
