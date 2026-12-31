import { faker } from '@faker-js/faker';
import { humanizeMetric } from '~/utils/competition-images';

faker.seed(2026);

const BOSSES = [
  'zulrah',
  'vorkath',
  'cerberus',
  'commander_zilyana',
  'corporeal_beast',
  'kalphite_queen',
  'kraken',
  'abyssal_sire',
  'alchemical_hydra',
  'giant_mole',
  'general_graardor',
  "kree'arra",
  'king_black_dragon',
  'callisto',
  'venenatis',
  'vetion',
  'scorpia',
  'duke_sucellus',
  'the_leviathan',
  'the_whisperer',
  'vardorvis',
];
const RAIDS = ['chambers_of_xeric', 'theatre_of_blood', 'tombs_of_amascut'];
const SKILLS = [
  'slayer',
  'runecrafting',
  'construction',
  'agility',
  'cooking',
  'thieving',
  'mining',
  'smithing',
  'farming',
  'herblore',
];

const GROUP_ID = 18435;

export type MockUser = {
  discordId: string;
  nickname: string;
  joined: string;
  points: number;
  clanPoints: number;
  womRole: string;
  alts: { id: string; altName: string }[];
};

const buildUsers = (): MockUser[] => {
  // Real Sanguine rank names — anything else has no icon under /rank-icons.
  const roles = [
    'Owner',
    'Deputy_owner',
    'Administrator',
    'Moderator',
    'Blood',
    'Wrath',
    'Hellcat',
    'Beast',
    'Myth',
    'Legend',
    'Sage',
    'Natural',
    'Guest',
  ];
  return Array.from({ length: 30 }, (_, i) => {
    const id = faker.string.numeric(18);
    const nickname = faker.internet.username().slice(0, 12).replace(/\./g, '_');
    const altCount = faker.helpers.weightedArrayElement([
      { value: 0, weight: 8 },
      { value: 1, weight: 3 },
      { value: 2, weight: 1 },
    ]);
    return {
      discordId: id,
      nickname,
      joined: faker.date
        .between({ from: '2020-01-01', to: '2024-12-31' })
        .toISOString(),
      points: faker.number.int({ min: 0, max: 5000 }),
      clanPoints: faker.number.int({ min: 0, max: 200 }),
      womRole: i === 0 ? 'Owner' : faker.helpers.arrayElement(roles),
      alts: Array.from({ length: altCount }, () => ({
        id: faker.string.uuid(),
        altName: `${nickname}_alt${faker.number.int({ min: 1, max: 9 })}`,
      })),
    };
  });
};

export const MOCK_USERS: MockUser[] = buildUsers();

const userByDiscordId = new Map(MOCK_USERS.map(u => [u.discordId, u]));

export const findMockUser = (discordId: string) =>
  userByDiscordId.get(discordId);

// Most of the roster plays the bingo's competition; the rest sit it out
const BINGO_COMPETITION_PLAYER_COUNT = 26;

export type MockDrop = {
  id: string;
  v: number;
  createdAt: string;
  destinationDiscordId: string;
  sourceDiscordId: string;
  messageId: string;
  pointsGiven: number;
  type: string;
  itemId: number | null;
  bossName: string | null;
  osrsName: string | null;
};

