import { describe, it, expect } from 'vitest';
import type { IPersonalBest } from '~/data/personal-bests';
import {
  buildCategoryLeaderboards,
  buildUserCategoryBests,
  comparePbTimes,
  derivePbPrecision,
  formatPbTimeDisplay,
  heldByCurrentMembers,
  isDefunctPersonalBest,
  pbOnTheWay,
  searchPbBoards,
} from './personal-bests';

// Minimal PB factory — only the fields the leaderboard logic reads. Precision and effective time
// are derived the same way the data layer derives them for legacy rows, unless a test overrides
// them explicitly.
const pb = (overrides: Partial<IPersonalBest>): IPersonalBest => {
  const merged = {
    id: overrides.timeDisplay ?? 'id',
    bossName: 'Zulrah',
    scale: 1,
    raidLevel: undefined,
    categoryKey: 'zulrah|0|1',
    timeDisplay: '0:00',
    timeSeconds: 0,
    participantDiscordIds: ['a'],
    participantAltNames: [''],
    proofMessageUrl: undefined,
    createdAt: '2026-01-01',
    ...overrides,
  };
  const isPreciseTime = derivePbPrecision({
    bossName: merged.bossName,
    timeDisplay: merged.timeDisplay,
    isPreciseTime: overrides.isPreciseTime,
  });
  return {
    ...merged,
    isPreciseTime,
    effectiveTimeSeconds:
      overrides.effectiveTimeSeconds ??
      merged.timeSeconds + (isPreciseTime ? 0 : 0.4),
  };
};

describe('comparePbTimes', () => {
  it('ranks an imprecise time at its +0.4s worst case', () => {
    // Imprecise 0:55 ranks as 55.4: precise 0:55.20 beats it, precise 0:55.60 loses to it.
    const imprecise = pb({ timeDisplay: '0:55', timeSeconds: 55 });
    expect(
      comparePbTimes(
        pb({ timeDisplay: '0:55.20', timeSeconds: 55.2 }),
        imprecise,
      ),
    ).toBeLessThan(0);
    expect(
      comparePbTimes(
        pb({ timeDisplay: '0:55.60', timeSeconds: 55.6 }),
        imprecise,
      ),
    ).toBeGreaterThan(0);
  });

  it('breaks an effective-time tie in favor of the precise submission', () => {
    // A genuine 0:55.40 must sit above an imprecise 0:55 assumed to be 55.4.
    const precise = pb({ timeDisplay: '0:55.40', timeSeconds: 55.4 });
    const imprecise = pb({ timeDisplay: '0:55', timeSeconds: 55 });
    expect(comparePbTimes(precise, imprecise)).toBeLessThan(0);
    expect(comparePbTimes(imprecise, precise)).toBeGreaterThan(0);
  });

  it('ranks a delve boss deepest first', () => {
    const shallow = delve(8);
    const deep = delve(14);
    expect(comparePbTimes(deep, shallow)).toBeLessThan(0);
    expect(comparePbTimes(shallow, deep)).toBeGreaterThan(0);
  });
});

// A Doom of Mokhaiotl record: the bot stores the deepest delve as "Delve N" / N.
const delve = (level: number, overrides: Partial<IPersonalBest> = {}) =>
  pb({
    bossName: 'Doom of Mokhaiotl',
    categoryKey: 'doom of mokhaiotl|0|1',
    timeDisplay: `Delve ${level}`,
    timeSeconds: level,
    ...overrides,
  });

