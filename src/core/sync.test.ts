import { describe, expect, it } from 'vitest';
import { mergeData, pendingChanges, syncHash } from './sync';
import type { AppData, LiveEvent, Venue } from './types';

const ev = (id: string, at: string, x: Partial<LiveEvent> = {}): LiveEvent => ({
  kind: 'concert', title: '', date: '2025-01-01', performers: [{ name: 'Band ' + id, role: 'headliner' }], seat: {}, ticket: {}, companions: [], createdAt: at, updatedAt: at, ...x, id,
});
const venue = (id: string, name: string, x: Partial<Venue> = {}): Venue => ({ id, name, city: 'Köln', ...x });
const data = (events: LiveEvent[], venues: Venue[] = [], x: Partial<AppData> = {}): AppData => ({ events, venues, settings: {}, ...x });
const ids = (d: AppData) => d.events.map((e) => e.id).sort();

describe('sync', () => {
  it('keeps what either device added', () => {
    const m = mergeData(data([ev('a', 't1')]), data([ev('b', 't1')]));
    expect(ids(m)).toEqual(['a', 'b']);
  });

  it('the newer edit wins', () => {
    const phone = data([ev('a', '2026-12-01', { seat: { section: '101' } })]);
    const laptop = data([ev('a', '2026-12-05', { seat: { section: '204' } })]);
    expect(mergeData(phone, laptop).events[0].seat.section).toBe('204');
    expect(mergeData(laptop, phone).events[0].seat.section).toBe('204');
  });

  it('a delete spreads, unless the other device edited it afterwards', () => {
    const phone = data([], [], { deleted: { a: '2026-12-10' } });
    expect(ids(mergeData(phone, data([ev('a', '2026-12-01')])))).toEqual([]);
    expect(ids(mergeData(data([ev('a', '2026-12-01')]), phone))).toEqual([]);
    expect(ids(mergeData(phone, data([ev('a', '2026-12-11')])))).toEqual(['a']);
  });

  it('a restore replaces the other side, in both directions', () => {
    const restored = data([ev('old', 't')], [], { syncEpoch: '2026-12-20' });
    const other = data([ev('new', 't')], [], { syncEpoch: '2026-01-01', deleted: { x: 't' } });
    expect(ids(mergeData(other, restored))).toEqual(['old']);
    expect(ids(mergeData(restored, other))).toEqual(['old']);
  });

  it('settles on the same version whichever device merges first', () => {
    const a = data([ev('1', '2026-01-02'), ev('2', '2026-01-01')], [venue('v1', 'Palladium')], { deleted: { 9: '2026-01-05' }, settings: { currency: 'EUR', sharedAt: '2026-01-03' } });
    const b = data([ev('2', '2026-01-04', { title: 'x' }), ev('9', '2026-01-01'), ev('3', '2026-01-01')], [venue('v2', 'Stollwerck')], { settings: { currency: 'USD', sharedAt: '2026-01-01' } });
    const ab = mergeData(a, b), ba = mergeData(b, a);
    expect(syncHash(ab)).toBe(syncHash(ba));
    expect(ids(ab)).toEqual(['1', '2', '3']);
    expect(ab.events.find((e) => e.id === '2')!.title).toBe('x');
    expect(ab.settings.currency).toBe('EUR');
    expect(syncHash(mergeData(ab, ba))).toBe(syncHash(ab));
  });

  it('the same venue added on both devices becomes one', () => {
    const a = data([ev('1', 't', { venueId: 'va' })], [venue('va', 'Palladium')]);
    const b = data([ev('2', 't', { venueId: 'vb' })], [venue('vb', 'palladium', { lat: 50.96, lng: 7.01, approx: false })]);
    const m = mergeData(a, b);
    expect(m.venues).toHaveLength(1);
    expect(m.venues[0]).toMatchObject({ id: 'va', lat: 50.96 });
    expect(m.events.every((e) => e.venueId === 'va')).toBe(true);
  });

  it('a new device takes your settings from the backup', () => {
    const m = mergeData(data([], [], { settings: { theme: 'dark' } }), data([ev('a', 't')], [], { settings: { currency: 'EUR' } }));
    expect(m.settings).toMatchObject({ currency: 'EUR', theme: 'dark' });
  });

  it('device settings and sample events stay on the device', () => {
    const token = { enabled: true, owner: 'o', repo: 'r', token: 'phone-token' };
    const phone = data([ev('s1', 't')], [], { settings: { githubBackup: token, theme: 'dark', currency: 'EUR', sharedAt: '1' } });
    const laptop = data([ev('a', 't')], [], { settings: { theme: 'light', currency: 'GBP', sharedAt: '2' } });
    const m = mergeData(phone, laptop);
    expect(m.settings).toMatchObject({ githubBackup: token, theme: 'dark', currency: 'GBP' });
    expect(ids(m)).toEqual(['a', 's1']);
    expect(syncHash(m)).toBe(syncHash(mergeData(laptop, data([ev('a', 't')]))));
  });

  describe('after time offline', () => {
    const base = data([ev('a', '2026-12-01', { title: 'Show' })], [], { settings: { currency: 'EUR', sharedAt: '2026-12-01' } });

    it("keeps both devices' changes to the same event", () => {
      const phone = data([ev('a', '2026-12-10', { title: 'Show', seat: { section: '101', row: 'F' } })]);
      const laptop = data([ev('a', '2026-12-12', { title: 'Show', rating: 5 })]);
      for (const m of [mergeData(phone, laptop, base), mergeData(laptop, phone, base)]) {
        expect(m.events[0]).toMatchObject({ seat: { section: '101', row: 'F' }, rating: 5, updatedAt: '2026-12-12' });
      }
    });

    it('a field both changed goes to the newer edit; a field one side cleared stays cleared', () => {
      const phone = data([ev('a', '2026-12-10', { title: 'Phone title' })]);
      const laptop = data([ev('a', '2026-12-12', { title: 'Laptop title' })]);
      expect(mergeData(phone, laptop, base).events[0].title).toBe('Laptop title');
      const cleared = data([ev('a', '2026-12-10', { title: undefined })]);
      expect(mergeData(cleared, base, base).events[0].title).toBeUndefined();
    });

    it('settings merge key by key', () => {
      const phone = data([ev('a', 't')], [], { settings: { currency: 'EUR', home: { label: 'Leeds', lat: 1, lng: 2 }, sharedAt: '2026-12-10' } });
      const laptop = data([ev('a', 't')], [], { settings: { currency: 'GBP', sharedAt: '2026-12-05' } });
      expect(mergeData(phone, laptop, base).settings).toMatchObject({ currency: 'GBP', home: { label: 'Leeds' } });
    });

    it('a restore elsewhere keeps what this device did offline', () => {
      const offline = data([ev('a', '2026-12-10', { title: 'Edited on the plane' }), ev('new', '2026-12-10')], [], { syncEpoch: '2026-01-01' });
      const restored = data([ev('a', '2026-11-01', { title: 'Old' }), ev('b', '2026-11-01')], [], { syncEpoch: '2026-12-11' });
      const m = mergeData(offline, restored, { ...base, syncEpoch: '2026-01-01' });
      expect(ids(m)).toEqual(['a', 'b', 'new']);
      expect(m.events.find((e) => e.id === 'a')!.title).toBe('Edited on the plane');
      expect(m.syncEpoch).toBe('2026-12-11');
    });

    it('counts changes waiting to sync', () => {
      expect(pendingChanges(data([ev('a', '2026-12-01', { title: 'Show' }), ev('n', 't')], [], { deleted: { z: 't' } }), base)).toBe(2);
      expect(pendingChanges(base, base)).toBe(0);
      expect(pendingChanges(base, null)).toBe(0);
    });
  });
});
