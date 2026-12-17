import { describe, expect, it } from 'vitest';
import type { IPersonalBest } from '~/data/personal-bests';
import { EVENTS_EXCLUDED_DISCORD_IDS } from '~/utils/events-config';
import type { OSRSItem } from '~/utils/osrs-item';
import {
  buildWrapped,
  creditCompetitions,
  creditRoleChanges,
  creditGains,
  yearWindow,
  type IWrappedAudit,
  type IWrappedInputs,
  type IWrappedSpin,
} from './wrapped.server';

const window = yearWindow(2026);

const audit = (fields: Partial<IWrappedAudit>): IWrappedAudit => ({
  createdAt: '2026-06-01T12:00:00.000Z',
  destinationDiscordId: 'a',
  pointsGiven: 1,
  type: 'AUTOMATED',
  itemId: null,
  itemName: null,
  bossName: null,
  competitionTitle: null,
  placement: null,
  ...fields,
});

const member = (discordId: string, points = 0) => ({
  discordId,
  points,
  joined: '2025-01-01',
});

const item = (id: number, price?: number): OSRSItem => ({
  id,
  name: `Item ${id}`,
  icon: `${id}.png`,
  price,
});

const build = (inputs: Partial<IWrappedInputs>) =>
  buildWrapped({
    window,
    members: [member('a')],
    audits: [],
    items: new Map(),
    raids: [],
    spins: [],
    bounties: [],
    personalBests: [],
    gains: [],
    collectionLogs: [],
    competitions: [],
    teamEvents: [],
    pluginUsers: [],
    roleChanges: [],
    pets: [],
    roles: [],
    guests: [],
    ...inputs,
  });

const memberOf = (wrapped: ReturnType<typeof build>, discordId = 'a') => {
  const found = wrapped.members.find(m => m.discordId === discordId);
  if (!found) throw new Error(`no member ${discordId}`);
  return found;
};

describe('yearWindow', () => {
  it('is the calendar year on the clan clock', () => {
    expect(window).toEqual({
      year: 2026,
      from: '2026-01-01T05:00:00.000Z',
      to: '2027-01-01T05:00:00.000Z',
    });
  });
});

