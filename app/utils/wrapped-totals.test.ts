import { describe, expect, it } from 'vitest';
import type { IWrappedMember } from './wrapped.server';
import { wrappedRank, wrappedTotals } from './wrapped-totals';

const member = (fields: Partial<IWrappedMember>): IWrappedMember => ({
  discordId: 'a',
  joined: '2025-01-01',
  capeRank: { start: 'natural', end: 'tztok', pointsStart: 10, pointsEnd: 40 },
  usesPlugin: false,
  ranks: {},
  ...fields,
});

describe('wrappedRank', () => {
  it('is the points rank alone for a member who holds no other', () => {
    expect(wrappedRank(member({}))).toEqual({
      icon: '/rank-icons/tztok.png',
      title: 'Tztok',
    });
  });

  it('names a rank that was given first, and wears its icon', () => {
    expect(wrappedRank(member({ heldRank: 'deputy_owner' }))).toEqual({
      icon: '/rank-icons/deputy_owner.png',
      title: 'Deputy Owner and Tztok',
    });
  });
});

describe('wrappedTotals', () => {
  it('lists what the year held, each named for its count, and nothing that was nothing', () => {
    const totals = wrappedTotals(
      member({
        raidKills: { total: 1, raids: [] },
        kills: { total: 0, bosses: [] },
      }),
    );
    expect(totals).toEqual([
      {
        value: 30,
        label: 'drop points earned',
        icon: '/rank-icons/tztok.png',
        sprite: 2,
      },
      { value: 1, label: 'raid completed', icon: undefined },
    ]);
  });

  it('gives team raids the pet of the raid sent in most, whatever its mode', () => {
    const [, teamRaids] = wrappedTotals(
      member({
        raids: {
          count: 2,
          clanPoints: 0,
          byRaid: [{ name: 'Theatre Of Blood (HM)', count: 2 }],
          partners: [],
          teammates: 0,
          newTeammates: 0,
        },
      }),
    );
    expect(teamRaids).toMatchObject({
      label: 'team raids',
      icon: "https://oldschool.runescape.wiki/images/Lil'_Zik.png",
    });
  });
});
