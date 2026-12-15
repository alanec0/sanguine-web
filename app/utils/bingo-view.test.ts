import { describe, expect, it } from 'vitest';
import {
  bingoLeaderLine,
  bingoLineLabel,
  bingoTierByTile,
  bingoTileQueueFull,
  bingoTileState,
  latestBingoDrops,
  newBingoDrops,
  publicBingoEvent,
  screenshotProblem,
  viewerDrops,
  viewerTeam,
  bingoStars,
  bingoTierFills,
  startsInLabel,
  withAlpha,
} from './bingo-view';

describe('bingoTileQueueFull', () => {
  it('is full once waiting drops cover what the tile has left', () => {
    const tile = (progress: number, pendingSubmissions: number) => ({
      progress,
      pendingSubmissions,
    });

    expect(bingoTileQueueFull(tile(0, 1), 1)).toBe(true);
    expect(bingoTileQueueFull(tile(3, 2), 5)).toBe(true);
    expect(bingoTileQueueFull(tile(3, 1), 5)).toBe(false);
    expect(bingoTileQueueFull(tile(0, 0), 1)).toBe(false);
  });
});

describe('bingoTileState', () => {
  const tile = (
    progress: number,
    complete: boolean,
    pendingSubmissions: number,
  ) => ({
    progress,
    complete,
    pendingSubmissions,
  });

  it('reads the furthest state a tile has reached', () => {
    expect(bingoTileState(tile(0, false, 0))).toBe('untouched');
    expect(bingoTileState(tile(0, false, 2))).toBe('pending');
    expect(bingoTileState(tile(2, false, 1))).toBe('progress');
    expect(bingoTileState(tile(5, true, 0))).toBe('complete');
  });
});

describe('bingoLineLabel', () => {
  it('names rows, columns, and both diagonals', () => {
    expect(bingoLineLabel({ kind: 'ROW', index: 0 })).toBe('Row 1');
    expect(bingoLineLabel({ kind: 'COLUMN', index: 4 })).toBe('Column 5');
    expect(bingoLineLabel({ kind: 'DIAGONAL', index: 0 })).toBe('Diagonal ↘');
    expect(bingoLineLabel({ kind: 'DIAGONAL', index: 1 })).toBe('Diagonal ↙');
  });
});

describe('bingoTierByTile', () => {
  // A 3x3's lines
  const lines = [
    { kind: 'ROW' as const, index: 0, tileIndexes: [0, 1, 2] },
    { kind: 'ROW' as const, index: 1, tileIndexes: [3, 4, 5] },
    { kind: 'COLUMN' as const, index: 1, tileIndexes: [1, 4, 7] },
    { kind: 'DIAGONAL' as const, index: 0, tileIndexes: [0, 4, 8] },
  ];

  it('is empty for a team with no bingo', () => {
    expect(bingoTierByTile(lines, []).size).toBe(0);
  });

  it('marks every tile on a bingo line with its tier', () => {
    const tiers = bingoTierByTile(lines, [
      { kind: 'ROW', index: 0, tier: 1, points: 10 },
    ]);
    expect([...tiers.entries()]).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
  });

  it('keeps the highest tier where two bingos cross', () => {
    const tiers = bingoTierByTile(lines, [
      { kind: 'ROW', index: 0, tier: 1, points: 10 },
      { kind: 'COLUMN', index: 1, tier: 3, points: 30 },
    ]);
    expect(tiers.get(1)).toBe(3);
    expect(tiers.get(0)).toBe(1);
    expect(tiers.get(7)).toBe(3);
    expect(tiers.has(3)).toBe(false);
  });

  it('ignores a team line the board no longer has', () => {
    expect(
      bingoTierByTile(lines, [
        { kind: 'COLUMN', index: 2, tier: 1, points: 10 },
      ]).size,
    ).toBe(0);
  });
});

describe('withAlpha', () => {
  it('appends the opacity as two hex digits, clamped', () => {
    expect(withAlpha('#D9A13C', 1)).toBe('#D9A13Cff');
    expect(withAlpha('#D9A13C', 0)).toBe('#D9A13C00');
    expect(withAlpha('#D9A13C', 0.5)).toBe('#D9A13C80');
    expect(withAlpha('#D9A13C', 4)).toBe('#D9A13Cff');
    expect(withAlpha('#D9A13C', -1)).toBe('#D9A13C00');
  });
});

describe('bingoStars', () => {
  it('shows a star per tier, then a count', () => {
    expect([1, 2, 3].map(bingoStars)).toEqual(['★', '★★', '★★★']);
    expect(bingoStars(4)).toBe('★×4');
    expect(bingoStars(10)).toBe('★×10');
  });
});