describe('buildWrapped', () => {
  it('counts a drop from the first instant of the window and not from its last, however the date is spelled', () => {
    const wrapped = build({
      audits: [
        audit({ createdAt: '2026-01-01T04:59:59.000Z' }),
        audit({ createdAt: window.from }),
        audit({ createdAt: '2026-01-01T05:00:00.000000+00:00' }),
        audit({ createdAt: '2027-01-01T04:59:59.000Z' }),
        audit({ createdAt: window.to }),
      ],
    });
    expect(memberOf(wrapped).drops?.count).toBe(3);
  });

  it('puts a drop in the clan day and month it fell in, and lists empty months', () => {
    const { drops } = memberOf(
      build({
        audits: [
          audit({ createdAt: '2026-03-01T03:00:00.000Z', pointsGiven: 5 }),
          audit({ createdAt: '2026-03-01T02:00:00.000Z', pointsGiven: 2 }),
          audit({ createdAt: '2026-07-04T16:00:00.000Z', pointsGiven: 6 }),
        ],
      }),
    );
    expect(drops?.bestDay).toEqual({ date: '2026-02-28', count: 2, points: 7 });
    expect(drops?.byMonth).toHaveLength(12);
    expect(drops?.byMonth[1]).toEqual({
      month: '2026-02',
      count: 2,
      points: 7,
    });
    expect(drops?.byMonth[2]).toEqual({
      month: '2026-03',
      count: 0,
      points: 0,
    });
  });

  it('finds the longest run of days with a drop and the weekday most came on', () => {
    const on = (day: string) =>
      audit({ createdAt: `2026-03-${day}T17:00:00Z` });
    // The 2nd is a Monday; the 7th to the 9th run across the clocks going forward
    const { drops } = memberOf(
      build({
        audits: ['02', '02', '02', '03', '07', '08', '09', '11'].map(on),
      }),
    );
    expect(drops).toMatchObject({ streak: 3, weekday: 1 });
  });

  it('prices drops by item, names one with no id yet, and keeps an unknown one in the count', () => {
    const { drops } = memberOf(
      build({
        items: new Map([
          [1, item(1, 1_000)],
          [2, item(2, 50_000)],
          [3, item(3)],
        ]),
        audits: [
          audit({ itemId: 1, pointsGiven: 1, bossName: 'Zulrah' }),
          audit({ itemId: 1, pointsGiven: 1, bossName: 'Zulrah' }),
          audit({ itemId: 2, pointsGiven: 8, bossName: 'Vorkath' }),
          audit({ itemId: 3, pointsGiven: 20 }),
          audit({ itemId: 99, pointsGiven: 4, bossName: 'Zulrah' }),
          audit({ itemId: null, pointsGiven: 9 }),
          audit({ itemId: 0, itemName: 'tanzanite fang', pointsGiven: 2 }),
        ],
      }),
    );
    expect(drops).toMatchObject({ count: 7, points: 45, gp: 52_000 });
    expect(drops?.biggest).toMatchObject({ itemId: 2, gp: 50_000 });
    expect(drops?.items.map(i => [i.name, i.count, i.gp])).toEqual([
      ['Item 2', 1, 50_000],
      ['Item 1', 2, 2_000],
      ['Item 3', 1, 0],
      ['Tanzanite Fang', 1, 0],
    ]);
    expect(drops?.bosses).toEqual([
      { bossName: 'Vorkath', count: 1, points: 8, gp: 50_000 },
      { bossName: 'Zulrah', count: 3, points: 6, gp: 2_000 },
    ]);
  });

  it('keeps drop points and clan points apart, competitions by the cutover', () => {
    const wrapped = build({
      members: [member('a', 100)],
      audits: [
        audit({ pointsGiven: 10 }),
        audit({ type: 'BOSS_WHEEL', pointsGiven: 5 }),
        audit({
          type: 'COMPETITION',
          pointsGiven: 3,
          createdAt: '2026-07-09T17:29:59.000Z',
        }),
        audit({
          type: 'COMPETITION',
          pointsGiven: 4,
          createdAt: '2026-07-09T17:30:00.000Z',
          competitionTitle: 'Boss of the Week',
          placement: 2,
        }),
        audit({ type: 'GROUP_RAID', pointsGiven: 6 }),
        audit({ type: 'BOSS_WHEEL_SKIP_PURCHASE', pointsGiven: -8 }),
        audit({ type: 'CLAN_FIRST', pointsGiven: 2, competitionTitle: 'Tbow' }),
      ],
    });
    const own = memberOf(wrapped);
    expect(own.clanPoints).toEqual({
      earned: 12,
      raids: 6,
      slayer: 0,
      bounties: 0,
      competitions: 4,
      firsts: 2,
      other: 0,
      spentOnSkips: 8,
    });
    expect(own.capeRank).toMatchObject({ pointsStart: 82, pointsEnd: 100 });
    expect(own.competitions?.placements).toEqual([
      {
        title: 'Boss of the Week',
        placement: 2,
        points: 4,
        at: '2026-07-09T17:30:00.000Z',
      },
    ]);
    expect(own.clanFirsts).toEqual([
      { title: 'Tbow', placement: null, at: '2026-06-01T12:00:00.000Z' },
    ]);
  });

  it('winds the balance back past drop points paid after the window', () => {
    const { capeRank } = memberOf(
      build({
        members: [member('a', 1_200)],
        audits: [
          audit({ pointsGiven: 600 }),
          audit({ createdAt: '2027-01-05T00:00:00.000Z', pointsGiven: 250 }),
          audit({
            createdAt: '2027-01-05T00:00:00.000Z',
            type: 'BOUNTY',
            pointsGiven: 90,
          }),
        ],
      }),
    );
    expect(capeRank).toEqual({
      start: 'myth',
      end: 'tzkal',
      pointsStart: 350,
      pointsEnd: 950,
    });
  });

  it('gives a member with nothing a document with no sections and no ranks', () => {
    expect(memberOf(build({}))).toEqual({
      discordId: 'a',
      joined: '2025-01-01',
      capeRank: {
        start: 'natural',
        end: 'natural',
        pointsStart: 0,
        pointsEnd: 0,
      },
      usesPlugin: false,
      ranks: {},
    });
  });

  it('shares a rank between equal totals and ranks only the roster', () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c'), member('d')],
      audits: [
        audit({ destinationDiscordId: 'a', pointsGiven: 5 }),
        audit({ destinationDiscordId: 'b', pointsGiven: 9 }),
        audit({ destinationDiscordId: 'c', pointsGiven: 5 }),
        audit({ destinationDiscordId: 'gone', pointsGiven: 50 }),
      ],
    });
    expect(memberOf(wrapped, 'b').ranks.dropPoints).toEqual({ rank: 1, of: 3 });
    expect(memberOf(wrapped, 'a').ranks.dropPoints).toEqual({ rank: 2, of: 3 });
    expect(memberOf(wrapped, 'c').ranks.dropPoints).toEqual({ rank: 2, of: 3 });
    expect(memberOf(wrapped, 'd').ranks).toEqual({});
    expect(wrapped.clan.drops).toMatchObject({ count: 4, points: 69 });
    expect(wrapped.clan.leaders.dropPoints[0]).toEqual({
      discordId: 'b',
      value: 9,
    });
    expect(wrapped.clan.leaders.gp).toEqual([]);
  });

  it('counts raid partners, distinct teammates and first-time ones', () => {
    const award = (discordId: string, newTeammateDiscordIds: string[]) => ({
      discordId,
      basePoints: 2,
      bonusPoints: newTeammateDiscordIds.length,
      newTeammateDiscordIds,
      rotwApplied: false,
      capped: false,
      totalPoints: 2 + newTeammateDiscordIds.length,
    });
    const raid = (
      id: string,
      raidDisplayName: string,
      participantDiscordIds: string[],
      newToA: string[],
      approvedAt = '2026-08-01T00:00:00.000Z',
    ) => ({
      id,
      raidDisplayName,
      participantDiscordIds,
      rotwApplied: false,
      awards: [award('a', newToA)],
      approvedAt,
    });
    const { raids } = memberOf(
      build({
        raids: [
          raid('1', 'Theatre Of Blood', ['a', 'b', 'c'], ['b', 'c']),
          raid('2', 'Theatre Of Blood', ['a', 'b'], []),
          raid('3', 'Chambers Of Xeric', ['a', 'b', 'd'], ['d']),
          raid('4', 'Chambers Of Xeric', ['b', 'c'], []),
          raid('5', 'Chambers Of Xeric', ['a', 'e'], ['e'], window.to),
        ],
      }),
    );
    expect(raids).toEqual({
      count: 3,
      clanPoints: 9,
      byRaid: [
        { name: 'Theatre Of Blood', count: 2 },
        { name: 'Chambers Of Xeric', count: 1 },
      ],
      partners: [
        { discordId: 'b', count: 3 },
        { discordId: 'c', count: 1 },
        { discordId: 'd', count: 1 },
      ],
      teammates: 3,
      newTeammates: 3,
    });
  });

  it('counts a slayer task by when it was handed out and when it was done', () => {
    const spin = (
      id: string,
      bossMetric: string,
      spunAt: string,
      completedAt?: string,
      spinType = 'INITIAL',
    ): IWrappedSpin => ({
      id,
      discordId: 'a',
      task: { bossMetric, bossDisplayName: bossMetric.toUpperCase() },
      spinType,
      spunAt,
      completion: completedAt ? { completedAt } : null,
    });
    const { slayer } = memberOf(
      build({
        spins: [
          spin(
            '1',
            'zulrah',
            '2025-12-30T00:00:00.000Z',
            '2026-01-02T00:00:00.000Z',
          ),
          spin(
            '2',
            'zulrah',
            '2026-02-01T00:00:00.000Z',
            '2026-02-02T00:00:00.000Z',
          ),
          spin('3', 'vorkath', '2026-02-03T00:00:00.000Z', undefined, 'REROLL'),
          spin(
            '4',
            'vorkath',
            '2026-12-31T00:00:00.000Z',
            '2027-01-02T00:00:00.000Z',
          ),
        ],
        audits: [audit({ type: 'BOSS_WHEEL_SKIP_PURCHASE', pointsGiven: -5 })],
      }),
    );
    expect(slayer).toEqual({
      assigned: 3,
      completed: 2,
      rerolls: 1,
      skipPurchases: 1,
      bosses: [
        { metric: 'zulrah', name: 'ZULRAH', assigned: 1, completed: 2 },
        { metric: 'vorkath', name: 'VORKATH', assigned: 2, completed: 0 },
      ],
    });
  });

  it('ranks a personal best on its own board, among current members only', () => {
    const pb = (
      id: string,
      categoryKey: string,
      seconds: number,
      participantDiscordIds: string[],
      createdAt = '2026-09-01T00:00:00.000Z',
    ): IPersonalBest => ({
      id,
      bossName: categoryKey,
      scale: participantDiscordIds.length,
      categoryKey,
      timeDisplay: `0:${seconds}.0`,
      timeSeconds: seconds,
      isPreciseTime: true,
      effectiveTimeSeconds: seconds,
      participantDiscordIds,
      participantAltNames: participantDiscordIds.map(() => ''),
      createdAt,
    });
    const wrapped = build({
      members: [member('a'), member('b')],
      personalBests: [
        pb('1', 'vorkath', 50, ['a']),
        pb('2', 'vorkath', 40, ['b']),
        pb('3', 'vorkath', 30, ['gone']),
        pb('4', 'zulrah', 59, ['a']),
        pb('5', 'zulrah', 45, ['a'], '2025-11-01T00:00:00.000Z'),
      ],
    });
    expect(memberOf(wrapped).personalBests).toEqual({
      set: 2,
      bests: [
        {
          categoryKey: 'vorkath',
          bossName: 'vorkath',
          scale: 1,
          raidLevel: undefined,
          timeDisplay: '0:50.0',
          rank: 2,
          of: 2,
          at: '2026-09-01T00:00:00.000Z',
        },
      ],
    });
    expect(wrapped.clan.personalBests).toBe(4);
  });

  it('places a bounty claim by its position among the claims', () => {
    const claim = (discordId: string, claimedAt: string) => ({
      discordId,
      itemName: 'tanzanite fang',
      rewardClanPoints: 10,
      claimedAt,
    });
    const wrapped = build({
      bounties: [
        {
          task: { bossDisplayName: 'Zulrah' },
          claims: [
            claim('b', '2026-10-01T00:00:00.000Z'),
            claim('a', '2026-10-02T00:00:00.000Z'),
          ],
        },
      ],
    });
    expect(memberOf(wrapped).bounties).toEqual([
      {
        boss: 'Zulrah',
        placement: 2,
        itemName: 'tanzanite fang',
        clanPoints: 10,
        at: '2026-10-02T00:00:00.000Z',
      },
    ]);
    expect(wrapped.clan.bounties).toBe(2);
  });
});

