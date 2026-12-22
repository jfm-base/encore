import { useMemo, useState } from 'react';
import { artistHref } from '../core/artist';
import { formatDate, formatMonth, today } from '../core/dates';
import { flag, int, money, plural } from '../core/format';
import { computeReview, distance, type Review } from '../core/review';
import { eventTitle } from '../core/stats';
import { KIND_COLOR, KIND_SHORT, KINDS } from '../core/types';
import { useFx, useFxStore } from '../state/fx';
import { useStore } from '../state/store';
import { Empty, toast } from './common';
import { Icon } from './icons';

export function ReviewScreen({ year }: { year: string }) {
  const events = useStore((s) => s.events);
  const venues = useStore((s) => s.venues);
  const settings = useStore((s) => s.settings);
  const fx = useFx();
  const rates = useFxStore((x) => x.table);
  const now = today();
  const r = useMemo(() => computeReview({ events, venues, settings }, year, now, fx, rates), [events, venues, settings, year, now, fx, rates]);
  const [busy, setBusy] = useState(false);
  const years = useMemo(() => [...new Set(events.filter((e) => e.date <= now).map((e) => e.date.slice(0, 4)))].sort().reverse(), [events, now]);
  const s = r.stats;
  if (!s.total) return <Empty title={`Nothing in ${year} yet`}><p>Events you go to this year show up here.</p></Empty>;
  const kinds = KINDS.filter((k) => s.byKind[k]);
  const share = async () => {
    setBusy(true);
    try { await shareImage(r, settings.home ? true : false); }
    catch (e) { toast(`Couldn't make the image: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="review">
      {years.length > 1 && (
        <div className="chips" style={{ marginBottom: 10 }}>
          {years.map((y) => <a key={y} className={`chip ${y === year ? 'on' : ''}`} href={`#/review/${y}`}>{y}</a>)}
        </div>
      )}
      <div className="rv-hero">
        <div className="rv-year">{year}{year === now.slice(0, 4) ? ' so far' : ''}</div>
        <div className="rv-big num">{int(s.total)}</div>
        <div className="rv-cap">{plural(s.total, 'event').replace(/^\S+ /, '')} on {plural(r.nights, 'night')}</div>
        <div className="kind-bar">{kinds.map((k) => <i key={k} style={{ flex: s.byKind[k], background: KIND_COLOR[k] }} />)}</div>
        <div className="kind-legend">{kinds.map((k) => <span key={k}><i style={{ background: KIND_COLOR[k] }} />{KIND_SHORT[k]} <b className="num">{s.byKind[k]}</b></span>)}</div>
      </div>

      <div className="rv-grid">
        {r.topArtist && <a className="rv-card" href={artistHref(r.topArtist.name)} style={{ ['--c' as string]: KIND_COLOR.concert }}><div className="k">Most seen</div><div className="v">{r.topArtist.name}</div><div className="s">{plural(r.topArtist.n, 'time')}</div></a>}
        {r.newArtists.length > 0 && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.festival }}><div className="k">New to you</div><div className="v num">{int(r.newArtists.length)}</div><div className="s">{r.newArtists.slice(0, 3).join(', ')}{r.newArtists.length > 3 ? '…' : ''}</div></div>}
        {s.songsHeard > 0 && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.classical }}><div className="k">Songs heard</div><div className="v num">{int(s.songsHeard)}</div>{r.topSong && <div className="s">most: {r.topSong.name} ×{r.topSong.n}</div>}</div>}
        {r.topVenue && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.theatre }}><div className="k">Favourite venue</div><div className="v">{r.topVenue.name}</div><div className="s">{plural(r.topVenue.n, 'visit')}</div></div>}
        <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.sports }}><div className="k">Places</div><div className="v num">{int(s.cities)} {s.cities === 1 ? 'city' : 'cities'}</div><div className="s">{s.countries.map((c) => flag(c.code)).join(' ')} {plural(s.countries.length, 'country', 'countries')}</div></div>
        {r.travelledKm !== undefined && r.travelledKm > 0 && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.comedy }}><div className="k">Travelled</div><div className="v num">{distance(r.travelledKm)}</div><div className="s">{r.furthest ? `furthest: ${r.furthest.venue.city || r.furthest.venue.name}` : 'there and back'}</div></div>}
        {s.spent.events > 0 && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.other }}><div className="k">Spent on tickets</div><div className="v num">{money(s.spent.total, s.spent.base, 0)}</div><div className="s">{money(s.spent.total / s.spent.events, s.spent.base, 0)} a show</div></div>}
        {s.record.w + s.record.l + s.record.d > 0 && <div className="rv-card" style={{ ['--c' as string]: KIND_COLOR.sports }}><div className="k">Your teams</div><div className="v num">{s.record.w}–{s.record.l}{s.record.d ? `–${s.record.d}` : ''}</div><div className="s">when you were there</div></div>}
      </div>

      {(r.best || s.busiestMonth || r.buddy) && (
        <div className="card card-pad milestones">
          {r.best && <div><span className="muted">Best night</span><a href={`#/event/${encodeURIComponent(r.best.id)}`}>{eventTitle(r.best)}</a><span className="faint">{'★'.repeat(r.best.rating ?? 0)}</span></div>}
          {s.first && <div><span className="muted">First</span><a href={`#/event/${encodeURIComponent(s.first.id)}`}>{eventTitle(s.first)}</a><span className="faint">{formatDate(s.first.date, false)}</span></div>}
          {s.latest && s.latest !== s.first && <div><span className="muted">Latest</span><a href={`#/event/${encodeURIComponent(s.latest.id)}`}>{eventTitle(s.latest)}</a><span className="faint">{formatDate(s.latest.date, false)}</span></div>}
          {s.busiestMonth && <div><span className="muted">Busiest month</span><span>{formatMonth(s.busiestMonth.month)}</span><span className="faint">{plural(s.busiestMonth.n, 'event')}</span></div>}
          {r.furthest && <div><span className="muted">Furthest</span><a href={`#/event/${encodeURIComponent(r.furthest.e.id)}`}>{eventTitle(r.furthest.e)}</a><span className="faint">{distance(r.furthest.km)}</span></div>}
          {r.buddy && <div><span className="muted">Went with most</span><a href={`#/person/${encodeURIComponent(r.buddy.name)}`}>{r.buddy.name}</a><span className="faint">{plural(r.buddy.n, 'time')}</span></div>}
        </div>
      )}
      {!settings.home && <p className="hint" style={{ textAlign: 'center' }}>Set your home in Settings to see how far you travelled.</p>}

      <button className="btn primary block" disabled={busy} onClick={share}><Icon.share /> {busy ? 'Making the image…' : 'Share as an image'}</button>
    </div>
  );
}