describe('bingoTierFills', () => {
  const tiers = [{ quantity: 1 }, { quantity: 5 }, { quantity: 10 }];

  it('fills a segment for each tier reached and none beyond', () => {
    expect(bingoTierFills(tiers, 0)).toEqual([0, 0, 0]);
    expect(bingoTierFills(tiers, 1)).toEqual([1, 0, 0]);
    expect(bingoTierFills(tiers, 5)).toEqual([1, 1, 0]);
    expect(bingoTierFills(tiers, 10)).toEqual([1, 1, 1]);
  });

  it('part-fills the tier being worked on', () => {
    // 3 of the 4 drops between tier 1 (1) and tier 2 (5)
    expect(bingoTierFills(tiers, 4)).toEqual([1, 0.75, 0]);
    expect(bingoTierFills(tiers, 7)).toEqual([1, 1, 0.4]);
  });

  it('never overfills, and handles a single-tier tile', () => {
    expect(bingoTierFills(tiers, 99)).toEqual([1, 1, 1]);
    expect(bingoTierFills([{ quantity: 1 }], 0)).toEqual([0]);
    expect(bingoTierFills([{ quantity: 4 }], 1)).toEqual([0.25]);
  });
});

describe('latestBingoDrops', () => {
  it('merges every team, newest approval first, up to the limit', () => {
    const teams = [
      {
        name: 'Reapers',
        drops: [
          { approvedAt: '2026-08-12T10:00:00Z' },
          { approvedAt: '2026-08-14T10:00:00Z' },
        ],
      },
      { name: 'Wraiths', drops: [{ approvedAt: '2026-08-13T10:00:00Z' }] },
      { name: 'Idle', drops: [] },
    ];

    const latest = latestBingoDrops(teams, 2);

    expect(
      latest.map(entry => [entry.team.name, entry.drop.approvedAt]),
    ).toEqual([
      ['Reapers', '2026-08-14T10:00:00Z'],
      ['Wraiths', '2026-08-13T10:00:00Z'],
    ]);
  });
});

describe('newBingoDrops', () => {
  const drop = (approvedAt: string, item: string | null, tileIndex = 0) => ({
    approvedAt,
    item,
    tileIndex,
  });
  const before = [
    { teamId: 'a', drops: [drop('2026-08-12T10:00:00Z', 'Abyssal whip')] },
    { teamId: 'b', drops: [] },
  ];

  it('is the drops the earlier read did not have, newest first', () => {
    const after = [
      {
        teamId: 'a',
        drops: [
          drop('2026-08-12T10:00:00Z', 'Abyssal whip'),
          drop('2026-08-12T11:00:00Z', 'Abyssal whip'),
        ],
      },
      { teamId: 'b', drops: [drop('2026-08-12T12:00:00Z', null)] },
    ];

    expect(
      newBingoDrops(before, after).map(entry => [
        entry.team.teamId,
        entry.drop.approvedAt,
      ]),
    ).toEqual([
      ['b', '2026-08-12T12:00:00Z'],
      ['a', '2026-08-12T11:00:00Z'],
    ]);
  });

  it('is empty when nothing came in', () => {
    expect(newBingoDrops(before, before)).toEqual([]);
  });

  it('does not take a drop whose tile moved on the board for a new one', () => {
    const after = [
      { teamId: 'a', drops: [drop('2026-08-12T10:00:00Z', 'Abyssal whip', 7)] },
      { teamId: 'b', drops: [] },
    ];

    expect(newBingoDrops(before, after)).toEqual([]);
  });
});

describe('bingoLeaderLine', () => {
  const team = (name: string, rank: number, points: number) => ({
    name,
    rank,
    points,
  });

  it('names a sole leader, and the winner once it is over', () => {
    const teams = [team('Reapers', 1, 42), team('Wraiths', 2, 17)];
    expect(bingoLeaderLine(teams, { over: false })).toBe(
      'Reapers leads with 42 pts',
    );
    expect(bingoLeaderLine(teams, { over: true })).toBe(
      'Reapers won with 42 pts',
    );
  });

  it('calls a tie a tie', () => {
    const teams = [
      team('Reapers', 1, 10),
      team('Wraiths', 1, 10),
      team('Scouts', 3, 1),
    ];
    expect(bingoLeaderLine(teams, { over: false })).toBe(
      'Reapers, Wraiths tied for the lead on 10 pts',
    );
    expect(bingoLeaderLine(teams, { over: true })).toBe(
      'Reapers, Wraiths tied for 1st on 10 pts',
    );
  });

  it('counts the teams when too many are level to list', () => {
    const teams = ['A', 'B', 'C', 'D'].map(name => team(name, 1, 1));
    expect(bingoLeaderLine(teams, { over: false })).toBe(
      '4 teams tied for the lead on 1 pt',
    );
  });

  it('says nothing before anyone has scored', () => {
    expect(
      bingoLeaderLine([team('Reapers', 1, 0), team('Wraiths', 1, 0)], {
        over: false,
      }),
    ).toBeNull();
    expect(bingoLeaderLine([], { over: true })).toBeNull();
  });
});

