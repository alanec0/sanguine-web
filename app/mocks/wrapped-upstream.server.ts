import { faker } from '@faker-js/faker';
import { BOSSES, REAL_SKILLS } from '@wise-old-man/utils';
import { MOCK_DROPS, MOCK_USERS } from '~/mocks/fixtures.server';
import { humanizeMetric } from '~/utils/competition-images';
import { wikiItemIconUrl } from '~/utils/osrs-item';
import type {
  IWrappedCollectionLog,
  IWrappedCompetition,
  IWrappedGain,
  IWrappedPet,
  IWrappedRole,
  IWrappedRoleChange,
  IWrappedTeamEvent,
} from '~/utils/wrapped.server';

const SMALLER_METRICS = [
  'clue_scrolls_all',
  'ehb',
  'ehp',
  'last_man_standing',
  'soul_wars_zeal',
  'guardians_of_the_rift',
  'colosseum_glory',
];

// MOCK_MODE stand-in for a year of Wise Old Man gains: a few bosses and skills for most
// members, now and then a skill carried over 99 or a boss new to the hiscores, and some of
// the smaller numbers.
export const loadMemberGains = async (): Promise<IWrappedGain[]> => {
  faker.seed(99);
  return MOCK_USERS.filter(() => faker.datatype.boolean(0.85)).flatMap(
    ({ discordId, nickname: account, alts }) => [
      ...alts.slice(0, 1).map(({ altName }) => ({
        discordId,
        account: altName,
        main: false,
        metric: 'zulrah',
        gained: 40,
        start: 0,
        end: 40,
      })),
      ...faker.helpers.arrayElements(BOSSES, { min: 2, max: 8 }).map(metric => {
        const gained = faker.number.int({ min: 5, max: 1_500 });
        const start = faker.datatype.boolean(0.3) ? -1 : 0;
        return {
          discordId,
          account,
          main: true,
          metric,
          gained,
          start,
          end: gained,
        };
      }),
      ...faker.helpers
        .arrayElements(SMALLER_METRICS, { min: 0, max: 6 })
        .map(metric => {
          const gained = faker.number.int({ min: 2, max: 400 });
          return {
            discordId,
            account,
            main: true,
            metric,
            gained,
            start: 0,
            end: gained,
          };
        }),
      ...faker.helpers
        .arrayElements(REAL_SKILLS, { min: 3, max: 9 })
        .map(metric => {
          const gained = faker.number.int({ min: 50_000, max: 9_000_000 });
          return {
            discordId,
            account,
            main: true,
            metric,
            gained,
            start: 0,
            end: gained,
          };
        }),
    ],
  );
};

const PETS = ['Vorki', 'Olmlet', 'Pet snakeling', 'Ikkle hydra', 'Baby mole'];

// Every twelfth item the fixtures dropped is a pet
export const loadPets = async (): Promise<IWrappedPet[]> =>
  [...new Set(MOCK_DROPS.flatMap(drop => drop.itemId ?? []))]
    .filter(itemId => itemId % 12 === 0)
    .map((itemId, index) => {
      const name = PETS[index % PETS.length];
      return { itemId, name, icon: wikiItemIconUrl(name) };
    });

export const loadGuests = async (): Promise<string[]> =>
  MOCK_USERS.filter(({ womRole }) => womRole === 'Guest').map(
    ({ discordId }) => discordId,
  );

export const loadRoles = async (): Promise<IWrappedRole[]> =>
  MOCK_USERS.map(({ discordId, womRole }) => ({ discordId, role: womRole }));

// Every seventh member was promoted to Grandmaster, a month apart
export const loadRoleChanges = async (): Promise<IWrappedRoleChange[]> =>
  MOCK_USERS.filter((_, index) => index % 7 === 0).map(
    ({ discordId }, index) => ({
      discordId,
      at: new Date(Date.UTC(2026, index % 11, 14)).toISOString(),
      role: 'wrath',
      previousRole: 'myth',
    }),
  );

// A boss, a skill and a raid a week. Now and then a place goes to an account nobody owns.
export const loadCompetitions = async (): Promise<IWrappedCompetition[]> => {
  faker.seed(52);
  return Array.from({ length: 40 }, (_, week) =>
    ['Boss', 'Skill'].map((kind, index) => {
      const metric = faker.helpers.arrayElement(
        kind === 'Boss' ? BOSSES : REAL_SKILLS,
      );
      return {
        id: week * 2 + index,
        title: `${kind} of the Week: ${humanizeMetric(metric)}`,
        metric,
        endsAt: new Date(Date.UTC(2026, 0, 8 + week * 7)).toISOString(),
        entrants: faker.helpers
          .arrayElements(MOCK_USERS, { min: 4, max: 14 })
          .map(user => (faker.datatype.boolean(0.1) ? null : user.discordId)),
      };
    }),
  ).flat();
};

// A summer bingo of four teams and an autumn tile race of three, over most of the roster.
export const loadTeamEvents = async (): Promise<IWrappedTeamEvent[]> => {
  faker.seed(25);
  const teamsOf = (names: string[], players: typeof MOCK_USERS) =>
    names.map((name, index) => {
      const members = players
        .filter((_, at) => at % names.length === index)
        .map(user => user.discordId);
      return {
        name,
        place: index + 1,
        members,
        drops: faker.helpers.arrayElements(members, { min: 2, max: 6 }),
      };
    });
  return [
    {
      kind: 'bingo',
      name: 'Sanguine Summer Bingo',
      endsAt: '2026-08-24T00:00:00.000Z',
      teams: teamsOf(
        ['Team Bork', 'Team Smork', 'Team Zuk', 'Team Jad'],
        MOCK_USERS.filter((_, index) => index % 3 !== 0),
      ),
    },
    {
      kind: 'tile-race',
      name: 'Autumn Tile Race',
      endsAt: '2026-10-12T00:00:00.000Z',
      teams: teamsOf(
        ['Saradomin', 'Zamorak', 'Guthix'],
        MOCK_USERS.filter((_, index) => index % 2 === 0),
      ),
    },
  ];
};

const LOG_SLOTS = 1_738;
const LOG_ITEMS = [
  'Abyssal whip',
  'Dragon warhammer',
  'Tanzanite fang',
  'Bandos chestplate',
  'Zenyte shard',
  'Dragon pickaxe',
  'Armadyl crossbow',
  'Dragon defender',
  'Trident of the seas (full)',
  'Occult necklace',
];

// About one member in four syncs a log: some since last year, some from partway through
// this one, and a few whose own log (the dates) was never read.
export const loadCollectionLogs = async (): Promise<
  IWrappedCollectionLog[]
> => {
  faker.seed(1_738);
  return MOCK_USERS.filter(() => faker.datatype.boolean(0.25)).map(
    ({ discordId }) => {
      const firstSync = faker.date
        .between({ from: '2025-03-01', to: '2026-09-01' })
        .toISOString();
      const filled = faker.helpers
        .arrayElements(LOG_ITEMS, { min: 1, max: LOG_ITEMS.length })
        .map((name, index) => ({
          itemId: index + 1,
          name,
          icon: wikiItemIconUrl(name),
          at: faker.date
            .between({ from: firstSync, to: '2026-12-15' })
            .toISOString(),
        }));
      return {
        discordId,
        slots: faker.number.int({ min: 120, max: 1_500 }),
        of: LOG_SLOTS,
        firstSync,
        ...(faker.datatype.boolean(0.8) && { items: filled }),
      };
    },
  );
};
