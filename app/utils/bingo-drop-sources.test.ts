import { describe, expect, it } from 'vitest';
import {
  addItems,
  dropSources,
  matchItems,
  searchDropSources,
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
  it('lists each collection log page with its drops by name, bosses and raids first', () => {
    expect(dropSources(categories, names)).toEqual([
      {
        group: 'Bosses',
        name: 'General Graardor',
        // An id with no name is left out
        items: ['Pet general Graardor', 'Bandos hilt'],
      },
      { group: 'Bosses', name: 'Vorkath', items: ['Vorki'] },
      { group: 'Raids', name: 'Chambers of Xeric', items: ['Twisted bow'] },
      {
        group: 'Other',
        name: 'All Pets',
        items: ['Pet general Graardor', 'Vorki'],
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
  it('keeps the first spelling of a name and drops blanks', () => {
    expect(
      addItems(['Bandos hilt'], [' bandos HILT ', '', 'Vorki', 'Vorki']),
    ).toEqual(['Bandos hilt', 'Vorki']);
  });
});