describe('Wise Old Man gains', () => {
  const gain = (discordId: string, metric: string, gained: number) => ({
    discordId,
    account: 'Main',
    main: true,
    metric,
    gained,
    start: 0,
    end: gained,
  });

  it('credits an account to the member who owns its name, and leaves strangers out', () => {
    const gains = creditGains(
      [
        { displayName: 'Main_Name', gains: [gain('', 'zulrah', 5)] },
        { displayName: 'my alt', gains: [gain('', 'zulrah', 2)] },
        { displayName: 'Stranger', gains: [gain('', 'zulrah', 9)] },
      ],
      new Map([
        ['main name', 'a'],
        ['my alt', 'a'],
      ]),
      new Map([['a', 'Main Name']]),
      new Map([['main name', 'Main Name']]),
    );
    expect(
      gains.map(row => [row.discordId, row.account, row.main, row.gained]),
    ).toEqual([
      ['a', 'Main Name', true, 5],
      ['a', 'my alt', false, 2],
    ]);
  });

  it('names the accounts a year was added up over, the main first, when there is more than one', () => {
    const wrapped = build({
      members: [member('a'), member('b')],
      gains: [
        { ...gain('a', 'zulrah', 2), account: 'Alt', main: false },
        gain('a', 'zulrah', 5),
        { ...gain('a', 'vorkath', 0), account: 'Idle', main: false },
        gain('b', 'zulrah', 9),
      ],
    });
    expect(memberOf(wrapped, 'a').accounts).toEqual(['Main', 'Alt']);
    expect(memberOf(wrapped, 'b').accounts).toBeUndefined();
  });

  it('adds kills and xp across accounts and leaves "overall" out of the xp total', () => {
    const { kills, xp } = memberOf(
      build({
        gains: [
          gain('a', 'zulrah', 5),
          { ...gain('a', 'zulrah', 2), main: false },
          gain('a', 'vorkath', 3),
          gain('a', 'slayer', 1_000),
          gain('a', 'overall', 1_000),
          gain('a', 'ehb', 4),
        ],
      }),
    );
    expect(kills).toEqual({
      total: 10,
      bosses: [
        { metric: 'zulrah', kills: 7 },
        { metric: 'vorkath', kills: 3 },
      ],
    });
    expect(xp).toMatchObject({
      total: 1_000,
      skills: [{ metric: 'slayer', xp: 1_000 }],
    });
  });

  it('counts raids apart, each mode its own row, and ranks members on them', () => {
    const wrapped = build({
      members: [member('a'), member('b')],
      gains: [
        gain('a', 'theatre_of_blood', 40),
        gain('a', 'theatre_of_blood_hard_mode', 2),
        { ...gain('a', 'tombs_of_amascut_expert', 60), main: false },
        gain('a', 'zulrah', 500),
        gain('b', 'chambers_of_xeric', 10),
        gain('b', 'the_fractured_archive', 7),
        gain('b', 'tombs_of_amascut', 0),
      ],
    });
    expect(memberOf(wrapped, 'a').raidKills).toEqual({
      total: 102,
      raids: [
        { metric: 'tombs_of_amascut_expert', kills: 60 },
        { metric: 'theatre_of_blood', kills: 40 },
        { metric: 'theatre_of_blood_hard_mode', kills: 2 },
      ],
    });
    expect(memberOf(wrapped, 'b').raidKills?.raids).toEqual([
      { metric: 'chambers_of_xeric', kills: 10 },
      { metric: 'the_fractured_archive', kills: 7 },
    ]);
    // A raid newer than the Wise Old Man library is still a boss kill
    expect(memberOf(wrapped, 'b').kills?.total).toBe(17);
    expect(memberOf(wrapped, 'b').ranks.raidKills).toEqual({ rank: 2, of: 2 });
    expect(wrapped.clan.raidKills?.total).toBe(119);
  });

  it('ranks members on kills, and a member with no gains has neither section', () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      gains: [gain('a', 'zulrah', 5), gain('b', 'zulrah', 9)],
    });
    expect(memberOf(wrapped, 'a').ranks.kills).toEqual({ rank: 2, of: 2 });
    expect(wrapped.clan.kills).toEqual({
      total: 14,
      bosses: [{ metric: 'zulrah', kills: 14 }],
    });
    expect(wrapped.clan.leaders.kills.map(leader => leader.discordId)).toEqual([
      'b',
      'a',
    ]);
    expect(memberOf(wrapped, 'c').kills).toBeUndefined();
    expect(memberOf(wrapped, 'a').raidKills).toBeUndefined();
    expect(memberOf(wrapped, 'c').xp).toBeUndefined();
  });
});

