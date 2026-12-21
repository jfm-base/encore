import type { ISODate, Setlist, SetlistSet, Venue } from './types';

/**
 * setlist.fm API 1.0 (https://api.setlist.fm/docs/1.0/index.html).
 * It refuses calls from web pages, so requests go through the lookup job in the
 * backup repository (see relay.ts), which holds the API key.
 */
export const SETLIST_API = 'https://api.setlist.fm/rest/1.0';

/** setlist.fm writes dates as dd-MM-yyyy. */
export const toSetlistDate = (d: ISODate) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
export const fromSetlistDate = (d: string): ISODate => `${d.slice(6, 10)}-${d.slice(3, 5)}-${d.slice(0, 2)}`;

export function searchUrl(q: { artist?: string; date?: ISODate; year?: string; venue?: string; venueId?: string; city?: string; page?: number }): string {
  const p = new URLSearchParams();
  if (q.artist) p.set('artistName', q.artist);
  if (q.venueId) p.set('venueId', q.venueId);
  if (q.date) p.set('date', toSetlistDate(q.date));
  else if (q.year) p.set('year', q.year);
  if (q.venue) p.set('venueName', q.venue);
  if (q.city) p.set('cityName', q.city);
  p.set('p', String(q.page ?? 1));
  return `${SETLIST_API}/search/setlists?${p}`;
}

/* Raw API shapes (only the parts used). */
interface RawSong { name?: string; info?: string; tape?: boolean; cover?: { name?: string }; with?: { name?: string } }
interface RawSet { name?: string; encore?: number; song?: RawSong[] }
export interface RawSetlist {
  id: string;
  eventDate: string;
  url?: string;
  artist?: { mbid?: string; name?: string };
  venue?: {
    id?: string; name?: string;
    city?: { name?: string; state?: string; stateCode?: string; coords?: { lat?: number; long?: number }; country?: { code?: string; name?: string } };
  };
  tour?: { name?: string };
  sets?: { set?: RawSet[] };
}
export interface RawSearch { setlist?: RawSetlist[]; total?: number; page?: number; itemsPerPage?: number }

export interface SetlistHit {
  id: string;
  date: ISODate;
  artist: string;
  mbid?: string;
  venue: Omit<Venue, 'id'>;
  tour?: string;
  songCount: number;
  setlist: Setlist;
}

export function parseSetlist(r: RawSetlist, now = new Date().toISOString()): Setlist {
  const sets: SetlistSet[] = (r.sets?.set ?? []).map((s) => ({
    ...(s.name ? { name: s.name } : {}),
    ...(s.encore ? { encore: s.encore } : {}),
    songs: (s.song ?? []).filter((x) => x.name?.trim()).map((x) => ({
      name: x.name!.trim(),
      ...(x.info ? { info: x.info } : {}),
      ...(x.cover?.name ? { cover: x.cover.name } : {}),
      ...(x.with?.name ? { with: x.with.name } : {}),
      ...(x.tape ? { tape: true } : {}),
    })),
  })).filter((s) => s.songs.length);
  return {
    source: 'setlist.fm',
    id: r.id,
    url: r.url,
    artist: r.artist?.name ?? '',
    ...(r.tour?.name ? { tour: r.tour.name } : {}),
    sets,
    fetchedAt: now,
  };
}

export function parseSearch(raw: RawSearch): { hits: SetlistHit[]; total: number; pages: number } {
  const hits = (raw.setlist ?? []).map((r): SetlistHit => {
    const c = r.venue?.city;
    const setlist = parseSetlist(r);
    return {
      id: r.id,
      date: fromSetlistDate(r.eventDate),
      artist: r.artist?.name ?? '',
      mbid: r.artist?.mbid,
      tour: r.tour?.name,
      songCount: songCount(setlist),
      setlist,
      venue: {
        name: r.venue?.name ?? '',
        city: c?.name ?? '',
        region: c?.state,
        country: c?.country?.name,
        countryCode: c?.country?.code,
        lat: c?.coords?.lat,
        lng: c?.coords?.long,
        approx: c?.coords?.lat !== undefined,
        setlistfmId: r.venue?.id,
      },
    };
  });
  const per = raw.itemsPerPage || 20;
  return { hits, total: raw.total ?? hits.length, pages: Math.max(1, Math.ceil((raw.total ?? hits.length) / per)) };
}

/** Songs actually performed (tape intros/outros don't count). */
export const songCount = (s: Setlist | undefined) => s?.sets.reduce((n, x) => n + x.songs.filter((y) => !y.tape).length, 0) ?? 0;

export const setLabel = (s: SetlistSet, i: number, all: SetlistSet[]) => {
  if (s.name) return s.name;
  if (s.encore) return all.filter((x) => x.encore).length > 1 ? `Encore ${s.encore}` : 'Encore';
  return all.filter((x) => !x.encore).length > 1 ? `Set ${i + 1}` : 'Set';
};

/**
 * A setlist typed or pasted by hand: one song per line. A line "Encore:" or
 * "Set 2:" starts a new set; "(tape)" marks intro music; "(X cover)" a cover.
 */
export function parseManualSetlist(text: string, artist: string, now = new Date().toISOString()): Setlist {
  const sets: SetlistSet[] = [{ songs: [] }];
  let encores = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(\d+[.)]\s*|[-•*]\s+)/, '').trim();
    if (!line) continue;
    const head = line.match(/^(encore(?:\s*\d+)?|set\s*\d+|[^:]{1,30}):$/i);
    if (head) {
      const isEncore = /^encore/i.test(head[1]);
      if (isEncore) encores++;
      const cur = sets[sets.length - 1];
      const next: SetlistSet = isEncore ? { encore: encores, songs: [] } : { name: head[1].trim(), songs: [] };
      if (cur.songs.length === 0 && sets.length === 1) sets[0] = next; else sets.push(next);
      continue;
    }
    let name = line;
    let tape: boolean | undefined;
    let cover: string | undefined;
    const t = name.match(/\s*\((tape)\)\s*$/i);
    if (t) { tape = true; name = name.slice(0, t.index).trim(); }
    const c = name.match(/\s*\((.+?) cover\)\s*$/i);
    if (c) { cover = c[1]; name = name.slice(0, c.index).trim(); }
    sets[sets.length - 1].songs.push({ name, ...(cover ? { cover } : {}), ...(tape ? { tape } : {}) });
  }
  return { source: 'manual', artist, sets: sets.filter((s) => s.songs.length), fetchedAt: now };
}

/** The reverse of parseManualSetlist, for editing. */
export function setlistToText(s: Setlist): string {
  return s.sets.map((set, i) => {
    const head = set.encore ? `Encore${s.sets.filter((x) => x.encore).length > 1 ? ` ${set.encore}` : ''}:` : set.name ? `${set.name}:` : i > 0 ? `Set ${i + 1}:` : '';
    const songs = set.songs.map((x) => `${x.name}${x.cover ? ` (${x.cover} cover)` : ''}${x.tape ? ' (tape)' : ''}`);
    return [head, ...songs].filter(Boolean).join('\n');
  }).join('\n');
}
