import { describe, expect, it } from 'vitest';
import { alreadyGoing, parseTourDates, pickAttraction, placeDates, watchList, yourPlaces } from './tour';
import type { LiveEvent } from './types';

const ev = (id: string, date: string, names: string[], venueId?: string, kind: LiveEvent['kind'] = 'concert'): LiveEvent => ({
  id, kind, title: '', date, venueId, performers: names.map((name) => ({ name, role: 'headliner' })), seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '' });

describe('tour alerts', () => {
  it('picks the act with the same name, music first, and no strangers', () => {
    const raw = { _embedded: { attractions: [
      { id: 'tribute', name: 'Paramore Tribute Band', upcomingEvents: { _total: 40 } },
      { id: 'film', name: 'Paramore', classifications: [{ segment: { name: 'Film' } }], upcomingEvents: { _total: 1 } },
      { id: 'real', name: 'Paramore', classifications: [{ segment: { name: 'Music' } }], upcomingEvents: { _total: 12 } },
    ] } };
    expect(pickAttraction(raw, 'paramore')).toBe('real');
    expect(pickAttraction(raw, 'Hayley Williams')).toBeNull();
    expect(pickAttraction({}, 'x')).toBeNull();
  });

  it('reads dates, skipping cancelled and past ones', () => {
    const raw = { _embedded: { events: [
      { id: 'e1', name: 'Paramore: Tour', url: 'https://tm/e1', dates: { start: { localDate: '2027-04-02', localTime: '19:30:00' }, status: { code: 'onsale' } },
        _embedded: { venues: [{ name: 'First Direct Arena', city: { name: 'Leeds' }, country: { name: 'Great Britain', countryCode: 'GB' }, location: { latitude: '53.8016', longitude: '-1.5432' } }] } },
      { id: 'e2', name: 'x', dates: { start: { localDate: '2027-05-01' }, status: { code: 'cancelled' } } },
      { id: 'e3', name: 'x', dates: { start: { localDate: '2026-01-01' } } },
      { id: 'e4', name: 'Paramore', dates: { start: { localDate: '2027-06-01' }, status: { code: 'rescheduled' } }, _embedded: { venues: [{ name: 'Somewhere', city: { name: 'Sydney' }, location: { latitude: '-33.86', longitude: '151.2' } }] } },
    ] } };
    const d = parseTourDates(raw, 'Paramore', '2026-12-22');
    expect(d.map((t) => t.id)).toEqual(['e1', 'e4']);
    expect(d[0]).toMatchObject({ artist: 'Paramore', time: '19:30', url: 'https://tm/e1', venue: { name: 'First Direct Arena', city: 'Leeds', countryCode: 'GB', lat: 53.8016 } });
    expect(d[0].status).toBeUndefined();
    expect(d[1].status).toBe('rescheduled');
    const near = placeDates(d, [{ label: 'home', lat: 53.85, lng: -1.6 }]);
    expect(Math.round(near[0].km!)).toBe(7);
    expect(near[1].km).toBeGreaterThan(15000);
  });

  it('watches the artists you have seen, and knows your places', () => {
    const events = [ev('1', '2020-01-01', ['A', 'B'], 'v1'), ev('2', '2021-01-01', ['a'], 'v1'), ev('3', '2030-01-01', ['Future']), ev('4', '2022-01-01', [], 'v2', 'sports')];
    expect(watchList(events, '2026-12-22')).toEqual(['A', 'B']);
    expect(watchList(events, '2026-12-22', ['b'])).toEqual(['A']);
    const places = yourPlaces({ label: 'Home', lat: 10, lng: 10 }, events, [{ id: 'v1', name: 'Hall', city: 'Far', lat: 50, lng: 0 }, { id: 'v2', name: 'Park', city: 'Once', lat: 40, lng: 0 }]);
    expect(places.map((p) => p.label)).toEqual(['home', 'Far']);
    expect(alreadyGoing({ id: 'x', artist: 'future', name: '', date: '2030-01-01', venue: { name: '', city: '' } }, events)).toBe(true);
  });
});