describe('startsInLabel', () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it('gives the two largest units', () => {
    expect(startsInLabel(2 * DAY + 3 * HOUR + 20 * MINUTE)).toBe(
      'in 2 days 3 hours',
    );
    expect(startsInLabel(5 * HOUR + 12 * MINUTE)).toBe('in 5 hours 12 minutes');
    expect(startsInLabel(12 * MINUTE)).toBe('in 12 minutes');
  });

  it('drops a unit that is zero and uses the singular for one', () => {
    expect(startsInLabel(DAY)).toBe('in 1 day');
    expect(startsInLabel(HOUR)).toBe('in 1 hour');
    expect(startsInLabel(DAY + HOUR)).toBe('in 1 day 1 hour');
  });

  it('rounds a part minute up, so it never says "in 0 minutes"', () => {
    expect(startsInLabel(20_000)).toBe('in 1 minute');
    expect(startsInLabel(59 * MINUTE + 1)).toBe('in 1 hour');
  });

  it('is null once the start has arrived', () => {
    expect(startsInLabel(0)).toBeNull();
    expect(startsInLabel(-5 * MINUTE)).toBeNull();
  });
});

describe('publicBingoEvent', () => {
  it('keeps what a page shows and drops where the bingo runs and who approves', () => {
    const adminEvent = {
      id: 'e1',
      slug: 'clan-clash',
      name: 'Clan Clash',
      status: 'ACTIVE' as const,
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-15T00:00:00.000Z',
      fixedEnd: true,
      plannedStart: null,
      guildId: '100000000000000002',
      approverRoleId: '310000000000000001',
      rosterFromRoles: true,
    };

    expect(publicBingoEvent(adminEvent)).toEqual({
      id: 'e1',
      slug: 'clan-clash',
      name: 'Clan Clash',
      status: 'ACTIVE',
      startDate: '2026-12-01T00:00:00.000Z',
      endDate: '2026-12-15T00:00:00.000Z',
      fixedEnd: true,
      plannedStart: null,
    });
  });
});

describe('viewerDrops', () => {
  const sent = (
    submittedByDiscordId: string,
    submittedAt: string,
    status: 'WAITING' | 'APPROVED' | 'REJECTED',
    reason: string | null = null,
  ) => ({
    tileIndex: 3,
    submittedByDiscordId,
    item: 'Abyssal whip',
    note: null,
    submittedAt,
    status,
    resolvedAt: null,
    reason,
  });

  it("keeps the visitor's own drops, newest first, and nobody's id", () => {
    const drops = viewerDrops(
      [
        sent('1', '2026-08-12T10:00:00Z', 'APPROVED'),
        sent('2', '2026-08-12T11:00:00Z', 'WAITING'),
        sent('1', '2026-08-12T12:00:00Z', 'REJECTED', 'No passcode'),
      ],
      '1',
    );

    expect(drops.map(drop => [drop.status, drop.reason])).toEqual([
      ['REJECTED', 'No passcode'],
      ['APPROVED', null],
    ]);
    expect(JSON.stringify(drops)).not.toContain('submittedByDiscordId');
  });
});

describe('viewerTeam', () => {
  const standings = [
    { name: 'Sanguine', memberDiscordIds: ['1', '2'] },
    { name: 'Oblivion', memberDiscordIds: ['3'] },
  ];

  it('finds the team whose roster holds the visitor', () => {
    expect(viewerTeam(standings, '3')?.name).toBe('Oblivion');
  });

  it('is null for a visitor on no roster', () => {
    expect(viewerTeam(standings, '9')).toBeNull();
    expect(viewerTeam([], '1')).toBeNull();
  });
});

describe('screenshotProblem', () => {
  it('accepts the image types the events API takes, up to 10 MB', () => {
    expect(screenshotProblem({ size: 1, type: 'image/png' })).toBeNull();
    expect(
      screenshotProblem({ size: 10 * 1024 * 1024, type: 'image/jpeg' }),
    ).toBeNull();
  });

  it('names what is wrong with anything else', () => {
    expect(screenshotProblem({ size: 0, type: '' })).toMatch(/Attach/);
    expect(screenshotProblem({ size: 5, type: 'image/svg+xml' })).toMatch(
      /PNG, JPEG, WebP or GIF/,
    );
    expect(screenshotProblem({ size: 5, type: 'application/pdf' })).toMatch(
      /PNG, JPEG, WebP or GIF/,
    );
    expect(
      screenshotProblem({ size: 10 * 1024 * 1024 + 1, type: 'image/png' }),
    ).toMatch(/10 MB/);
  });
});
