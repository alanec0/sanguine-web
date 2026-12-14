import { describe, expect, it } from 'vitest';
import {
  addItems,
  dropSources,
  findItem,
  matchItems,
  searchDropSources,
  searchItems,
  sourceItems,
} from '~/utils/bingo-drop-sources';

const categories = {
  bosses: { general_graardor: [1, 2, 99], vorkath: [3] },
  raids: { chambers_of_xeric: [4] },
  clues: {},
  minigames: { empty_one: [] },
  other: { all_pets: [1, 3] },
};
const names = {
  1: 'Pet general Graardor',
  2: 'Bandos hilt',
  3: 'Vorki',
  4: 'Twisted bow',
};

describe('dropSources', () => {
  it('lists each collection log page with its drops and their item ids, bosses and raids first', () => {
    expect(dropSources(categories, names)).toEqual([
      {
        group: 'Bosses',
        name: 'General Graardor',
        // An id with no name is left out
        items: [
          { name: 'Pet general Graardor', itemId: 1 },
          { name: 'Bandos hilt', itemId: 2 },
        ],
      },
      {
        group: 'Bosses',
        name: 'Vorkath',
        items: [{ name: 'Vorki', itemId: 3 }],
      },
      {
        group: 'Raids',
        name: 'Chambers of Xeric',
        items: [{ name: 'Twisted bow', itemId: 4 }],
      },
      {
        group: 'Other',
        name: 'All Pets',
        items: [
          { name: 'Pet general Graardor', itemId: 1 },
          { name: 'Vorki', itemId: 3 },
        ],
      },
    ]);
  });
});

describe('searchDropSources', () => {
  const sources = dropSources(categories, names);

  it('matches on the name, names starting with what was typed first', () => {
    expect(searchDropSources(sources, ' r', 10).map(s => s.name)).toEqual([
      'Chambers of Xeric',
      'General Graardor',
      'Vorkath',
    ]);
    expect(searchDropSources(sources, 'vork', 10).map(s => s.name)).toEqual([
      'Vorkath',
    ]);
    expect(searchDropSources(sources, 'a', 1)).toHaveLength(1);
  });

  it('finds nothing until something is typed', () => {
    expect(searchDropSources(sources, '  ', 10)).toEqual([]);
  });
});

describe('matchItems', () => {
  const items = ['Bandos hilt', 'Armadyl hilt', 'Bandos boots', 'Bandos hilt'];

  it('lists every item once when nothing is typed', () => {
    expect(matchItems(items, '')).toEqual([
      'Armadyl hilt',
      'Bandos boots',
      'Bandos hilt',
    ]);
  });

  it('puts names starting with what was typed first', () => {
    expect(matchItems(items, 'H')).toEqual(['Armadyl hilt', 'Bandos hilt']);
    expect(matchItems(items, 'ban')).toEqual(['Bandos boots', 'Bandos hilt']);
    expect(matchItems(items, 'zulrah')).toEqual([]);
  });
});

describe('addItems', () => {
  it('keeps the first entry of a name and drops blanks', () => {
    expect(
      addItems(
        [{ name: 'Bandos hilt' }],
        [
          { name: ' bandos HILT ', itemId: 2 },
          { name: '' },
          { name: 'Vorki', itemId: 3 },
          { name: 'Vorki', itemId: 9 },
        ],
      ),
    ).toEqual([{ name: 'Bandos hilt' }, { name: 'Vorki', itemId: 3 }]);
  });
});

describe('items across sources', () => {
  const known = sourceItems(dropSources(categories, names));

  it('holds each item once, whichever pages list it', () => {
    expect(known).toEqual([
      { name: 'Pet general Graardor', itemId: 1 },
      { name: 'Bandos hilt', itemId: 2 },
      { name: 'Vorki', itemId: 3 },
      { name: 'Twisted bow', itemId: 4 },
    ]);
  });

  it('searches them by name and finds one by its exact name', () => {
    expect(searchItems(known, 'o', 2)).toEqual([
      { name: 'Bandos hilt', itemId: 2 },
      { name: 'Pet general Graardor', itemId: 1 },
    ]);
    expect(findItem(known, ' twisted BOW ')).toEqual({
      name: 'Twisted bow',
      itemId: 4,
    });
    expect(findItem(known, 'Twisted')).toBeUndefined();
  });
});