describe('the smaller Wise Old Man numbers', () => {
  const gain = (metric: string, start: number, end: number, main = true) => ({
    discordId: 'a',
    account: main ? 'Main' : 'Alt',
    main,
    metric,
    gained: end - Math.max(start, 0),
    start,
    end,
  });

  it('adds clues, hours and minigames across accounts, and levels and new bosses on the main alone', () => {
    const { extras } = memberOf(
      build({
        gains: [
          gain('clue_scrolls_all', 10, 14),
          gain('clue_scrolls_all', 0, 2, false),
          gain('ehb', 100, 112.9),
          gain('soul_wars_zeal', 0, 300),
          // Levels 1 to 2 and 98 to 99; past 99 is no level
          gain('attack', 0, 83),
          gain('strength', 12_000_000, 13_034_431),
          gain('magic', 13_034_431, 20_000_000),
          gain('cooking', 0, 83, false),
          gain('vorkath', -1, 60),
          gain('zulrah', 5, 60),
          gain('kraken', -1, 60, false),
        ],
      }),
    );
    expect(extras).toEqual({
      clues: 6,
      levels: 2,
      newBosses: 1,
      ehb: 12,
      ehp: 0,
      minigames: [{ metric: 'soul_wars_zeal', gained: 300 }],
    });
  });

  it('is absent when none of them moved', () => {
    const wrapped = build({ gains: [gain('zulrah', 5, 60)] });
    expect(memberOf(wrapped).extras).toBeUndefined();
    expect(wrapped.clan.extras).toBeUndefined();
  });
});