describe('delve bosses', () => {
  it('treats a delve level as precise, so it never shows the imprecise asterisk', () => {
    expect(delve(12).isPreciseTime).toBe(true);
    expect(delve(12).effectiveTimeSeconds).toBe(12);
  });

  it("marks Doom's legacy kill-time rows as defunct and leaves everything else alone", () => {
    expect(
      isDefunctPersonalBest({
        bossName: 'Doom of Mokhaiotl',
        timeDisplay: '7:08.40',
      }),
    ).toBe(true);
    expect(isDefunctPersonalBest(delve(38))).toBe(false);
    expect(
      isDefunctPersonalBest({ bossName: 'Zulrah', timeDisplay: '0:55' }),
    ).toBe(false);
  });

  it('builds a deepest-first leaderboard with one slot per delver', () => {
    // In no particular order, with one delver holding two depths.
    const records = [
      delve(38, { participantDiscordIds: ['a'] }),
      delve(12, { participantDiscordIds: ['c'] }),
      delve(100, { participantDiscordIds: ['a'] }),
      delve(57, { participantDiscordIds: ['b'] }),
    ];

    const [category] = buildCategoryLeaderboards(records, 5);

    expect(category.entries.map(e => e.timeDisplay)).toEqual([
      'Delve 100',
      'Delve 57',
      'Delve 12',
    ]);
  });

  it('ranks a member by how many delvers went deeper', () => {
    const field = [
      delve(100, { participantDiscordIds: ['a'] }),
      delve(57, { participantDiscordIds: ['me'] }),
      delve(38, { participantDiscordIds: ['me'] }),
      delve(12, { participantDiscordIds: ['c'] }),
    ];

    const [best] = buildUserCategoryBests('me', field);

    expect(best.best.timeDisplay).toBe('Delve 57');
    expect(best.rank).toBe(2);
    expect(best.totalEntries).toBe(3);
  });
});

describe('buildCategoryLeaderboards', () => {
  it("keeps only each team's fastest time, then fills with the next unique team", () => {
    // The same solo player holds the top two times.
    const records = [
      pb({
        timeDisplay: '0:43',
        timeSeconds: 43,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:48',
        timeSeconds: 48,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:50',
        timeSeconds: 50,
        participantDiscordIds: ['b'],
      }),
    ];

    const [category] = buildCategoryLeaderboards(records, 5);

    // a's slower 0:48 is dropped; b takes the second slot.
    expect(category.entries.map(e => e.timeDisplay)).toEqual(['0:43', '0:50']);
  });

  it('treats a team as the same competitor regardless of roster order or alts', () => {
    const records = [
      pb({
        timeDisplay: '20:00',
        timeSeconds: 1200,
        scale: 2,
        participantDiscordIds: ['a', 'b'],
        participantAltNames: ['', ''],
      }),
      pb({
        timeDisplay: '21:00',
        timeSeconds: 1260,
        scale: 2,
        participantDiscordIds: ['b', 'a'],
        participantAltNames: ['a alt', ''],
      }),
      pb({
        timeDisplay: '22:00',
        timeSeconds: 1320,
        scale: 2,
        participantDiscordIds: ['a', 'c'],
        participantAltNames: ['', ''],
      }),
    ];

    const [category] = buildCategoryLeaderboards(records, 5);

    // a+b (in either order, on any account) collapses to its fastest; a+c is a distinct team.
    expect(category.entries.map(e => e.timeDisplay)).toEqual([
      '20:00',
      '22:00',
    ]);
  });

  it('caps the board at the limit after de-duping', () => {
    const records = [
      pb({
        timeDisplay: '0:43',
        timeSeconds: 43,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:50',
        timeSeconds: 50,
        participantDiscordIds: ['b'],
      }),
      pb({
        timeDisplay: '0:55',
        timeSeconds: 55,
        participantDiscordIds: ['c'],
      }),
    ];

    const [category] = buildCategoryLeaderboards(records, 2);

    expect(category.entries.map(e => e.timeDisplay)).toEqual(['0:43', '0:50']);
  });

  it('groups by category and sorts boss alphabetical', () => {
    const records = [
      pb({
        categoryKey: 'zulrah|0|1',
        bossName: 'Zulrah',
        timeDisplay: '0:43',
        timeSeconds: 43,
        participantDiscordIds: ['a'],
      }),
      pb({
        categoryKey: 'abyssal sire|0|1',
        bossName: 'Abyssal Sire',
        timeDisplay: '1:00',
        timeSeconds: 60,
        participantDiscordIds: ['a'],
      }),
    ];

    const result = buildCategoryLeaderboards(records, 5);

    expect(result.map(c => c.bossName)).toEqual(['Abyssal Sire', 'Zulrah']);
  });
});

