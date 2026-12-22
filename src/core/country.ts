import type { Venue } from './types';

/**
 * Countries from whatever was typed or imported: a two- or three-letter code
 * ("DE", "DEU"), an English name ("Germany"), a local one ("Deutschland") or a
 * common short form ("UK", "USA", "England").
 */
const ALIASES: Record<string, string> = {
  uk: 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', 'northern ireland': 'GB', 'united kingdom': 'GB',
  usa: 'US', 'u s a': 'US', 'u s': 'US', america: 'US', 'united states of america': 'US', 'united states': 'US',
  uae: 'AE', holland: 'NL', 'the netherlands': 'NL', 'south korea': 'KR', korea: 'KR', 'republic of korea': 'KR', 'czech republic': 'CZ', czechia: 'CZ',
  russia: 'RU', 'ivory coast': 'CI', turkey: 'TR', turkiye: 'TR', 'hong kong': 'HK', macau: 'MO', taiwan: 'TW', vietnam: 'VN',
  deutschland: 'DE', espana: 'ES', italia: 'IT', osterreich: 'AT', schweiz: 'CH', suisse: 'CH', belgique: 'BE', belgie: 'BE', nederland: 'NL',
  sverige: 'SE', norge: 'NO', danmark: 'DK', suomi: 'FI', polska: 'PL', eire: 'IE', 'mexico': 'MX', brasil: 'BR', nippon: 'JP',
};
/** Three-letter codes for the countries shows are usually in. */
const ISO3: Record<string, string> = {
  USA: 'US', GBR: 'GB', DEU: 'DE', FRA: 'FR', ESP: 'ES', ITA: 'IT', NLD: 'NL', BEL: 'BE', CHE: 'CH', AUT: 'AT', CAN: 'CA', AUS: 'AU', NZL: 'NZ',
  IRL: 'IE', SWE: 'SE', NOR: 'NO', DNK: 'DK', FIN: 'FI', POL: 'PL', CZE: 'CZ', PRT: 'PT', MEX: 'MX', BRA: 'BR', ARG: 'AR', JPN: 'JP', KOR: 'KR',
  CHN: 'CN', SGP: 'SG', HKG: 'HK', ARE: 'AE', ZAF: 'ZA', IND: 'IN', HUN: 'HU', GRC: 'GR', TUR: 'TR', ISL: 'IS', LUX: 'LU', MCO: 'MC',
};

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

let names: Intl.DisplayNames | null | undefined;
const display = () => {
  if (names === undefined) {
    try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { names = null; }
  }
  return names;
};
/** English name for a code: "DE" → "Germany". */
export const countryName = (code: string): string | undefined => {
  const n = display()?.of(code.toUpperCase());
  return n && n.toUpperCase() !== code.toUpperCase() ? n : undefined;
};

let byName: Map<string, string> | undefined;
const nameIndex = () => {
  if (byName) return byName;
  byName = new Map();
  const A = 65;
  for (let i = 0; i < 26; i++) for (let j = 0; j < 26; j++) {
    const code = String.fromCharCode(A + i, A + j);
    const n = countryName(code);
    if (n) byName.set(plain(n), code);
  }
  return byName;
};

/** The ISO code for a country as written, if it's recognisable. */
export function countryCode(s: string | undefined): string | undefined {
  const t = (s ?? '').trim();
  if (!t) return undefined;
  if (/^[A-Za-z]{2}$/.test(t)) {
    const c = t.toUpperCase() === 'UK' ? 'GB' : t.toUpperCase();
    return countryName(c) || !display() ? c : undefined;
  }
  if (/^[A-Za-z]{3}$/.test(t) && ISO3[t.toUpperCase()]) return ISO3[t.toUpperCase()];
  const p = plain(t);
  return ALIASES[p] ?? nameIndex().get(p) ?? nameIndex().get(p.replace(/^the /, ''));
}

/**
 * A venue with its country tidied: the code filled in, and a bare code in the
 * name ("DE") replaced by the name ("Germany"). Returns the same object when
 * there's nothing to change.
 */
export function fixCountry<T extends Pick<Venue, 'country' | 'countryCode'>>(v: T): T {
  const fromName = countryCode(v.country);
  const code = (v.countryCode && /^[A-Za-z]{2}$/.test(v.countryCode) ? v.countryCode.toUpperCase() : undefined) ?? fromName;
  if (!code) return v;
  const isBareCode = !!v.country && /^[A-Za-z]{2,3}$/.test(v.country.trim());
  const name = !v.country || isBareCode ? countryName(code) ?? v.country : v.country;
  if (code === v.countryCode && name === v.country) return v;
  return { ...v, countryCode: code, ...(name ? { country: name } : {}) };
}