describe('the Grandmaster rank', () => {
  const change = (
    discordId: string,
    day: string,
    previousRole: string | null,
    role: string | null,
  ) => ({ discordId, at: `2026-${day}T12:00:00.000Z`, previousRole, role });
  const since = (...changes: ReturnType<typeof change>[]) =>
    memberOf(build({ roleChanges: changes })).grandmasterSince;

  it('is dated from a promotion off a points rank', () => {
    expect(since(change('a', '03-20', 'myth', 'wrath'))).toBe(
      '2026-03-20T12:00:00.000Z',
    );
  });

  it('keeps its first date through a week as a competition winner', () => {
    expect(
      since(
        change('a', '08-20', 'wrath', 'blood'),
        change('a', '03-20', 'myth', 'wrath'),
        change('a', '08-27', 'blood', 'wrath'),
      ),
    ).toBe('2026-03-20T12:00:00.000Z');
    expect(
      since(
        change('a', '03-20', 'myth', 'wrath'),
        change('a', '12-10', 'wrath', 'leader'),
      ),
    ).toBe('2026-03-20T12:00:00.000Z');
  });

  it('is not claimed for a member who may have held it before', () => {
    expect(
      since(
        change('a', '06-23', 'wrath', 'blood'),
        change('a', '06-30', 'blood', 'wrath'),
      ),
    ).toBeUndefined();
    expect(since(change('a', '06-30', 'blood', 'wrath'))).toBeUndefined();
    expect(since(change('a', '06-30', null, 'wrath'))).toBeUndefined();
    expect(since(change('a', '06-30', 'sage', 'myth'))).toBeUndefined();
  });

  it('is not claimed once taken back or left behind', () => {
    expect(
      since(
        change('a', '06-23', 'hellcat', 'wrath'),
        change('a', '06-25', 'wrath', 'hellcat'),
      ),
    ).toBeUndefined();
    expect(
      since(
        change('a', '06-07', 'tzkal', 'wrath'),
        change('a', '12-02', 'wrath', null),
      ),
    ).toBeUndefined();
  });

  it("ignores a promotion outside the window and lists the clan's in order", () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      roleChanges: [
        change('a', '10-03', 'myth', 'wrath'),
        change('b', '03-03', 'beast', 'wrath'),
        {
          ...change('c', '03-03', 'beast', 'wrath'),
          at: '2025-11-03T12:00:00.000Z',
        },
      ],
    });
    expect(wrapped.clan.grandmasters).toEqual(['b', 'a']);
    expect(memberOf(wrapped, 'c').grandmasterSince).toBeUndefined();
  });

  it("reads a main account's log entries and nobody else's", () => {
    const entry = {
      type: 'changed_role',
      previousRole: 'myth',
      role: 'wrath',
      at: 'x',
    } as const;
    expect(
      creditRoleChanges(
        [
          { ...entry, player: 'Main One' },
          { ...entry, player: 'An Alt' },
          {
            player: 'main_one',
            type: 'left',
            role: 'wrath',
            previousRole: null,
            at: 'y',
          },
        ],
        new Map([['main one', 'a']]),
      ),
    ).toEqual([
      { discordId: 'a', at: 'x', previousRole: 'myth', role: 'wrath' },
      { discordId: 'a', at: 'y', previousRole: 'wrath', role: null },
    ]);
  });
});

describe('competitions', () => {
  const competition = (id: number, entrants: (string | null)[]) => ({
    id,
    title: `Boss of the Week ${id}`,
    metric: 'zulrah',
    endsAt: '2026-06-08T00:00:00.000Z',
    entrants,
  });

  it('credits each place to the member who owns the account', () => {
    const [credited] = creditCompetitions(
      [
        {
          ...competition(1, []),
          entrants: ['Stranger', 'Main_Name', 'my alt'],
        },
      ],
      new Map([
        ['main name', 'a'],
        ['my alt', 'a'],
      ]),
    );
    expect(credited.entrants).toEqual([null, 'a', 'a']);
  });

  it('counts the ones a member gained in, with their best finish and where that ranks', () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      competitions: [
        competition(1, ['b', null, 'a']),
        // Two accounts of one member: the better place is theirs
        competition(2, [null, 'a', 'b', 'a']),
        competition(3, ['b', 'a']),
        competition(4, ['b']),
        { ...competition(5, ['a']), endsAt: '2025-12-29T00:00:00.000Z' },
      ],
    });
    const second = {
      title: 'Boss of the Week 2',
      metric: 'zulrah',
      place: 2,
      of: 4,
      endsAt: '2026-06-08T00:00:00.000Z',
    };
    expect(memberOf(wrapped).entered).toEqual({
      count: 3,
      best: second,
      podium: [
        second,
        expect.objectContaining({ title: 'Boss of the Week 3', place: 2 }),
        expect.objectContaining({ title: 'Boss of the Week 1', place: 3 }),
      ],
    });

    // The bot paid the second, and both modes of a raid of the week under one title
    const raid = {
      ...competition(6, ['a']),
      title: 'Raid of the Week: ToB (HM)',
    };
    const paid = (title: string, at: string) =>
      audit({
        type: 'COMPETITION',
        competitionTitle: title,
        placement: 9,
        createdAt: at,
      });
    const withAwards = build({
      members: [member('a'), member('b')],
      competitions: [
        competition(1, ['b', null, 'a']),
        competition(2, ['a']),
        raid,
      ],
      audits: [
        paid('Boss of the Week 2', '2026-06-08T00:05:00.000Z'),
        paid('Raid of the Week: ToB', raid.endsAt),
        // Paid under the first's title, but months from it
        paid('Boss of the Week 1', '2026-11-01T00:00:00.000Z'),
      ],
    });
    expect(memberOf(withAwards).entered).toMatchObject({
      count: 3,
      best: { place: 1 },
      podium: [{ title: 'Boss of the Week 1', place: 3 }],
    });
    expect(memberOf(wrapped).ranks.competitions).toEqual({ rank: 2, of: 2 });
    expect(memberOf(wrapped, 'c').entered).toBeUndefined();
    expect(wrapped.clan.competitions).toBe(4);
    expect(wrapped.clan.leaders.competitions[0]).toEqual({
      discordId: 'b',
      value: 4,
    });
  });

  it('counts a raid learner event but never calls it a best or a podium finish', () => {
    const learner = { ...competition(1, ['a', 'b']), title: 'Learner ToB' };
    const wrapped = build({
      members: [member('a'), member('b')],
      competitions: [
        learner,
        competition(2, [null, null, 'a']),
        competition(3, [null, null, null, 'a']),
      ],
    });
    expect(memberOf(wrapped).entered).toMatchObject({
      count: 3,
      best: { title: 'Boss of the Week 2', place: 3 },
      podium: [{ title: 'Boss of the Week 2', place: 3 }],
    });
    expect(memberOf(wrapped, 'b').entered).toEqual({ count: 1 });
    expect(wrapped.clan.competitions).toBe(3);
  });
});

