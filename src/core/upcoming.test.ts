import { describe, expect, it } from 'vitest';
import { countdown, googleCalendarUrl, icsFor, schedule, soon } from './upcoming';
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
