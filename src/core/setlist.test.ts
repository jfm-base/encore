import { describe, expect, it } from 'vitest';
import { parseManualSetlist, parseSearch, searchUrl, setLabel, setlistToText, songCount, toSetlistDate } from './setlist';

const raw = {
  type: 'setlists', itemsPerPage: 20, page: 1, total: 1,
  setlist: [{
    id: '63de4613', eventDate: '23-08-1964', url: 'https://www.setlist.fm/setlist/the-beatles/1964/x.html',
    artist: { mbid: 'b10bbbfc', name: 'The Beatles' },
    venue: { id: '6bd6ca6e', name: 'Hollywood Bowl', city: { name: 'Hollywood', state: 'California', stateCode: 'CA', coords: { lat: 34.098, long: -118.327 }, country: { code: 'US', name: 'United States' } } },
    tour: { name: 'North American Tour 1964' },
    sets: { set: [
      { song: [{ name: '', tape: true }, { name: 'Intro', tape: true }, { name: 'Twist and Shout', cover: { name: 'The Top Notes' } }, { name: "You Can't Do That" }, { name: 'All My Loving', with: { name: 'Guest' }, info: 'acoustic' }] },
      { encore: 1, song: [{ name: 'Long Tall Sally', cover: { name: 'Little Richard' } }] },
    ] },
  }],
};

describe('setlist.fm', () => {
  it('builds search URLs with dd-MM-yyyy dates', () => {
    expect(toSetlistDate('2024-07-06')).toBe('06-07-2024');
    expect(searchUrl({ artist: 'Pearl Jam', date: '2024-07-06' })).toBe('https://api.setlist.fm/rest/1.0/search/setlists?artistName=Pearl+Jam&date=06-07-2024&p=1');
    expect(searchUrl({ artist: 'Pearl Jam', year: '2024', page: 2 })).toContain('year=2024&p=2');
  });

  it('parses a search result', () => {
    const { hits, total, pages } = parseSearch(raw);
    expect(total).toBe(1);
    expect(pages).toBe(1);
    const h = hits[0];
    expect(h.date).toBe('1964-08-23');
    expect(h.venue).toMatchObject({ name: 'Hollywood Bowl', city: 'Hollywood', countryCode: 'US', lat: 34.098, lng: -118.327, approx: true, setlistfmId: '6bd6ca6e' });
    expect(h.tour).toBe('North American Tour 1964');
    expect(h.songCount).toBe(4);
    const s = h.setlist;
    expect(s.sets).toHaveLength(2);
    expect(s.sets[0].songs[0]).toEqual({ name: 'Intro', tape: true });
    expect(s.sets[0].songs[1]).toEqual({ name: 'Twist and Shout', cover: 'The Top Notes' });
    expect(s.sets[0].songs[3]).toEqual({ name: 'All My Loving', info: 'acoustic', with: 'Guest' });
    expect(s.sets[1].encore).toBe(1);
    expect(setLabel(s.sets[1], 1, s.sets)).toBe('Encore');
  });

  it('handles an empty answer', () => {
    expect(parseSearch({}).hits).toEqual([]);
  });

  it('reads a typed setlist and writes it back', () => {
    const text = '1. Intro (tape)\nNorthern Lights\n- Glasshouse\nDancing in the Dark (Bruce Springsteen cover)\n\nEncore:\nLanterns\nEncore 2:\nOne More';
    const s = parseManualSetlist(text, 'Band', 'now');
    expect(s.sets.map((x) => x.songs.length)).toEqual([4, 1, 1]);
    expect(s.sets[0].songs[0]).toEqual({ name: 'Intro', tape: true });
    expect(s.sets[0].songs[3]).toEqual({ name: 'Dancing in the Dark', cover: 'Bruce Springsteen' });
    expect(s.sets[2].encore).toBe(2);
    expect(songCount(s)).toBe(5);
    expect(parseManualSetlist(setlistToText(s), 'Band', 'now')).toEqual(s);
  });

  it('starts with a named set', () => {
    const s = parseManualSetlist('Acoustic:\nA\nB\nElectric:\nC', 'X', 'now');
    expect(s.sets.map((x) => [x.name, x.songs.length])).toEqual([['Acoustic', 2], ['Electric', 1]]);
  });
});