describe('the rank held', () => {
  const change = (role: string, previousRole: string, at: string) => ({
    discordId: 'a',
    at,
    role,
    previousRole,
  });
  const held = (
    role: string,
    roleChanges: IWrappedInputs['roleChanges'] = [],
  ) =>
    memberOf(build({ roles: [{ discordId: 'a', role }], roleChanges }))
      .heldRank;

  it('is staff or Grandmaster, however Wise Old Man spells it', () => {
    expect(held('Moderator')).toBe('moderator');
    expect(held('wrath')).toBe('wrath');
  });

  it('is none for a points rank, a guest, or a member with no account in the group', () => {
    expect(held('tzkal')).toBeUndefined();
    expect(held('guest')).toBeUndefined();
    expect(memberOf(build({})).heldRank).toBeUndefined();
  });

  it("is the rank a week's winner came from, where that was one that is kept", () => {
    expect(
      held('leader', [
        change('leader', 'myth', '2026-03-05T17:00:00.000Z'),
        change('wrath', 'leader', '2026-03-12T17:00:00.000Z'),
        change('leader', 'wrath', '2026-12-10T17:00:00.000Z'),
      ]),
    ).toBe('wrath');
    expect(
      held('blood', [change('blood', 'tzkal', '2026-12-10T17:00:00.000Z')]),
    ).toBeUndefined();
    expect(held('skiller')).toBeUndefined();
  });
});

describe("the clan's biggest drop", () => {
  it('names everyone the item went to, most of them first', () => {
    const bow = (discordId: string) =>
      audit({ destinationDiscordId: discordId, itemId: 20997 });
    const { clan } = build({
      members: [member('a'), member('b')],
      audits: [bow('a'), bow('b'), bow('b'), audit({ itemId: 4151 })],
      items: new Map([
        [20997, item(20997, 1_600_000_000)],
        [4151, item(4151, 1_500_000)],
      ]),
    });
    expect(clan.drops?.biggest?.itemId).toBe(20997);
    expect(clan.biggestTo).toEqual([
      { discordId: 'b', count: 2 },
      { discordId: 'a', count: 1 },
    ]);
  });

  it('is left out where nothing dropped has a price', () => {
    expect(build({ audits: [audit({ itemId: 1 })] }).clan.biggestTo).toBe(
      undefined,
    );
  });
});

describe('pets', () => {
  const vorki = { itemId: 21992, name: 'Vorki', icon: 'vorki.png' };
  const olmlet = { itemId: 20851, name: 'Olmlet', icon: 'olmlet.png' };
  const pets = [vorki, olmlet];

  it('finds a pet by its id, or by its name on a row with no id yet, newest first', () => {
    const wrapped = build({
      pets,
      audits: [
        audit({
          itemId: 21992,
          pointsGiven: 10,
          createdAt: '2026-03-01T12:00:00.000Z',
        }),
        audit({
          itemId: 0,
          itemName: ' olmlet',
          pointsGiven: 10,
          createdAt: '2026-05-01T12:00:00.000Z',
        }),
        audit({ itemId: 4151, pointsGiven: 10 }),
      ],
    });
    expect(memberOf(wrapped).pets).toEqual({
      count: 2,
      points: 20,
      named: [
        { ...olmlet, at: '2026-05-01T12:00:00.000Z' },
        { ...vorki, at: '2026-03-01T12:00:00.000Z' },
      ],
    });
  });

  it("counts the bot's older rows, which name no pet, by what a pet pays", () => {
    const { pets: found } = memberOf(
      build({
        pets,
        audits: [
          audit({ itemId: 0, pointsGiven: 10 }),
          audit({ itemId: 0, pointsGiven: 7 }),
          audit({ itemId: null, pointsGiven: 10 }),
          audit({ itemId: 21992, pointsGiven: 10 }),
        ],
      }),
    );
    expect(found).toMatchObject({ count: 2, points: 20 });
    expect(found?.named).toHaveLength(1);
  });

  it('is left out for a member with none, and counted and ranked across the clan', () => {
    const wrapped = build({
      pets,
      members: [member('a'), member('b'), member('c')],
      audits: [
        audit({ itemId: 21992, pointsGiven: 10 }),
        audit({ itemId: 20851, pointsGiven: 10 }),
        audit({ itemId: 0, pointsGiven: 10, destinationDiscordId: 'b' }),
        audit({ itemId: 4151, destinationDiscordId: 'c' }),
      ],
    });
    expect(memberOf(wrapped, 'c').pets).toBeUndefined();
    expect(memberOf(wrapped, 'c').ranks.pets).toBeUndefined();
    expect(memberOf(wrapped, 'b').ranks.pets).toEqual({ rank: 2, of: 2 });
    expect(wrapped.clan.pets).toEqual({ count: 3, members: 2 });
    expect(wrapped.clan.leaders.pets).toEqual([
      { discordId: 'a', value: 2 },
      { discordId: 'b', value: 1 },
    ]);
  });
});

