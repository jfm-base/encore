import { describe, expect, it } from 'vitest';
import { countdown, googleCalendarUrl, icsFor, photoWindow, photosShortcutUrl, schedule, soon, toPhoneTime, venueOffset, instant, photoDays } from './upcoming';
import type { LiveEvent } from './types';

const e: LiveEvent = {
  id: 'x1', kind: 'concert', title: '', date: '2027-03-05', time: '19:30', doors: '18:30',
  performers: [{ name: 'Big Act', role: 'headliner', time: '21:15' }, { name: 'Small, Act', role: 'support', time: '19:45' }],
  seat: { section: '101', row: 'F' }, ticket: {}, companions: [], createdAt: '', updatedAt: '',
};

describe('upcoming shows', () => {
  it('counts down', () => {
    expect(countdown(e, '2027-03-05')).toEqual({ label: 'Today' });
    expect(countdown(e, '2027-03-04')).toEqual({ label: 'Tomorrow' });
    expect(countdown(e, '2027-02-25')).toEqual({ n: 8, label: 'days to go' });
    expect(countdown(e, '2026-12-22')).toEqual({ n: 2, label: 'months to go' });
    expect(countdown(e, '2027-01-25')).toEqual({ n: 6, label: 'weeks to go' });
    expect(countdown(e, '2027-03-06')).toBeUndefined();
    expect(soon('2027-03-05', '2027-02-25')).toBe('In 8 days');
  });
  it('orders the night', () => {
    expect(schedule(e)).toEqual([{ time: '18:30', what: 'Doors' }, { time: '19:45', what: 'Small, Act' }, { time: '21:15', what: 'Big Act' }]);
    expect(schedule({ ...e, doors: undefined, performers: [] })).toEqual([{ time: '19:30', what: 'Show' }]);
  });
  it('writes a calendar file', () => {
    const ics = icsFor(e, { id: 'v', name: 'The Hall', city: 'Leeds', lat: 53.8, lng: -1.55 }, new Date('2026-12-22T10:00:00Z'));
    expect(ics).toContain('DTSTART:20270305T183000');
    expect(ics).toContain('DTEND:20270305T213000');
    expect(ics).toContain('SUMMARY:Big Act');
    expect(ics).toContain('LOCATION:The Hall\\, Leeds');
    expect(ics).toContain('19:45 Small\\, Act');
    const late = icsFor({ ...e, doors: '22:30', performers: [] });
    expect(late).toContain('DTEND:20270306T013000');
    const allDay = icsFor({ ...e, kind: 'festival', endDate: '2027-03-07', doors: undefined, time: undefined, performers: [] });
    expect(allDay).toContain('DTSTART;VALUE=DATE:20270305');
    expect(allDay).toContain('DTEND;VALUE=DATE:20270308');
  });
});

describe('google calendar link', () => {
  it('fills in the event', () => {
    const e = { id: 'x', kind: 'concert', title: '', date: '2027-06-06', time: '19:00', performers: [{ name: 'Deftones', role: 'headliner' }], seat: { section: '12', row: 'E' }, ticket: {}, companions: [], createdAt: '', updatedAt: '' } as never;
    const u = new URL(googleCalendarUrl(e, { id: 'v', name: 'Truliant Amphitheater', city: 'Charlotte' }));
    expect(u.searchParams.get('dates')).toBe('20270606T190000/20270606T220000');
    expect(u.searchParams.get('text')).toBe('Deftones');
    expect(u.searchParams.get('location')).toBe('Truliant Amphitheater, Charlotte');
    expect(u.searchParams.get('details')).toContain('Section 12, Row E');
  });
});