describe('buildUserCategoryBests', () => {
  it('ranks the member against unique teams, not raw submissions', () => {
    // 'a' holds three of the four times; 'me' is 2nd-fastest team overall.
    const field = [
      pb({
        timeDisplay: '0:40',
        timeSeconds: 40,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:45',
        timeSeconds: 45,
        participantDiscordIds: ['me'],
      }),
      pb({
        timeDisplay: '0:48',
        timeSeconds: 48,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:55',
        timeSeconds: 55,
        participantDiscordIds: ['a'],
      }),
    ];

    const [best] = buildUserCategoryBests('me', field);

    // Raw-submission ranking would call this "#2 of 4"; against unique teams it's "#2 of 2".
    expect(best.rank).toBe(2);
    expect(best.totalEntries).toBe(2);
  });

  it("uses the member's own fastest submission as their best", () => {
    const field = [
      pb({
        timeDisplay: '0:45',
        timeSeconds: 45,
        participantDiscordIds: ['me'],
      }),
      pb({
        timeDisplay: '0:50',
        timeSeconds: 50,
        participantDiscordIds: ['me'],
      }),
    ];

    const [best] = buildUserCategoryBests('me', field);

    expect(best.best.timeDisplay).toBe('0:45');
    expect(best.rank).toBe(1);
    expect(best.totalEntries).toBe(1);
  });

  it('ranks a precise time ahead of an imprecise one inside its rounding window', () => {
    // Effective order: precise 0:55.20 (55.2) < imprecise 0:55 for 'me' (ranked 55.4).
    const field = [
      pb({
        timeDisplay: '0:55.20',
        timeSeconds: 55.2,
        participantDiscordIds: ['a'],
      }),
      pb({
        timeDisplay: '0:55',
        timeSeconds: 55,
        participantDiscordIds: ['me'],
      }),
    ];

    const [best] = buildUserCategoryBests('me', field);

    expect(best.rank).toBe(2);
    expect(best.totalEntries).toBe(2);
  });

  it('counts a recurring teammate group as one competitor when ranking', () => {
    const field = [
      pb({
        timeDisplay: '20:00',
        timeSeconds: 1200,
        scale: 2,
        participantDiscordIds: ['x', 'y'],
        participantAltNames: ['', ''],
      }),
      pb({
        timeDisplay: '21:00',
        timeSeconds: 1260,
        scale: 2,
        participantDiscordIds: ['y', 'x'],
        participantAltNames: ['', ''],
      }),
      pb({
        timeDisplay: '22:00',
        timeSeconds: 1320,
        scale: 2,
        participantDiscordIds: ['x', 'me'],
        participantAltNames: ['', ''],
      }),
    ];

    const [best] = buildUserCategoryBests('me', field);

    // x+y (either order) is one team ahead of x+me, so 'me' is 2nd of 2 teams.
    expect(best.rank).toBe(2);
    expect(best.totalEntries).toBe(2);
  });
});

// A solo time for one boss, from one member.
const time = (
  bossName: string,
  timeSeconds: number,
  discordId: string,
  overrides: Partial<IPersonalBest> = {},
) =>
  pb({
    id: `${bossName}-${discordId}-${timeSeconds}`,
    bossName,
    categoryKey: `${bossName.toLowerCase()}|0|1`,
    timeDisplay: `${Math.floor(timeSeconds / 60)}:${(timeSeconds % 60)
      .toFixed(2)
      .padStart(5, '0')}`,
    timeSeconds,
    participantDiscordIds: [discordId],
    ...overrides,
  });