describe('names the bot spells two ways', () => {
  it('counts a boss stored with a doubled space as the one boss', () => {
    const { drops } = memberOf(
      build({
        items: new Map([[1, item(1, 100)]]),
        audits: [
          audit({ itemId: 1, bossName: 'The Fractured Archive' }),
          audit({ itemId: 1, bossName: 'The Fractured  Archive' }),
        ],
      }),
    );
    expect(drops?.bosses).toEqual([
      { bossName: 'The Fractured Archive', count: 2, points: 2, gp: 200 },
    ]);
  });
});

describe('a bingo between clans', () => {
  const event = (teams: { name: string; members: string[] }[]) => ({
    kind: 'bingo' as const,
    name: 'Clan clash',
    endsAt: '2026-08-24T00:00:00.000Z',
    teams: teams.map((team, index) => ({
      ...team,
      place: index + 1,
      drops: team.members,
    })),
  });

  it("counts the clan's own team's drops and no other clan's", () => {
    const { clan } = build({
      teamEvents: [
        event([
          { name: 'Them', members: ['x', 'y'] },
          { name: 'Sanguine', members: ['a'] },
        ]),
      ],
    });
    expect(clan.teamEvents).toMatchObject([
      { teams: 2, drops: 1, winner: 'Them' },
    ]);
  });

  it("is not the clan's event with no member in it", () => {
    const { clan } = build({
      teamEvents: [event([{ name: 'Them', members: ['x'] }])],
    });
    expect(clan.teamEvents).toEqual([]);
  });
});

describe('team events', () => {
  const team = (name: string, place: number | null, members: string[]) => ({
    name,
    place,
    members,
    drops: members,
  });

  it("tells a member their team's place and the drops they sent in, oldest event first", () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      teamEvents: [
        {
          kind: 'tile-race',
          name: 'Autumn race',
          endsAt: '2026-10-01T00:00:00.000Z',
          teams: [team('Red', null, ['a']), team('Blue', 1, ['b'])],
        },
        {
          kind: 'bingo',
          name: 'Summer bingo',
          endsAt: '2026-08-24T00:00:00.000Z',
          teams: [
            { ...team('Bork', 2, ['a', 'b']), drops: ['a', 'b', 'a'] },
            team('Smork', 1, ['guest']),
          ],
        },
        {
          kind: 'bingo',
          name: 'Last year',
          endsAt: '2025-08-24T00:00:00.000Z',
          teams: [team('Old', 1, ['a'])],
        },
      ],
    });
    expect(memberOf(wrapped).teamEvents).toEqual([
      {
        kind: 'bingo',
        name: 'Summer bingo',
        endsAt: '2026-08-24T00:00:00.000Z',
        team: 'Bork',
        place: 2,
        of: 2,
        drops: 2,
        teamDrops: 3,
      },
      {
        kind: 'tile-race',
        name: 'Autumn race',
        endsAt: '2026-10-01T00:00:00.000Z',
        team: 'Red',
        place: null,
        of: 2,
        drops: 1,
        teamDrops: 1,
      },
    ]);
    expect(memberOf(wrapped, 'c').teamEvents).toBeUndefined();
    expect(wrapped.clan.teamEvents).toEqual([
      {
        kind: 'bingo',
        name: 'Summer bingo',
        endsAt: '2026-08-24T00:00:00.000Z',
        teams: 2,
        drops: 3,
        winner: 'Smork',
      },
      {
        kind: 'tile-race',
        name: 'Autumn race',
        endsAt: '2026-10-01T00:00:00.000Z',
        teams: 2,
        drops: 2,
        winner: 'Blue',
      },
    ]);
  });
});

