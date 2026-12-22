import { describe, expect, it } from 'vitest';
import { countryCode, fixCountry } from './country';
import { migrate } from './io';

describe('countries', () => {
  it('reads codes, names and short forms', () => {
    expect(['DE', 'de', 'DEU', 'Germany', 'Deutschland', 'germany '].map(countryCode)).toEqual(['DE', 'DE', 'DE', 'DE', 'DE', 'DE']);
    expect(['UK', 'England', 'United Kingdom', 'USA', 'United States', 'The Netherlands', 'España', 'Côte d’Ivoire'].map(countryCode)).toEqual(['GB', 'GB', 'GB', 'US', 'US', 'NL', 'ES', 'CI']);
    expect(countryCode('Narnia')).toBeUndefined();
    expect(countryCode('XX')).toBeUndefined();
  });
  it('tidies a venue: code filled in, a bare code replaced by the name', () => {
    expect(fixCountry({ country: 'DE' })).toEqual({ country: 'Germany', countryCode: 'DE' });
    expect(fixCountry({ country: 'Germany' })).toEqual({ country: 'Germany', countryCode: 'DE' });
    expect(fixCountry({ country: 'Scotland' })).toEqual({ country: 'Scotland', countryCode: 'GB' });
    expect(fixCountry({ countryCode: 'us' })).toEqual({ country: 'United States', countryCode: 'US' });
    const ok = { country: 'Japan', countryCode: 'JP' };
    expect(fixCountry(ok)).toBe(ok);
    const unknown = { country: 'Atlantis' };
    expect(fixCountry(unknown)).toBe(unknown);
  });
  it('repairs venues when a backup is restored', () => {
    const d = migrate(2, { events: [], venues: [{ id: 'v', name: 'Festhalle', city: 'Frankfurt', country: 'DE' }], settings: {} });
    expect(d.venues[0]).toMatchObject({ country: 'Germany', countryCode: 'DE' });
  });
});