describe('ordering does not depend on the order records arrive in', () => {
  // The bug this guards: the data layer used to sort every boss's records in one list with
  // comparePbTimes, which ranks delves deepest first and times fastest first. Mixed together that
  // comparator contradicts itself, and the sort left every board scrambled.
  const araxxor = [51.6, 53.4, 54.6, 46.8, 49.2, 61.2].map((seconds, index) =>
    time('Araxxor', seconds, `araxxor-${index}`),
  );
  const sol = [1387.2, 912.6, 1068, 1500.6].map((seconds, index) =>
    time('Sol Heredit', seconds, `sol-${index}`),
  );
  const doom = [38, 100, 12, 57].map((level, index) =>
    delve(level, {
      id: `doom-${index}`,
      participantDiscordIds: [`doom-${index}`],
    }),
  );
  // Interleaved, so no boss's records sit together or in order.
  const mixed = araxxor.flatMap((record, index) => [
    record,
    ...(doom[index] ? [doom[index]] : []),
    ...(sol[index] ? [sol[index]] : []),
  ]);

  const secondsByBoss = (records: IPersonalBest[]) =>
    Object.fromEntries(
      buildCategoryLeaderboards(records).map(board => [
        board.bossName,
        board.entries.map(entry => entry.timeSeconds),
      ]),
    );

  const expected = {
    Araxxor: [46.8, 49.2, 51.6, 53.4, 54.6, 61.2],
    'Doom of Mokhaiotl': [100, 57, 38, 12],
    'Sol Heredit': [912.6, 1068, 1387.2, 1500.6],
  };

  it('ranks every board best first from a mixed list of bosses and delves', () => {
    expect(secondsByBoss(mixed)).toEqual(expected);
  });

  it('gives the same boards whichever way the list is shuffled', () => {
    expect(secondsByBoss([...mixed].reverse())).toEqual(expected);
    expect(secondsByBoss([...doom, ...sol, ...araxxor])).toEqual(expected);
  });

  it("keeps a team's best, not whichever of its records arrived first", () => {
    const [board] = buildCategoryLeaderboards([
      time('Zulrah', 50, 'a'),
      time('Zulrah', 45, 'b'),
      time('Zulrah', 40, 'a'),
    ]);

    expect(board.entries.map(entry => entry.timeSeconds)).toEqual([40, 45]);
  });

  it('ranks a member from an unordered field', () => {
    const [best] = buildUserCategoryBests('araxxor-0', [...mixed].reverse());

    // 0:51.60 is the third-fastest of six.
    expect(best.best.timeSeconds).toBe(51.6);
    expect(best.rank).toBe(3);
    expect(best.totalEntries).toBe(6);
  });

  it('puts the record set first ahead of a later one that only equals it', () => {
    const later = time('Zulrah', 29.4, 'later', { createdAt: '2026-08-02' });
    const earlier = time('Zulrah', 29.4, 'earlier', {
      createdAt: '2026-03-01',
    });

    const [board] = buildCategoryLeaderboards([later, earlier]);
    expect(board.entries.map(entry => entry.participantDiscordIds[0])).toEqual([
      'earlier',
      'later',
    ]);

    // The profile reads the same position the board shows.
    expect(buildUserCategoryBests('later', [later, earlier])[0].rank).toBe(2);
    expect(buildUserCategoryBests('earlier', [later, earlier])[0].rank).toBe(1);
  });
});

describe('heldByCurrentMembers', () => {
  const here = (discordId: string) => ['a', 'b'].includes(discordId);

  it('drops a solo record whose holder has left', () => {
    const kept = heldByCurrentMembers(
      [time('Zulrah', 40, 'gone'), time('Zulrah', 45, 'a')],
      here,
    );

    expect(kept.map(record => record.participantDiscordIds)).toEqual([['a']]);
  });

  it('drops a team record as soon as one of the team has left', () => {
    const allHere = pb({ scale: 2, participantDiscordIds: ['a', 'b'] });
    const oneGone = pb({
      scale: 3,
      participantDiscordIds: ['a', 'gone', 'b'],
    });
    const allGone = pb({ scale: 2, participantDiscordIds: ['gone', 'left'] });

    expect(heldByCurrentMembers([oneGone, allHere, allGone], here)).toEqual([
      allHere,
    ]);
  });

  it('leaves nobody on a board who is not a current member', () => {
    const boards = buildCategoryLeaderboards(
      heldByCurrentMembers(
        [
          time('Zulrah', 40, 'gone'),
          time('Zulrah', 45, 'a'),
          pb({
            id: 'duo',
            bossName: 'Nex',
            categoryKey: 'nex|0|2',
            scale: 2,
            participantDiscordIds: ['b', 'gone'],
          }),
        ],
        here,
      ),
    );

    // The Nex board held one record, with a departed member on it: the board is gone too.
    expect(boards.map(board => board.bossName)).toEqual(['Zulrah']);
    expect(
      boards.flatMap(board =>
        board.entries.flatMap(entry => entry.participantDiscordIds),
      ),
    ).toEqual(['a']);
  });

  it('moves the next team up once a departed holder is off the board', () => {
    const records = [time('Zulrah', 40, 'gone'), time('Zulrah', 45, 'a')];

    const [best] = buildUserCategoryBests(
      'a',
      heldByCurrentMembers(records, here),
    );

    expect(best.rank).toBe(1);
    expect(best.totalEntries).toBe(1);
  });
});