describe('collection log', () => {
  const log = { discordId: 'a', slots: 500, of: 1_700 };
  const slot = (itemId: number, at: string) => ({
    itemId,
    name: `Item ${itemId}`,
    icon: `${itemId}.png`,
    at,
  });

  it('counts the slots filled inside the window, newest first', () => {
    const { collectionLog } = memberOf(
      build({
        collectionLogs: [
          {
            ...log,
            firstSync: '2025-03-01T00:00:00.000Z',
            items: [
              slot(1, '2025-03-01T00:00:00.000Z'),
              slot(2, '2025-12-30T00:00:00.000Z'),
              slot(3, '2026-02-01T00:00:00.000Z'),
              slot(4, '2026-08-01T00:00:00.000Z'),
              slot(5, '2027-01-05T00:00:00.000Z'),
            ],
          },
        ],
      }),
    );
    expect(collectionLog).toMatchObject({ slots: 500, of: 1_700, gained: 2 });
    expect(collectionLog?.since).toBeUndefined();
    expect(collectionLog?.latest.map(item => item.itemId)).toEqual([4, 3]);
  });

  it('leaves out what an account held when it first synced, and says since when', () => {
    const firstSync = '2026-06-09T19:53:11.000Z';
    const { collectionLog } = memberOf(
      build({
        collectionLogs: [
          {
            ...log,
            firstSync,
            items: [
              slot(1, firstSync),
              slot(2, firstSync),
              slot(3, '2026-07-01T00:00:00.000Z'),
            ],
          },
        ],
      }),
    );
    expect(collectionLog).toMatchObject({ gained: 1, since: firstSync });
  });

  it('has totals but no gain when the log itself was not read, and ranks the fullest log', () => {
    const firstSync = '2025-03-01T00:00:00.000Z';
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      collectionLogs: [
        { ...log, firstSync },
        { ...log, slots: 900, firstSync },
        { ...log, discordId: 'b', slots: 700, firstSync },
      ],
    });
    const { collectionLog, ranks } = memberOf(wrapped, 'a');
    expect(collectionLog).toEqual({ slots: 900, of: 1_700, latest: [] });
    expect(ranks.collectionLog).toEqual({ rank: 1, of: 2 });
    expect(memberOf(wrapped, 'c').collectionLog).toBeUndefined();
    expect(wrapped.clan.collectionLog).toEqual({ members: 2, of: 1_700 });
    expect(
      build({ members: [member('a')] }).clan.collectionLog,
    ).toBeUndefined();
  });

  it('takes a member who holds a plugin token to use the plugin, and counts them', () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('c')],
      pluginUsers: ['a', 'c', 'someone who left'],
    });
    expect(wrapped.members.map(m => m.usesPlugin)).toEqual([true, false, true]);
    expect(wrapped.clan.pluginUsers).toBe(2);
  });
});

describe('what a compile after the year still gets right', () => {
  const pb = (
    id: string,
    seconds: number,
    createdAt: string,
  ): IPersonalBest => ({
    id,
    bossName: 'vorkath',
    scale: 1,
    categoryKey: 'vorkath',
    timeDisplay: `0:${seconds}.0`,
    timeSeconds: seconds,
    isPreciseTime: true,
    effectiveTimeSeconds: seconds,
    participantDiscordIds: ['a'],
    participantAltNames: [''],
    createdAt,
  });

  it('keeps a best set in the year that was beaten after it', () => {
    const { personalBests } = memberOf(
      build({
        personalBests: [
          pb('1', 50, '2026-09-01T00:00:00.000Z'),
          pb('2', 45, '2027-01-03T00:00:00.000Z'),
        ],
      }),
    );
    expect(personalBests?.set).toBe(1);
    expect(personalBests?.bests).toMatchObject([{ timeDisplay: '0:50.0' }]);
  });

  it('never starts a year below no points at all', () => {
    const { capeRank } = memberOf(
      build({
        members: [member('a', 210)],
        audits: [audit({ pointsGiven: 220 })],
      }),
    );
    expect(capeRank).toMatchObject({ pointsStart: 0, pointsEnd: 210 });
  });
});

describe('boards', () => {
  it('leave out the members the events leave out, who keep their own numbers', () => {
    const [excluded] = EVENTS_EXCLUDED_DISCORD_IDS;
    const wrapped = build({
      members: [member('a'), member(excluded)],
      audits: [
        audit({ pointsGiven: 5 }),
        audit({ destinationDiscordId: excluded, pointsGiven: 9 }),
      ],
    });
    expect(wrapped.clan.leaders.dropPoints).toEqual([
      { discordId: 'a', value: 5 },
    ]);
    expect(memberOf(wrapped).ranks.dropPoints).toEqual({ rank: 1, of: 1 });
    expect(memberOf(wrapped, excluded).drops?.points).toBe(9);
    expect(memberOf(wrapped, excluded).ranks.dropPoints).toBeUndefined();
  });

  it('leave out a guest, who is told the place their numbers would take', () => {
    const wrapped = build({
      members: [member('a'), member('b'), member('guest')],
      guests: ['guest'],
      audits: [
        audit({ pointsGiven: 5 }),
        audit({ destinationDiscordId: 'b', pointsGiven: 2 }),
        audit({ destinationDiscordId: 'guest', pointsGiven: 9 }),
      ],
    });
    expect(wrapped.clan.leaders.dropPoints).toEqual([
      { discordId: 'a', value: 5 },
      { discordId: 'b', value: 2 },
    ]);
    expect(memberOf(wrapped, 'b').ranks.dropPoints).toEqual({ rank: 2, of: 2 });
    expect(memberOf(wrapped, 'guest').drops?.points).toBe(9);
    expect(memberOf(wrapped, 'guest').ranks).toEqual({
      dropPoints: { rank: 1, of: 3, guest: true },
    });
    expect(wrapped.clan.drops?.points).toBe(16);
  });

  it('count one boss once, however the bot capitalised it', () => {
    const { drops } = memberOf(
      build({
        audits: [
          audit({ bossName: 'Theatre Of Blood' }),
          audit({ bossName: 'Theatre of  Blood' }),
        ],
      }),
    );
    expect(drops?.bosses).toMatchObject([
      { bossName: 'Theatre of Blood', count: 2 },
    ]);
  });
});