/* ---------------- The shareable card ---------------- */

const W = 1080, H = 1350;

/** Draw the review on a 1080×1350 card and share it (or save it). */
async function shareImage(r: Review, hasHome: boolean) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  drawCard(g, r, hasHome);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'));
  const file = new File([blob], `encore-${r.year}.png`, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try { await nav.share({ files: [file], title: `My ${r.year} in live events` }); return; }
    catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

function fit(g: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 700): string {
  // Shrink up to a third before cutting the end off.
  for (let px = size; px >= Math.round(size * 0.66); px -= 2) {
    g.font = `${weight} ${px}px ${FONT}`;
    if (g.measureText(text).width <= max) return text;
  }
  let t = text;
  while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export function drawCard(g: CanvasRenderingContext2D, r: Review, hasHome: boolean) {
  const s = r.stats;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1a1022'); bg.addColorStop(0.55, '#120d18'); bg.addColorStop(1, '#0b0a10');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // Spotlight glow.
  const glow = g.createRadialGradient(W * 0.5, -120, 40, W * 0.5, -120, 900);
  glow.addColorStop(0, 'rgba(255,214,150,.33)'); glow.addColorStop(1, 'rgba(255,214,150,0)');
  g.fillStyle = glow; g.fillRect(0, 0, W, H);

  g.fillStyle = '#f5e9d7'; g.textBaseline = 'alphabetic';
  g.font = `600 40px ${FONT}`; g.globalAlpha = 0.75;
  g.fillText(`My ${r.year} in live events`, 80, 130);
  g.globalAlpha = 1;
  g.font = `800 260px ${FONT}`;
  g.fillText(String(s.total), 72, 380);
  const nw = g.measureText(String(s.total)).width;
  g.font = `700 56px ${FONT}`;
  g.fillText(s.total === 1 ? 'event' : 'events', 72 + nw + 28, 300);
  g.font = `500 38px ${FONT}`; g.globalAlpha = 0.7;
  g.fillText(`on ${r.nights} ${r.nights === 1 ? 'night' : 'nights'}`, 72 + nw + 30, 362);
  g.globalAlpha = 1;

  // Kind bar.
  const kinds = KINDS.filter((k) => s.byKind[k]);
  let x = 80; const bw = W - 160;
  for (const k of kinds) {
    const w = (s.byKind[k] / s.total) * bw;
    g.fillStyle = KIND_COLOR[k]; g.fillRect(x, 420, Math.max(4, w - 4), 22);
    x += w;
  }
  g.font = `600 30px ${FONT}`; x = 80;
  for (const k of kinds) {
    const label = `${KIND_SHORT[k]} ${s.byKind[k]}`;
    g.fillStyle = KIND_COLOR[k]; g.beginPath(); g.arc(x + 10, 488, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f5e9d7'; g.fillText(label, x + 30, 499);
    x += g.measureText(label).width + 70;
    if (x > W - 200) break;
  }

  const tiles: [string, string, string, string][] = [];
  if (r.topArtist) tiles.push(['Most seen', r.topArtist.name, `${r.topArtist.n} ${r.topArtist.n === 1 ? 'time' : 'times'}`, KIND_COLOR.concert]);
  if (r.newArtists.length) tiles.push(['New to you', `${r.newArtists.length} ${r.newArtists.length === 1 ? 'artist' : 'artists'}`, r.newArtists.slice(0, 2).join(', '), KIND_COLOR.festival]);
  if (s.songsHeard) tiles.push(['Songs heard', int(s.songsHeard), r.topSong ? `most: ${r.topSong.name}` : '', KIND_COLOR.classical]);
  if (r.topVenue) tiles.push(['Favourite venue', r.topVenue.name, `${r.topVenue.n} ${r.topVenue.n === 1 ? 'visit' : 'visits'}`, KIND_COLOR.theatre]);
  tiles.push(['Places', `${s.cities} ${s.cities === 1 ? 'city' : 'cities'}`, `${s.countries.length} ${s.countries.length === 1 ? 'country' : 'countries'}`, KIND_COLOR.sports]);
  if (hasHome && r.travelledKm) tiles.push(['Travelled', distance(r.travelledKm), r.furthest ? `furthest: ${r.furthest.venue.city || r.furthest.venue.name}` : 'there and back', KIND_COLOR.comedy]);
  else if (s.spent.events) tiles.push(['On tickets', money(s.spent.total, s.spent.base, 0), `${money(s.spent.total / s.spent.events, s.spent.base, 0)} a show`, KIND_COLOR.other]);

  const cols = 2, tw = (W - 160 - 30) / cols, th = 200;
  tiles.slice(0, 6).forEach(([k, v, sub, col], i) => {
    const tx = 80 + (i % cols) * (tw + 30), ty = 570 + Math.floor(i / cols) * (th + 28);
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.beginPath(); g.roundRect(tx, ty, tw, th, 28); g.fill();
    g.fillStyle = col; g.fillRect(tx + 32, ty + 34, 44, 6);
    g.fillStyle = '#f5e9d7'; g.globalAlpha = 0.7; g.font = `600 28px ${FONT}`; g.fillText(k.toUpperCase(), tx + 32, ty + 84);
    g.globalAlpha = 1; g.fillText(fit(g, v, tw - 64, 50, 800), tx + 32, ty + 140);
    g.globalAlpha = 0.65; g.fillText(fit(g, sub, tw - 64, 28, 500), tx + 32, ty + 178);
    g.globalAlpha = 1;
  });

  g.fillStyle = '#f5e9d7'; g.globalAlpha = 0.55; g.font = `700 32px ${FONT}`;
  g.fillText('encore', 80, H - 70);
  g.font = `500 28px ${FONT}`;
  g.textAlign = 'right'; g.fillText('live show tracker', W - 80, H - 70); g.textAlign = 'left';
  g.globalAlpha = 1;
}