const buildDrops = (): MockDrop[] => {
  const dropCount = 800;
  return Array.from({ length: dropCount }, () => {
    const user = faker.helpers.arrayElement(MOCK_USERS);
    const useAlt = user.alts.length > 0 && faker.datatype.boolean(0.3);
    const accountName = useAlt
      ? faker.helpers.arrayElement(user.alts).altName
      : user.nickname;

    const isRaid = faker.datatype.boolean(0.15);
    const bossName = isRaid
      ? faker.helpers.arrayElement(RAIDS)
      : faker.helpers.arrayElement(BOSSES);

    const hasItem = faker.datatype.boolean(0.85);

    return {
      id: faker.string.hexadecimal({ length: 24, casing: 'lower' }).slice(2),
      v: 0,
      createdAt: faker.date
        .between({ from: '2024-01-01', to: '2026-06-15' })
        .toISOString(),
      destinationDiscordId: user.discordId,
      sourceDiscordId: faker.string.numeric(18),
      messageId: faker.string.numeric(18),
      pointsGiven: faker.number.int({ min: 1, max: 100 }),
      type: 'AUTOMATED',
      itemId: hasItem ? faker.number.int({ min: 1, max: 30000 }) : null,
      bossName: humanizeMetric(bossName),
      osrsName: useAlt ? accountName : null,
    };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

// Clan-bucket audits so the profile's Clan points section has more than one source to divide
// (drops alone never exercise its subsections).
const buildClanAudits = (): MockDrop[] =>
  MOCK_USERS.slice(0, 12).flatMap(user =>
    Array.from(
      { length: faker.number.int({ min: 1, max: 4 }) },
      (): MockDrop => ({
        id: faker.string.hexadecimal({ length: 24, casing: 'lower' }).slice(2),
        v: 0,
        createdAt: faker.date
          .between({ from: '2025-01-01', to: '2026-08-01' })
          .toISOString(),
        destinationDiscordId: user.discordId,
        sourceDiscordId: faker.string.numeric(18),
        messageId: faker.string.numeric(18),
        pointsGiven: faker.number.int({ min: 3, max: 20 }),
        type: faker.helpers.weightedArrayElement([
          { value: 'COMPETITION', weight: 4 },
          { value: 'CLAN_MANUAL', weight: 1 },
        ]),
        itemId: null,
        bossName: null,
        osrsName: null,
      }),
    ),
  );

// Negative skip-purchase audits (the bot debits clan points when a member buys task skips)
// so the profile's Purchases ledger and the roster's spend-added-back math have rows to show.
// sourceDiscordId = the buyer, mirroring the bot's audit shape.
const buildSkipPurchases = (): MockDrop[] =>
  MOCK_USERS.slice(0, 6).flatMap(user =>
    Array.from(
      { length: faker.number.int({ min: 1, max: 3 }) },
      (): MockDrop => ({
        id: faker.string.hexadecimal({ length: 24, casing: 'lower' }).slice(2),
        v: 0,
        createdAt: faker.date
          .between({ from: '2026-05-01', to: '2026-08-01' })
          .toISOString(),
        destinationDiscordId: user.discordId,
        sourceDiscordId: user.discordId,
        messageId: faker.string.numeric(18),
        pointsGiven: -3 * faker.number.int({ min: 1, max: 2 }),
        type: 'BOSS_WHEEL_SKIP_PURCHASE',
        itemId: null,
        bossName: null,
        osrsName: null,
      }),
    ),
  );

const DAY_MS = 24 * 60 * 60 * 1000;

// The bingo's own WOM competition, as it looks a few days in: a team competition outside the
// clan group that scores three metrics as one total. It gets its own run of drops below, so
// the multi-metric event page has a chart, spoons and a leaderboard to show.
export const MOCK_BINGO_COMPETITION: MockCompetition = {
  id: 168864,
  title: 'Sanguine December Bingo 2026',
  metric: 'brutus',
  metrics: ['brutus', 'ehp', 'ehb'].map(metric => ({
    weight: 1,
    metric,
    createdAt: new Date(Date.now() - 7 * DAY_MS),
  })),
  type: 'team',
  startsAt: new Date(Date.now() - 6 * DAY_MS),
  endsAt: new Date(Date.now() + 3 * DAY_MS),
  groupId: null,
  score: 160,
  createdAt: new Date(Date.now() - 7 * DAY_MS),
  updatedAt: new Date(),
  participantCount: BINGO_COMPETITION_PLAYER_COUNT,
};

const buildBingoCompetitionDrops = (): MockDrop[] =>
  Array.from(
    { length: 140 },
    (): MockDrop => ({
      id: faker.string.hexadecimal({ length: 24, casing: 'lower' }).slice(2),
      v: 0,
      createdAt: faker.date
        .between({ from: MOCK_BINGO_COMPETITION.startsAt, to: new Date() })
        .toISOString(),
      destinationDiscordId: faker.helpers.arrayElement(MOCK_USERS).discordId,
      sourceDiscordId: faker.string.numeric(18),
      messageId: faker.string.numeric(18),
      pointsGiven: faker.number.int({ min: 1, max: 100 }),
      type: 'AUTOMATED',
      itemId: faker.number.int({ min: 1, max: 30000 }),
      bossName: humanizeMetric(
        faker.helpers.arrayElement([...BOSSES, ...RAIDS]),
      ),
      osrsName: null,
    }),
  ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

export const MOCK_DROPS: MockDrop[] = [
  ...buildBingoCompetitionDrops(),
  ...buildDrops(),
  ...buildClanAudits(),
  ...buildSkipPurchases(),
];

export type MockMonthlyWinner = {
  eventId: string;
  type: 'BOSS' | 'RAID' | 'SKILL';
  metric: string;
  winnerDiscordId: string;
  winnerOsrsName: string | null;
  startDate: string;
  endDate: string;
};

const buildMonthlyWinners = (): MockMonthlyWinner[] => {
  const months = 8;
  return Array.from({ length: months }, (_, i) => i)
    .flatMap(monthOffset => {
      const baseEnd = new Date(2026, 5 - monthOffset, 15);
      return (['BOSS', 'RAID', 'SKILL'] as const).map(type => {
        const metric = faker.helpers.arrayElement(
          type === 'BOSS' ? BOSSES : type === 'RAID' ? RAIDS : SKILLS,
        );
        const winner = faker.helpers.arrayElement(MOCK_USERS);
        // Occasionally an alt account is the one that won.
        const winnerOsrsName =
          winner.alts.length > 0 && faker.datatype.boolean(0.4)
            ? faker.helpers.arrayElement(winner.alts).altName
            : null;
        const end = new Date(baseEnd);
        const start = new Date(end);
        start.setDate(end.getDate() - 6);
        return {
          eventId: faker.string
            .hexadecimal({ length: 24, casing: 'lower' })
            .slice(2),
          type,
          metric,
          winnerDiscordId: winner.discordId,
          winnerOsrsName,
          startDate: start.toISOString(),
          endDate: end.toISOString(),
        };
      });
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
};

export const MOCK_MONTHLY_WINNERS: MockMonthlyWinner[] = buildMonthlyWinners();

// ---- Sanguine Slayer ----

// Real WOM metric slugs and the display names the bot spins them with, so mocked tasks resolve
// to the same wiki thumbnails production does. The third value is the clan points a standing
// task on that boss pays: the bot scales it from 7 to 20 by how long the boss takes.
const SLAYER_BOSSES: [
  metric: string,
  displayName: string,
  taskClanPoints: number,
][] = [
  ['vorkath', 'Vorkath', 20],
  ['zulrah', 'Zulrah', 7],
  ['cerberus', 'Cerberus', 7],
  ['general_graardor', 'General Graardor', 7],
  ['kreearra', "Kree'Arra", 7],
  ['the_whisperer', 'The Whisperer', 13],
  ['vardorvis', 'Vardorvis', 14],
  ['nex', 'Nex', 13],
  ['araxxor', 'Araxxor', 8],
  ['duke_sucellus', 'Duke Sucellus', 11],
  ['alchemical_hydra', 'Alchemical Hydra', 12],
  ['phosanis_nightmare', "Phosani's Nightmare", 16],
  ['barrows_chests', 'Barrows Chests', 7],
  ['scurrius', 'Scurrius', 20],
  ['yama', 'Yama', 19],
  ['chambers_of_xeric', 'Chambers Of Xeric', 14],
];

const objectId = () =>
  faker.string.hexadecimal({ length: 24, casing: 'lower' }).slice(2);

const STANDING_CLAN_EVENT_ID = objectId();
const EVENT_CLAN_EVENT_ID = objectId();

export const MOCK_WHEEL_CLAN_EVENTS = [
  {
    id: STANDING_CLAN_EVENT_ID,
    v: 0,
    type: 'BOSS_WHEEL',
    startDate: '2026-05-01T00:00:00.000Z',
    endDate: '2126-05-01T00:00:00.000Z',
    winnerDiscordId: null,
    winnerOsrsName: null,
  },
  {
    id: EVENT_CLAN_EVENT_ID,
    v: 0,
    type: 'BOSS_WHEEL',
    startDate: '2026-07-06T00:00:00.000Z',
    endDate: '2026-07-13T00:00:00.000Z',
    winnerDiscordId: MOCK_USERS[3].discordId,
    winnerOsrsName: MOCK_USERS[3].nickname,
  },
];

export const MOCK_WHEELS = [
  {
    id: objectId(),
    v: 0,
    clanEventId: STANDING_CLAN_EVENT_ID,
    mode: 'STANDING',
    name: 'Sanguine Slayer',
    multiplier: 1,
    taskClanPoints: 7,
    startingRerolls: 3,
    rerollEarnRate: 0.3,
    respinCooldownHours: 8,
    prizePoints: { first: 0, second: 0, third: 0, participant: 0 },
    bossPool: SLAYER_BOSSES.map(([metric]) => metric),
    createdByDiscordId: MOCK_USERS[0].discordId,
    createdAt: '2026-05-01T00:00:00.000Z',
  },
  {
    id: objectId(),
    v: 0,
    clanEventId: EVENT_CLAN_EVENT_ID,
    mode: 'EVENT',
    name: 'July Slayer Sprint',
    multiplier: 2,
    taskClanPoints: 0,
    startingRerolls: 3,
    rerollEarnRate: 0.3,
    respinCooldownHours: 8,
    prizePoints: { first: 20, second: 15, third: 10, participant: 3 },
    bossPool: SLAYER_BOSSES.map(([metric]) => metric),
    createdByDiscordId: MOCK_USERS[0].discordId,
    createdAt: '2026-07-06T00:00:00.000Z',
  },
];

export type MockSpin = {
  id: string;
  v: number;
  clanEventId: string;
  discordId: string;
  task: {
    type: string;
    bossMetric: string;
    bossDisplayName: string;
    dinkNames: string[];
    itemFilter: { mode: string; itemIds: number[] };
  };
  spinType: string;
  status: string;
  spunAt: string;
  completion: {
    itemId: number;
    itemName: string;
    dropPoints: number;
    bonusPoints: number;
    eventPoints: number;
    taskClanPoints: number;
    bossNameRaw: string;
    osrsName: string | null;
    dropMessageId: string;
    completedAt: string;
  } | null;
};

const buildSpin = (
  clanEventId: string,
  user: MockUser,
  status: string,
  spunAt: Date,
  {
    multiplier,
    paysTaskClanPoints,
  }: { multiplier: number; paysTaskClanPoints: boolean },
): MockSpin => {
  const [bossMetric, bossDisplayName, bossClanPoints] =
    faker.helpers.arrayElement(SLAYER_BOSSES);
  const taskClanPoints = paysTaskClanPoints ? bossClanPoints : 0;
  const useAlt = user.alts.length > 0 && faker.datatype.boolean(0.25);
  const dropPoints = faker.number.int({ min: 1, max: 90 });
  const completedAt = new Date(
    spunAt.getTime() + faker.number.int({ min: 1, max: 40 }) * 3_600_000,
  );
  return {
    id: objectId(),
    v: 0,
    clanEventId,
    discordId: user.discordId,
    task: {
      type: 'BOSS_DROP',
      bossMetric,
      bossDisplayName,
      dinkNames: [bossDisplayName.toLowerCase()],
      itemFilter: { mode: 'ANY', itemIds: [] },
    },
    spinType: faker.helpers.arrayElement(['INITIAL', 'FREE_RESPIN', 'REROLL']),
    status,
    spunAt: spunAt.toISOString(),
    completion:
      status === 'COMPLETED'
        ? {
            itemId: faker.number.int({ min: 1, max: 30000 }),
            itemName: faker.commerce.productName(),
            dropPoints,
            bonusPoints: Math.round(dropPoints * (multiplier - 1)),
            eventPoints: Math.round(dropPoints * multiplier),
            taskClanPoints,
            bossNameRaw: bossDisplayName.toLowerCase(),
            osrsName: useAlt
              ? faker.helpers.arrayElement(user.alts).altName
              : null,
            dropMessageId: faker.string.numeric(18),
            completedAt: completedAt.toISOString(),
          }
        : null,
  };
};

const buildSpins = (): MockSpin[] => {
  // The standing grind: most members have completed a handful, a dozen are out on task now,
  // and plenty of tasks were skipped along the way.
  const grinders = MOCK_USERS.slice(0, 22);
  const standing = grinders.flatMap((user, index) =>
    Array.from(
      { length: faker.number.int({ min: 0, max: index < 6 ? 11 : 5 }) },
      () =>
        buildSpin(
          STANDING_CLAN_EVENT_ID,
          user,
          faker.helpers.weightedArrayElement([
            { value: 'COMPLETED', weight: 6 },
            { value: 'REPLACED', weight: 3 },
          ]),
          faker.date.between({ from: '2026-05-02', to: '2026-08-04' }),
          { multiplier: 1, paysTaskClanPoints: true },
        ),
    ),
  );
  const outOnTask = faker.helpers
    .arrayElements(grinders, 11)
    .map(user =>
      buildSpin(
        STANDING_CLAN_EVENT_ID,
        user,
        'ACTIVE',
        faker.date.between({ from: '2026-08-04', to: '2026-08-06' }),
        { multiplier: 1, paysTaskClanPoints: true },
      ),
    );
  // The July competition: double points, no per-task clan points, all long since finished.
  const sprint = faker.helpers.arrayElements(MOCK_USERS, 9).flatMap(user =>
    Array.from({ length: faker.number.int({ min: 1, max: 4 }) }, () =>
      buildSpin(
        EVENT_CLAN_EVENT_ID,
        user,
        faker.helpers.weightedArrayElement([
          { value: 'COMPLETED', weight: 5 },
          { value: 'EXPIRED', weight: 1 },
        ]),
        faker.date.between({ from: '2026-07-06', to: '2026-07-12' }),
        { multiplier: 2, paysTaskClanPoints: false },
      ),
    ),
  );
  return [...standing, ...outOnTask, ...sprint];
};

export const MOCK_SPINS: MockSpin[] = buildSpins();

// ---- Clan bounties ----

export type MockBountyClaim = {
  discordId: string;
  itemId: number;
  itemName: string;
  dropPoints: number;
  bossNameRaw: string;
  osrsName: string | null;
  dropMessageId: string;
  rewardClanPoints: number;
  claimedAt: string;
};

export type MockBounty = {
  id: string;
  v: number;
  task: MockSpin['task'];
  rewardClanPoints: number;
  maxWinners: number;
  claims: MockBountyClaim[];
  channelId: string;
  messageId: string | null;
  postedByDiscordId: string;
  pingRoleId: string | null;
  postedAt: string;
  expiresAt: string | null;
  status: string;
  closedAt: string | null;
};

interface IMockBountyOptions {
  status: string;
  maxWinners: number;
  winners: MockUser[];
  /** Deadline in hours after posting, or null for open until claimed. */
  hours: number | null;
}

const buildBounty = (
  postedAt: Date,
  { status, maxWinners, winners, hours }: IMockBountyOptions,
): MockBounty => {
  const [bossMetric, bossDisplayName] =
    faker.helpers.arrayElement(SLAYER_BOSSES);
  const reward = faker.helpers.arrayElement([10, 10, 10, 15, 20]);
  const claims = winners.map((user, index) => ({
    discordId: user.discordId,
    itemId: faker.number.int({ min: 1, max: 30000 }),
    itemName: faker.commerce.productName(),
    dropPoints: faker.number.int({ min: 1, max: 90 }),
    bossNameRaw: bossDisplayName.toLowerCase(),
    osrsName:
      user.alts.length > 0 && faker.datatype.boolean(0.25)
        ? faker.helpers.arrayElement(user.alts).altName
        : null,
    dropMessageId: faker.string.numeric(18),
    rewardClanPoints: reward,
    claimedAt: new Date(
      postedAt.getTime() +
        (index + 1) * faker.number.int({ min: 1, max: 9 }) * 3_600_000,
    ).toISOString(),
  }));
  const lastClaimAt = claims[claims.length - 1]?.claimedAt ?? null;
  const expiresAt = hours
    ? new Date(postedAt.getTime() + hours * 3_600_000).toISOString()
    : null;
  return {
    id: objectId(),
    v: 0,
    task: {
      type: 'BOSS_DROP',
      bossMetric,
      bossDisplayName,
      dinkNames: [bossDisplayName.toLowerCase()],
      itemFilter: { mode: 'ANY', itemIds: [] },
    },
    rewardClanPoints: reward,
    maxWinners,
    claims,
    channelId: faker.string.numeric(18),
    messageId: faker.string.numeric(18),
    postedByDiscordId: MOCK_USERS[0].discordId,
    pingRoleId: faker.string.numeric(18),
    postedAt: postedAt.toISOString(),
    expiresAt,
    status,
    closedAt:
      status === 'CLAIMED'
        ? lastClaimAt
        : status === 'OPEN'
          ? null
          : expiresAt ??
            new Date(postedAt.getTime() + 36 * 3_600_000).toISOString(),
  };
};

const buildBounties = (): MockBounty[] => {
  const hunters = MOCK_USERS.slice(0, 14);
  // A run of past bounties: mostly winner-takes-all and claimed, a couple with a podium, one
  // that expired unclaimed, one called off. Then one open right now.
  const history = Array.from({ length: 9 }, (_, index) => {
    const postedAt = faker.date.between({
      from: '2026-06-01',
      to: '2026-08-01',
    });
    const maxWinners = index % 4 === 3 ? 3 : 1;
    const outcome = faker.helpers.weightedArrayElement([
      { value: 'CLAIMED', weight: 6 },
      { value: 'EXPIRED', weight: 1 },
      { value: 'CANCELLED', weight: 1 },
    ]);
    const winnerCount =
      outcome === 'CLAIMED'
        ? maxWinners
        : outcome === 'EXPIRED'
          ? faker.number.int({ min: 0, max: maxWinners - 1 })
          : 0;
    return buildBounty(postedAt, {
      status: outcome,
      maxWinners,
      winners: faker.helpers.arrayElements(hunters, winnerCount),
      hours: outcome === 'EXPIRED' || faker.datatype.boolean(0.3) ? 6 : null,
    });
  });
  const open = buildBounty(new Date('2026-08-05T14:00:00.000Z'), {
    status: 'OPEN',
    maxWinners: 3,
    winners: faker.helpers.arrayElements(hunters, 1),
    hours: null,
  });
  return [...history, open];
};

export const MOCK_BOUNTIES: MockBounty[] = buildBounties();

export type MockCompetition = {
  id: number;
  title: string;
  metric: string;
  metrics: { weight: number; metric: string; createdAt: Date }[];
  type: string;
  startsAt: Date;
  endsAt: Date;
  /** Null for a competition outside the clan's WOM group */
  groupId: number | null;
  score: number;
  createdAt: Date;
  updatedAt: Date;
  participantCount: number;
};

const buildCompetitions = (): MockCompetition[] => {
  return Array.from({ length: 15 }, (_, i) => {
    const startsAt = faker.date.between({
      from: '2024-06-01',
      to: '2026-07-01',
    });
    const endsAt = new Date(startsAt);
    endsAt.setDate(startsAt.getDate() + faker.number.int({ min: 3, max: 14 }));
    const allMetrics = [...BOSSES, ...RAIDS, ...SKILLS, 'ehb', 'ehp'];
    const metric = faker.helpers.arrayElement(allMetrics);
    return {
      id: 100000 + i,
      title: faker.lorem.words({ min: 2, max: 4 }),
      metric,
      metrics: [{ weight: 1, metric, createdAt: new Date(startsAt) }],
      type: 'classic',
      startsAt,
      endsAt,
      groupId: GROUP_ID,
      score: faker.number.int({ min: 0, max: 5000 }),
      createdAt: new Date(startsAt),
      updatedAt: new Date(endsAt),
      participantCount: faker.number.int({ min: 5, max: 30 }),
    };
  }).sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime());
};

// A raid learner event, a day in: one competition on every mode of the four raids.
export const MOCK_LEARNER_COMPETITION: MockCompetition = {
  id: 172247,
  title: 'Learner Raid Event January 2027',
  metric: 'theatre_of_blood',
  metrics: [
    'theatre_of_blood',
    'theatre_of_blood_hard_mode',
    'chambers_of_xeric',
    'chambers_of_xeric_challenge_mode',
    'tombs_of_amascut',
    'tombs_of_amascut_expert',
    'the_fractured_archive',
  ].map(metric => ({
    weight: 1,
    metric,
    createdAt: new Date(Date.now() - 4 * DAY_MS),
  })),
  type: 'classic',
  startsAt: new Date(Date.now() - DAY_MS),
  endsAt: new Date(Date.now() + 8 * 60 * 60 * 1000),
  groupId: GROUP_ID,
  score: 0,
  createdAt: new Date(Date.now() - 4 * DAY_MS),
  updatedAt: new Date(),
  participantCount: 18,
};

const MOCK_WEEKLY_COMPETITIONS = buildCompetitions();

export const MOCK_COMPETITIONS: MockCompetition[] = [
  MOCK_LEARNER_COMPETITION,
  ...MOCK_WEEKLY_COMPETITIONS,
];

const buildCompetitionPlayer = (user: MockUser, idx: number) => ({
  id: idx + 1,
  username: user.nickname.toLowerCase(),
  displayName: user.nickname,
  type: 'regular',
  build: 'main',
  status: 'active',
  country: null,
  patron: false,
  ehp: 0,
  ehb: 0,
  ttm: 0,
  tt200m: 0,
  registeredAt: new Date(user.joined),
  updatedAt: new Date(),
  lastChangedAt: new Date(),
  lastImportedAt: new Date(),
});

const NO_LEVELS = { start: -1, end: -1, gained: 0 };

const buildMetricDelta = (metric: string, start: number, gained: number) => ({
  metric,
  values: { start, end: start + gained, gained },
  levels: NO_LEVELS,
});

// WOM lists a multi-metric competition's weighted total first, then each metric, and
// `progress` repeats that first delta.
const buildBingoCompetitionDetail = () => {
  const participations = MOCK_USERS.slice(
    0,
    BINGO_COMPETITION_PLAYER_COUNT,
  ).map((user, idx) => {
    const metricDeltas = [
      buildMetricDelta(
        'brutus',
        faker.number.int({ min: 0, max: 400 }),
        faker.number.int({ min: 0, max: 60 }),
      ),
      buildMetricDelta(
        'ehp',
        faker.number.float({ min: 200, max: 3000, fractionDigits: 5 }),
        faker.number.float({ min: 0, max: 30, fractionDigits: 5 }),
      ),
      buildMetricDelta(
        'ehb',
        faker.number.float({ min: 100, max: 2500, fractionDigits: 5 }),
        faker.number.float({ min: 0, max: 45, fractionDigits: 5 }),
      ),
    ];
    const total = buildMetricDelta(
      'total',
      metricDeltas.reduce((sum, delta) => sum + delta.values.start, 0),
      metricDeltas.reduce((sum, delta) => sum + delta.values.gained, 0),
    );
    return {
      playerId: idx + 1,
      competitionId: MOCK_BINGO_COMPETITION.id,
      teamName: idx % 2 === 0 ? 'Team Bork' : 'Team Smork',
      createdAt: MOCK_BINGO_COMPETITION.createdAt,
      updatedAt: MOCK_BINGO_COMPETITION.updatedAt,
      player: buildCompetitionPlayer(user, idx),
      deltas: [total, ...metricDeltas],
      progress: total.values,
      levels: total.levels,
    };
  });
  return { ...MOCK_BINGO_COMPETITION, participations };
};

const MOCK_BINGO_COMPETITION_DETAIL = buildBingoCompetitionDetail();

const buildLearnerCompetitionDetail = () => {
  const participations = MOCK_USERS.slice(
    0,
    MOCK_LEARNER_COMPETITION.participantCount,
  ).map((user, idx) => {
    const metricDeltas = MOCK_LEARNER_COMPETITION.metrics.map(({ metric }) =>
      buildMetricDelta(
        metric,
        faker.number.int({ min: 0, max: 150 }),
        faker.helpers.weightedArrayElement([
          { weight: 5, value: 0 },
          { weight: 2, value: 1 },
          { weight: 1, value: faker.number.int({ min: 2, max: 6 }) },
        ]),
      ),
    );
    const total = buildMetricDelta(
      'total',
      metricDeltas.reduce((sum, delta) => sum + delta.values.start, 0),
      metricDeltas.reduce((sum, delta) => sum + delta.values.gained, 0),
    );
    return {
      playerId: idx + 1,
      competitionId: MOCK_LEARNER_COMPETITION.id,
      teamName: null,
      createdAt: MOCK_LEARNER_COMPETITION.createdAt,
      updatedAt: MOCK_LEARNER_COMPETITION.updatedAt,
      player: buildCompetitionPlayer(user, idx),
      deltas: [total, ...metricDeltas],
      progress: total.values,
      levels: total.levels,
    };
  });
  return { ...MOCK_LEARNER_COMPETITION, participations };
};

const MOCK_LEARNER_COMPETITION_DETAIL = buildLearnerCompetitionDetail();

export const buildCompetitionDetail = (id: number) => {
  if (id === MOCK_BINGO_COMPETITION.id) {
    return MOCK_BINGO_COMPETITION_DETAIL;
  }
  if (id === MOCK_LEARNER_COMPETITION.id) {
    return MOCK_LEARNER_COMPETITION_DETAIL;
  }
  const found = MOCK_COMPETITIONS.find(c => c.id === id);
  const base =
    found ??
    ({
      ...MOCK_WEEKLY_COMPETITIONS[0],
      id,
      title: faker.lorem.words({ min: 2, max: 4 }),
    } as MockCompetition);

  const participants = faker.helpers.arrayElements(
    MOCK_USERS,
    faker.number.int({ min: 5, max: Math.min(25, MOCK_USERS.length) }),
  );

  const participations = participants.map((user, idx) => {
    const start = faker.number.int({ min: 0, max: 5000 });
    const gained = faker.number.int({ min: 0, max: 2000 });
    return {
      playerId: idx + 1,
      competitionId: base.id,
      teamName: null,
      createdAt: base.startsAt,
      updatedAt: base.endsAt,
      player: buildCompetitionPlayer(user, idx),
      deltas: [buildMetricDelta(base.metric, start, gained)],
      progress: { start, end: start + gained, gained },
      levels: { start: 0, end: 0, gained: 0 },
    };
  });

  return {
    ...base,
    participantCount: participations.length,
    participations,
  };
};

// A few roster members are missing from the WOM group on purpose (the insights page lists
// them), and in-game activity spreads over the last five months so some read as gone quiet.
export const MOCK_GROUP_MEMBERSHIPS = MOCK_USERS.filter(
  (_, idx) => idx % 9 !== 5,
).map((user, idx) => ({
  playerId: idx + 1,
  groupId: GROUP_ID,
  role: user.womRole,
  createdAt: new Date(user.joined),
  updatedAt: new Date(),
  player: {
    id: idx + 1,
    username: user.nickname.toLowerCase(),
    displayName: user.nickname,
    type: 'regular',
    build: 'main',
    status: 'active',
    country: null,
    patron: false,
    ehp: 0,
    ehb: 0,
    ttm: 0,
    tt200m: 0,
    registeredAt: new Date(user.joined),
    updatedAt: new Date(),
    lastChangedAt: faker.date.recent({ days: 150 }),
    lastImportedAt: new Date(),
  },
}));

// ---- Raid completions and personal bests (participation only drives the insights page) ----

export type MockRaidCompletion = {
  id: string;
  raidDisplayName: string;
  participantDiscordIds: string[];
  rotwApplied: boolean;
  awards: {
    discordId: string;
    basePoints: number;
    bonusPoints: number;
    newTeammateDiscordIds: string[];
    rotwApplied: boolean;
    capped: boolean;
    totalPoints: number;
  }[];
  approvedAt: string;
};

const RAID_DISPLAY_NAMES = [
  'Chambers Of Xeric',
  'Theatre Of Blood',
  'Tombs Of Amascut Expert',
  'Theatre Of Blood Hard Mode',
];

// As in the clan, not everyone sends raids in: every other mock member has none.
const MOCK_RAIDERS = MOCK_USERS.filter((_, index) => index % 2 === 0);

const buildRaidCompletions = (): MockRaidCompletion[] =>
  Array.from({ length: 40 }, () => {
    const participants = faker.helpers.arrayElements(MOCK_RAIDERS, {
      min: 2,
      max: 5,
    });
    const rotwApplied = faker.datatype.boolean(0.3);
    return {
      id: objectId(),
      raidDisplayName: faker.helpers.arrayElement(RAID_DISPLAY_NAMES),
      participantDiscordIds: participants.map(user => user.discordId),
      rotwApplied,
      awards: participants.map(user => ({
        discordId: user.discordId,
        basePoints: 2,
        bonusPoints: 0,
        newTeammateDiscordIds: [],
        rotwApplied,
        capped: false,
        totalPoints: rotwApplied ? 4 : 2,
      })),
      approvedAt: faker.date
        .between({ from: '2026-01-01', to: '2026-09-20' })
        .toISOString(),
    };
  });

export const MOCK_RAID_COMPLETIONS: MockRaidCompletion[] =
  buildRaidCompletions();

export type MockPersonalBest = {
  id: string;
  bossName: string;
  raidLevel?: number;
  scale: number;
  categoryKey: string;
  timeDisplay: string;
  timeSeconds: number;
  isPreciseTime: boolean;
  effectiveTimeSeconds: number;
  participantDiscordIds: string[];
  participantAltNames: string[];
  proofMessageUrl?: string;
  createdAt: string;
};

const PB_CATEGORIES: [bossName: string, scale: number][] = [
  ['Theatre of Blood', 5],
  ['Chambers of Xeric', 3],
  ['Tombs of Amascut', 1],
  ['Vorkath', 1],
  ['Zulrah', 1],
];

// The bot's key for a (boss, invocation, team size) bucket.
const pbCategoryKey = (bossName: string, scale: number, raidLevel?: number) =>
  `${bossName.toLowerCase()}|${raidLevel ?? 0}|${scale}`;

const buildPersonalBests = (): MockPersonalBest[] =>
  Array.from({ length: 30 }, () => {
    const [bossName, scale] = faker.helpers.arrayElement(PB_CATEGORIES);
    const participants = faker.helpers.arrayElements(MOCK_USERS, scale);
    const timeSeconds = faker.number.int({ min: 60, max: 1500 });
    const minutes = Math.floor(timeSeconds / 60);
    const seconds = timeSeconds % 60;
    return {
      id: objectId(),
      bossName,
      scale,
      categoryKey: pbCategoryKey(bossName, scale),
      timeDisplay: `${minutes}:${String(seconds).padStart(2, '0')}.0`,
      timeSeconds,
      isPreciseTime: true,
      effectiveTimeSeconds: timeSeconds,
      participantDiscordIds: participants.map(user => user.discordId),
      participantAltNames: participants.map(() => ''),
      createdAt: faker.date
        .between({ from: '2026-01-01', to: '2026-09-20' })
        .toISOString(),
    };
  });

// Doom of Mokhaiotl is ranked by deepest delve, not time. The bot stores the level in the same
// fields ("Delve 12" / 12). One legacy kill-time row rides along to prove the web app drops it.
const DOOM_CATEGORY_KEY = 'doom of mokhaiotl|0|1';

const buildDoomPersonalBests = (): MockPersonalBest[] => {
  const delvers = faker.helpers.arrayElements(MOCK_USERS, 4);
  const delveRows = [38, 100, 12, 57].map((level, index) => ({
    id: objectId(),
    bossName: 'Doom of Mokhaiotl',
    scale: 1,
    categoryKey: DOOM_CATEGORY_KEY,
    timeDisplay: `Delve ${level}`,
    timeSeconds: level,
    isPreciseTime: true,
    effectiveTimeSeconds: level,
    participantDiscordIds: [delvers[index].discordId],
    participantAltNames: [''],
    createdAt: faker.date
      .between({ from: '2026-06-01', to: '2026-09-20' })
      .toISOString(),
  }));
  const legacyTimeRow: MockPersonalBest = {
    id: objectId(),
    bossName: 'Doom of Mokhaiotl',
    scale: 1,
    categoryKey: DOOM_CATEGORY_KEY,
    timeDisplay: '7:08.40',
    timeSeconds: 428.4,
    isPreciseTime: true,
    effectiveTimeSeconds: 428.4,
    participantDiscordIds: [delvers[0].discordId],
    participantAltNames: [''],
    createdAt: '2026-05-01T00:00:00.000Z',
  };
  return [...delveRows, legacyTimeRow];
};

// In no fixture roster: someone who set records and has since left the clan.
const DEPARTED_DISCORD_ID = '100000000000000001';

interface IPbCaseRun {
  // As submitted: "m:ss.dd" with precise timing on, "m:ss" without, sometimes zero-padded.
  time: string;
  // The team, as positions in MOCK_USERS; 'gone' is the departed member.
  who: (number | 'gone')[];
  on: string;
  // The alt the first of them ran on.
  alt?: string;
}

// Hand-written records for the cases the personal bests page has to get right. None of it is
// random, and the runs are listed out of order on purpose: nothing may rely on arrival order.
const PB_CASES: {
  bossName: string;
  scale: number;
  raidLevel?: number;
  runs: IPbCaseRun[];
}[] = [
  {
    // A departed member holds the fastest time: it is off the board and the next one is the record.
    // One member holds two times (only the faster shows), one is zero-padded and imprecise.
    bossName: 'Araxxor',
    scale: 1,
    runs: [
      { time: '0:51.60', who: [1], on: '2026-12-10' },
      { time: '0:53.40', who: [2], on: '2026-08-20' },
      { time: '0:44.40', who: ['gone'], on: '2026-06-02' },
      { time: '00:54', who: [3], on: '2026-08-31' },
      { time: '0:46.80', who: [4], on: '2026-07-21' },
      { time: '0:58.20', who: [4], on: '2026-07-02' },
      { time: '1:02.40', who: [5], on: '2026-09-14', alt: 'Spider Alt' },
    ],
  },
  {
    // The only record belongs to someone who has left: the whole board goes.
    bossName: 'Kraken',
    scale: 1,
    runs: [{ time: '00:13', who: ['gone'], on: '2026-04-11' }],
  },
  {
    // The faster team has a member who left: that record is off the board and the slower one,
    // all current members, is the record.
    bossName: 'Theatre of Blood (HM)',
    scale: 4,
    runs: [
      { time: '21:30.60', who: [6, 7, 8, 9], on: '2026-10-03' },
      { time: '19:02.40', who: [1, 2, 'gone', 3], on: '2026-05-19' },
    ],
  },
  {
    // An exact tie: the one set first ranks first.
    bossName: 'Duke Sucellus',
    scale: 1,
    runs: [
      { time: '0:29.40', who: [10], on: '2026-09-01' },
      { time: '0:36.60', who: [12], on: '2026-03-30' },
      { time: '0:29.40', who: [11], on: '2026-04-15' },
      { time: '0:24.00', who: [1], on: '2026-11-08' },
    ],
  },
  {
    bossName: 'Tombs of Amascut (Expert Mode)',
    scale: 2,
    raidLevel: 300,
    runs: [{ time: '18:20.40', who: [4, 13], on: '2026-02-17' }],
  },
  {
    bossName: 'Tombs of Amascut (Expert Mode)',
    scale: 1,
    raidLevel: 500,
    runs: [
      { time: '27:10.20', who: [14], on: '2026-07-09' },
      { time: '31:44', who: [2], on: '2026-08-12' },
    ],
  },
  {
    bossName: 'Chambers of Xeric (CM)',
    scale: 1,
    runs: [
      { time: '34:05.40', who: [15], on: '2026-01-22' },
      { time: '24:54.60', who: [16], on: '2026-10-28' },
      { time: '29:22.20', who: [5], on: '2026-06-06' },
    ],
  },
  {
    bossName: "Phosani's Nightmare",
    scale: 1,
    runs: [
      { time: '4:11.40', who: [17], on: '2026-03-03' },
      { time: '4:07.20', who: [6], on: '2026-11-21' },
      { time: '4:33.00', who: [18], on: '2026-05-05' },
      { time: '4:09.00', who: [1], on: '2026-09-27' },
      { time: '4:31.20', who: [19], on: '2026-04-01' },
    ],
  },
  {
    bossName: 'The Corrupted Gauntlet',
    scale: 1,
    runs: [
      { time: '5:28.80', who: [7], on: '2026-02-02' },
      { time: '4:24.60', who: [3], on: '2026-08-08' },
    ],
  },
  {
    bossName: 'Nex',
    scale: 2,
    runs: [
      { time: '6:48', who: [8, 'gone'], on: '2026-03-12' },
      { time: '6:42', who: [9, 10], on: '2026-06-25' },
    ],
  },
  {
    bossName: 'Sol Heredit',
    scale: 1,
    runs: [
      { time: '23:07.20', who: [11], on: '2026-01-30' },
      { time: '15:12.60', who: [12], on: '2026-07-17' },
      { time: '17:48', who: [13], on: '2026-10-11' },
    ],
  },
];

const pbCaseSeconds = (time: string) => {
  const [minutes, seconds] = time.split(':').map(Number);
  return minutes * 60 + seconds;
};

const buildPersonalBestCases = (): MockPersonalBest[] =>
  PB_CASES.flatMap(({ bossName, scale, raidLevel, runs }, caseIndex) =>
    runs.map(({ time, who, on, alt }, runIndex) => {
      const isPreciseTime = time.includes('.');
      const timeSeconds = pbCaseSeconds(time);
      return {
        id: `pbcase${caseIndex}run${runIndex}`.padEnd(24, '0'),
        bossName,
        raidLevel,
        scale,
        categoryKey: pbCategoryKey(bossName, scale, raidLevel),
        timeDisplay: time,
        timeSeconds,
        isPreciseTime,
        effectiveTimeSeconds: timeSeconds + (isPreciseTime ? 0 : 0.4),
        participantDiscordIds: who.map(position =>
          position === 'gone'
            ? DEPARTED_DISCORD_ID
            : MOCK_USERS[position].discordId,
        ),
        participantAltNames: who.map((_, index) =>
          index === 0 ? alt ?? '' : '',
        ),
        proofMessageUrl:
          runIndex % 3 === 2 ? undefined : 'https://discord.com/channels/0/0/0',
        createdAt: `${on}T12:00:00.000Z`,
      };
    }),
  );

export const MOCK_PERSONAL_BESTS: MockPersonalBest[] = [
  ...buildPersonalBests(),
  ...buildDoomPersonalBests(),
  ...buildPersonalBestCases(),
];