describe('pbOnTheWay', () => {
  it('runs a time up in its own fields', () => {
    expect(pbOnTheWay('14:47.04', 0)).toBe('0:00.00');
    expect(pbOnTheWay('14:47.04', 0.5)).toBe('7:23.52');
    expect(pbOnTheWay('6:42', 0.5)).toBe('3:21');
    expect(pbOnTheWay('0:16.20', 0.999)).toBe('0:16.18');
  });

  it('stops on the time exactly as it was written', () => {
    expect(pbOnTheWay('14:47.04', 1)).toBe('14:47.04');
  });

  it('counts a depth up', () => {
    expect(pbOnTheWay('Delve 38', 0.5)).toBe('Delve 19');
    expect(pbOnTheWay('Delve 38', 1)).toBe('Delve 38');
  });
});

describe('formatPbTimeDisplay', () => {
  it('drops the padding zero from a hand-typed time', () => {
    expect(formatPbTimeDisplay('00:58')).toBe('0:58');
    expect(formatPbTimeDisplay('00:43.20')).toBe('0:43.20');
    expect(formatPbTimeDisplay('04:11.40')).toBe('4:11.40');
  });

  it('leaves everything else as submitted', () => {
    expect(formatPbTimeDisplay('0:58')).toBe('0:58');
    expect(formatPbTimeDisplay('10:05.40')).toBe('10:05.40');
    expect(formatPbTimeDisplay('63:46.80')).toBe('63:46.80');
    expect(formatPbTimeDisplay('Delve 100')).toBe('Delve 100');
  });
});

describe('searchPbBoards', () => {
  const names = { alice: 'Alice', bob: 'Bobby', carol: 'Carol' };
  const boards = buildCategoryLeaderboards([
    time('Zulrah', 40, 'alice'),
    time('Zulrah', 45, 'bob'),
    time('The Corrupted Gauntlet', 264.6, 'carol'),
    pb({
      id: 'tob-duo',
      bossName: 'Theatre of Blood',
      categoryKey: 'theatre of blood|0|2',
      scale: 2,
      participantDiscordIds: ['bob', 'gone'],
      participantAltNames: ['Bob Alt', 'Gone Alt'],
    }),
    pb({
      id: 'tob-trio',
      bossName: 'Theatre of Blood',
      categoryKey: 'theatre of blood|0|3',
      scale: 3,
      participantDiscordIds: ['alice', 'bob', 'carol'],
      participantAltNames: ['', '', ''],
    }),
  ]);
  const found = (query: string) =>
    searchPbBoards(boards, query, names).map(result => [
      result.board.categoryKey,
      result.memberHitIds,
    ]);

  it('keeps every board for an empty search', () => {
    expect(found('  ')).toEqual(boards.map(board => [board.categoryKey, []]));
  });

  it('finds a boss by name, whatever the case', () => {
    expect(found('ZUL')).toEqual([['zulrah|0|1', []]]);
  });

  it('finds a boss by the initials players use', () => {
    expect(found('tob').map(([key]) => key)).toEqual([
      'theatre of blood|0|2',
      'theatre of blood|0|3',
    ]);
    expect(found('cg')).toEqual([['the corrupted gauntlet|0|1', []]]);
  });

  it('narrows a boss to one team size', () => {
    expect(found('tob trio').map(([key]) => key)).toEqual([
      'theatre of blood|0|3',
    ]);
  });

  it('finds the boards a member is on and says which entries are theirs', () => {
    expect(found('bobb')).toEqual([
      ['theatre of blood|0|2', ['tob-duo']],
      ['theatre of blood|0|3', ['tob-trio']],
      ['zulrah|0|1', ['Zulrah-bob-45']],
    ]);
  });

  it('finds a member by the alt they ran on', () => {
    expect(found('bob alt')).toEqual([['theatre of blood|0|2', ['tob-duo']]]);
  });

  it('never finds someone who has left, even by a recorded alt name', () => {
    expect(found('gone alt')).toEqual([]);
  });

  it('does not search members on a single letter', () => {
    // "z" is in Zulrah alone; nobody's name is searched for it.
    expect(found('z')).toEqual([['zulrah|0|1', []]]);
  });
});