describe('photos from that night', () => {
  const base = { date: '2024-06-06', performers: [] } as never as LiveEvent;
  it('covers the evening and past midnight', () => {
    expect(photoWindow({ ...base, time: '19:00' })).toEqual({ start: '2024-06-06T16:00:00', end: '2024-06-07T03:00:00' });
    expect(photoWindow({ ...base, time: '19:00', doors: '18:00' }).start).toBe('2024-06-06T15:00:00');
    expect(photoWindow({ ...base, time: '01:30' }).start).toBe('2024-06-06T00:00:00');
    expect(photoWindow(base)).toEqual({ start: '2024-06-06T08:00:00', end: '2024-06-07T03:00:00' });
    expect(photoWindow({ ...base, endDate: '2024-06-09', time: '12:00' })).toEqual({ start: '2024-06-06T08:00:00', end: '2024-06-10T03:00:00' });
  });
  it('runs the Shortcut by name with the window', () => {
    const u = photosShortcutUrl({ ...base, id: 'x', kind: 'concert', title: '', time: '19:00', performers: [{ name: 'Deftones', role: 'headliner' }], seat: {}, ticket: {}, companions: [], createdAt: '', updatedAt: '' } as LiveEvent);
    expect(u.startsWith('shortcuts://run-shortcut?name=Encore%20Photos&input=text&text=')).toBe(true);
    expect(JSON.parse(decodeURIComponent(u.split('text=')[1]))).toEqual({ start: '2024-06-05T23:59:59Z', end: '2024-06-07T00:00:00Z', title: 'Deftones' });
  });
});

describe('photos across time zones', () => {
  const frankfurt = { countryCode: 'DE', lat: 50.11, lng: 8.65 };
  const charlotte = { countryCode: 'US', lat: 35.22, lng: -80.84 };
  const ny = (d: Date) => (d.getUTCMonth() >= 3 && d.getUTCMonth() <= 9 ? -240 : -300);
  const berlin = (d: Date) => (d.getUTCMonth() >= 3 && d.getUTCMonth() <= 9 ? 120 : 60);
  it('turns the venue time into the phone time', () => {
    expect(toPhoneTime('2026-11-22T17:00:00', frankfurt, ny)).toBe('2026-11-22T11:00:00');
    expect(toPhoneTime('2026-11-22T17:00:00', frankfurt, berlin)).toBe('2026-11-22T17:00:00');
    expect(toPhoneTime('2027-06-06T16:00:00', charlotte, berlin)).toBe('2027-06-06T22:00:00');
    expect(toPhoneTime('2027-06-06T23:00:00', charlotte, berlin)).toBe('2027-06-07T05:00:00');
  });
  it('estimates offsets, and leaves unknown places alone', () => {
    expect(venueOffset({ lng: -118.24, lat: 34.05 }, '2024-07-01')).toBe(-7); // LA in summer
    expect(venueOffset({ countryCode: 'US', lng: -112.07, lat: 33.45 }, '2024-07-01')).toBe(-7); // Phoenix: no summer time
    expect(venueOffset({ countryCode: 'GB' }, '2024-01-10')).toBe(0);
    expect(venueOffset(undefined, '2024-01-10')).toBeUndefined();
    expect(toPhoneTime('2024-01-10T20:00:00', undefined, ny)).toBe('2024-01-10T20:00:00');
  });
});

describe('exact moments for the Shortcut', () => {
  it('sends the venue time as UTC', () => {
    expect(instant('2026-11-22T17:00:00', { countryCode: 'DE' })).toBe('2026-11-22T16:00:00Z');
    expect(instant('2027-06-06T16:00:00', { countryCode: 'US', lng: -80.84, lat: 35.2 })).toBe('2027-06-06T20:00:00Z');
  });
});

describe('photo days', () => {
  it('covers the show day, and every day of a festival', () => {
    const d = (x: string) => Date.parse(x);
    expect(photoDays(d('2026-11-22T16:00:00Z'), d('2026-11-23T02:00:00Z'))).toEqual({ start: '2026-11-21T23:59:59Z', end: '2026-11-23T00:00:00Z' });
    expect(photoDays(d('2026-07-03T09:00:00Z'), d('2026-07-06T03:00:00Z'))).toEqual({ start: '2026-07-02T23:59:59Z', end: '2026-07-06T00:00:00Z' });
  });
});
