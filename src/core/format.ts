const nf = new Map<string, Intl.NumberFormat>();
export const money = (v: number, ccy = 'USD', digits?: number) => {
  const k = `${ccy}|${digits}`;
  let f = nf.get(k);
  if (!f) {
    try { f = new Intl.NumberFormat(undefined, { style: 'currency', currency: ccy, maximumFractionDigits: digits ?? 2, minimumFractionDigits: digits ?? (Number.isInteger(v) ? 0 : 2) }); }
    catch { f = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }); }
    nf.set(k, f);
  }
  return f.format(v);
};
export const int = (v: number) => new Intl.NumberFormat().format(Math.round(v));
export const plural = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n === 1 ? one : many}`;

/** Regional-indicator flag for an ISO 3166-1 alpha-2 code. */
export const flag = (cc?: string) =>
  cc && /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '';

/** Parse "1,234.56", "1.234,56", "€ 85" → number. */
export const parseAmount = (s: string): number | undefined => {
  let t = s.replace(/[^\d.,-]/g, '');
  if (!t) return undefined;
  const lastComma = t.lastIndexOf(','), lastDot = t.lastIndexOf('.');
  if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return isNaN(n) ? undefined : n;
};

export const guessCurrency = (): string => {
  try {
    const loc = new Intl.Locale(navigator.language);
    const region = (loc as Intl.Locale & { maximize(): Intl.Locale }).maximize().region ?? 'US';
    const map: Record<string, string> = { US: 'USD', GB: 'GBP', AU: 'AUD', NZ: 'NZD', CA: 'CAD', CH: 'CHF', JP: 'JPY', SE: 'SEK', NO: 'NOK', DK: 'DKK', SG: 'SGD' };
    const euro = ['DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR'];
    return map[region] ?? (euro.includes(region) ? 'EUR' : 'USD');
  } catch { return 'USD'; }
};
