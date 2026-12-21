import type { Venue } from './types';

/**
 * Venue search with OpenStreetMap's Nominatim (free, no key). Its usage policy
 * allows about one request a second and no search-as-you-type, so the app only
 * searches when asked.
 */
export const NOMINATIM = 'https://nominatim.openstreetmap.org/search';

export interface Place extends Omit<Venue, 'id'> { label: string }

/* eslint-disable @typescript-eslint/no-explicit-any */
export function parsePlaces(raw: any[]): Place[] {
  return (raw ?? []).map((r) => {
    const a = r.address ?? {};
    const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.suburb ?? a.county ?? '';
    const name = r.name || (r.display_name ?? '').split(',')[0];
    return {
      label: r.display_name ?? name,
      name,
      city,
      region: a.state,
      country: a.country,
      countryCode: a.country_code ? String(a.country_code).toUpperCase() : undefined,
      lat: Number(r.lat),
      lng: Number(r.lon),
    };
  }).filter((p) => !isNaN(p.lat!) && !isNaN(p.lng!));
}

let last = 0;
export async function searchPlaces(q: string): Promise<Place[]> {
  const wait = 1100 - (Date.now() - last);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const url = `${NOMINATIM}?${new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '8', 'accept-language': navigator.language || 'en' })}`;
  let r: Response;
  try { r = await fetch(url); } catch { throw new Error('Could not reach the map search. Check your connection.'); }
  if (!r.ok) throw new Error(`Map search failed (${r.status}). Try again in a moment.`);
  return parsePlaces(await r.json());
}

/** Best-effort: the building's coordinates for a venue name and city. */
export async function locateVenue(v: Pick<Venue, 'name' | 'city' | 'region' | 'country' | 'countryCode'>): Promise<Place | undefined> {
  const tries = [[v.name, v.city, v.region, v.country], [v.name, v.city]].map((p) => p.filter(Boolean).join(', '));
  for (const q of [...new Set(tries)]) {
    const hits = await searchPlaces(q).catch(() => []);
    const hit = hits.find((h) => plausible(v, h));
    if (hit) return hit;
  }
  return undefined;
}

const plain = (s: string | undefined) => ` ${(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;

/** A search hit is only used if it's in the venue's city or country (a "Roundhouse" in the wrong country is worse than none). */
export function plausible(v: Pick<Venue, 'city' | 'country' | 'countryCode'>, h: Place): boolean {
  if (!v.city && !v.country && !v.countryCode) return true;
  const label = plain(`${h.label} ${h.city} ${h.region ?? ''} ${h.country ?? ''}`);
  if (v.city && label.includes(plain(v.city))) return true;
  if (v.countryCode && h.countryCode) return v.countryCode.toUpperCase() === h.countryCode.toUpperCase();
  return !!v.country && label.includes(plain(v.country));
}

/** Great-circle distance in km. */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
